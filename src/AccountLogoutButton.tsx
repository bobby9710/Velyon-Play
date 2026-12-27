import {useState} from "react";
import {LogOut} from "lucide-react";
import {accountAction,currentAccount} from "./account";
import {accountStateEnabled,flushAccountState} from "./accountState";
import {flushProfileSync} from "./profileSync";
import {activeProfile,clearProfileChoice} from "./profiles";

export default function AccountLogoutButton({menu=false,className="secondary"}:{menu?:boolean;className?:string}){
  const [working,setWorking]=useState(false);
  const [pendingSync,setPendingSync]=useState(false);
  const [error,setError]=useState("");
  if(!currentAccount()||activeProfile().kids)return null;
  async function logout(ignoreSync=false){
    setWorking(true);setError("");
    try{
      if(!ignoreSync){
        const results=await Promise.allSettled([
          ...(activeProfile().id==="default"&&accountStateEnabled()?[flushProfileSync()]:[]),flushAccountState(),
        ]);
        if(results.some(result=>result.status==="rejected")){
          setPendingSync(true);setError("Ainda existem dados por sincronizar. Eles permanecem neste aparelho.");return;
        }
      }
      await accountAction("logout");
      clearProfileChoice();
      location.reload();
    }catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível sair da conta. Tente novamente.");}
    finally{setWorking(false)}
  }
  return <>
    <button type="button" data-focusable className={className} disabled={working}
      aria-label={menu?"Sair do usuário":"Sair da conta"} onClick={()=>void logout()}>
      <LogOut size={19} aria-hidden="true"/><span>{working?"Saindo…":menu?"Sair":"Sair da conta"}</span>
    </button>
    {error&&<p className="account-logout-error" role="alert">{error}</p>}
    {pendingSync&&<button type="button" data-focusable className={className} disabled={working} onClick={()=>void logout(true)}>Sair mesmo assim</button>}
  </>;
}
