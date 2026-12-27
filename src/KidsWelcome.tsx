import { Gamepad2, Heart, Music, Play } from "lucide-react";
import type { Item } from "./catalog";
import "./kidsWelcome.css";

type Props = {
  resume?: Item;
  play: (item: Item) => void;
  favorites: () => void;
  games?: () => void;
  music?: () => void;
};

export default function KidsWelcome({resume, play, favorites, music, games}: Props) {
  return <header className="kids-sky">
    <svg viewBox="0 0 440 220" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="orbit-planet" x2="0.4" y2="1">
          <stop stopColor="#fff0a1"/><stop offset="1" stopColor="#ff9385"/>
        </linearGradient>
        <path id="orbit-star" d="M0 -11 Q1 -1 10 0 Q1 1 0 11 Q-1 1 -10 0 Q-1 -1 0 -11" fill="#fff6bd"/>
      </defs>
      <g fill="#e5dcff">
        <circle cx="86" cy="125" r="3"/><circle cx="174" cy="34" r="3"/><circle cx="371" cy="43" r="4"/>
        <circle cx="331" cy="174" r="3"/><circle cx="108" cy="65" r="2"/>
      </g>
      <use href="#orbit-star" x="62" y="46"/><use href="#orbit-star" x="399" y="143"/>
      <use href="#orbit-star" x="135" y="180"/><use href="#orbit-star" x="317" y="22"/>
      <g transform="translate(246 106) rotate(-16)">
        <ellipse rx="139" ry="32" cy="17" fill="none" stroke="#81dfef" strokeWidth="13"/>
        <circle r="78" fill="url(#orbit-planet)"/>
        <path d="M-51 -37 Q-20 -72 19 -61" stroke="#fff8c2" strokeWidth="8" fill="none" strokeLinecap="round"/>
        <g fill="#392151"><ellipse cx="-27" cy="-7" rx="6" ry="9"/><ellipse cx="27" cy="-7" rx="6" ry="9"/></g>
        <path d="M-11 5 Q0 19 11 5" stroke="#392151" strokeWidth="5" fill="none" strokeLinecap="round"/>
        <g fill="#ff8181"><ellipse cx="-42" cy="7" rx="11" ry="6"/><ellipse cx="42" cy="7" rx="11" ry="6"/></g>
        <path d="M-139 17 A139 32 0 0 0 139 17" stroke="#a4f7ef" strokeWidth="13" fill="none"/>
      </g>
    </svg>
    <h1>Velyon Kids</h1>
    <p>{resume ? "Você parou em " + resume.title : "O que vamos assistir hoje?"}</p>
    <div>
      {resume && <button data-focusable className="primary" onClick={() => play(resume)}><Play size={18}/>Continuar</button>}
      {games && <button data-focusable onClick={games}><Gamepad2 size={18}/>Jogos</button>}
      {music && <button data-focusable onClick={music}><Music size={18}/>Musicais</button>}
      <button data-focusable onClick={favorites}><Heart size={18}/>Meus favoritos</button>
    </div>
  </header>;
}
