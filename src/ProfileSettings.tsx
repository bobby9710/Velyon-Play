import { accountStateEnabled } from "./accountState";
import { accountAction, currentAccount, currentAccountEmail, changeAccountPassword } from "./account";
import { pairProfile, readLink, syncAvailable, unlink } from "./profileSync";
import { exportProfile, importProfile } from "./profileTransfer";
import { useState, type FormEvent } from "react";
import AccountLogoutButton from "./AccountLogoutButton";
import { activeProfile } from "./profiles";

export default function ProfileSettings() {
  const [error, setError] = useState("");
  const [pairing, setPairing] = useState("");
  const [ownerKey, setOwnerKey] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [working, setWorking] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const account = currentAccount();
  const principal = activeProfile().id === "default";
  const [passwordOpen,setPasswordOpen]=useState(false);
  const [passwordBusy,setPasswordBusy]=useState(false);
  const [passwordError,setPasswordError]=useState("");
  const [passwordNotice,setPasswordNotice]=useState("");
  async function updatePassword(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const current=String(values.get("current")??"");
    const next=String(values.get("next")??"");
    const confirm=String(values.get("confirm")??"");
    setPasswordError("");setPasswordNotice("");
    if(next!==confirm){setPasswordError("As novas senhas não coincidem.");return}
    if(next===current){setPasswordError("Escolha uma senha diferente da atual.");return}
    setPasswordBusy(true);
    try{
      await changeAccountPassword(current,next);
      form.reset();setPasswordOpen(false);
      setPasswordNotice("Senha alterada com sucesso.");
    }catch(cause){setPasswordError(cause instanceof Error?cause.message:"Não foi possível alterar a senha.");}
    finally{setPasswordBusy(false)}
  }
  async function runAccountAction() {
    setWorking(true);
    setError("");
    try {
      await accountAction("import",pairing.trim());
      setPairing("");
      setAccountNotice("Dados copiados para a conta. A sincronização aplicará as alterações ao perfil.");
    } catch (cause) { setError((cause as Error).message); }
    finally { setWorking(false); }
  }
  const link = syncAvailable ? readLink() : null;

  async function connect(create: boolean) {
    if (!create && !window.confirm("Parear e substituir os favoritos, o histórico e o progresso deste perfil pelos dados sincronizados?")) return;
    setError("");
    setWorking(true);
    try {
      await pairProfile((create ? ownerKey : pairing).trim(), create);
      location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível parear o perfil.");
    } finally {
      setWorking(false);
    }
  }

  return <>
    {account && <section className="settings-card account-settings">
      <h3>Conta Velyon</h3>
      <div className="account-email"><span>E-mail cadastrado</span><strong>{currentAccountEmail()??"E-mail indisponível · entre novamente"}</strong></div>
      <div className="account-settings-actions">
        <button data-focusable className="secondary" type="button" aria-expanded={passwordOpen} onClick={()=>{
          setPasswordOpen(!passwordOpen);setPasswordError("");setPasswordNotice("");
        }} disabled={passwordBusy}>{passwordOpen?"Cancelar alteração":"Alterar senha"}</button>
        <AccountLogoutButton/>
      </div>
      {passwordOpen&&<form className="account-password-form" onSubmit={updatePassword}>
        <label>Senha atual<input data-focusable required type="password" name="current" autoComplete="current-password" maxLength={128}/></label>
        <label>Nova senha<input data-focusable required type="password" name="next" autoComplete="new-password" minLength={15} maxLength={128}/></label>
        <label>Confirmar nova senha<input data-focusable required type="password" name="confirm" autoComplete="new-password" minLength={15} maxLength={128}/></label>
        <small>Use de 15 a 128 caracteres.</small>
        <button data-focusable type="submit" className="primary" disabled={passwordBusy}>{passwordBusy?"Salvando…":"Salvar nova senha"}</button>
        {passwordError&&<p role="alert">{passwordError}</p>}
      </form>}
      {passwordNotice&&<p role="status">{passwordNotice}</p>}
      {principal && <details className="catalog-editor">
        <summary data-focusable>Importar dados de perfil pareado</summary>
        <label>Código do perfil pareado<input data-focusable type="password" autoComplete="off" value={pairing}
          maxLength={43} onChange={event => setPairing(event.target.value)}/></label>
        <button data-focusable disabled={working || pairing.trim().length !== 43} onClick={() => void runAccountAction()}>Importar dados pareados</button>
      </details>}
      {accountNotice && <p role="status">{accountNotice}</p>}
    </section>}
    {account && accountStateEnabled() && <p role="status">Perfis e preferências sincronizados automaticamente com sua conta quando conectado.</p>}
    <details className="catalog-editor">
      <summary data-focusable>Backup do perfil ativo</summary>
      <p>Transfira favoritos, histórico, progresso e preferências para outro dispositivo.</p>
      <button data-focusable onClick={() => {
        const url = URL.createObjectURL(new Blob([exportProfile()],{type:"application/json"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "velyon-perfil.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url),1000);
      }}>Exportar perfil ativo</button>
      <label>Importar dados para o perfil ativo<input data-focusable type="file" accept=".json,application/json" onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file || !window.confirm("Aplicar os dados do arquivo ao perfil ativo?")) return;
        try {
          if (file.size > 256000) throw new Error("Arquivo de perfil muito grande.");
          importProfile(await file.text());
          location.reload();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Não foi possível importar o perfil.");
        }
      }}/></label>
    </details>
    {syncAvailable && !account && !activeProfile().kids && <details className="catalog-editor">
      <summary data-focusable>Sincronização entre dispositivos</summary>
      <p>Sincroniza favoritos, histórico e progresso do perfil ativo. Guarde o código em privado, pois ele dá acesso aos dados sincronizados.</p>
      {link ? <>
        <p role="status">Perfil pareado. A sincronização roda a cada 15 segundos com o app aberto e fora do player.</p>
        <button data-focusable onClick={() => setShowCode(!showCode)}>{showCode ? "Ocultar código" : "Exibir código de pareamento"}</button>
        {showCode && <label>Código de pareamento<input data-focusable readOnly value={link.code} onFocus={event => event.target.select()}/></label>}
        <button data-focusable onClick={() => { unlink(); location.reload(); }}>Desparear este aparelho</button>
      </> : <fieldset disabled={working}>
        <label>Código de pareamento<input data-focusable type="password" autoComplete="off" maxLength={43}
          value={pairing} onChange={event => setPairing(event.target.value)}/></label>
        <button data-focusable disabled={pairing.trim().length !== 43} onClick={() => void connect(false)}>Parear este aparelho</button>
        <label>Chave administrativa para criar pareamento<input data-focusable type="password" autoComplete="off"
          value={ownerKey} onChange={event => setOwnerKey(event.target.value)}/></label>
        <button data-focusable disabled={!ownerKey.trim()} onClick={() => void connect(true)}>Criar pareamento</button>
      </fieldset>}
    </details>}
    {error && <p role="alert">{error}</p>}
  </>;
}
