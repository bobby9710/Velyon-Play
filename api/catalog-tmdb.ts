import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import { detailMetadata,metadataHealth,searchMetadata } from "../scripts/metadata.ts";
import type { MetadataProvider } from "../src/metadataSources.ts";

export default async function handler(req:any,res:any){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET")return res.status(405).end();
  const admin=process.env.VELYON_CATALOG_ADMIN_KEY;
  if(!admin||admin.length<32||!catalogAdminAuthorized(req.headers.authorization,admin))return res.status(401).json({error:"Chave de administração inválida."});
  if(req.query.status==="1")return res.json({providers:await metadataHealth(req.query.probe==="1")});
  const {type,title,id,provider="TMDB",artwork}=req.query;
  if(type!=="movie"&&type!=="tv")return res.status(400).end();
  if(!["TMDB","TheTVDB","TVmaze","OMDb"].includes(provider))return res.status(400).end();
  if(id!==undefined?(typeof id!=="string"||!(provider==="OMDb"?/^tt\d{5,12}$/:/^\d{1,10}$/).test(id)):typeof title!=="string"||!title.trim()||title.length>250)return res.status(400).end();
  try{
    if(id===undefined)return res.json({matches:await searchMetadata(type,title.trim())});
    const data=await detailMetadata(provider as Exclude<MetadataProvider,"Fanart.tv">,type,id,fetch,artwork==="1");
    return data?res.json(data):res.status(404).json({error:"Obra não encontrada nesta fonte."});
  }catch{return res.status(502).json({error:"Consulta aos metadados indisponível. Tente outra fonte."})}
}
