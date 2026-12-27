import { useState } from "react";
import { httpsUrl, parseCatalog } from "./catalogValidation";
import { validateRevision } from "./catalogRevisions";
import type { Item } from "./catalog";

export default function CatalogEditor({ active, previous, draft, setDraft, previewing, onPreview, onApply, onOpenPreview }: {
  active: Item[] | null;
  previous: Item[] | null;
  draft: Item[] | null;
  setDraft: React.Dispatch<React.SetStateAction<Item[] | null>>;
  previewing: boolean;
  onPreview: (items: Item[]) => void;
  onApply: (items: Item[] | null) => void;
  onOpenPreview: () => void;
}) {
  const items = draft ?? [];
  const [selected, select] = useState(draft?.[0]?.id || "");
  const [message, report] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = draft !== null;
  const current = items.find(item => item.id === selected);

  function openManifest(manifest: unknown) {
    parseCatalog(manifest, location.href);
    const entries = (manifest as { items: Item[] }).items;
    setDraft(entries);
    select(entries[0]?.id || "");
    report(entries.length + " entradas abertas.");
  }

  function add(kind: "Filme" | "Série" | "Anime") {
    const id = crypto.randomUUID();
    const episodic = kind !== "Filme";
    const sameSeries = episodic && current?.kind === kind && current.seriesId;
    const season = sameSeries ? current.season ?? 1 : 1;
    const episode = sameSeries
      ? Math.max(0, ...items.filter(item => item.kind === kind && item.seriesId === sameSeries && item.season === season)
          .map(item => item.episode ?? 0)) + 1
      : 1;
    const item: Item = {
      id, kind, title: "", genre: sameSeries ? current.genre : "", description: "", image: "",
      ...(episodic && { seriesId: sameSeries || id, seriesTitle: sameSeries ? current.seriesTitle : "", season, episode }),
    };
    setDraft(list => [...(list ?? []), item]);
    select(id);
    report("");
  }

  async function load() {
    setBusy(true);
    try {
      if (active) {
        openManifest({ version: 1, items: active });
        return;
      }
      const response = await fetch(import.meta.env.BASE_URL + "catalog.json");
      if (!response.ok) throw new Error("Não foi possível carregar o catálogo.");
      openManifest(await response.json());
    } catch (error) { report(String(error)); }
    finally { setBusy(false); }
  }

  function edit(patch: Partial<Item>) {
    setDraft(list => (list ?? []).map(item => item.id === selected ? { ...item, ...patch } : item));
    report("");
  }

  function download() {
    try {
      const manifest = { version: 1, items };
      parseCatalog(manifest, location.href);
      const file = new Blob([JSON.stringify(manifest, null, 2) + "\n"], { type: "application/json" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "catalog.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      report("Catálogo validado e exportado.");
    } catch (error) { report(String(error)); }
  }

  return <details className="catalog-editor" open={previewing || undefined}>
    <summary data-focusable>Editor de catálogo</summary>
    <p>Edite uma cópia do catálogo deste app e exporte antes de sair da tela.</p>
    {!loaded && <button data-focusable disabled={busy} onClick={load}>Abrir catálogo</button>}
    <label>Importar catálogo JSON<input data-focusable type="file" accept=".json,application/json" disabled={busy}
      onChange={async e => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (!file || (loaded && !window.confirm("Substituir o rascunho pelo arquivo selecionado?"))) return;
        setBusy(true);
        try { openManifest(JSON.parse(await file.text())); }
        catch (error) { report(String(error)); }
        finally { setBusy(false); }
      }}/></label>
    {active && <p>Revisão local ativa · {active.length} entradas</p>}
    {active && <button data-focusable onClick={() => {
      try { onApply(previous); report("Catálogo anterior restaurado."); }
      catch { report("Não foi possível salvar a restauração neste dispositivo."); }
    }}>Restaurar catálogo anterior</button>}
    {loaded && <div className="catalog-editor-actions">
      <button data-focusable onClick={() => add("Filme")}>Novo filme ou curta</button>
      <button data-focusable onClick={() => add("Série")}>Novo episódio de série</button>
      <button data-focusable onClick={() => add("Anime")}>Novo episódio de anime</button>
    </div>}
    {current && <>
      <label>Obra ou episódio<select data-focusable value={selected} onChange={e => select(e.target.value)}>
        {items.map(item => <option key={item.id} value={item.id}>{[item.seriesTitle, item.title].filter(Boolean).join(" · ") || "Novo " + item.kind}</option>)}
      </select></label>
      <label>Título<input data-focusable value={current.title} onChange={e => edit({title:e.target.value})}/></label>
      <label>Gênero<input data-focusable value={current.genre} onChange={e => edit({genre:e.target.value})}/></label>
      <label>Sinopse<textarea data-focusable value={current.description} onChange={e => edit({description:e.target.value})}/></label>
      <label>Capa<input data-focusable value={current.image} onChange={e => edit({image:e.target.value})}/></label>
      <label>Fonte de vídeo HTTPS<input data-focusable value={current.stream || ""} onChange={e => edit({stream:e.target.value || undefined})}/></label>
      <label>Página da fonte<input data-focusable value={current.sourcePage || ""} onChange={e => edit({sourcePage:e.target.value})}/></label>
      <label>Licença ou autorização<input data-focusable value={current.license || ""} onChange={e => edit({license:e.target.value})}/></label>
      <label>Duração em minutos<input data-focusable type="number" min="0" step="any" value={current.durationMinutes ?? ""}
        onChange={e => edit({durationMinutes:e.target.value === "" ? undefined : Number(e.target.value)})}/></label>
      <label><input data-focusable type="checkbox" checked={current.audioLanguages?.includes("pt-BR") ?? false}
        onChange={e => edit({audioLanguages:[...(current.audioLanguages || []).filter(language => language !== "pt-BR"), ...(e.target.checked ? ["pt-BR"] : [])]})}/> Áudio em português do Brasil</label>
      {(current.kind === "Série" || current.kind === "Anime" && current.seriesId !== undefined) && <fieldset><legend>Série e episódio</legend>
        <label>Identificador da série<input data-focusable value={current.seriesId} onChange={e => edit({seriesId:e.target.value})}/></label>
        <label>Nome da série<input data-focusable value={current.seriesTitle || ""} onChange={e => edit({seriesTitle:e.target.value})}/></label>
        {(["season", "episode"] as const).map(field => <label key={field}>{field === "season" ? "Temporada" : "Número do episódio"}
          <input data-focusable type="number" min="1" value={current[field] ?? ""} onChange={e => edit({[field]:Number(e.target.value)})}/>
        </label>)}
      </fieldset>}
      {httpsUrl(current.sourcePage) && <a data-focusable href={httpsUrl(current.sourcePage)} target="_blank" rel="noreferrer">Conferir página da fonte</a>}
      {current.seriesId && <fieldset><legend>Abertura</legend>
        <label><input type="checkbox" data-focusable checked={!!current.intro} onChange={e => edit({intro:e.target.checked ? {start:0,end:0} : undefined})}/> Marcar intervalo</label>
        {current.intro && (["start","end"] as const).map(field => <label key={field}>{field === "start" ? "Início em segundos" : "Fim em segundos"}
          <input data-focusable type="number" min="0" step="any" value={current.intro![field]} onChange={e => edit({intro:{...current.intro!, [field]:Number(e.target.value)}})}/>
        </label>)}
        <label>Início dos créditos (segundos)<input data-focusable type="number" min="0" step="any" value={current.creditsStart??""} onChange={e=>edit({creditsStart:e.target.value===""?undefined:Number(e.target.value)})}/></label>
      </fieldset>}
      <button data-focusable onClick={() => {
        if (!window.confirm("Remover esta entrada do rascunho?")) return;
        const remaining = items.filter(item => item.id !== selected);
        setDraft(remaining);
        select(remaining[0]?.id || "");
        report("Entrada removida do rascunho.");
      }}>Remover entrada</button>
      <button data-focusable onClick={() => {
        try { onPreview(validateRevision(items)); report("Prévia pronta. Abra Filmes para conferir."); }
        catch (error) { report(String(error)); }
      }}>Preparar prévia</button>
      {previewing && <button data-focusable onClick={onOpenPreview}>Ver catálogo na aba Filmes</button>}
      <button data-focusable onClick={() => {
        try { onApply(validateRevision(items)); report("Revisão aplicada neste dispositivo."); }
        catch (error) { report(String(error)); }
      }}>Aplicar neste dispositivo</button>
      <button data-focusable onClick={download}>Validar e exportar</button>
    </>}
    <p role="status">{message}</p>
  </details>;
}
