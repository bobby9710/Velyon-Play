// Some older Android TV / Fire OS WebViews provide AbortController but not these newer helpers.
if (typeof AbortSignal.timeout !== "function") AbortSignal.timeout = (ms:number) => {
  const controller=new AbortController();
  setTimeout(()=>controller.abort(new DOMException("Tempo limite excedido","TimeoutError")),ms);
  return controller.signal;
};
if (typeof AbortSignal.any !== "function") AbortSignal.any = (signals:AbortSignal[]) => {
  const controller=new AbortController();
  const finish=(signal:AbortSignal)=>{
    for(const item of signals)item.removeEventListener("abort",listeners.get(item)!);
    controller.abort(signal.reason);
  };
  const listeners=new Map<AbortSignal,()=>void>();
  for(const signal of signals)listeners.set(signal,()=>finish(signal));
  for(const signal of signals){
    if(signal.aborted){finish(signal);break}
    signal.addEventListener("abort",listeners.get(signal)!,{once:true});
  }
  return controller.signal;
};
