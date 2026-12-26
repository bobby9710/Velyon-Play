import {topics,topicName,ages,ageLabels,goals,type Topic} from "../kidsTopics";
import {useEffect,useMemo,useState} from "react";
import {ShieldCheck,Plus,RefreshCw,ExternalLink,Lock,Unlock,Trash2,Search} from "lucide-react";
import {apiFetch} from "../apiBase";
import "./kids-shorts-admin.css";

type Category=Topic|"Automática";
type State="active"|"blocked"|"removed";
type Channel={age?:number;automatic?:boolean;detected?:string;id:string;shortsOnly?:boolean;name?:string;category:Category;state?:State;restrictionOnly?:boolean};
type Clip={age?:number;ages?:number[];override?:string;id:string;youtubeId:string;title:string;author:string;channelId:string;image:string;duration:number;category?:Category;state:State;individualState?:State;channelState?:State;manual:boolean;eligible:boolean};
type Snapshot={revision:number;channels:Channel[];clips:Clip[];offline:boolean};
type Action={age?:number;kind?:string;action:string;shortsOnly?:boolean;id?:string;state?:State;input?:string;category?:Category};
const categories:Category[]=["Automática",...topics];
const stateLabel={active:"Permitido",blocked:"Bloqueado",removed:"Removido"};
const endpoint="/api/community?shorts=1&kids=1&manage=1";
const clipUrl=(id:string)=>"https://www.youtube.com/watch?v="+encodeURIComponent(id);
const channelUrl=(id:string)=>"https://www.youtube.com/channel/"+encodeURIComponent(id);
const time=(seconds:number)=>Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
function Status({state,eligible=true}:{state:State;eligible?:boolean}){
  return <span className={"vks-status "+state}>{state==="active"&&!eligible?"Indisponível":stateLabel[state]}</span>;
}
export default function KidsShortsAdmin({adminKey}:{adminKey:string}){
  const [data,setData]=useState<Snapshot>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(false);
  const [view,setView]=useState<"videos"|"channels">("videos");
  const [shortsOnly,setShortsOnly]=useState(true);
  const [mode,setMode]=useState<"addChannel"|"addVideo">("addChannel"),[input,setInput]=useState(""),[category,setCategory]=useState<Category>("Automática");
  const [topic,setTopic]=useState(""),[band,setBand]=useState(-1);
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[channel,setChannel]=useState("all"),[page,setPage]=useState(0);
  const [confirm,setConfirm]=useState<{action:Action;name:string}>();
  async function request(action?:Action){
    setBusy(true);setNotice("");setError(false);
    try{
      const result=await apiFetch(endpoint,{cache:"no-store",headers:{Authorization:"Bearer "+adminKey,...(action?{"Content-Type":"application/json"}:{})},...(action?{method:"POST",body:JSON.stringify({...action,revision:data?.revision})}:{})});
      const json=await result.json().catch(()=>null);
      if(!result.ok||!json||!Array.isArray(json.channels)||!Array.isArray(json.clips))throw Error(json?.error||"Não foi possível consultar Shorts Kids.");
      setData(json);setConfirm(undefined);
      if(action?.action==="addChannel"||action?.action==="addVideo"){setInput("");setShortsOnly(true);setView(action.action==="addChannel"?"channels":"videos")}
      if(action)setNotice(action.action==="refresh"?"Catálogo consultado.":"Alteração salva no catálogo infantil.");
    }catch(e){setError(true);setNotice((e as Error).message)}finally{setBusy(false)}
  }
  useEffect(()=>{void request()},[adminKey]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(""),6500);return()=>clearTimeout(t)}},[notice]);
  useEffect(()=>setPage(0),[view,filter,channel,query,topic,band]);
  const enabled=data?.clips.filter(c=>c.state==="active"&&c.eligible).length||0;
  const filtered=useMemo(()=>{
    const term=query.toLocaleLowerCase("pt-BR").trim();
    return (data?.clips||[]).filter(c=>(!topic||topic===c.category)&&(band===-1||c.ages?.includes(band))&&(filter==="all"||filter==="unavailable"&&c.state==="active"&&!c.eligible||filter===c.state&&(filter!=="active"||c.eligible))&&(channel==="all"||channel===c.channelId)&&(!term||[c.title,c.author,c.youtubeId,c.category].join(" ").toLocaleLowerCase("pt-BR").includes(term)));
  },[data,query,filter,channel,topic,band]);
  const pageCount=Math.max(1,Math.ceil(filtered.length/24)),safePage=Math.min(page,pageCount-1);
  const channelOptions=useMemo(()=>Array.from(new Map([...(data?.channels||[]).map(c=>[c.id,c.name||c.id] as const),...(data?.clips||[]).filter(c=>c.channelId).map(c=>[c.channelId,c.author||c.channelId] as const)])),[data]);
  function chooseChannel(id:string){setChannel(id);setTopic("");setBand(-1);setFilter("all");setQuery("");setView("videos")}
  const confirmState=(action:Action,name:string)=>setConfirm({action,name});
  function stateActions(kind:"videoState"|"channelState",id:string,state:State,name:string){
    return <div className="vks-actions">
      {state==="active"?<button data-focusable className="secondary" disabled={busy} onClick={()=>confirmState({action:kind,id,state:"blocked"},name)}><Lock size={15}/> Bloquear</button>:<button data-focusable className="secondary" disabled={busy} onClick={()=>void request({action:kind,id,state:"active"})}><Unlock size={15}/> {state==="removed"?"Restaurar":"Desbloquear"}</button>}
      {state!=="removed"&&<button data-focusable className="secondary vks-danger" disabled={busy} onClick={()=>confirmState({action:kind,id,state:"removed"},name)}><Trash2 size={15}/> Remover</button>}
    </div>
  }
  function editor(kind:"channel"|"video",id:string,name:string,value?:string,age=-1){
    const category=topicName(value)||"Automática";
    const action:Action={action:"classify",id,kind,category,age};
    return <div className="vks-editor">
      <label>Categoria<select data-focusable aria-label={"Categoria de "+name} disabled={busy} value={category} onChange={e=>void request({...action,category:e.target.value as Category})}>{categories.map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Faixa etária<select data-focusable aria-label={"Faixa etária de "+name} disabled={busy} value={age} onChange={e=>void request({...action,age:Number(e.target.value)})}><option value={-1}>{kind==="channel"?"Automática":"Do canal ou automática"}</option>{ages.map((label,i)=><option key={label} value={i}>{label}</option>)}</select></label>
    </div>
  }
  const available=data?.clips.filter(c=>c.eligible&&c.state==="active")||[];
  return <div className="vks-admin">
    <section className="vc-panel vks-header">
      <div className="vks-top"><h2><ShieldCheck size={23}/> Shorts Kids</h2><button data-focusable className="secondary" disabled={busy} onClick={()=>void request({action:"refresh"})}><RefreshCw size={16}/> Atualizar catálogo</button></div>
      <p>Gerencie os vídeos que aparecem no perfil infantil. O bloqueio de canal prevalece sobre qualquer vídeo individual. Somente conteúdo público, incorporável e marcado como infantil é elegível.</p>
      <div className="vks-stats"><div><strong>{data?.channels.filter(c=>c.state!=="removed"&&!c.restrictionOnly).length??"—"}</strong><span>Canais cadastrados</span></div><div><strong>{data?enabled:"—"}</strong><span>Vídeos disponíveis</span></div><div><strong>{data?.clips.filter(c=>c.state==="blocked").length??"—"}</strong><span>Bloqueados</span></div></div>
      {data&&<details className="vks-goals"><summary>Meta editorial · {enabled} de 300 vídeos</summary>
        <p>Cada vídeo disponível conta uma vez. Desafios e saúde entram em Educação, movimento em Arte e criatividade e curtas identificados pelo título em Curtas e cultura.</p>
        {goals.map(([name,target,indexes],i)=>{
          const count=available.filter(c=>{
            const t=topicName(c.category);if(!t)return false;
            if(t==="Curtas infantis"&&/\bcurta(?:s|[- ]metragem)?\b/i.test(c.title))return i===8;
            return indexes.includes(topics.indexOf(t));
          }).length;
          return <div key={name}><span>{name}</span><progress max={target} value={Math.min(count,target)}/><strong>{count} / {target}</strong></div>
        })}
      </details>}
      <p>A classificação automática considera o título e o canal. Confira as sugestões de idade e categoria. Alterações individuais têm prioridade.</p>
      {data?.offline&&<p className="vks-warning" role="status">Não foi possível consultar o catálogo infantil agora. As decisões salvas permanecem válidas; nenhum vídeo sem validação é liberado.</p>}
      <form className="vks-add" onSubmit={e=>{e.preventDefault();if(input.trim())void request({action:mode,input:input.trim(),category,shortsOnly:mode==="addChannel"?shortsOnly:undefined})}}>
        <label>Adicionar<select aria-label="Tipo de conteúdo" data-focusable value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setInput("")}}><option value="addChannel">Canal</option><option value="addVideo">Vídeo</option></select></label>
        <label className="vks-input">{mode==="addChannel"?"Link, @canal ou ID":"Link ou ID do vídeo"}<input data-focusable required maxLength={600} value={input} onChange={e=>setInput(e.target.value)} placeholder={mode==="addChannel"?"https://youtube.com/@canal":"https://youtube.com/shorts/…"}/></label>
        <label>Categoria<select data-focusable value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <button className="primary" data-focusable disabled={busy||!data||!input.trim()}><Plus size={17}/> Adicionar</button>
        {mode==="addChannel"&&<div className="vks-import">
          <label className="vks-only"><input data-focusable type="checkbox" checked={shortsOnly} disabled={busy} onChange={e=>setShortsOnly(e.target.checked)}/>Somente Shorts</label>
          <span>{shortsOnly?"Importa apenas da aba Shorts do canal. Se ela estiver indisponível, nenhum vídeo comum será incluído.":"Prioriza Shorts e completa a lista com vídeos de até 3 minutos, inclusive horizontais."} Vídeos adicionados manualmente não mudam.</span>
        </div>}
      </form>
    </section>
    <section className="vc-panel">
      <div className="vks-tabs" role="group" aria-label="Gerenciar conteúdo"><button data-focusable aria-pressed={view==="videos"} className="secondary" onClick={()=>setView("videos")}>Vídeos do catálogo</button><button data-focusable aria-pressed={view==="channels"} className="secondary" onClick={()=>setView("channels")}>Canais</button></div>
      {busy&&<p role="status">Consultando catálogo…</p>}
      {view==="channels"?<div className="vks-channels">{data?.channels.map(c=><article className="vks-channel" key={c.id}>
        <div className="vks-channel-info"><strong>{c.name||c.id}</strong><span>{c.automatic===false?c.category:"Sugestão · "+(c.detected||c.category)}{c.restrictionOnly?" · Somente restrição":""}</span><Status state={c.state||"active"}/><a href={channelUrl(c.id)} target="_blank" rel="noreferrer">Ver canal <ExternalLink size={13}/></a></div>
        {!c.restrictionOnly&&editor("channel",c.id,c.name||c.id,c.automatic===false?c.category:undefined,c.age)}
        <div className="vks-actions">{!c.restrictionOnly&&c.state!=="removed"&&<label className="vks-only"><input data-focusable type="checkbox" aria-label={"Somente Shorts de "+(c.name||c.id)} disabled={busy} checked={c.shortsOnly!==false} onChange={e=>void request({action:"channelMode",id:c.id,shortsOnly:e.target.checked})}/>Somente Shorts</label>}<button data-focusable className="secondary" onClick={()=>chooseChannel(c.id)}>Ver vídeos</button>{stateActions("channelState",c.id,c.state||"active",c.name||c.id)}</div>
      </article>)}</div>:<>
        <div className="vks-filters"><label className="vks-input"><Search size={16}/> <input data-focusable aria-label="Buscar vídeos Kids" placeholder="Buscar título ou canal" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <select data-focusable aria-label="Filtrar categoria" value={topic} onChange={e=>setTopic(e.target.value)}><option value="">Todas as categorias</option>{topics.map(t=><option key={t}>{t}</option>)}</select>
          <select data-focusable aria-label="Filtrar idade" value={band} onChange={e=>setBand(Number(e.target.value))}><option value={-1}>Todas as idades</option>{ages.map((t,i)=><option key={t} value={i}>{t}</option>)}</select>
          <select data-focusable aria-label="Filtrar situação" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas as situações</option><option value="active">Permitidos</option><option value="blocked">Bloqueados</option><option value="removed">Removidos</option><option value="unavailable">Indisponíveis</option></select>
          <select data-focusable aria-label="Filtrar canal" value={channel} onChange={e=>setChannel(e.target.value)}><option value="all">Todos os canais</option>{channelOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
        </div>
        <p>{filtered.length} vídeos encontrados</p>
        {!busy&&!filtered.length&&<p>Nenhum vídeo nesta seleção.</p>}
        <div className="vks-grid">{filtered.slice(safePage*24,(safePage+1)*24).map(c=><article key={c.id} className="vks-video">
          <div className="vks-thumb">{c.image?<img src={c.image} alt="" loading="lazy"/>:<span>Sem miniatura</span>}{c.duration>0&&<small>{time(c.duration)}</small>}</div>
          <div className="vks-video-info"><Status state={c.state} eligible={c.eligible}/>{c.channelState&&c.channelState!=="active"&&<span>Restrição aplicada pelo canal</span>}<strong title={c.title}>{c.title}</strong><span>{[c.author,c.category,c.manual?"Adicionado manualmente":""].filter(Boolean).join(" · ")}</span>
            {c.eligible&&<><span>{c.ages?.map(i=>ageLabels[i]).join(" · ")} anos</span>{editor("video",c.youtubeId,c.title,c.override,c.age)}</>}
            <a href={clipUrl(c.youtubeId)} target="_blank" rel="noreferrer">Conferir vídeo <ExternalLink size={13}/></a>
            {stateActions("videoState",c.youtubeId,c.individualState||c.state,c.title)}
            {c.channelId&&data?.channels.find(ch=>ch.id===c.channelId)?.state!=="blocked"&&data?.channels.find(ch=>ch.id===c.channelId)?.state!=="removed"&&<button data-focusable className="secondary vks-block-channel" disabled={busy} onClick={()=>confirmState({action:"channelState",id:c.channelId,state:"blocked"},c.author||c.channelId)}><Lock size={14}/> Bloquear canal inteiro</button>}
          </div>
        </article>)}</div>
        {pageCount>1&&<div className="vks-page"><button data-focusable className="secondary" disabled={safePage===0} onClick={()=>setPage(safePage-1)}>Anterior</button> {safePage+1} / {pageCount} <button data-focusable className="secondary" disabled={safePage===pageCount-1} onClick={()=>setPage(safePage+1)}>Próxima</button></div>}
      </>}
    </section>
    {confirm&&<div className="vks-confirm" role="dialog" aria-modal="true" aria-label="Confirmar moderação"><div className="vc-panel"><h3>{confirm.action.state==="removed"?"Remover":"Bloquear"} {confirm.action.action==="channelState"?"canal":"vídeo"}?</h3><p>{confirm.name}</p><p>O conteúdo deixará de aparecer no Shorts Kids. A decisão pode ser revertida neste painel; nada será excluído do YouTube.</p><div className="vks-actions"><button data-focusable className="secondary" disabled={busy} onClick={()=>setConfirm(undefined)}>Cancelar</button><button data-focusable className="primary" disabled={busy} onClick={()=>void request(confirm.action)}>Confirmar</button></div></div></div>}
    {notice&&<div role={error?"alert":"status"} className={"vks-toast"+(error?" is-error":"")}>{notice}</div>}
  </div>
}
