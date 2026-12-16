// Smoke test using the deployed environment. Never output credentials or signed URLs.
async function check(){
  const result={};
  if(!process.env.JAMENDO_CLIENT_ID?.trim())return {status:"missing"};
  try{
    const {jamendoTrending,jamendoNew,jamendoSearch,jamendoStream}=await import("./music/jamendo.ts");
    const lists=await Promise.allSettled([jamendoTrending("Em alta"),jamendoNew("Em alta"),jamendoSearch("rock")]);
    const tracks=lists.flatMap((r,i)=>{
      result[["trending","new","search"][i]]=r.status==="fulfilled"?r.value.length:-1;
      return r.status==="fulfilled"?r.value:[];
    });
    if(!tracks.length)return result;
    const url=await jamendoStream(tracks[0].id.split(":")[1]);
    if(!url)return {...result,stream:"missing"};
    const r=await fetch(url,{headers:{Range:"bytes=0-4095"},signal:AbortSignal.timeout(9000)});
    const reader=r.body?.getReader();
    const bytes=(await reader?.read())?.value;
    await reader?.cancel();
    result.stream=r.status;
    result.audio=r.ok && !!bytes?.length && (r.headers.get("content-type")?.startsWith("audio/") || (bytes[0]===73 && bytes[1]===68 && bytes[2]===51) || bytes[0]===255);
  }catch(e){result.status=e?.name==="TimeoutError"?"timeout":"failed"}
  return result;
}
const result=await check();
console.log(result);
if(!result.audio || !(result.trending>0 && result.new>0 && result.search>0))process.exitCode=1;
