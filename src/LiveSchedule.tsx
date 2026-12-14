import type { Programme } from "./epg";

function clock(time: number) {
  const d = new Date(time);
  return [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
}

export default function LiveSchedule({ current, next, now }: {
  current?: Programme; next?: Programme; now: number;
}) {
  return <span className="live-schedule">
    <span>
      <small>Agora {current && "· " + clock(current.start) + " – " + clock(current.stop)}</small>
      <strong>{current?.title || "Sem programação informada"}</strong>
      {current && <progress aria-label="Progresso do programa" value={now - current.start} max={current.stop - current.start}/>}
    </span>
    <span>
      <small>A seguir {next && "· " + clock(next.start)}</small>
      <strong>{next?.title || "Horário não informado"}</strong>
    </span>
  </span>;
}
