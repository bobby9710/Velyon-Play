import {ages} from "./kidsTopics";
import { useState } from "react";
import { kidsAge,saveKidsAge,createProfile, profiles, kidsYoutubeAllowed, setKidsPin, setKidsYoutubeAllowed, switchProfile } from "./profiles";

export default function KidsSettings({ onKidsCreated }: { onKidsCreated: () => void }) {
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [pinStatus, setPinStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [youtube, setYoutube] = useState(kidsYoutubeAllowed);
  const kids = profiles().find(profile => profile.kids === true);


  return <div className="settings-card kids-preferences">
    <h3>Controle dos responsáveis</h3>
    <p>O PIN é usado para voltar ao perfil adulto neste dispositivo.</p>
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError("");
      setPinStatus("");
      try {
        await setKidsPin(pin);
        if (!kids) {
          const names = new Set(profiles().map(profile => profile.name.toLocaleLowerCase()));
          const available = ["Kids", "Velyon Kids", ...Array.from({length: 8}, (_, i) => "Kids " + (i + 2))];
          createProfile(available.find(name => !names.has(name.toLocaleLowerCase()))!, true);
          setKidsYoutubeAllowed(false);
          setYoutube(false);
          onKidsCreated();
        }
        setPin("");
        setPinStatus(kids ? "PIN atualizado." : "Perfil Kids criado.");
      } catch (cause) {
        setError((cause as Error).message);
      } finally { setBusy(false); }
    }}>
      <label>{kids ? "Novo PIN Kids" : "PIN para sair do Kids"}<input data-focusable type="password"
        inputMode="numeric" autoComplete="off" value={pin} minLength={4} maxLength={6} required
        placeholder="4 a 6 números" onChange={event => setPin(event.target.value)} /></label>
      <button className="primary" data-focusable disabled={busy}>{kids ? "Atualizar PIN" : "Criar perfil Kids"}</button>
      {pinStatus && <p role="status">{pinStatus}</p>}
    </form>
    {kids && <label>Faixa etária do Shorts Kids neste dispositivo
      <select data-focusable defaultValue={kidsAge(kids.id)} onChange={e=>{
        try{saveKidsAge(kids.id,Number(e.target.value));setError("")}
        catch{e.target.value=String(kidsAge(kids.id));setError("Não foi possível salvar a faixa etária.")}
      }}>{ages.map((age,i)=><option key={age} value={i}>{age}</option>)}</select>
    </label>}
    {kids&&<p>A faixa é uma sugestão editorial automática. Confira os vídeos e ajuste as classificações no Admin.</p>}
    {kids && <label className="autoplay-setting"><input data-focusable type="checkbox" checked={youtube}
      onChange={event => {
        try {
          setKidsYoutubeAllowed(event.target.checked);
          setYoutube(event.target.checked);
        } catch (cause) { setError((cause as Error).message); }
      }} />Permitir vídeos aprovados do YouTube no Kids</label>}
    {kids && <p>Aprove vídeos do catálogo e do acervo nos detalhes de cada título ou no painel administrativo. Ative a opção acima para permitir os vídeos aprovados do YouTube e o feed Shorts Kids. O feed utiliza canais infantis selecionados, sem comentários públicos ou envios, e filtros de conteúdo. O player externo ainda pode sugerir outros vídeos do mesmo canal; acompanhe as crianças durante o uso.</p>}
    {kids && <button className="secondary" data-focusable onClick={() => switchProfile(kids.id)}>Entrar no Kids</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
