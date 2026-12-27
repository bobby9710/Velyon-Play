export default function PlaybackLoader() {
  return <div className="playback-loader" role="status" aria-label="Carregando vídeo">
    <img src={import.meta.env.BASE_URL + "favicon.svg"} width="38" height="38" alt=""/>
  </div>;
}
