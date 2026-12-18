import { games, gameProgressKey, validateGameProgress } from "./kidsGamesData";
import { Check, Compass, Globe2, Palette, ShieldCheck, Sparkles } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { ages } from "./kidsTopics";
import { flushAccountState } from "./accountState";
import { profileKey, kidsAge, saveKidsAge, createProfile, profiles, kidsYoutubeAllowed, setKidsPin, setKidsYoutubeAllowed, switchProfile } from "./profiles";

const bands=[
  {icon:Sparkles,detail:"Primeiras descobertas",color:"#c9a7ff"},
  {icon:Palette,detail:"Aprender brincando",color:"#70d7b6"},
  {icon:Compass,detail:"Ciência e aventuras",color:"#8dc9ff"},
  {icon:Globe2,detail:"Conhecimento e criatividade",color:"#ffc28e"},
];

export default function KidsSettings({ onKidsCreated }: { onKidsCreated: () => void }) {
  const [error,setError]=useState("");
  const [pin,setPin]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [kids,setKids]=useState(()=>profiles().find(p=>p.kids));
  const [age,setAge]=useState(()=>kids?kidsAge(kids.id):0);
  const [youtube,setYoutube]=useState(kidsYoutubeAllowed);
  useEffect(()=>{
    const refresh=()=>{const p=profiles().find(p=>p.kids);setKids(p);setAge(p?kidsAge(p.id):0);setYoutube(kidsYoutubeAllowed());};
    window.addEventListener("velyon-account-state",refresh);
    return()=>window.removeEventListener("velyon-account-state",refresh);
  },[]);
  async function save(action:()=>Promise<void>,message:string){
    if(busy)return;
    setBusy(true);setError("");setNotice("");
    try{await action();setNotice(message)}
    catch(cause){setError((cause as Error).message);}
    finally{const current=profiles().find(p=>p.kids);if(!kids&&current)onKidsCreated();setKids(current);setBusy(false)}
  }
  let progress:Record<string,number>={};
  try{if(kids)progress=validateGameProgress(JSON.parse(localStorage.getItem(profileKey(gameProgressKey,kids.id))||"{}"))}catch{}
  return <div className="kids-settings-stack">
    <div className="settings-card kids-preferences">
      <h3><ShieldCheck size={20}/> Controle dos responsáveis</h3>
      <p>O PIN protege a saída do perfil infantil. Para contas Velyon, as preferências acompanham a conta.</p>
      <form onSubmit={event=>{event.preventDefault();void save(async()=>{
        await setKidsPin(pin);
        if(!kids){
          const names=new Set(profiles().map(p=>p.name.toLocaleLowerCase()));
          const available=["Kids","Velyon Kids",...Array.from({length:8},(_,i)=>"Kids "+(i+2))];
          setKidsYoutubeAllowed(false);setYoutube(false);
          await createProfile(available.find(name=>!names.has(name.toLocaleLowerCase()))!,true);
        }else await flushAccountState();
        setPin("");
      },kids?"PIN atualizado.":"Perfil Kids criado.");}}>
        <label>{kids?"Novo PIN Kids":"PIN para sair do Kids"}<input data-focusable type="password" inputMode="numeric" autoComplete="off" value={pin} minLength={4} maxLength={6} required placeholder="4 a 6 números" onChange={e=>setPin(e.target.value)}/></label>
        <button data-focusable className="primary" disabled={busy}>{kids?"Atualizar PIN":"Criar perfil Kids"}</button>
      </form>
    </div>
    {kids&&<>
      <div className="settings-card kids-age-card">
        <h3 id="kids-age-label">Faixa etária do Kids</h3>
        <p>Escolha a idade de {kids.name} para personalizar os vídeos e a dificuldade dos jogos.</p>
        <div className="kids-age-grid" role="group" aria-labelledby="kids-age-label">
          {bands.map(({icon:Icon,detail,color},i)=><button type="button" key={i} data-focusable aria-pressed={age===i} disabled={busy} style={{"--age-color":color} as React.CSSProperties}
            onClick={()=>{setAge(i);void save(()=>saveKidsAge(kids.id,i),"Faixa etária salva.");}}>
            <span className="kids-age-top"><Icon size={25}/>{age===i&&<Check size={19}/>}</span>
            <strong>{ages[i].split(" · ")[0]}</strong><b>{ages[i].split(" · ")[1]}</b><small>{detail}</small>
          </button>)}
        </div>
        <p>A seleção é uma sugestão editorial, não uma garantia de adequação individual. Revise os vídeos no Admin.</p>
      </div>
      <div className="settings-card kids-preferences"><h3>Progresso dos jogos · {ages[age].split(" · ")[1]}</h3><p>Melhor resultado por atividade nesta faixa etária (até 3 estrelas).</p><div className="kids-game-summary">{games.map(([id,title])=><Fragment key={id}><strong>{title}</strong><span>{progress[age+":"+id]??0}/3 ⭐</span></Fragment>)}</div></div>
      <div className="settings-card kids-preferences">
        <h3>Conteúdo permitido</h3>
        <label className="settings-row autoplay-setting"><span>Vídeos aprovados do YouTube<small>Inclui o feed Shorts Kids de canais infantis selecionados.</small></span>
          <input aria-label="Permitir vídeos aprovados do YouTube no Kids" className="settings-switch" data-focusable type="checkbox" checked={youtube} disabled={busy} onChange={e=>{
            const allowed=e.target.checked;
            setYoutube(allowed);void save(async()=>{setKidsYoutubeAllowed(allowed);await flushAccountState()},"Preferência salva.");
          }}/></label>
        <p>O player externo ainda pode sugerir outros vídeos do mesmo canal. Acompanhe a criança durante o uso.</p>
        <button className="secondary" data-focusable disabled={busy} onClick={()=>void switchProfile(kids.id)}>Entrar no Kids</button>
      </div>
    </>}
    {notice&&<p role="status" className="kids-save-status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
