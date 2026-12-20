import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validateManifest,validateCatalogPage } from "../src/guardian.ts";
import { catalogProtocolVersion } from "../src/catalogProtocol.ts";

// The scheduled check is limited to the application's public origin and fixed GET routes.
// No credentials, no Mongo URI, no redirects, no catalog content in logs.
export async function checkAvailability(expected,request=fetch){
  const base="https://velyon-play.vercel.app";
  const check=async(name,path,validate)=>{
    const started=performance.now();
    try{
      const r=await request(base+path,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000),headers:{Accept:path.startsWith("/api/")?catalogProtocolVersion:"application/json"}});
      if(!r.ok)throw Error();
      const body=await r.json();
      const state=validate(body);
      return {name,state,ms:Math.round(performance.now()-started)};
    }catch{return {name,state:"unavailable",ms:Math.round(performance.now()-started)};}
  };
  return Promise.all([
    check("Aplicação","/android-update.json",body=>validateManifest(body,expected)?"ok":"attention"),
    check("API do catálogo","/api/catalog-shared",body=>validateCatalogPage(body)>0?"ok":"attention"),
  ]);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {version}=JSON.parse(await readFile(new URL("../package.json",import.meta.url),"utf8"));
  // Retry once before reporting an incident; transient failures are not a sustained outage.
  let rows=await checkAvailability(version);
  if(rows.some(row=>row.state!=="ok")){await new Promise(r=>setTimeout(r,5000));rows=await checkAvailability(version);}
  for(const {name,state,ms} of rows)console.log(name,state,ms+" ms");
  if(rows.some(row=>row.state!=="ok"))process.exitCode=1;
}
