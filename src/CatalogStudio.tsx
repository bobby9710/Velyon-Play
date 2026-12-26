import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import type { Item } from "./catalog";
import "./catalogStudio.css";

export function sourceLabel(item: Item) {
  if (item.driveId) return item.driveId.startsWith("tb-") ? "TeraBox" : "Google Drive";
  return item.youtubeId ? "YouTube" : /\.m3u8(?:[?#]|$)/i.test(item.stream || "") ? "HLS" : "Link direto";
}

type Props = {
  items: Item[];
  matches: Item[];
  busy: boolean;
  saved: string[];
  edit: (id: string) => void;
  save: (ids: string[]) => Promise<boolean>;
};

export default function CatalogStudio({ items, matches, busy, saved, edit, save }: Props) {
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [message, report] = useState("");
  useEffect(() => setPage(0), [matches]);
  const ids = (draft ?? saved).filter(id => items.some(item => item.id === id));
  const dirty = ids.join(",") !== saved.join(",");
  const pages = Math.ceil(matches.length / 6);
  function change(next: string[]) {
    report("");
    setDraft(next);
  }
  function move(index: number, delta: number) {
    const next = [...ids];
    next.splice(index + delta, 0, ...next.splice(index, 1));
    change(next);
  }
  async function apply() {
    try {
      if (await save(ids)) {
        setDraft(null);
        report("Destaques salvos.");
      }
    } catch (error) { report((error as Error).message); }
  }
  return <div className="curation">
    <div className="curation-grid">
      {matches.slice(page * 6, page * 6 + 6).map(item => {
        const added = ids.includes(item.id);
        return <article key={item.id}>
          <img loading="lazy" referrerPolicy="no-referrer" src={item.image} alt=""/>
          <div><small>{sourceLabel(item)} · {item.seriesTitle ? item.seriesTitle + " · T" + item.season + " E" + item.episode : item.genre}</small>
            <strong>{item.title}</strong></div>
          <footer>
            <button data-focusable disabled={busy} onClick={() => edit(item.id)}>Editar</button>
            {!item.driveId && <button data-focusable aria-pressed={added} disabled={busy || (!added && ids.length >= 8)}
              onClick={() => change(added ? ids.filter(id => id !== item.id) : [...ids, item.id])}>
              {added ? "Em destaque" : "Destacar"}</button>}
          </footer>
        </article>;
      })}
    </div>
    {pages > 1 && <footer>
      <button data-focusable disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>{page + 1} / {pages}</span>
      <button data-focusable disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Próxima</button>
    </footer>}
    <section aria-label="Carrossel da página inicial">
      <h3>Destaques da página inicial · {ids.length}/8</h3>
      <p>{ids.length ? "O primeiro título abre o carrossel. Use as setas para mudar a ordem." :
        "Seleção automática de filmes. Use Destacar na biblioteca para escolher até oito vídeos."}</p>
      {ids.map((id, i) => {
        const item = items.find(entry => entry.id === id)!;
        return <div className="curation-row" key={id}>
          <b>{i + 1}</b><span>{item.seriesTitle && item.seriesTitle + " · "}{item.title}</span>
          <button data-focusable aria-label={"Subir " + item.title} disabled={busy || !i} onClick={() => move(i, -1)}><ArrowUp/></button>
          <button data-focusable aria-label={"Descer " + item.title} disabled={busy || i === ids.length - 1} onClick={() => move(i, 1)}><ArrowDown/></button>
          <button data-focusable aria-label={"Retirar " + item.title} disabled={busy} onClick={() => change(ids.filter(entry => entry !== id))}><X/></button>
        </div>;
      })}
      <footer>
        <button data-focusable disabled={busy || !dirty} onClick={apply}>Salvar destaques</button>
        <button data-focusable disabled={busy || !ids.length} onClick={() => change([])}>Usar automático</button>
        {dirty && <button data-focusable disabled={busy} onClick={() => setDraft(null)}>Desfazer alterações</button>}
      </footer>
      <small role="status">{message || (dirty && "Alterações ainda não salvas.")}</small>
    </section>
    <button data-focusable disabled={busy} onClick={() => edit("")}>Cadastrar novo vídeo</button>
  </div>;
}
