import { useState } from "react";
import type { Item } from "./catalog";
import { canReclassifyImport, catalogImportUrl, importedEntries, importLimit, sourceKey,
  type ImportDraft, type ImportResult } from "./catalogImport";
import { seriesName, videoSource } from "./sharedCatalog";

export default function CatalogBatchImport({ adminKey, items, busy, publish }: {
  adminKey: string;
  items: Item[];
  busy: boolean;
  publish: (next: Item[]) => Promise<boolean>;
}) {
  const [input, setInput] = useState("");
  const [authorization, authorize] = useState("");
  const [drafts, setDrafts] = useState<(ImportDraft & { selected: boolean })[]>([]);
  const [messages, setMessages] = useState<string[]>([]);
  const [next, setNext] = useState<{ link: string; page: string }>();
  const [working, setWorking] = useState(false);
  const disabled = working || busy;
  const selected = drafts.filter(draft => draft.selected);
  const published = new Map(items.map(item => [sourceKey(item), item]));
  const needsLicense = selected.some(draft => !published.has(sourceKey(videoSource(draft.url))));
  const groups = new Set(selected.filter(draft => draft.kind !== "Filme" && draft.seriesTitle.trim())
    .map(draft => JSON.stringify([draft.kind, seriesName(draft.seriesTitle)])));

  function edit(index: number, change: Partial<ImportDraft & { selected: boolean }>) {
    setDrafts(current => current.map((draft, i) => i === index ? { ...draft, ...change } : draft));
  }

  async function analyze(continuation?: typeof next) {
    const links = continuation ? [continuation.link] : input.trim().split(/\s+/).filter(Boolean);
    if (!links.length || links.length > importLimit) {
      setMessages(["Cole de 1 a " + importLimit + " links HTTPS."]);
      return;
    }
    setWorking(true);
    setMessages([]);
    try {
      const response = await fetch(catalogImportUrl, {
        method: "POST", cache: "no-store",
        headers: { Authorization: "Bearer " + adminKey, "Content-Type": "application/json" },
        body: JSON.stringify({ links, playlistPage: continuation?.page }),
      });
      if (response.redirected) throw new Error("Reabra a prévia com sua sessão da Vercel ativa.");
      const result = await response.json().catch(() => null) as (ImportResult & { error?: string }) | null;
      if (!response.ok || !result?.drafts) throw new Error(result?.error || "A análise dos links está indisponível.");
      setDrafts(result.drafts.map(draft => {
        const current = published.get(sourceKey(videoSource(draft.url)));
        const reclassify = canReclassifyImport(draft, current);
        return { ...draft, selected: !draft.blocked && (!current || reclassify),
          notice: [draft.notice, reclassify ? "Publicado como filme. Ao salvar, será movido para a série."
            : current ? "Este vídeo já está publicado." : ""].filter(Boolean).join(" ") };
      }));
      setNext(result.nextPlaylistPage ? { link: links[0], page: result.nextPlaylistPage } : undefined);
      setMessages([...result.messages, ...(result.drafts.length ? [] : ["Nenhum link reconhecido neste lote."])]);
    } catch (error) { setMessages([(error as Error).message]); }
    finally { setWorking(false); }
  }

  async function save() {
    setMessages([]);
    try {
      const { entries, updates, duplicates } = importedEntries(selected, items, authorization, () => crypto.randomUUID());
      if (!entries.length && !updates.length) throw new Error("Nenhum item novo ou correção selecionado para publicar.");
      const updatedById = new Map(updates.map(item => [item.id, item]));
      if (await publish([...items.map(item => updatedById.get(item.id) ?? item), ...entries])) {
        setMessages([
          entries.length ? entries.length + (entries.length === 1 ? " item publicado." : " itens publicados.") : "",
          updates.length ? updates.length + (updates.length === 1 ? " item reclassificado." : " itens reclassificados.") : "",
          duplicates ? "Duplicados ignorados: " + duplicates + "." : "",
        ].filter(Boolean));
        setDrafts([]);
        if (!next) setInput("");
      }
    } catch (error) { setMessages([(error as Error).message]); }
  }

  return <details className="catalog-import">
    <summary data-focusable>Importar links em lote</summary>
    <label>Links dos vídeos<textarea data-focusable rows={4} value={input} disabled={disabled}
      placeholder={"Cole uma playlist ou até " + importLimit + " links individuais"} onChange={event => {
        setInput(event.target.value);
        setNext(undefined);
      }}/></label>
    <button data-focusable type="button" disabled={disabled || !input.trim()} onClick={() => void analyze()}>
      {working ? "Analisando…" : "Analisar links"}
    </button>
    {drafts.length > 0 && <>
      <p>Itens selecionados · {selected.length} | Obras agrupadas · {groups.size}</p>
      {drafts.map((draft, index) => <fieldset key={draft.url} disabled={disabled}>
        <legend>{draft.seriesTitle ? draft.seriesTitle + " · " : ""}{draft.title || "Título a revisar"}</legend>
        <label><input data-focusable type="checkbox" checked={draft.selected} disabled={draft.blocked}
          onChange={event => edit(index, { selected: event.target.checked })}/> Incluir na publicação</label>
        {draft.original && <p>Original · {draft.original}</p>}
        {draft.notice && <p>{draft.notice}</p>}
        <a data-focusable href={draft.url} target="_blank" rel="noreferrer">Conferir vídeo</a>
        {draft.image && <img className="catalog-import-cover" src={draft.image} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
        <label>Título<input data-focusable value={draft.title} onChange={event => edit(index, { title: event.target.value })}/></label>
        <label>Tipo<select data-focusable value={draft.genre === "Dorama" && draft.kind === "Série" ? "Dorama" : draft.kind}
          onChange={event => {
            const value = event.target.value;
            edit(index, { kind: value === "Dorama" ? "Série" : value as ImportDraft["kind"],
              genre: value === "Dorama" ? "Dorama" : draft.genre === "Dorama" ? "" : draft.genre });
          }}>
          <option value="Filme">Filme ou curta</option><option>Série</option><option>Anime</option><option>Dorama</option>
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
          <label>Duração em minutos<input data-focusable type="number" min="0.01" step="any" value={draft.durationMinutes ?? ""}
            onChange={event => edit(index, { durationMinutes: event.target.valueAsNumber || undefined })}/></label>
        </details>
      </fieldset>)}
      {needsLicense && <label>Licença ou autorização do lote<input data-focusable value={authorization} disabled={disabled}
        onChange={event => authorize(event.target.value)}/></label>}
      <button data-focusable type="button" disabled={disabled || !selected.length || needsLicense && !authorization.trim()} onClick={() => void save()}>
        Publicar selecionados
      </button>
    </>}
    {next && <div>
      {drafts.length > 0 && <p>A playlist tem mais vídeos. Publique os selecionados desta página antes de avançar.</p>}
      <button data-focusable type="button" disabled={disabled} onClick={() => void analyze(next)}>Analisar próxima página da playlist</button>
    </div>}
    {!!messages.length && <ul role="status">{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>}
  </details>;
}
