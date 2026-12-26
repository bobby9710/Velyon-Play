import { recordPlayback, sourceHostname } from "./playbackMetrics";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pause, Play, Radio, SkipBack, SkipForward, X, Volume2, VolumeX } from "lucide-react";
import { stations } from "./radioCatalog";

type Station = typeof stations[number];

const categories = ["Todas", "Rio Grande do Sul", ...new Set(stations.map(s => s.group))];

export default function RadioScreen({ expanded, onExpand, onStart, onDismiss }: {
  expanded: boolean;
  onExpand: () => void;
  onStart: () => void;
  onDismiss: () => void;
}) {
  const player = useRef<HTMLAudioElement>(null);
  const [selected, setSelected] = useState<Station>(stations[0]);
  const [category, setCategory] = useState("Todas");
  const visibleStations = stations.filter(s => category === "Todas" ||
    (category === "Rio Grande do Sul" ? s.city.endsWith("RS") : s.group === category));
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [status, setStatus] = useState("Escolha uma estação para ouvir.");
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const attempt = useRef(0);
  const observedAttempt = useRef(0);
  const requestedAt = useRef(0);

  useEffect(() => {
    if (player.current) player.current.volume = volume;
  }, [volume]);

  useLayoutEffect(() => {
    const audio = player.current;
    return () => {
      attempt.current++;
      if (!audio?.hasAttribute("src")) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  function pause() {
    attempt.current++;
    const audio = player.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setPlaying(false);
    setStatus("Pausado");
  }

  useEffect(() => {
    if (!sleepMinutes) return;
    const timer = window.setTimeout(() => {
      pause();
      setSleepMinutes(0);
      setStatus("Temporizador encerrado");
    }, sleepMinutes * 60_000);
    return () => window.clearTimeout(timer);
  }, [sleepMinutes]);

  async function listen(station: Station) {
    const audio = player.current;
    if (!audio) return;
    const request = ++attempt.current;
    requestedAt.current = performance.now();
    onStart();
    setSelected(station);
    setStarted(true);
    setPlaying(false);
    setStatus("Conectando…");
    audio.src = station.stream;
    try {
      await audio.play();
    } catch {
      if (request === attempt.current) setStatus("Sinal indisponível");
    }
  }

  function toggle() {
    if (player.current && !player.current.paused) pause();
    else void listen(selected);
  }

  function skip(offset: number) {
    const index = visibleStations.findIndex(s => s.id === selected.id);
    const count = visibleStations.length;
    const next = index < 0 ? (offset > 0 ? 0 : count - 1) : (index + offset + count) % count;
    void listen(visibleStations[next]);
  }

  const controls = <>
    <button data-focusable aria-label="Estação anterior" onClick={() => skip(-1)}><SkipBack size={18}/></button>
    <button data-focusable className="primary" onClick={toggle} aria-label={playing ? "Pausar rádio" : "Ouvir rádio"}>
      {playing ? <Pause size={20}/> : <Play size={20}/>}
    </button>
    <button data-focusable aria-label="Próxima estação" onClick={() => skip(1)}><SkipForward size={18}/></button>
  </>;

  return <>
    <audio ref={player} preload="none" muted={muted}
      onPlaying={e => {
        if (e.currentTarget.paused || !e.currentTarget.hasAttribute("src")) return;
        if (observedAttempt.current !== attempt.current) {
          observedAttempt.current = attempt.current;
          recordPlayback({kind:"início", source:"Rádio · " + sourceHostname(e.currentTarget.currentSrc || e.currentTarget.src),
            milliseconds:Math.min(120000,Math.round(performance.now() - requestedAt.current))});
        }
        setPlaying(true);
        setStatus("Ao vivo");
      }}
      onPause={e => { if (e.currentTarget.paused) setPlaying(false); }}
      onWaiting={e => { if (!e.currentTarget.paused) setStatus("Conectando…"); }}
      onEnded={() => { setPlaying(false); setStatus("Transmissão encerrada"); }}
      onError={e => { if (e.currentTarget.error && e.currentTarget.hasAttribute("src")) {
        recordPlayback({kind:"falha", source:"Rádio · " + sourceHostname(e.currentTarget.currentSrc || e.currentTarget.src)});
        setPlaying(false); setStatus("Sinal indisponível");
      } }}/>
    {expanded ? <section className="listing radio-page">
    <header className="radio-heading">
      <div><span className="eyebrow">ÁUDIO AO VIVO</span><h1>Rádio</h1>
        <p>{stations.length} estações ao vivo no Velyon.</p></div>
      <Radio aria-hidden="true" size={34}/>
    </header>
    <div className="channel-filters radio-filters" role="group" aria-label="Filtrar estações">
      {categories.map(name => <button key={name} data-focusable aria-pressed={category === name}
        onClick={() => setCategory(name)}>{name}</button>)}
    </div>
    <div className="radio-layout">
      <div className="radio-stations" aria-label="Estações disponíveis">
        {visibleStations.map((station) => <button key={station.id} data-focusable
          className={selected?.id === station.id ? "radio-station selected" : "radio-station"}
          aria-pressed={selected?.id === station.id}
          onClick={() => { if (selected.id !== station.id || !playing) void listen(station); }}>
          <span className="radio-station-icon"><Radio size={25}/></span>
          <span><strong>{station.title}</strong><small>{station.frequency} · {station.city}</small></span>
          <span className="radio-station-genre">{station.genre}</span>
        </button>)}
      </div>
      {selected && <section className="radio-now-playing" aria-label="Player de rádio">
        <div className="radio-art"><Radio size={58}/><span>VELYON RADIO</span></div>
        <div className="radio-details"><span className="eyebrow">ESTAÇÃO · {selected.city}</span>
          <h2>{selected.title}</h2><p>{selected.frequency} · {selected.genre}</p>
          <div className="radio-controls">
            {controls}
            <button data-focusable className="secondary radio-volume-button" aria-label={muted ? "Ativar som" : "Silenciar"}
              onClick={() => { const audio = player.current; if (audio) { audio.muted = !audio.muted; setMuted(audio.muted); } }}>
              {muted ? <VolumeX size={20}/> : <Volume2 size={20}/>}
            </button>
            <input data-focusable aria-label="Volume" type="range" min="0" max="1" step="0.05" value={volume}
              onChange={event => setVolume(Number(event.target.value))}/>
          </div>
          <label className="radio-sleep">Desligar em
            <select data-focusable value={sleepMinutes} onChange={e => setSleepMinutes(Number(e.target.value))}>
              <option value={0}>Desativado</option>
              {[15, 30, 45, 60, 90].map(n => <option key={n} value={n}>{n} min</option>)}
            </select>
          </label>
          <p className="radio-status" role="status">{status}</p>
        </div>
      </section>}
    </div>
  </section> : started && <aside className="radio-mini" aria-label="Miniplayer de rádio">
    <button data-focusable className="radio-return" onClick={onExpand} aria-label={"Abrir rádio " + selected.title}>
      <Radio size={23}/><span><strong>{selected.title}</strong><small role="status">{muted ? "Sem som · " : ""}{status}</small></span>
    </button>
    {controls}
    <button data-focusable aria-label="Fechar rádio" onClick={() => {
      pause();
      onDismiss();
      document.querySelector<HTMLElement>(".nav-item.active, .mobile-bottom .active")?.focus();
    }}><X size={19}/></button>
  </aside>}
  </>;
}
