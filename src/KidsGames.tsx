import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ChevronRight, Gamepad2, Volume2, VolumeX, Star, RotateCcw, Check, Play, Maximize, Minimize } from "lucide-react";
import { games, type Game, type Choice, type GameProgress, gameProgressKey, validateGameProgress, mergeGameProgress, makeRounds, speechWords, makeMemory, makePuzzle, puzzleSize, sequenceSize, roundsFor } from "./kidsGamesData";
import { profileKey, kidsAge } from "./profiles";
import { ageLabels } from "./kidsTopics";
import { setExperienceMode } from "./nativePlayer";
import { flushAccountState } from "./accountState";
import artwork from "./kids-games.webp";
import sprites from "./kids-sprites.webp";
import "./kidsGames.css";

export function readGamesProgress(id?:string):GameProgress{
  try{return validateGameProgress(JSON.parse(localStorage.getItem(profileKey(gameProgressKey,id))||"{}"))}catch{return {}}
}
const atlas=(i:number):CSSProperties=>({backgroundImage:`url("${artwork}")`,backgroundPosition:`${i%3*50}% ${Math.floor(i/3)*100/3}%`});
const pitch=[261.63,329.63,392,440];
type AudioControls = {say:(text:string)=>void; tone:(i:number,offset?:number)=>void; stop:()=>void; muted:boolean; voice:boolean};
function useGameAudio(age:number){
  const context=useRef<AudioContext|null>(null),oscillators=useRef<Set<OscillatorNode>>(new Set());
  const [muted,setMuted]=useState(false),[voice,setVoice]=useState(false),[bundled,setBundled]=useState(false);
  const manifest=useRef<Record<string,string>>({}),manifestLoading=useRef<Promise<void>|null>(null),packs=useRef<Record<string,Promise<Record<string,string>>>>({}),player=useRef<HTMLAudioElement|null>(null),request=useRef(0);
  const directory=new URL("assets/",document.baseURI);
  useEffect(()=>{let alive=true;manifestLoading.current=fetch(new URL("kids-voice-manifest.json",directory)).then(r=>{if(!r.ok)throw Error("Narração indisponível");return r.json()}).then(data=>{if(alive&&data&&Object.keys(data).length){manifest.current=data;setBundled(true)}}).catch(()=>{});return()=>{alive=false}},[]);
  const getVoice=()=>window.speechSynthesis?.getVoices().find(v=>v.localService&&/^pt[-_]BR$/i.test(v.lang))??window.speechSynthesis?.getVoices().find(v=>v.localService&&/^pt/i.test(v.lang));
  useEffect(()=>{const update=()=>setVoice(!!getVoice());update();window.speechSynthesis?.addEventListener("voiceschanged",update);return()=>window.speechSynthesis?.removeEventListener("voiceschanged",update)},[]);
  function stop(){request.current++;player.current?.pause();player.current=null;window.speechSynthesis?.cancel();for(const o of oscillators.current){try{o.stop()}catch{}}oscillators.current.clear()}
  useEffect(()=>()=>{stop();void context.current?.close().catch(()=>{})},[]);
  function say(text:string){
    if(muted)return;
    const token=++request.current;
    player.current?.pause();player.current=null;window.speechSynthesis?.cancel();
    void playPhrase();
    async function playPhrase(){
    await manifestLoading.current;
    if(token!==request.current)return;
    const part=manifest.current[text];
    if(part!==undefined){
      const loading=packs.current[part]??=(fetch(new URL("kids-voice-"+part+".json",directory)).then(r=>{if(!r.ok)throw Error("Áudio indisponível");return r.json()}));
      void loading.then(clips=>{
        if(token!==request.current||!clips[text])return;
        const audio=new Audio("data:audio/mpeg;base64,"+clips[text]);player.current=audio;
        return audio.play();
      }).catch(()=>{delete packs.current[part]});
      return;
    }
    if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
    const v=getVoice();if(!v)return;
    window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.voice=v;utterance.lang=v.lang;utterance.rate=.83;window.speechSynthesis.speak(utterance);
    }
  }
  function tone(i:number,offset=0){
    if(muted)return;
    try{
      const ctx=context.current??=new AudioContext();void ctx.resume().catch(()=>{});
      const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+offset;
      o.type="sine";o.frequency.value=pitch[i%pitch.length];g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.16,t+.04);g.gain.exponentialRampToValueAtTime(.001,t+.32);o.connect(g);g.connect(ctx.destination);oscillators.current.add(o);o.onended=()=>{oscillators.current.delete(o);o.disconnect();g.disconnect()};o.start(t);o.stop(t+.34);
    }catch{}
  }
  return {say,tone,stop,muted,voice:voice||(bundled&&age===0),toggle:()=>{stop();setMuted(v=>!v)}};
}
const spriteSymbols=["🍎","🍌","⚽","🏠","☀️","📚","🥛","👟","🐟","🌷","🍐","🌙","🍇","🐘","⛪","🥚","🐶","🐱","🐮","🦆","🦁","🐸","🐝","🐔","🐍","🦉","🦋","🦊","🐼","🐰","🐙","😊","😢","😠","😲","😌"];
function Sprite({symbol}:{symbol:string}){
  const i=spriteSymbols.indexOf(symbol);
  if(i===-1)return <span className="kg-emoji" aria-hidden="true">{symbol}</span>;
  return <span className="kg-sprite" aria-hidden="true" style={{backgroundImage:`url("${sprites}")`,backgroundPosition:`${i%6*20}% ${Math.floor(i/6)*20}%`}}><span className="kg-sr-only">{symbol}</span></span>;
}
function Picture({choice}:{choice:Choice}){
  return choice.shape?<span aria-hidden="true" className={"kg-shape "+choice.shape} style={{background:choice.color}}/>:choice.art?<Sprite symbol={choice.art}/>:null;
}
function QuestionArt({art}:{art:string}){
  const objects=art.split(" ");
  return <div className="kg-question-art" aria-label={art}>{objects.map((symbol,i)=><Sprite key={i} symbol={symbol}/>)}</div>;
}
type PlayProps={game:Game;age:number;audio:AudioControls;finish:(stars:number)=>void};
function Meter({value,total}:{value:number;total:number}){return <div className="kg-meter"><span>{value} / {total}</span><progress aria-label="Progresso do jogo" value={value} max={total}/></div>}
function Quiz({game,age,audio,finish}:PlayProps){
  const [rounds]=useState(()=>makeRounds(game,age)),[index,setIndex]=useState(0),[chosen,setChosen]=useState(""),[mistakes,setMistakes]=useState(0),[solved,setSolved]=useState(false);
  const r=rounds[index];
  useEffect(()=>{audio.say(r.prompt)},[r]);
  function answer(label:string){
    if(solved)return;setChosen(label);
    if(label===r.answer){setSolved(true);audio.tone(2);audio.say("Muito bem!")}
    else{setMistakes(n=>n+1);audio.tone(0);audio.say("Vamos tentar outra vez!")}
  }
  function next(){if(index===rounds.length-1)finish(mistakes===0?3:mistakes<=2?2:1);else{setIndex(index+1);setChosen("");setSolved(false)}}
  return <><Meter value={index+Number(solved)} total={rounds.length}/><div className="kg-prompt"><button data-focusable className="kg-listen" onClick={()=>audio.say(r.prompt)} aria-label="Ouvir pergunta"><Volume2/></button><h2>{r.prompt}</h2>{r.art&&<QuestionArt art={r.art}/>}</div>
    <div className="kg-choices" data-count={r.choices.length} role="group" aria-label="Respostas">{r.choices.map((c,i)=><button data-focusable type="button" key={c.label} data-answer={c.label} style={{"--kg-choice-i":i} as CSSProperties} className={"kg-choice "+(chosen===c.label?(solved?"correct":"retry"):"")} disabled={solved} onClick={()=>answer(c.label)}><Picture choice={c}/><span className="kg-choice-label">{c.label}</span></button>)}</div>
    <div className="kg-feedback" aria-live="polite">{solved?<><span>✨ Muito bem!</span><button data-focusable className="kg-primary" onClick={next}>{index===rounds.length-1?"Concluir":"Próximo"} <ChevronRight/></button></>:chosen?"Quase! Vamos tentar de novo.":"Escolha uma resposta."}</div></>;
}
function Repeat({age,audio,finish}:PlayProps){
  const [items]=useState(()=>speechWords(age)),[index,setIndex]=useState(0);
  const c=items[index];
  useEffect(()=>{audio.say(c.label)},[c]);
  return <><Meter value={index} total={items.length}/><div className="kg-repeat"><Picture choice={c}/><h2>{c.label}</h2><p>Escute e repita em voz alta, no seu ritmo.</p><button data-focusable className="kg-primary" onClick={()=>audio.say(c.label)}><Volume2/> Ouvir</button><button data-focusable className="kg-secondary" onClick={()=>{if(index===items.length-1)finish(3);else setIndex(index+1)}}>Já repeti <ChevronRight/></button></div><p className="kg-note">Não utilizamos o microfone nem gravamos a sua voz.</p></>;
}
function Memory({age,audio,finish}:PlayProps){
  const [cards]=useState(()=>makeMemory(age)),[open,setOpen]=useState<number[]>([]),[matched,setMatched]=useState<number[]>([]);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>{audio.say("Encontre os pares!")},[]);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function flip(id:number){
    if(open.length===2||open.includes(id)||matched.includes(id))return;
    audio.tone(1);if(!open.length){setOpen([id]);return}
    const previous=open[0];setOpen([previous,id]);
    if(cards.find(c=>c.id===previous)?.art===cards.find(c=>c.id===id)?.art){
      const next=[...matched,previous,id];setMatched(next);setOpen([]);audio.tone(2,.12);audio.say("Encontrou um par!");
    }else timer.current=setTimeout(()=>setOpen([]),900);
  }
  return <><Meter value={matched.length/2} total={cards.length/2}/><h2>Encontre os pares!</h2><div className="kg-memory">{cards.map((c,i)=>{const shown=open.includes(c.id)||matched.includes(c.id);return <button data-focusable key={c.id} aria-label={shown?"Carta "+c.art:"Virar carta "+(i+1)} className={shown?"flipped":""} disabled={matched.includes(c.id)||open.length===2||open.includes(c.id)} onClick={()=>flip(c.id)}>{shown?<Sprite symbol={c.art}/>:"✦"}</button>})}</div>{matched.length===cards.length&&<button data-focusable className="kg-primary" onClick={()=>finish(3)}>Concluir <Check/></button>}<p className="kg-note">Vire duas cartas e descubra as figuras iguais.</p></>;
}
function Puzzle({age,audio,finish}:PlayProps){
  const n=puzzleSize(age),[tiles,setTiles]=useState(()=>makePuzzle(age)),[selected,setSelected]=useState(-1);
  const solved=tiles.every((v,i)=>v===i);
  useEffect(()=>{audio.say("Monte o foguete!")},[]);
  function swap(i:number){if(solved)return;if(selected<0){setSelected(i);audio.tone(0);return}const next=[...tiles];[next[i],next[selected]]=[next[selected],next[i]];setTiles(next);setSelected(-1);audio.tone(2);if(next.every((v,i)=>v===i))audio.say("Você montou o foguete!")}
  return <><h2>Monte o foguete!</h2><div className="kg-puzzle-layout"><div><span>Modelo</span><div className="kg-art kg-model" style={atlas(9)}/></div><div className="kg-puzzle" style={{gridTemplateColumns:`repeat(${n},1fr)`}}>{tiles.map((v,i)=><button data-focusable key={i} disabled={solved} aria-label={`Peça ${v+1}, posição ${i+1}`} aria-pressed={selected===i} className={selected===i?"selected":""} style={{backgroundImage:`url("${artwork}")`,backgroundSize:`${3*n*100}% ${4*n*100}%`,backgroundPosition:`${(v%n)/(3*n-1)*100}% ${(3*n+Math.floor(v/n))/(4*n-1)*100}%`}} onClick={()=>swap(i)}/>)}</div></div><p className="kg-note">Toque em duas peças para trocar suas posições.</p>{solved&&<button data-focusable className="kg-primary" onClick={()=>finish(3)}>Concluir <Check/></button>}</>;
}
function Music({age,audio,finish}:PlayProps){
  const total=roundsFor(age),[step,setStep]=useState(0),[pattern,setPattern]=useState(()=>Array.from({length:sequenceSize(age)},()=>Math.floor(Math.random()*4))),[entered,setEntered]=useState<number[]>([]),[playing,setPlaying]=useState(false),[active,setActive]=useState(-1),[notice,setNotice]=useState("Ouça e observe a sequência."),[heard,setHeard]=useState(false);
  const timers=useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(()=>{audio.say("Toque as notas na mesma ordem!")},[]);
  useEffect(()=>()=>timers.current.forEach(clearTimeout),[]);
  function perform(){if(playing)return;setEntered([]);setPlaying(true);setHeard(false);setNotice("Observe as notas!");audio.stop();pattern.forEach((note,i)=>{audio.tone(note,i*.52);timers.current.push(setTimeout(()=>setActive(note),i*520),setTimeout(()=>setActive(-1),i*520+350))});timers.current.push(setTimeout(()=>{setPlaying(false);setHeard(true);setNotice("Agora é sua vez!")},pattern.length*520))}
  const solved=entered.length===pattern.length;
  function press(i:number){if(playing||solved||!heard)return;audio.tone(i);if(i===pattern[entered.length]){setEntered([...entered,i]);setNotice(entered.length+1===pattern.length?"Você conseguiu!":"Continue!")}else{setEntered([]);setNotice("Vamos ouvir novamente?");setHeard(false)}}
  return <><Meter value={step+Number(solved)} total={total}/><h2>Toque as notas na mesma ordem!</h2><button data-focusable className="kg-primary" disabled={playing||solved} onClick={perform}><Play/> Ouvir sequência</button><div className="kg-music">{["Dó","Mi","Sol","Lá"].map((label,i)=><button data-focusable key={label} data-active={active===i} disabled={playing||!heard||solved} onClick={()=>press(i)} style={{background:["#ff9cba","#ffdc83","#83e7c3","#a9b7ff"][i]}}>♪<span>{label}</span></button>)}</div><div className="kg-notes">{pattern.map((_,i)=><span key={i} className={i<entered.length?"complete":""}>♪</span>)}</div><p aria-live="polite">{notice}</p>{solved&&<button data-focusable className="kg-primary" onClick={()=>{if(step+1===total)finish(3);else{setStep(step+1);setPattern(Array.from({length:sequenceSize(age)},()=>Math.floor(Math.random()*4)));setEntered([]);setHeard(false);setNotice("Ouça a nova sequência.")}}}> {step+1===total?"Concluir":"Próxima sequência"} <ChevronRight/></button>}</>;
}
export default function KidsGames({profileId}:{profileId:string}){
  const [age,setAge]=useState(()=>kidsAge(profileId)),[progress,setProgress]=useState(()=>readGamesProgress(profileId)),[game,setGame]=useState<Game|null>(null),[result,setResult]=useState(0),[session,setSession]=useState(0);
  const sound=useGameAudio(age);
  const [immersive,setImmersive]=useState(false);
  const screen=useRef<HTMLElement>(null);
  const exitBrowserFullscreen=()=>{if(document.fullscreenElement===screen.current)void document.exitFullscreen().catch(()=>{})};
  function leaveGame(){sound.stop();setGame(null);setResult(0);setImmersive(false);exitBrowserFullscreen()}
  useEffect(()=>{
    if(!immersive||!game)return;
    void setExperienceMode("games");
    return()=>{void setExperienceMode("none")};
  },[immersive,!!game]);
  useEffect(()=>{
    const back=()=>leaveGame();
    window.addEventListener("velyon-games-back",back);
    return()=>window.removeEventListener("velyon-games-back",back);
  });
  useEffect(()=>{
    if(!immersive)return;
    const el=screen.current;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return()=>{document.body.style.overflow=previous;if(document.fullscreenElement===el)void document.exitFullscreen().catch(()=>{})}
  },[immersive]);
  function toggleImmersive(){if(immersive){setImmersive(false);exitBrowserFullscreen()}else setImmersive(true)}
  useEffect(()=>{const refresh=()=>{setProgress(readGamesProgress(profileId));setAge(kidsAge(profileId))};window.addEventListener("velyon-account-state",refresh);return()=>window.removeEventListener("velyon-account-state",refresh)},[profileId]);
  useEffect(()=>{setGame(null);setResult(0);setImmersive(false);sound.stop()},[age,profileId]);
  const current=games.find(g=>g[0]===game);
  function start(id:Game){sound.stop();setImmersive(true);setGame(id);setResult(0);setSession(n=>n+1);sound.tone(1);window.scrollTo(0,0)}
  function done(stars:number){
    if(!game)return;const key=age+":"+game,updated=mergeGameProgress(readGamesProgress(profileId),{[key]:stars});setProgress(updated);setResult(stars);
    try{localStorage.setItem(profileKey(gameProgressKey,profileId),JSON.stringify(updated));void flushAccountState().catch(()=>{})}catch{}
    sound.say("Parabéns! Você terminou a atividade.");sound.tone(0);sound.tone(1,.15);sound.tone(2,.3);
  }
  return <section ref={screen} className={"kg-page listing"+(immersive&&game?" kg-immersive":"")} aria-label="Jogos educativos">
    <header className="kg-header"><div>{game?<button data-focusable className="kg-secondary" onClick={leaveGame}><ArrowLeft/> Todos os jogos</button>:<h1><Gamepad2/> Jogos</h1>}<span className="kg-age">{ageLabels[age]} anos</span></div><div className="kg-header-actions">{game&&<button data-focusable className="kg-sound" aria-label={immersive?"Sair da tela cheia":"Tela cheia"} onClick={toggleImmersive}>{immersive?<Minimize/>:<Maximize/>}</button>}<button data-focusable className="kg-sound" aria-label={sound.muted?"Ativar som":"Desativar som"} onClick={sound.toggle}>{sound.muted?<VolumeX/>:<Volume2/>}</button></div></header>
    {!sound.voice&&!sound.muted&&<p className="kg-note kg-voice">{age===0?"Narração indisponível neste momento. Os efeitos sonoros continuam disponíveis.":"A narração própria está disponível para 3–4 anos. Os efeitos sonoros continuam disponíveis nas demais faixas."}</p>}
    {!current?<><div className="kg-hero"><div><h2>Aprender é uma aventura!</h2><p>Brinque, descubra e ganhe estrelas no seu ritmo.</p><div className="kg-stars"><Star fill="currentColor"/> {Object.entries(progress).filter(([key])=>key.startsWith(age+":")).reduce((n,[,v])=>n+v,0)} estrelas conquistadas</div></div><div className="kg-art" style={atlas(10)}/></div>
      <div className="kg-grid">{games.map(([id,title,desc,color],i)=><button data-focusable key={id} className="kg-card" style={{"--kg-accent":color} as CSSProperties} onClick={()=>start(id)}><span className="kg-art" style={atlas(i)} aria-hidden="true"/><span className="kg-card-body"><strong>{title}</strong><small>{desc}</small><span className="kg-card-footer"><span aria-label={`${progress[age+":"+id]??0} de 3 estrelas`}>{[1,2,3].map(n=><Star key={n} size={15} fill={(progress[age+":"+id]??0)>=n?"currentColor":"none"}/>)}</span><span>Jogar <ChevronRight size={16}/></span></span></span></button>)}</div></>:<div className="kg-play" data-game={game} data-age={age} style={{"--kg-accent":current[3]} as CSSProperties}><div className="kg-world-banner"><div className="kg-art" style={atlas(games.indexOf(current))}/><h1>{current[1]}</h1><span className="kg-world-star" aria-hidden="true">✦</span></div>{result?<div className="kg-result"><div className="kg-result-stars">{[1,2,3].map(n=><Star key={n} fill={n<=result?"currentColor":"none"}/>)}</div><h2>Parabéns!</h2><p>Você terminou a atividade!</p><button data-focusable className="kg-primary" onClick={()=>start(game!)}><RotateCcw/> Jogar de novo</button><button data-focusable className="kg-secondary" onClick={leaveGame}>Escolher outro jogo</button></div>:game==="memory"?<Memory key={session} game={game} age={age} audio={sound} finish={done}/>:game==="puzzle"?<Puzzle key={session} game={game} age={age} audio={sound} finish={done}/>:game==="music"?<Music key={session} game={game} age={age} audio={sound} finish={done}/>:game==="speech"?<Repeat key={session} game={game} age={age} audio={sound} finish={done}/>:<Quiz key={session} game={game!} age={age} audio={sound} finish={done}/>}</div>}
  </section>
}
