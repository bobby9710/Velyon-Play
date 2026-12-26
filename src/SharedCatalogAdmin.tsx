import DriveEpisodeScanPanel from "./DriveEpisodeScanPanel";
import {parseEpisodeCues} from "./episodeCues";
import Guardian from "./admin/Guardian";
import AdminPro from "./admin/AdminPro";
import {buildBatch,type BatchPatch} from "./admin/adminCatalog";
import KidsContentAdmin from "./admin/KidsContentAdmin";
import KidsShortsAdmin from "./admin/KidsShortsAdmin";
import MetadataPanel from "./MetadataPanel";
import {sameMetadataTitle,type MetadataMatch,type MetadataProvider} from "./metadataSources";
import StoragePanel from "./StoragePanel";
import Community from "./Community";
import { LibraryTable } from "./admin/LibraryTable";
import "./admin/admin.css";
import type { DriveEdit } from "./driveEdits";
import PlaybackDiagnostics from "./PlaybackDiagnostics";
import CatalogStudio, { sourceLabel } from "./CatalogStudio";
import { useEffect, useMemo, useState, useRef } from "react";
import { apiFetch } from "./apiBase";
import CatalogBatchImport from "./CatalogBatchImport";
import { cleanSynopsis } from "./catalogSynopsis";
import type { FormEvent } from "react";
import type { Item, KidsCategory } from "./catalog";
import { httpsUrl } from "./catalogValidation";
import { buildHome, orderedShelves } from "./homeShelves";
import { ArrowUp, ArrowDown } from "lucide-react";
import { parseSharedCatalog, seriesName, videoSource } from "./sharedCatalog";
import type { SharedCatalog } from "./sharedCatalog";
import { loadSharedCatalog,saveSharedCatalog } from "./catalogClient";

type Kind = Exclude<Item["kind"], "Canal">;
type Draft = {
  kind: Kind;
  title: string;
  video: string;
  genre: string;
  description: string;
  image: string;
  license: string;
  year: string;
  trailerId?: string;
  duration: string;
  series: string;
  season: number;
  episode: number;
  introStart?:string; introEnd?:string; creditsStart?:string;
  audio: string;
  subtitles: boolean;
  kidsApproved: boolean;
  kidsCategory?:KidsCategory;
  metadataSources?:MetadataProvider[];
};

const empty: Draft = {
  kind: "Filme", title: "", video: "", genre: "", description: "", image: "", license: "",
  year: "", duration: "", series: "", season: 1, episode: 1, audio: "", subtitles: false, kidsApproved: false,
};

