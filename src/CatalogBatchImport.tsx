import {sameMetadataTitle,type MetadataMatch} from "./metadataSources";
import { useState } from "react";
import type { Item, KidsCategory } from "./catalog";
import {kidsCategories,kidsCategoryLabels} from "./kidsCatalog";
import { canReclassifyImport, catalogImportUrl, importedEntries, importLimit, importPageSizes, type ImportPageSize, sourceKey, youtubePlaylistId, youtubeChannelInput,
  type ImportDraft, type ImportResult } from "./catalogImport";
import { seriesName, videoSource } from "./sharedCatalog";
import { apiFetch } from "./apiBase";

export default function CatalogBatchImport({ adminKey, items, busy, publish, kidsMode=false }: {
  adminKey: string;
  items: Item[];
  busy: boolean;
  kidsMode?:boolean;
  publish: (next: Item[]) => Promise<boolean>;
}) {
  const [input, setInput] = useState("");
  const [authorization, authorize] = useState("");
  const [approveKids, setApproveKids] = useState(false);
  const [kidsCategory,setKidsCategory]=useState<KidsCategory|"">("");
  const [drafts, setDrafts] = useState<(ImportDraft & { selected: boolean })[]>([]);
  const [messages, setMessages] = useState<string[]>([]);
  const [next, setNext] = useState<{ link: string; page: string; pageSize?: ImportPageSize }>();
  const [pageSize, setPageSize] = useState<ImportPageSize>(10);
  const [working, setWorking] = useState(false);
  const [reviewPage, setReviewPage] = useState(0);
  const [pagesLoaded, setPagesLoaded] = useState(0);
  const [animationTitle, setAnimationTitle] = useState("");
  const [musicalTitle, setMusicalTitle] = useState("");
  const disabled = working || busy;
  const selected = drafts.filter(draft => draft.selected);
  const pageCount = Math.ceil(drafts.length / importLimit);
  const firstVisible = reviewPage * importLimit;
  const channelInput = !!youtubeChannelInput(input.trim());
  const playlistInput = !!youtubePlaylistId(input.trim()) || channelInput;
  const published = new Map(items.map(item => [sourceKey(item), item]));
  const available = (draft: ImportDraft) => {
    const current = published.get(sourceKey(videoSource(draft.url)));
    return !draft.blocked && (!current || (kidsMode ? !current.kidsApproved : canReclassifyImport(draft, current)));
  };
  const needsLicense = selected.some(draft => !published.has(sourceKey(videoSource(draft.url))));
  const groups = new Set(selected.filter(draft => draft.kind !== "Filme" && draft.seriesTitle.trim())
    .map(draft => JSON.stringify([draft.kind, seriesName(draft.seriesTitle)])));

  async function enrichBatch(batch: typeof drafts, warnings: Set<string>) {
    const enriched = new Map<string, Partial<ImportDraft>>();
    const queried = new Set<string>();
    const deadline = AbortSignal.timeout(15000);
    const identity = (draft: ImportDraft) => {
      const type = draft.kind === "Filme" ? "movie" : "tv";
      const title = (type === "movie" ? draft.title : draft.seriesTitle).trim();
      return { type, title, key: type + ":" + seriesName(title) };
    };
    async function request(type: string, query: Record<string, string>) {
      const response = await apiFetch("/api/catalog-tmdb?" + new URLSearchParams({ type, ...query }), {
        headers: { Authorization: "Bearer " + adminKey }, signal: deadline,
      });
      if (!response.ok) throw new Error("Metadados indisponíveis. Revise os dados importados dos vídeos.");
      return response.json();
    }
    for (const draft of batch) {
      if (!draft.selected || draft.blocked || draft.genre === "Musical") continue;
      const {type, title, key} = identity(draft);
      if (title.length < 2 || queried.has(key)) continue;
      if (queried.size >= 12) {
        warnings.add("Até 12 obras consultadas por análise. Selecione as obras restantes antes de usar Atualizar metadados.");
        break;
      }
      queried.add(key);
      try {
        const {matches} = await request(type, {title});
        const exact = matches.filter((match: MetadataMatch) => [match.title,...match.aliases||[]].some(name=>sameMetadataTitle(name,title)));
        if (exact.length !== 1 || matches.length >= 6) continue;
        const data = await request(type, {id: String(exact[0].id), ...(exact[0].provider&&exact[0].provider!=="TMDB"?{provider:exact[0].provider}:{})});
        enriched.set(key, {
          image: data.image || undefined,
          metadataSources:data.metadataSources,
          description: type === "movie" ? data.description || undefined : undefined,
          year: Number(data.year) || undefined,
          trailerId: data.trailerId,
          durationMinutes: type === "movie" && data.duration > 0 ? data.duration : undefined,
        });
      } catch (error) {
        warnings.add((error as Error).message);
        break;
      }
    }
    return batch.map(draft => {
      const data = draft.selected && !draft.blocked && draft.genre !== "Musical" && enriched.get(identity(draft).key);
      return data ? {
        ...draft,
        image: data.image || draft.image,
        metadataSources:data.metadataSources||draft.metadataSources,
        description: data.description || draft.description,
        year: draft.year || data.year,
        trailerId: draft.trailerId || data.trailerId,
        durationMinutes: draft.durationMinutes || data.durationMinutes,
        notice: [draft.notice, "Metadados das fontes disponíveis. Confira antes de publicar."].filter(Boolean).join(" "),
      } : draft;
    });
  }

  async function enrichSelection() {
    setWorking(true);
    const warnings = new Set<string>();
    try { setDrafts(await enrichBatch(drafts, warnings)); }
    finally { setWorking(false); setMessages([...warnings]); }
  }

  function edit(index: number, change: Partial<ImportDraft & { selected: boolean }>) {
    setDrafts(current => current.map((draft, i) => i === index ? { ...draft, ...change } : draft));
  }

  function classifyAnimation() {
    const name = animationTitle.trim();
    if (!name) return;
    setDrafts(current => current.map(draft => draft.selected && !draft.blocked ? {
      ...draft, kind: "Série", genre: "Animação", seriesTitle: name, season: 1,
      episode: draft.playlistPosition === undefined ? draft.episode : draft.playlistPosition + 1,
    } : draft));
  }

  function classifyMusical() {
    const name = musicalTitle.trim();
    if (!name) return;
    setDrafts(current => current.map(draft => draft.selected && !draft.blocked ? {
      ...draft, kind: "Série", genre: "Musical", seriesTitle: name, season: 1,
      episode: draft.playlistPosition === undefined ? draft.episode : draft.playlistPosition + 1,
    } : draft));
  }

  async function analyze(continuation?: typeof next, whole = false) {
    const links = continuation ? [continuation.link] : input.trim().split(/\s+/).filter(Boolean);
    if (!links.length || links.length > importLimit) {
      setMessages(["Cole de 1 a " + importLimit + " links HTTPS."]);
      return;
    }
    const bounded = kidsMode || !!youtubeChannelInput(links[0]);
    const requestedSize = continuation?.pageSize ?? (bounded && links.length === 1 && (youtubeChannelInput(links[0]) || youtubePlaylistId(links[0])) ? pageSize : undefined);
    setWorking(true);
    setMessages([]);
    setPagesLoaded(0);
    setReviewPage(0);
    const collected = new Map<string, ImportDraft>();
    const warnings = new Set<string>();
    const seen = new Set<string>();
    let token = continuation?.page;
    let loaded = 0;
    try {
      do {
        if (token && seen.has(token)) throw new Error("O YouTube repetiu uma página. A análise foi interrompida.");
        const response = await apiFetch(catalogImportUrl, {
          method: "POST", cache: "no-store",
          headers: { Authorization: "Bearer " + adminKey, "Content-Type": "application/json" },
          body: JSON.stringify({ links, playlistPage: token, pageSize: requestedSize }),
        });
        if (response.redirected) throw new Error("Reabra a prévia com sua sessão da Vercel ativa.");
        const result = await response.json().catch(() => null) as (ImportResult & { error?: string }) | null;
        if (!response.ok || !result?.drafts) throw new Error(result?.error || "A análise dos links está indisponível.");
        if (token) seen.add(token);
        for (const draft of result.drafts) if (!collected.has(draft.url)) collected.set(draft.url, draft);
        for (const warning of result.messages) warnings.add(warning);
        token = result.nextPlaylistPage;
        setPagesLoaded(++loaded);
      } while (whole && !bounded && token && loaded < 25);
    } catch (error) { warnings.add((error as Error).message); }
    if (loaded) {
      const importedDrafts = [...collected.values()];
      const review = importedDrafts.map(draft => {
        const current = published.get(sourceKey(videoSource(draft.url)));
        const reclassify = canReclassifyImport(draft, current);
        const musicalRefresh = !!current && draft.genre === "Musical" && current.kind === "Série" &&
          !!current.seriesId && seriesName(current.seriesTitle || "") === seriesName(draft.seriesTitle) &&
          (current.genre !== "Musical" || current.kidsApproved !== true);
        return { ...draft, selected: !draft.blocked && (!current || (kidsMode ? !current.kidsApproved : reclassify || musicalRefresh)),
          notice: [draft.notice, kidsMode && current && !current.kidsApproved ? "Já publicado: apenas aprovação Kids, sem alterar os dados existentes." : reclassify ? "Publicado como filme. Ao salvar, será movido para a série."
            : musicalRefresh ? "Atualizar gênero musical e aprovação Kids."
            : current ? "Este vídeo já está publicado." : ""].filter(Boolean).join(" ") };
      });
      setDrafts(await enrichBatch(review, warnings));
      if (importedDrafts.some(draft => draft.genre === "Musical")) setApproveKids(true);
      setNext(token && !seen.has(token) ? { link: links[0], page: token, pageSize: requestedSize } : undefined);
      if (!collected.size) warnings.add("Nenhum link reconhecido neste lote.");
    }
    setWorking(false);
    setMessages([...warnings]);
  }

  async function save() {
    setMessages([]);
    try {
      const approving = new Set<string>();
      const toImport=selected.filter(draft=>{
        const current=published.get(sourceKey(videoSource(draft.url)));
        if(kidsMode&&current){if(!draft.blocked&&!current.kidsApproved)approving.add(current.id);return false}
        return true;
      });
      const { entries, updates, duplicates } = importedEntries(toImport, items, authorization, () => crypto.randomUUID());
      if (!entries.length && !updates.length && !approving.size) throw new Error("Nenhum item novo ou correção selecionado para publicar.");
      const mark = (item: Item) => (kidsMode || approveKids) ? { ...item, kidsApproved: true } : item;
      const updatedById = new Map(updates.map(item => [item.id, mark(item)]));
      if (await publish([...items.map(item => updatedById.get(item.id) ?? (approving.has(item.id)?mark(item):item)), ...entries.map(item=>mark(kidsMode&&kidsCategory?{...item,kidsCategory}:item))])) {
        setApproveKids(false);
        setMessages([
          entries.length ? entries.length + (entries.length === 1 ? " item publicado." : " itens publicados.") : "",
          updates.length ? updates.length + (updates.length === 1 ? " item reclassificado." : " itens reclassificados.") : "",
          approving.size ? approving.size+" vídeo(s) aprovado(s) no Kids." : "",
          duplicates ? "Duplicados ignorados: " + duplicates + "." : "",
        ].filter(Boolean));
        setDrafts([]);
        if (!next) setInput("");
      }
    } catch (error) { setMessages([(error as Error).message]); }
  }

  return <details className="catalog-import" open>
    <summary data-focusable>{kidsMode?"Adicionar vídeos ao Kids":"Importar links em lote"}</summary>
    <label>Links dos vídeos<textarea data-focusable rows={4} value={input} disabled={disabled}
      placeholder={kidsMode?"Cole um @canal, link de canal, playlist ou até "+importLimit+" links": "Cole um canal, uma playlist ou até " + importLimit + " links individuais"} onChange={event => {
        setInput(event.target.value);
        setNext(undefined);
        setDrafts([]);
        setMessages([]);
      }}/></label>
    {kidsMode&&<label>Categoria dos novos conteúdos<select data-focusable disabled={disabled} value={kidsCategory} onChange={e=>setKidsCategory(e.target.value as KidsCategory|"")}><option value="">Automática (pelo título e gênero)</option>{kidsCategories.map(c=><option value={c} key={c}>{kidsCategoryLabels[c]}</option>)}</select></label>}
    {playlistInput && (kidsMode || channelInput) && <label>Vídeos por análise<select data-focusable value={pageSize} disabled={disabled || drafts.length > 0 || !!next} onChange={event => setPageSize(Number(event.target.value) as ImportPageSize)}>
      {importPageSizes.map(size => <option key={size} value={size}>{size} vídeos</option>)}
    </select></label>}
    <button data-focusable type="button" disabled={disabled || !input.trim()} onClick={() => void analyze()}>
      {working ? "Analisando…" : "Analisar links"}
    </button>
    {playlistInput && !kidsMode && !channelInput && <button data-focusable type="button" disabled={disabled} onClick={() => void analyze(undefined, true)}>
      Analisar playlist inteira
    </button>}
    {working && pagesLoaded > 0 && <p role="status">Páginas analisadas · {pagesLoaded}</p>}
    {drafts.length > 0 && <>
      {kidsMode?<p className="kids-import-notice">Revise os vídeos selecionados e confirme a autorização. Ao publicar, serão aprovados para o Kids.</p>:<label><input data-focusable type="checkbox" checked={approveKids} disabled={disabled}
        onChange={event => setApproveKids(event.target.checked)}/> Aprovar para o Kids os vídeos publicados neste lote</label>}
      <p>Itens selecionados · {selected.length} de {drafts.length} | Obras agrupadas · {groups.size}</p>
      {(kidsMode || channelInput) && <div className="catalog-import-actions">
        <button data-focusable type="button" disabled={disabled || !drafts.some(draft => !draft.selected && available(draft))} onClick={() => setDrafts(current => current.map(draft => ({...draft, selected: available(draft)})))}>Selecionar disponíveis</button>
        <button data-focusable type="button" disabled={disabled || !selected.length} onClick={() => setDrafts(current => current.map(draft => ({...draft, selected:false})))}>Desmarcar todos</button>
      </div>}
      {playlistInput && <fieldset disabled={disabled}>
        <legend>Classificação do lote</legend>
        <label>Nome do desenho animado<input data-focusable maxLength={250} value={animationTitle}
          onChange={event => setAnimationTitle(event.target.value)}/></label>
        <button data-focusable type="button" disabled={!selected.length || !animationTitle.trim()} onClick={classifyAnimation}>
          Classificar selecionados como desenho animado
        </button>
        <p>Os selecionados ficam na mesma série, com gênero Animação e episódios na ordem da playlist.</p>
      </fieldset>}
      {playlistInput && <fieldset disabled={disabled}>
        <legend>Playlist musical do Kids</legend>
        <label>Nome da playlist musical<input data-focusable maxLength={250} value={musicalTitle} onChange={event => setMusicalTitle(event.target.value)}/></label>
        <button data-focusable type="button" disabled={!selected.length || !musicalTitle.trim()} onClick={classifyMusical}>Classificar selecionados como musicais</button>
        <p>Marque também a aprovação para o Kids; os vídeos entrarão na aba Musicais e no mix contínuo.</p>
      </fieldset>}
      {pageCount > 1 && <div>
        <button data-focusable type="button" disabled={disabled || reviewPage === 0} onClick={() => setReviewPage(reviewPage - 1)}>Página anterior da revisão</button>
        <span> Página {reviewPage + 1} de {pageCount} </span>
        <button data-focusable type="button" disabled={disabled || reviewPage + 1 === pageCount} onClick={() => setReviewPage(reviewPage + 1)}>Próxima página da revisão</button>
      </div>}
      {drafts.slice(firstVisible, firstVisible + importLimit).map((draft, offset) => {
        const index = firstVisible + offset;
        return <fieldset key={draft.url} disabled={disabled}>
        <legend>{draft.seriesTitle ? draft.seriesTitle + " · " : ""}{draft.title || "Título a revisar"}</legend>
        <label><input data-focusable type="checkbox" checked={draft.selected} disabled={draft.blocked || (kidsMode && !available(draft))}
          onChange={event => edit(index, { selected: event.target.checked })}/> Incluir na publicação</label>
        {draft.original && <p>Original · {draft.original}</p>}
        {draft.notice && <p>{draft.notice}</p>}
        <a data-focusable href={draft.url} target="_blank" rel="noreferrer">Conferir vídeo</a>
        {draft.image && <img className="catalog-import-cover" src={draft.image} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
        <label>Título<input data-focusable value={draft.title} onChange={event => edit(index, { title: event.target.value })}/></label>
        <label>Tipo<select data-focusable value={draft.kind === "Série" && ["Dorama", "Animação"].includes(draft.genre) ? draft.genre : draft.kind}
          onChange={event => {
            const value = event.target.value;
            const seriesGenre = value === "Dorama" || value === "Animação";
            edit(index, { kind: seriesGenre ? "Série" : value as ImportDraft["kind"],
              genre: seriesGenre ? value : draft.genre === "Dorama" || draft.kind === "Série" && draft.genre === "Animação" ? "" : draft.genre });
          }}>
          <option value="Filme">Filme ou curta</option><option>Série</option><option>Anime</option><option>Dorama</option>
          <option value="Animação">Desenho animado</option>
        </select></label>
        {draft.kind !== "Filme" && <>
          <label>Nome da obra<input data-focusable value={draft.seriesTitle}
            onChange={event => edit(index, { seriesTitle: event.target.value })}/></label>
          <label>Temporada<input data-focusable type="number" min="1" value={draft.season || ""}
            onChange={event => edit(index, { season: event.target.valueAsNumber || 0 })}/></label>
          <label>Episódio<input data-focusable type="number" min="1" value={draft.episode || ""}
            onChange={event => edit(index, { episode: event.target.valueAsNumber || 0 })}/></label>
        </>}
        <details>
          <summary data-focusable>Mais informações</summary>
          <label>Link da capa<input data-focusable type="url" value={draft.image}
            onChange={event => edit(index, { image: event.target.value })}/></label>
          <label>Gênero<input data-focusable value={draft.genre} onChange={event => edit(index, { genre: event.target.value })}/></label>
          <label>Sinopse<textarea data-focusable value={draft.description} placeholder="Preencha se a descrição do vídeo não trouxer uma sinopse"
            onChange={event => edit(index, { description: event.target.value })}/></label>
          <label>Ano de lançamento<input data-focusable type="number" min="1888" max="2100" value={draft.year ?? ""}
            onChange={event => edit(index, { year: event.target.valueAsNumber || undefined })}/></label>
          {draft.trailerId && <button data-focusable type="button" onClick={() => edit(index, { trailerId: undefined })}>Remover trailer</button>}
          <label>Duração em minutos<input data-focusable type="number" min="0.01" step="any" value={draft.durationMinutes ?? ""}
            onChange={event => edit(index, { durationMinutes: event.target.valueAsNumber || undefined })}/></label>
        </details>
      </fieldset>;
      })}
      <button data-focusable type="button" disabled={disabled || !selected.length} onClick={() => void enrichSelection()}>
        Atualizar metadados
      </button>
      {needsLicense && <label>Licença ou autorização do lote<input data-focusable value={authorization} disabled={disabled}
        onChange={event => authorize(event.target.value)}/></label>}
      <button data-focusable type="button" disabled={disabled || !selected.length || needsLicense && !authorization.trim()} onClick={() => void save()}>
        {kidsMode?"Publicar selecionados no Kids":"Publicar selecionados"}
      </button>
    </>}
    {next && <div>
      {drafts.length > 0 && <p>Há mais vídeos disponíveis. Publique os selecionados deste lote antes de avançar, ou desmarque todos para pular o lote.</p>}
      <button data-focusable type="button" disabled={disabled || ((kidsMode || channelInput) && selected.length > 0)} onClick={() => void analyze(next)}>{channelInput?"Analisar próximos vídeos do canal":"Analisar próxima página da playlist"}</button>
    </div>}
    {!!messages.length && <ul role="status">{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>}
  </details>;
}
