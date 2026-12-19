import {useState} from "react";
import {SlidersHorizontal} from "lucide-react";
export default function DiscoveryInterests({interests,genres,onChange}:{interests:string[];genres:[string,string][];onChange:(next:string[])=>void}){
  const [open,setOpen]=useState(false);
  if(!genres.length)return null;
  return <section className={"discovery-interests"+(open?" expanded":"")} aria-label="Meus interesses">
    <button data-focusable className="discovery-interests-toggle" aria-label="Meus interesses" title="Meus interesses" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><SlidersHorizontal size={16} aria-hidden="true"/><span>Meus interesses</span></button>
    {open&&<div className="settings-card discovery-interests-panel"><h3>Gêneros preferidos</h3><p>Escolha até 12 gêneros deste perfil para personalizar as recomendações.</p>
      <div className="anime-filters">{genres.map(([key,label])=><button key={key} data-focusable aria-pressed={interests.includes(key)}
        disabled={!interests.includes(key)&&interests.length>=12}
        onClick={()=>onChange(interests.includes(key)?interests.filter(i=>i!==key):[...interests,key])}>{label}</button>)}</div>
      {interests.length>0&&<button className="secondary" data-focusable onClick={()=>onChange([])}>Limpar interesses</button>}
    </div>}
  </section>;
}
