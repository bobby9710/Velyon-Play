import { validateProbeIds, type LinkCheck } from "../src/guardian.ts";

// Fixed destination, validated video identifiers, no redirects or arbitrary URLs.
export async function probeYoutube(value: unknown, request: typeof fetch = fetch): Promise<LinkCheck[]> {
  const ids=validateProbeIds(value);
  const results:LinkCheck[]=[];
  for(let start=0;start<ids.length;start+=4){
    results.push(...await Promise.all(ids.slice(start,start+4).map(async id=>{
      try {
        const url=new URL("https://www.youtube.com/oembed");
        url.searchParams.set("format","json");
        url.searchParams.set("url","https://www.youtube.com/watch?v="+id);
        const response=await request(url,{redirect:"error",signal:AbortSignal.timeout(5000),headers:{Accept:"application/json"}});
        // Read only a small authenticated-provider metadata payload, never media or error bodies.
        if(response.ok && /application\/json/i.test(response.headers.get("content-type")??"") && response.body){
          const reader=response.body.getReader();let bytes=0,text="";
          const decoder=new TextDecoder();
          try {
            while(true){const {value,done}=await reader.read();if(done)break;
              bytes+=value.byteLength;if(bytes>32768)throw Error("Resposta grande");
              text+=decoder.decode(value,{stream:true});
            }
            const data=JSON.parse(text+decoder.decode());
            if(data.provider_name==="YouTube"&&data.type==="video")return {id,state:"ok",detail:"Metadados acessíveis"} as const;
            return {id,state:"unknown",detail:"Metadados não confirmados"} as const;
          } finally {await reader.cancel().catch(()=>{});}
        }
        await response.body?.cancel();
        if(response.status===404||response.status===410) return {id,state:"unavailable",detail:"Vídeo não encontrado pelo provedor"} as const;
        if(response.status===401||response.status===403) return {id,state:"attention",detail:"Incorporação restrita ou indisponível"} as const;
        return {id,state:"unknown",detail:"Provedor não confirmou a disponibilidade"} as const;
      }catch{return {id,state:"unknown",detail:"Consulta não concluída"} as const;}
    })));
  }
  return results;
}
