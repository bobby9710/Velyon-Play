import {useEffect,useState} from "react";
import {HardDrive,Plus,Trash2,GripVertical,ArrowUp,ArrowDown} from "lucide-react";
import {storageRequest} from "./storageUpload";

type Account={id:string;email:string;used:number;limit:number;active:boolean;online:boolean};
type State={configured:boolean;redirect:string;accounts:Account[]};
const gb=(value:number)=>(value/1e9).toLocaleString("pt-BR",{maximumFractionDigits:2})+" GB";
export default function StoragePanel({adminKey}:{adminKey:string}){
  const [state,setState]=useState<State>();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [removing,setRemoving]=useState<string>();
  const [dragged,setDragged]=useState<string>();
  const [over,setOver]=useState<string>();
  async function reorder(id:string,to:number){
    if(busy||!state)return;
    const items=[...state.accounts],from=items.findIndex(a=>a.id===id);
    if(from<0||to<0||to>=items.length||from===to)return;
    items.splice(to,0,...items.splice(from,1));
    setBusy(true);setStatus("");
    try{
      await storageRequest({action:"reorder",ids:items.map(a=>a.id)},adminKey);
      setState(current=>current&&({...current,accounts:items}));
      setStatus("Prioridade dos Drives salva.");
    }catch(e){setStatus((e as Error).message)}finally{setBusy(false);setDragged(undefined);setOver(undefined)}
  }
  async function update(body?:object){
    setBusy(true);setStatus("");
    try{
      if(body)await storageRequest(body,adminKey);
      setState(await storageRequest(undefined,adminKey));
    }catch(e){setStatus((e as Error).message)}finally{setBusy(false)}
  }
  useEffect(()=>{void update()},[adminKey]);
  async function remove(a:Account){
    setBusy(true);setStatus("");
    try{
      await storageRequest({action:"remove",id:a.id},adminKey);
      setState(current=>current&&({...current,accounts:current.accounts.filter(item=>item.id!==a.id)}));
      setRemoving(undefined);
      setStatus("Conta removida. Os arquivos do Google Drive foram preservados.");
    }catch(e){setStatus((e as Error).message)}finally{setBusy(false)}
  }
  async function connect(){
    const popup=window.open("","_blank","popup,width=550,height=720");
    if(!popup)return setStatus("Permita a abertura da janela de autorização do Google.");
    popup.opener=null;
    try{
      const {url}=await storageRequest({action:"connect"},adminKey);
      popup.location.replace(url);
      setStatus("Autorize a conta na janela do Google e clique em Atualizar contas.");
    }catch(e){popup.close();setStatus((e as Error).message)}
  }
  return <div className="vc-community"><section className="vc-panel">
    <h2><HardDrive/> Armazenamento</h2>
    <p>Os arquivos vão para a pasta privada Velyon Comunidade do primeiro Drive ativo e com espaço suficiente, seguindo a ordem abaixo. Arraste as contas para mudar a prioridade ou use as setas. O compartilhamento por link é liberado na aprovação.</p>
    <div className="vc-line">
      <button data-focusable disabled={busy||!state?.configured} className="primary" onClick={connect}><Plus size={16}/> Conectar Google Drive</button>
      <button data-focusable disabled={busy} className="secondary" onClick={()=>void update()}>Atualizar contas</button>
    </div>
    <p role="status">{busy?"Consultando contas…":status}</p>
    {state&&!state.configured&&<div>
      <strong>Configure o OAuth do Google na Vercel</strong>
      <p>Ative a API Google Drive e crie um cliente OAuth para aplicativo da Web com este URI de redirecionamento autorizado.</p>
      <code>{state.redirect}</code>
      <p>Salve GOOGLE_DRIVE_CLIENT_ID e GOOGLE_DRIVE_CLIENT_SECRET no servidor e reimplante o projeto.</p>
    </div>}
    {state?.configured&&!state.accounts.length&&<p>Conecte a primeira conta para liberar o envio de arquivos.</p>}
    {state?.accounts.map((a,i)=><article key={a.id} className={"vc-drive-row"+(dragged===a.id?" is-dragging":"")+(over===a.id&&dragged!==a.id?" is-drop-target":"")}
      onDragOver={e=>{if(dragged&&!busy){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(a.id)}}}
      onDrop={e=>{e.preventDefault();if(dragged)void reorder(dragged,i);setDragged(undefined);setOver(undefined)}}>
      <div className="vc-line"><div className="vc-drive-identity">
        <span className="vc-drag-handle" draggable={!busy} title="Arraste para mudar a prioridade" aria-hidden="true"
          onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",a.id);setDragged(a.id)}}
          onDragEnd={()=>{setDragged(undefined);setOver(undefined)}}><GripVertical size={23}/></span>
        <div><span className="vc-drive-priority">Prioridade {i+1}</span><strong>{a.email}</strong></div>
      </div>
        <div className="vc-storage-actions">
          <button data-focusable className="secondary vc-order" aria-label={"Subir prioridade de "+a.email} title="Subir" disabled={busy||i===0} onClick={()=>void reorder(a.id,i-1)}><ArrowUp size={17}/></button>
          <button data-focusable className="secondary vc-order" aria-label={"Descer prioridade de "+a.email} title="Descer" disabled={busy||i===state.accounts.length-1} onClick={()=>void reorder(a.id,i+1)}><ArrowDown size={17}/></button>
          <button data-focusable className="secondary" disabled={busy} onClick={()=>void update({action:"toggle",id:a.id,active:!a.active})}>{a.active?"Pausar envios":"Ativar envios"}</button>
          <button data-focusable className="secondary vc-remove" disabled={busy} aria-expanded={removing===a.id} onClick={()=>{setRemoving(a.id);setStatus("")}}><Trash2 size={16} aria-hidden="true"/> Remover conta</button>
        </div>
      </div>
      <p>{!a.online?"Sem conexão. Reconecte esta conta.":a.active?"Ativa":"Pausada"} · {gb(a.used)} usados · {a.limit===Number.MAX_SAFE_INTEGER?"Sem limite informado":gb(Math.max(0,a.limit-a.used))+" livres"}</p>
      <progress aria-label={"Uso de "+a.email} value={a.used} max={a.limit}/>
      {removing===a.id&&<div className="vc-remove-confirm" role="group" aria-label={"Confirmar remoção de "+a.email}>
        <strong>Remover esta conta?</strong>
        <p>O Velyon não enviará mais arquivos para este Drive. Os arquivos e conteúdos já publicados serão mantidos. Você poderá conectar a conta novamente.</p>
        <div className="vc-storage-actions">
          <button data-focusable className="secondary" disabled={busy} onClick={()=>setRemoving(undefined)}>Cancelar</button>
          <button data-focusable className="secondary vc-remove" disabled={busy} onClick={()=>void remove(a)}>Confirmar remoção</button>
        </div>
      </div>}
    </article>)}
    <p>Limite de 5 envios por conta Velyon ao dia, até 5 GiB por arquivo. Pausar impede novas alocações. Arquivos recusados permanecem privados no Drive para revisão do administrador.</p>
  </section></div>
}
