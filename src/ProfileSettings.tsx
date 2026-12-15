import { accountAction, accountPreview, currentAccount, readAccountStatus } from "./account";
import { pairProfile, readLink, syncAvailable, unlink } from "./profileSync";
import { exportProfile, importProfile } from "./profileTransfer";
import { useState, useEffect } from "react";
import { activeProfile, createProfile, profiles, switchProfile } from "./profiles";

export default function ProfileSettings() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pairing, setPairing] = useState("");
  const [ownerKey, setOwnerKey] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [working, setWorking] = useState(false);
  const [available, setAvailable] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const account = currentAccount();
  const principal = activeProfile().id === "default";
  useEffect(() => {
    if (accountPreview && principal) void readAccountStatus().then(response => {
      setAvailable(response.available);
      if (response.account && !account) {
        setAccountNotice("Há uma sessão ativa em outra aba. Entre novamente para carregar a conta aqui.");
      }
    }).catch(() => {});
  }, [principal, account]);
  async function runAccountAction(action: "logout" | "import") {
    setWorking(true);
    setError("");
    try {
      await accountAction(action,pairing.trim());
      if (action === "logout") location.reload();
      else {
        setPairing("");
        setAccountNotice("Dados copiados para a conta. A sincronização aplicará as alterações ao perfil.");
      }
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
    <details className="catalog-editor">
      <summary data-focusable>Perfis neste dispositivo</summary>
      <label>Perfil ativo<select data-focusable value={activeProfile().id}
        onChange={event => switchProfile(event.target.value)}>
        {profiles().map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
      </select></label>
      <form onSubmit={event => {
        event.preventDefault();
        try { createProfile(name); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível criar o perfil."); }
      }}>
        <label>Nome do novo perfil<input data-focusable value={name} onChange={event => setName(event.target.value)}
          maxLength={32} required /></label>
        <button data-focusable type="submit">Criar perfil</button>
      </form>
    </details>
    <details className="catalog-editor">
      <summary data-focusable>Backup do perfil ativo</summary>
      <p>Transfira favoritos, histórico, progresso e preferências para outro dispositivo.</p>
      <button data-focusable onClick={() => {
        const url = URL.createObjectURL(new Blob([exportProfile()],{type:"application/json"}));
        const [available, setAvailable] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const account = currentAccount();
  const principal = activeProfile().id === "default";
  useEffect(() => {
    if (accountPreview && principal) void readAccountStatus().then(response => {
      setAvailable(response.available);
      if (response.account && !account) {
        setAccountNotice("Há uma sessão ativa em outra aba. Entre novamente para carregar a conta aqui.");
      }
    }).catch(() => {});
  }, [principal, account]);
  async function runAccountAction(action: "logout" | "import") {
    setWorking(true);
    setError("");
    try {
      await accountAction(action,pairing.trim());
      if (action === "logout") location.reload();
      else {
        setPairing("");
        setAccountNotice("Dados copiados para a conta. A sincronização aplicará as alterações ao perfil.");
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { setWorking(false); }
  }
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
    {accountPreview && principal && <details className="catalog-editor" open={new URLSearchParams(location.search).get("conta") === "erro" || undefined}>
      <summary data-focusable>Conta Velyon</summary>
      {new URLSearchParams(location.search).get("conta") === "erro" && <p role="alert">Não foi possível entrar com Google. Tente novamente.</p>}
      {account ? <>
        <p>Conta Google conectada ao perfil Principal.</p>
        <label>Código do perfil pareado<input data-focusable type="password" autoComplete="off" value={pairing}
          maxLength={43} onChange={event => setPairing(event.target.value)}/></label>
        <button data-focusable disabled={working || pairing.trim().length !== 43} onClick={() => void runAccountAction("import")}>Importar dados pareados</button>
        <button data-focusable disabled={working} onClick={() => void runAccountAction("logout")}>Sair da conta</button>
      </> : available ? <a data-focusable href="/api/account?action=login">Entrar com Google</a>
        : <p>Login Google indisponível nesta prévia.</p>}
      {accountNotice && <p role="status">{accountNotice}</p>}
    </details>}
    {syncAvailable && !(account && principal) && !activeProfile().kids && <details className="catalog-editor">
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
