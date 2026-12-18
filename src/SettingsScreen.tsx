import {version} from "../package.json";
import AndroidUpdateSettings from "./AndroidUpdateSettings";
import { Database, Play, ShieldCheck, Stethoscope, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import PlaybackDiagnostics from "./PlaybackDiagnostics";
import ProfileSettings from "./ProfileSettings";
import KidsSettings from "./KidsSettings";
import { spotlightIntervals, type SpotlightSettings } from "./spotlightSettings";

const sections = [
  { id: "playback", title: "Reprodução e início", icon: Play },
  { id: "account", title: "Conta e dados", icon: UserRound },
  { id: "kids", title: "Velyon Kids", icon: ShieldCheck },
  { id: "catalog", title: "Catálogo e acervo", icon: Database },
  { id: "diagnostics", title: "Diagnóstico", icon: Stethoscope },
] as const;

export type SettingsSection = (typeof sections)[number]["id"];

type Props = {
  section: SettingsSection;
  onSection: (section: SettingsSection) => void;
  autoAdvance: boolean;
  onAutoAdvance: () => void;
  spotlight: SpotlightSettings;
  onSpotlight: (settings: SpotlightSettings) => void;
  onKidsCreated: () => void;
  catalog: ReactNode;
};

export default function SettingsScreen({
  section, onSection, autoAdvance, onAutoAdvance, spotlight, onSpotlight, onKidsCreated, catalog,
}: Props) {
  return <div className="settings-layout">
    <nav className="settings-nav" aria-label="Categorias das configurações">
      {sections.map(({ id, title, icon: Icon }) =>
        <button key={id} data-focusable type="button" aria-controls={"settings-" + id} aria-pressed={section === id}
          onClick={() => onSection(id)}><Icon size={19} aria-hidden="true"/><span>{title}</span></button>
      )}
    </nav>
    <div className="settings-panels">
      {sections.map(({ id, title }) =>
        <section key={id} id={"settings-" + id} className="settings-panel" hidden={section !== id}
          aria-labelledby={"settings-title-" + id}>
          <h2 id={"settings-title-" + id}>{title}</h2>
          {id === "playback" && <>
            <div className="settings-card">
              <h3>Player</h3>
              <label className="settings-row">
                <span>Reproduzir o próximo episódio automaticamente</span>
                <input className="settings-switch" data-focusable type="checkbox" checked={autoAdvance} onChange={onAutoAdvance}/>
              </label>
            </div>
            <div className="settings-card">
              <h3>Carrossel de destaques</h3>
              <label className="settings-row">
                <span>Rotação dos destaques<small>O modo automático segue a preferência de movimento do aparelho.</small></span>
                <select data-focusable aria-label="Rotação dos destaques" value={spotlight.mode} onChange={event => {
                  const mode = event.target.value;
                  if (mode === "system" || mode === "on" || mode === "off") onSpotlight({ ...spotlight, mode });
                }}>
                  <option value="system">Automática</option>
                  <option value="on">Sempre ativada</option>
                  <option value="off">Desativada</option>
                </select>
              </label>
              <label className="settings-row">
                <span>Tempo por destaque</span>
                <select data-focusable value={spotlight.seconds} disabled={spotlight.mode === "off"} onChange={event => {
                  const seconds = spotlightIntervals.find(interval => interval === Number(event.target.value));
                  if (seconds) onSpotlight({ ...spotlight, seconds });
                }}>
                  {spotlightIntervals.map(seconds => <option key={seconds} value={seconds}>{seconds} segundos</option>)}
                </select>
              </label>
            </div>
          </>}
          {id === "account" && <ProfileSettings/>}
          {id === "kids" && <KidsSettings onKidsCreated={onKidsCreated}/>}
          {id === "catalog" && catalog}
          {id === "diagnostics" && <>
            <AndroidUpdateSettings/>
            <PlaybackDiagnostics/>
            <div className="settings-card"><h3>Sobre o Velyon</h3><p>Versão {version} · Preferências salvas neste dispositivo</p><p><a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">The Movie Database (TMDB)</a></p><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p></div>
          </>}
        </section>
      )}
    </div>
  </div>;
}
