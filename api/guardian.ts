import liveChannelHandler from "../scripts/live-channels.ts";
import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import { validateProbeIds } from "../src/guardian.ts";
import { probeYoutube } from "../scripts/guardian-probe.ts";

export default async function handler(req:any,res:any){
  if(req.method==="GET"&&req.query?.station!==undefined)return liveChannelHandler(req,res);
  res.setHeader("Cache-Control","no-store");
  if(process.env.VERCEL_ENV!=="preview")return res.status(404).end();
  if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).end();}
  const key=process.env.VELYON_CATALOG_ADMIN_KEY;
  if(!key||key.length<32||!catalogAdminAuthorized(req.headers.authorization,key))return res.status(401).end();
  if(req.headers.origin!=="https://"+req.headers.host)return res.status(403).end();
  let ids:string[];
  try{
    const raw=req.body;
    if(typeof raw==="string"&&raw.length>512)throw Error();
    const data=typeof raw==="string"?JSON.parse(raw):raw;
    if(!data||Object.keys(data).length!==1)throw Error();
    ids=validateProbeIds(data.ids);
  }catch{return res.status(400).json({error:"Lote de vídeos inválido."});}
  return res.status(200).json({rows:await probeYoutube(ids)});
}