export default function SharedCatalogAdmin({ onUpdate, driveItems, refreshDrive, epgSettings }: { epgSettings?: (adminKey:string)=>React.ReactNode; driveItems: Item[]; refreshDrive: (force: boolean) => Promise<void>; onUpdate: (catalog: SharedCatalog) => void }) {
  const [tab, setTab] = useState("Biblioteca");
  const [kidsTab,setKidsTab]=useState("Catálogo Kids");
  const [key, setKey] = useState("");
  const [catalog, setCatalog] = useState<SharedCatalog | null>(null);
  const modern = useRef(false);
  const [selected, select] = useState("");
  const [applyTitle, setApplyTitle] = useState(false);
  const [draft, setDraft] = useState<Draft>(empty);
  const [matchesTmdb, setMatchesTmdb] = useState<MetadataMatch[]>([]);
  const [tmdbStatus, setTmdbStatus] = useState("");
  const [artChoices,setArtChoices]=useState<{url:string;label:string;provider:MetadataProvider}[]>([]);
  const lookup = useRef<AbortController | null>(null);
  const [showShelfPreview,setShowShelfPreview]=useState(false);
  const [shelfDraft, setShelfDraft] = useState<{hidden: string[]; order: string[]} | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");
  const orderedDrive = useMemo(() => [...driveItems].sort((a, b) =>
    (a.seriesTitle || a.title).localeCompare(b.seriesTitle || b.title, "pt-BR", { numeric: true }) ||
    (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0)), [driveItems]);
  const items = useMemo(() => [...(catalog?.items ?? []), ...orderedDrive], [catalog, orderedDrive]);
  const drive = driveItems.find(item => item.id === selected);
  const editingDrive = selected.startsWith("drive-");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [source, setSource] = useState("Todas");
  const [refreshId, setRefreshId] = useState(0);
  const editor = useRef<HTMLFormElement>(null);
  const stats = useMemo(() => ({
    films: items.filter(item => item.kind === "Filme").length,
    series: new Set(items.map(item => item.seriesId).filter(Boolean)).size,
    kids: items.filter(item => item.kidsApproved).length,
  }), [items]);
  const matches = useMemo(() => {
    const term = seriesName(query);
    return items.filter(item => (source === "Todas" || source === sourceLabel(item)) && (filter === "Todos" || filter === item.kind ||
      (filter === "Kids" && item.kidsApproved)) &&
      seriesName([item.seriesTitle, item.title, item.genre, item.season && "T" + item.season,
        item.episode && "E" + item.episode].filter(Boolean).join(" ")).includes(term));
  }, [items, query, filter, source]);
  const episodic = editingDrive ? !!drive?.seriesId : draft.kind !== "Filme";
  const original = drive ?? catalog?.items.find(item => item.id === selected);
  const sameSeries = original?.seriesId && original.kind === draft.kind &&
    (editingDrive || seriesName(original.seriesTitle ?? "") === seriesName(draft.series));
  const siblings = sameSeries ? items.filter(item => item.seriesId === original.seriesId &&
    item.kind === original.kind && item.id !== selected) : [];
  const bulkTitle = applyTitle && siblings.length > 0;
  const series = Array.from(new Set(items.filter(item => item.kind === draft.kind).flatMap(item => item.seriesTitle || [])));

  const hidden = shelfDraft?.hidden ?? catalog?.hiddenShelves ?? [];
  const shelves = orderedShelves(shelfDraft?.order ?? catalog?.shelfOrder);
  const order = shelves.map(s => s.id);
  function moveShelf(index: number, delta: number) {
    const next = [...order];
    next.splice(index + delta, 0, ...next.splice(index, 1));
    setShelfDraft({hidden, order: next});
  }
  function moveShelfTo(source:string,target:string){
    const from=order.indexOf(source),to=order.indexOf(target);
    if(from===-1||to===-1||from===to||busy)return;
    const next=[...order];next.splice(to,0,...next.splice(from,1));
    setShelfDraft({hidden,order:next});
  }
  const shelfPreview=useMemo(()=>showShelfPreview&&tab==="Prateleiras"&&catalog?
    buildHome(catalog.items.filter(i=>i.genre!=="Shorts"),[],[],[],{...catalog,hiddenShelves:hidden,shelfOrder:order}).shelves:[],
    [showShelfPreview,tab,catalog,shelfDraft]);
  async function saveShelves() {
    try {
      if (await publish(catalog?.items ?? [], catalog?.featuredIds, hidden, catalog?.driveEdits, order)) {
        setShelfDraft(null);
        report("Prateleiras atualizadas.");
      }
    } catch (error) { report((error as Error).message); }
  }

  function choose(id: string) {
    const item = items.find(entry => entry.id === id);
    lookup.current?.abort();
    setTmdbStatus("");
    select(id);
    setApplyTitle(false);
    setMatchesTmdb([]);setArtChoices([]);
    report("");
    setDraft(item && item.kind !== "Canal" ? {
      kind: item.kind, title: item.title, video: item.stream || item.sourcePage || "",
      genre: item.genre,
      description: item.driveId && item.description.startsWith("Arquivo da sua pasta no ") ? "" : item.description,
      image: item.driveId && !catalog?.driveEdits?.some(e => e.key === (item.seriesId || item.id) && e.image) ? "" : item.image,
      license: item.license || "",
      trailerId: item.trailerId,
      year: String(item.year ?? ""), duration: String(item.durationMinutes ?? ""), series: item.seriesTitle || "",
      season: item.season ?? 1, episode: item.episode ?? 1, introStart:String(item.intro?.start??""),introEnd:String(item.intro?.end??""),creditsStart:String(item.creditsStart??""), audio: item.audioLanguages?.[0] || "",
      subtitles: item.subtitleLanguages?.includes("pt-BR") ?? false,
      kidsApproved: item.kidsApproved === true, kidsCategory:item.kidsCategory, metadataSources:item.metadataSources,
    } : empty);
  }

  const lookupTitle = (episodic ? draft.series : draft.title).trim();
  const lookupType = episodic ? "tv" : "movie";
  const catalogOpen = catalog !== null;

  async function enrich(type: string, title: string, adminKey: string, id?: number|string, automatic = false, provider?:MetadataProvider) {
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setTmdbStatus("Consultando fontes de metadados…");setArtChoices([]);
    const request = async (params: Record<string, string>) => {
      const response = await apiFetch("/api/catalog-tmdb?" + new URLSearchParams({ type, ...params }), {
        headers: { Authorization: "Bearer " + adminKey }, signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw new Error(data?.error || "Consulta aos metadados indisponível.");
      return data;
    };
    try {
      if (!id) {
        const { matches } = await request({ title });
        if (controller.signal.aborted) return;
        const exact = matches.filter((match: MetadataMatch) => [match.title,...match.aliases||[]].some(name=>sameMetadataTitle(name,title)));
        if (automatic && exact.length === 1 && matches.length < 6) {id = exact[0].id;provider=exact[0].provider;}
        else {
          setMatchesTmdb(matches);
          setTmdbStatus(matches.length ? "Selecione a obra correspondente para preencher os dados." : "Nenhum título encontrado nas fontes disponíveis.");
          return;
        }
      }
      const data = await request({ id: String(id), ...(provider&&provider!=="TMDB"?{provider}:{}),...(!automatic?{artwork:"1"}:{}) });
      if (controller.signal.aborted) return;
      setDraft(previous => ({
        ...previous,
        image: previous.image || data.image || "",
        year: previous.year || data.year || "",
        description: previous.description || data.description || "",
        duration: previous.duration || (data.duration > 0 ? String(data.duration) : ""),
        trailerId: previous.trailerId || data.trailerId,
        genre:previous.genre||data.genre||"",
        metadataSources:[...new Set<MetadataProvider>([...(previous.metadataSources||[]),...(data.metadataSources||[])])],
      }));
      if(!automatic){
        const choices=[{url:data.image,label:"Capa encontrada",provider:data.provider||provider||"TMDB"},
          {url:data.artwork?.image,label:"Pôster Fanart.tv",provider:"Fanart.tv"},
          {url:data.artwork?.backdrop,label:"Banner Fanart.tv",provider:"Fanart.tv"},
          {url:data.backdrop,label:"Banner da obra",provider:data.provider||provider||"TMDB"}];
        setArtChoices(choices.filter((c,i)=>httpsUrl(c.url)&&choices.findIndex(x=>x.url===c.url)===i));
      }
      setMatchesTmdb([]);
      setTmdbStatus("Metadados preenchidos. Revise antes de salvar.");
    } catch (error) {
      if (!controller.signal.aborted) setTmdbStatus((error as Error).message);
    }
  }

  useEffect(() => {
    if (!catalogOpen || selected || lookupTitle.length < 2) return;
    const timer = window.setTimeout(() => void enrich(lookupType, lookupTitle, key.trim(), undefined, true), 650);
    return () => {
      window.clearTimeout(timer);
      lookup.current?.abort();
    };
  }, [catalogOpen, selected, lookupType, lookupTitle, key]);

  async function refresh() {
    setBusy(true);
    try {
      if (catalog) void refreshDrive(true);
      const loaded = await loadSharedCatalog({key:key.trim()});
      const updated=loaded.catalog;
      modern.current=loaded.modern;
      setRefreshId(id => id + 1);
      setShelfDraft(null);
      setCatalog(updated);
      onUpdate(updated);
      choose("");
      report(updated.items.length + " vídeos no catálogo compartilhado.");
    } catch (error) { report((error as Error).message); }
    finally { setBusy(false); }
  }

  async function publish(entries: Item[], featuredIds = catalog?.featuredIds, hiddenShelves = catalog?.hiddenShelves, driveEdits = catalog?.driveEdits, shelfOrder = catalog?.shelfOrder) {
    if (!catalog) return false;
    const previous = new Map(catalog.items.map(item => [item.id, item]));
    const now = Date.now();
    const items = entries.map(item => ({ ...item, addedAt: previous.has(item.id) ? previous.get(item.id)?.addedAt : now }));
    const validated = parseSharedCatalog({ ...catalog, driveEdits, items, featuredIds, hiddenShelves, shelfOrder });
    setBusy(true);
    try {
      const updated = await saveSharedCatalog({key:key.trim()},catalog,validated,modern.current);
      setCatalog(updated);
      onUpdate(updated);
      return true;
    } finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    lookup.current?.abort();
    setTmdbStatus("");
    const success = bulkTitle ? "Título aplicado aos " + (siblings.length + 1) + " episódios." : "Salvo e publicado no Velyon.";
    const addNext = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "next";
    try {
      const cues=episodic?parseEpisodeCues(draft.introStart??"",draft.introEnd??"",draft.creditsStart??""):{};
      if (editingDrive) {
        if (!drive || !catalog) throw new Error("Arquivo indisponível. Atualize a lista.");
        const edits: DriveEdit[] = [{
          key: drive.seriesId || drive.id, title: (drive.seriesId ? draft.series : draft.title).trim(),
          genre: draft.genre.trim() || "Outros", image: draft.image.trim() || undefined,
          description: draft.description.trim(), year: draft.year ? Number(draft.year) : undefined,
          trailerId: draft.trailerId, metadataSources:draft.metadataSources, audio: draft.audio, subtitles: draft.subtitles,
        }];
        if (drive.seriesId) {
          if ((drive.season !== draft.season || drive.episode !== draft.episode) &&
              driveItems.some(i => i.id !== selected && i.seriesId === drive.seriesId &&
                i.season === draft.season && i.episode === draft.episode))
            throw new Error("Já existe um episódio com esse número na temporada.");
          edits.push({ key: drive.id, title: draft.title.trim(), season: draft.season, episode: draft.episode, ...cues });
        }
        if (bulkTitle) {
          for (const item of siblings) {
            edits.push({ key: item.id, title: draft.title.trim(), season: item.season, episode: item.episode, intro:item.intro,creditsStart:item.creditsStart });
          }
        }
        const changed = new Set(edits.map(edit => edit.key));
        const kept = (catalog.driveEdits ?? []).filter(e => !changed.has(e.key));
        if (await publish(catalog.items, catalog.featuredIds, catalog.hiddenShelves, [...kept, ...edits])) {
          setApplyTitle(false);
          report(success);
        }
        return;
      }
      const source = videoSource(draft.video.trim());
      const image = httpsUrl(draft.image.trim()) ||
        (!draft.image.trim() && source.youtubeId && "https://i.ytimg.com/vi/" + source.youtubeId + "/hqdefault.jpg");
      if (!image) throw new Error("Informe um link HTTPS para a capa.");
      const title = draft.title.trim();
      const seriesTitle = draft.series.trim();
      const existingSeries = catalog?.items.find(item => item.kind === draft.kind &&
        seriesName(item.seriesTitle ?? "") === seriesName(seriesTitle));
      const seriesId = (sameSeries && original.seriesId) || existingSeries?.seriesId || "shared-series-" + crypto.randomUUID();
      const entry: Item = {
        id: selected || "shared-" + crypto.randomUUID(), title, kind: draft.kind,
        genre: draft.genre.trim() || "Outros", description: draft.description.trim() || "Sinopse não disponível.",
        image, ...source, license: draft.license.trim(),
        trailerId: draft.trailerId, metadataSources:draft.metadataSources,
        year: draft.year ? Number(draft.year) : undefined,
        durationMinutes: draft.duration ? Number(draft.duration) : undefined,
        audioLanguages: draft.audio ? [draft.audio] : undefined,
        subtitleLanguages: draft.subtitles ? ["pt-BR"] : undefined,
        kidsApproved: draft.kidsApproved || undefined, kidsCategory:draft.kidsCategory,
        ...(episodic && { seriesId, seriesTitle, season: draft.season, episode: draft.episode,...cues }),
      };
      if (episodic && items.some(item => item.id !== selected && item.seriesId === seriesId &&
          item.season === entry.season && item.episode === entry.episode)) {
        throw new Error("Já existe um episódio com esse número na temporada.");
      }
      const shared = catalog?.items ?? [];
      const updated = selected ? shared.map(item => {
        if (item.id === selected) return entry;
        return bulkTitle && item.seriesId === seriesId && item.kind === draft.kind ? { ...item, title } : item;
      }) : [...shared, entry];
      if (await publish(updated)) {
        if (addNext && episodic) {
          const last = Math.max(draft.episode, ...updated.filter(item => item.seriesId === seriesId &&
            item.season === draft.season).map(item => item.episode ?? 0));
          select("");
          setDraft({ ...draft, title: "", video: "", image: "", description: "", duration: "", trailerId: undefined, episode: last + 1, kidsApproved: false });
        } else {
          select(entry.id);
        }
        setApplyTitle(false);
        report(success);
      }
    } catch (error) { report((error as Error).message); }
  }

  async function remove() {
    if (!window.confirm("Remover este título do catálogo publicado?")) return;
    try {
      if (catalog && await publish(catalog.items.filter(item => item.id !== selected))) {
        choose("");
        report("Título removido do catálogo.");
      }
    } catch (error) { report((error as Error).message); }
  }

  function update<K extends keyof Draft>(name: K, value: Draft[K]) {
    if (!editingDrive && (name === "kind" || name === "series")) setApplyTitle(false);
    if (name === "kind" || name === (episodic ? "series" : "title")) {
      lookup.current?.abort();
      setMatchesTmdb([]);setArtChoices([]);
      setTmdbStatus("");
    }
    setDraft(previous => ({ ...previous, [name]: value }));
  }

  async function publishBatch(revision:number,ids:string[],patch:BatchPatch){
    if(busy||!catalog||catalog.revision!==revision)throw Error("A revisão mudou. Atualize a lista e revise o lote.");
    const {next,changes}=buildBatch(catalog.items,ids,patch);
    if(!changes.length)return false;
    return publish(next);
  }

  async function changeKidsApproval(ids:string[],approved:boolean){
    if(!catalog)return false;
    const selected=new Set(ids);
    try{
      const ok=await publish(catalog.items.map(item=>selected.has(item.id)?{...item,kidsApproved:approved||undefined}:item));
      if(ok)report(approved?"Conteúdo aprovado para o Kids.":"Conteúdo retirado do Kids, mantido no catálogo geral.");
      return ok;
    }catch(error){report((error as Error).message);return false}
  }

  async function changeKidsCategory(ids:string[],category:KidsCategory|undefined){
    if(!catalog)return false;
    const selected=new Set(ids);
    try{
      const ok=await publish(catalog.items.map(item=>selected.has(item.id)?{...item,kidsCategory:category}:item));
      if(ok)report("Categoria Kids atualizada.");
      return ok;
    }catch(error){report((error as Error).message);return false}
  }

  function editVideo(id: string) {
    choose(id);
    setTab("Editor");
    requestAnimationFrame(() => {
      editor.current?.scrollIntoView({block:"start"});
      editor.current?.focus({preventScroll:true});
    });
  }
  return <section className="adm catalog-editor studio" aria-label="Painel administrativo do catálogo">
    {!catalog ? <form onSubmit={event => { event.preventDefault(); void refresh(); }}>
      <label>Chave de administração<input data-focusable type="password" autoComplete="off" required
        value={key} disabled={busy} onChange={event => setKey(event.target.value)}/></label>
      <button data-focusable disabled={busy}>Abrir painel</button>
    </form> : <>
      <p>Catálogo compartilhado · Revisão {catalog.revision}</p>
      <div className="catalog-editor-actions">
        <button data-focusable disabled={busy} onClick={() => {
          if (window.confirm("Atualizar a lista e descartar alterações pendentes?")) void refresh();
        }}>Atualizar lista</button>
        <button data-focusable disabled={busy} onClick={() => {
          setTab("Biblioteca"); setKidsTab("Catálogo Kids"); setKey(""); setCatalog(null); setShelfDraft(null); setQuery(""); setFilter("Todos"); setSource("Todas"); choose("");
        }}>Sair do painel</button>
      </div>

      <section className="adm-stats" aria-label="Resumo do catálogo">
        {Object.entries({"Vídeos":items.length,"Filmes e curtas":stats.films,"Séries e animes":stats.series,
          "Aprovados no Kids":stats.kids,"Destaques":(catalog.featuredIds?.length ?? 0) + "/8"}).map(([label,value]) =>
          <div key={label} className="adm-stat"><strong>{value}</strong><span>{label}</span></div>)}
      </section>
      <div className="adm-tabs" role="tablist" aria-label="Painel">
        {["Visão geral","Biblioteca","Editor","Destaques","Prateleiras","Fontes","TV ao Vivo","Guardian","Importar","Contribuições","Armazenamento","Metadados","Kids"].map(name =>
          <button key={name} role="tab" data-focusable aria-selected={tab === name}
            onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {tab==="Visão geral"&&<AdminPro catalog={catalog} driveItems={driveItems} busy={busy} edit={editVideo} publishBatch={publishBatch} navigate={setTab}/>}
      {tab==="TV ao Vivo"&&<section className="adm-live-settings"><h3>TV ao Vivo</h3>{epgSettings?.(key.trim())}<p>Os logotipos são buscados automaticamente pelas fontes de metadados e pelo YouTube.</p></section>}
      {tab==="Guardian"&&<Guardian catalog={catalog} adminKey={key.trim()}/>}
      {tab==="Kids"&&<section className="adm-kids" aria-label="Administração Kids">
        <div className="adm-tabs adm-kids-tabs" role="tablist" aria-label="Kids">
          {["Catálogo Kids","Adicionar conteúdo","Shorts Kids"].map(name=><button key={name} role="tab" data-focusable aria-selected={kidsTab===name} onClick={()=>setKidsTab(name)}>{name}</button>)}
        </div>
        {kidsTab==="Catálogo Kids"&&<KidsContentAdmin items={catalog.items} busy={busy} onApproval={changeKidsApproval} onCategory={changeKidsCategory} onImport={()=>setKidsTab("Adicionar conteúdo")}/>}
        <div hidden={kidsTab!=="Adicionar conteúdo"}>
          <div className="adm-kids-intro"><div><h3>Adicionar ao catálogo Kids</h3><small>Desenhos, filmes, séries, musicais, vídeos e canais do YouTube. Confira os conteúdos antes de publicar.</small></div><button data-focusable onClick={()=>{editVideo("");setDraft({...empty,kidsApproved:true})}}>Cadastro manual</button></div>
          <CatalogBatchImport adminKey={key.trim()} items={catalog.items} busy={busy} publish={publish} kidsMode/>
        </div>
        {kidsTab==="Shorts Kids"&&<KidsShortsAdmin adminKey={key.trim()}/>}
      </section>}
      {tab==="Metadados"&&<MetadataPanel adminKey={key.trim()}/>}
      {tab==="Armazenamento"&&<StoragePanel adminKey={key.trim()}/>}
      {tab==="Contribuições"&&<Community adminKey={key.trim()} onPublish={(updated,format2)=>{
        modern.current=format2;setCatalog(updated);onUpdate(updated);setRefreshId(id=>id+1);
      }}/>}
      <div hidden={tab !== "Biblioteca"}>
        <LibraryTable items={items} onCreate={() => editVideo("")} onEdit={v => editVideo(v.id)}/>
      </div>
      <div hidden={tab !== "Fontes"}>
      <PlaybackDiagnostics active={tab === "Fontes"} adminKey={key.trim()}/>
      </div>
      <div hidden={tab !== "Prateleiras"}>
      <details className="catalog-editor" open>
        <summary data-focusable>Prateleiras da página inicial</summary>
        <fieldset disabled={busy}>
          <legend>Exibir na página inicial</legend>
          <small>Marque as prateleiras visíveis e use as setas ou arraste para ordenar. Cada uma aparece a partir de três títulos diferentes.</small>
          {shelves.map(({ id, key, title }, index) => <div className="shelf-setting" key={id} draggable={!busy}
            onDragStart={e=>{e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move";}}
            onDragOver={e=>{if(!busy){e.preventDefault();e.dataTransfer.dropEffect="move";}}}
            onDrop={e=>{e.preventDefault();moveShelfTo(e.dataTransfer.getData("text/plain"),id);}}>
            <label><input type="checkbox" data-focusable checked={!hidden.includes(key)}
              onChange={event => setShelfDraft({ order, hidden: event.target.checked ? hidden.filter(value => value !== key) : [...hidden, key] })}/>
              {" " + title}
            </label>
            <button type="button" data-focusable aria-label={"Subir " + title} disabled={!index}
              onClick={() => moveShelf(index, -1)}><ArrowUp size={17}/></button>
            <button type="button" data-focusable aria-label={"Descer " + title} disabled={index === shelves.length - 1}
              onClick={() => moveShelf(index, 1)}><ArrowDown size={17}/></button>
          </div>)}
          <button data-focusable disabled={!shelfDraft} onClick={() => void saveShelves()}>Salvar prateleiras</button>
          {shelfDraft&&<button data-focusable type="button" onClick={()=>setShelfDraft(null)}>Descartar alterações das prateleiras</button>}
          <button data-focusable type="button" aria-expanded={showShelfPreview} onClick={()=>setShowShelfPreview(x=>!x)}>{showShelfPreview?"Ocultar prévia":"Visualizar prateleiras"}</button>
          {showShelfPreview&&<section className="adm-shelf-preview" aria-label="Prévia das prateleiras">
            <h3>Prévia do catálogo compartilhado</h3><small>Simulação sem acervo Drive, canais, favoritos e recomendações individuais. As alterações ainda não foram publicadas.</small>
            {shelfPreview.map(shelf=><article key={shelf.id}><h4>{shelf.title}</h4><div>{shelf.items.slice(0,4).map(item=><figure key={item.id}><img loading="lazy" referrerPolicy="no-referrer" src={item.image} alt=""/><figcaption>{item.seriesTitle||item.title}</figcaption></figure>)}</div></article>)}
            {!shelfPreview.length&&<p>Nenhuma prateleira com três títulos distintos nesta seleção.</p>}
          </section>}
        </fieldset>
      </details>
      </div>
      <div hidden={tab !== "Importar"}>
      <CatalogBatchImport adminKey={key.trim()} items={catalog.items} busy={busy} publish={publish}/>
      </div>
      <div className={tab === "Editor" ? "adm-editing" : ""} hidden={tab !== "Editor" && tab !== "Destaques"}>
      <h3>{tab}</h3>
      {driveItems.length > 0 && <small>{driveItems.length} vídeos do acervo incluídos na lista. Busque pelo nome da série ou do episódio.</small>}
      <div className="studio-search">
        <label>Buscar na biblioteca<input data-focusable type="search" value={query}
          onChange={event => setQuery(event.target.value)} placeholder="Título, série, gênero ou T1 E2"/></label>
        <label>Filtrar por<select data-focusable value={filter} onChange={event => setFilter(event.target.value)}>
          {["Todos", "Filme", "Série", "Anime", "Kids"].map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Fonte de vídeo<select data-focusable value={source} onChange={event => setSource(event.target.value)}>
          {["Todas", "Google Drive", "TeraBox", "YouTube", "HLS", "Link direto"].map(name => <option key={name}>{name}</option>)}
        </select></label>
      </div>
      <small>{matches.length} de {items.length} vídeos encontrados</small>
      <CatalogStudio key={refreshId} items={items} matches={matches} busy={busy} saved={catalog.featuredIds ?? []}
        edit={editVideo}
        save={ids => publish(catalog.items, ids)}/>
      <div hidden={tab !== "Editor"}>
      <label>Título cadastrado<select data-focusable value={selected} disabled={busy} onChange={event => choose(event.target.value)}>
        <option value="">Novo título</option>
        {selected && !matches.some(item => item.id === selected) &&
          <option value={selected}>Em edição · {draft.title}</option>}
        {tab==="Editor"&&matches.map(item => <option key={item.id} value={item.id}>
          {item.seriesTitle ? item.seriesTitle + " · T" + item.season + " E" + item.episode + " · " : ""}{item.title}
        </option>)}
      </select></label>
      {tab==="Editor"&&drive?.seriesId&&<DriveEpisodeScanPanel key={drive.seriesId+":"+drive.season} busy={busy} episodes={orderedDrive.filter(e=>e.seriesId===drive.seriesId&&e.season===drive.season&&e.driveId&&Number.isSafeInteger(e.episode)&&Number.isSafeInteger(e.season))}
        onSave={async rows=>{
          const changes=new Map(rows.map(({item,cues})=>[item.id,{key:item.id,title:item.title,season:item.season,episode:item.episode,intro:item.intro??cues.intro,creditsStart:item.creditsStart??cues.creditsStart}]));
          if(!await publish(catalog.items,catalog.featuredIds,catalog.hiddenShelves,[...(catalog.driveEdits??[]).filter(e=>!changes.has(e.key)),...changes.values()]))throw Error("Não foi possível salvar.");
        }}/>}
      <form ref={editor} tabIndex={-1} onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>{selected ? "Editar título" : "Cadastrar título"}</legend>
          {editingDrive && <p>O arquivo original permanece no acervo. {episodic &&
            "Nome da série, capa, gênero, ano, sinopse, áudio e legendas valem para todos os episódios. Temporada e número valem só para este episódio."}</p>}
          <label>Tipo<select disabled={editingDrive} data-focusable value={draft.kind} onChange={event => update("kind", event.target.value as Kind)}>
            <option value="Filme">Filme ou curta</option><option>Série</option><option>Anime</option>
          </select></label>
          {episodic && <>
            <label>Nome da série ou anime<input data-focusable required list="shared-series" value={draft.series}
              onChange={event => update("series", event.target.value)}/></label>
            <datalist id="shared-series">{series.map(name => <option key={name} value={name}/>)}</datalist>
            <label>Temporada<input data-focusable required type="number" min="1" value={draft.season}
              onChange={event => update("season", event.target.valueAsNumber || 0)}/></label>
            <label>Número do episódio<input data-focusable required type="number" min="1" value={draft.episode}
              onChange={event => update("episode", event.target.valueAsNumber || 0)}/></label>
          </>}
          {episodic&&<fieldset><legend>Abertura e créditos (opcional)</legend>
            <small>Informe tempos em segundos deste episódio. Deixe vazio quando não souber.</small>
            <label>Início da abertura<input type="number" min="0" step="any" data-focusable value={draft.introStart??""} onChange={e=>update("introStart",e.target.value)}/></label>
            <label>Fim da abertura<input type="number" min="0" step="any" data-focusable value={draft.introEnd??""} onChange={e=>update("introEnd",e.target.value)}/></label>
            <label>Início dos créditos<input type="number" min="0" step="any" data-focusable value={draft.creditsStart??""} onChange={e=>update("creditsStart",e.target.value)}/></label>
          </fieldset>}
          <label>{editingDrive && episodic ? "Título do episódio" : "Título"}<input data-focusable required maxLength={editingDrive ? 500 : 250} value={draft.title}
            onChange={event => update("title", event.target.value)}/></label>
          {siblings.length > 0 && <>
            <label><input data-focusable type="checkbox" checked={applyTitle}
              onChange={event => setApplyTitle(event.target.checked)}/> Aplicar este título a todos os {siblings.length + 1} episódios</label>
            {bulkTitle && <small>Ao salvar, os títulos individuais de todas as temporadas de “{draft.series}” serão substituídos por “{draft.title.trim()}”.</small>}
          </>}
          {!editingDrive && <>
          <label>Link do vídeo<input data-focusable required type="url" value={draft.video} aria-describedby="shared-video-help"
            onChange={event => setDraft(previous => ({ ...previous, video: event.target.value, kidsApproved: false }))}/></label>
          <small id="shared-video-help">Use um vídeo do YouTube com incorporação permitida ou um link direto HTTPS, como MP4, WebM ou HLS.</small></>}
          <button type="button" data-focusable disabled={!(episodic ? draft.series : draft.title).trim()}
            onClick={() => void enrich(lookupType, lookupTitle, key.trim())}>Buscar metadados</button>
          {tmdbStatus && <small role="status">{tmdbStatus}</small>}
          {matchesTmdb.map(match => <button type="button" data-focusable key={(match.provider||"TMDB")+match.id}
            onClick={() => void enrich(lookupType, lookupTitle, key.trim(), match.id,false,match.provider)}>{match.title} {match.year && "(" + match.year + ")"}</button>)}
          {draft.trailerId && <button type="button" data-focusable onClick={() => update("trailerId", undefined)}>Remover trailer</button>}
          {!!artChoices.length&&<div className="meta-editor-art" aria-label="Capas alternativas">{artChoices.map(c=><button type="button" data-focusable key={c.url} aria-pressed={draft.image===c.url} onClick={()=>setDraft(prev=>({...prev,image:c.url,metadataSources:[...new Set([...(prev.metadataSources||[]),c.provider])]}))}><img src={c.url} alt=""/><span>{c.label}</span></button>)}</div>}
          <label>Link da capa<input data-focusable type="url" value={draft.image}
            placeholder={editingDrive ? "Em branco para usar a miniatura original" : "Opcional para vídeos do YouTube"} onChange={event => update("image", event.target.value)}/></label>
          <label>Gênero<input data-focusable list="studio-genres" value={draft.genre} onChange={event => update("genre", event.target.value)}/></label>
          <datalist id="studio-genres">
            {["Dorama", "Musical", "Animação", "Drama", "Comédia", "Aventura", "Documentário"].map(name => <option key={name} value={name}/>)}
          </datalist>
          <small>Use o gênero Dorama para séries asiáticas ou Musical para clipes. Filmes com menos de 40 minutos entram em Curtas.</small>
          <label>Ano de lançamento<input data-focusable type="number" min="1888" max="2100" placeholder="Opcional"
            value={draft.year} onChange={event => update("year", event.target.value)}/></label>
          <label>Sinopse<textarea data-focusable value={draft.description} onChange={event => update("description", event.target.value)}/></label>
          {selected && draft.description && <button data-focusable type="button" onClick={() => {
            const cleaned = cleanSynopsis(draft.description);
            update("description", cleaned);
            report(cleaned === draft.description ? "Nenhum trecho de divulgação encontrado." : "Revise a sinopse e salve para publicar a alteração.");
          }}>Limpar divulgação da sinopse</button>}
          {!editingDrive && <>
          <label><input data-focusable type="checkbox" checked={draft.kidsApproved}
            onChange={event => update("kidsApproved", event.target.checked)}/> Aprovar este vídeo para o Kids</label>
          <label>Licença ou autorização<input data-focusable required value={draft.license}
            onChange={event => update("license", event.target.value)}/></label>
          <label>Duração em minutos<input data-focusable type="number" min="0.01" step="any" value={draft.duration}
            onChange={event => update("duration", event.target.value)}/></label></>}
          <label>Áudio<select data-focusable value={draft.audio} onChange={event => update("audio", event.target.value)}>
            <option value="">Não informado</option><option value="pt-BR">Português do Brasil</option>
            <option value="ja">Japonês</option><option value="en">Inglês</option>
          </select></label>
          <label><input data-focusable type="checkbox" checked={draft.subtitles}
            onChange={event => update("subtitles", event.target.checked)}/> Legendas em português do Brasil</label>
          <div className="catalog-editor-actions">
            <button data-focusable type="submit">Salvar e publicar</button>
            {!editingDrive && episodic && <button data-focusable type="submit" value="next">Salvar e cadastrar próximo episódio</button>}
            {!editingDrive && selected && <button data-focusable type="button" onClick={() => void remove()}>Remover título</button>}
            {selected && <button data-focusable type="button" onClick={() => choose("")}>Novo título</button>}
          </div>
        </fieldset>
      </form>
      </div></div>
    </>}
    <p role="status">{busy ? "Aguarde…" : message}</p>
  </section>;
}
