import { Component, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

/** A failed render must never bypass login or Kids restrictions to recover. */
export default class RecoveryBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="recovery-screen" role="alert">
      <img src={import.meta.env.BASE_URL + "favicon.svg"} width={64} height={64} alt=""/>
      <h1>Não foi possível exibir esta tela</h1>
      <p>Reabra o aplicativo para tentar novamente. Alterações ainda não salvas podem ser perdidas.</p>
      <button className="primary" autoFocus onClick={() => location.reload()}><RotateCcw size={18}/> Reabrir aplicativo</button>
    </main>;
  }
}
