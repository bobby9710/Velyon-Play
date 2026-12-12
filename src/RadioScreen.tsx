import { useEffect, useRef, useState } from "react";
import { Pause, Play, Radio, Volume2, VolumeX } from "lucide-react";
import { stations } from "./radioCatalog";

type Station = typeof stations[number];

export default function RadioScreen() {
  const player = useRef<HTMLAudioElement>(null);
  const [selected, setSelected] = useState<Station>(stations[0]);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [status, setStatus] = useState("Escolha uma estação para ouvir.");

  useEffect(() => {
    if (player.current) player.current.volume = volume;
  }, [volume]);

  async function toggle() {
    const audio = player.current;
    if (!audio || !selected) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    setStatus("Conectando à transmissão…");
    try {
      await audio.play();
    } catch {
      setStatus("Não foi possível iniciar. Verifique a conexão e tente novamente.");
    }
  }

  return <section className="listing radio-page">
    <header className="radio-heading">
      <div><span className="eyebrow">ÁUDIO AO VIVO</span><h1>Rádio</h1>
        <p>Estações reproduzidas diretamente no player do Velyon.</p></div>
      <Radio aria-hidden="true" size={34}/>
    </header>
    <div className="radio-layout">
      <div className="radio-stations" aria-label="Estações disponíveis">
        {stations.map((station) => <button key={station.id} data-focusable
          className={selected?.id === station.id ? "radio-station selected" : "radio-station"}
          aria-pressed={selected?.id === station.id}
          onClick={() => { if (selected?.id !== station.id) { player.current?.pause(); setSelected(station); setPlaying(false); setStatus("Estação selecionada. Pressione ouvir para iniciar."); } }}>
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
            <button data-focusable className="primary" onClick={() => void toggle()} aria-label={playing ? "Pausar rádio" : "Ouvir rádio"}>
              {playing ? <Pause size={20}/> : <Play size={20}/>} {playing ? "Pausar" : "Ouvir"}
            </button>
            <button data-focusable className="secondary radio-volume-button" aria-label={muted ? "Ativar som" : "Silenciar"}
              onClick={() => { const audio = player.current; if (audio) { audio.muted = !audio.muted; setMuted(audio.muted); } }}>
              {muted ? <VolumeX size={20}/> : <Volume2 size={20}/>}
            </button>
            <input data-focusable aria-label="Volume" type="range" min="0" max="1" step="0.05" value={volume}
              onChange={event => setVolume(Number(event.target.value))}/>
          </div>
          <p className="radio-status" role="status">{status}</p>
        </div>
        <audio ref={player} src={selected.stream} preload="none" onPlaying={() => { setPlaying(true); setStatus("Reproduzindo ao vivo."); }}
          onPause={() => setPlaying(false)} onWaiting={() => setStatus("Carregando a transmissão…")}
          onError={() => { setPlaying(false); setStatus("Transmissão indisponível no momento. Tente novamente mais tarde."); }}/>
      </section>}
    </div>
  </section>;
}