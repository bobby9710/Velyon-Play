import { createHash } from "node:crypto";
import { MongoBulkWriteError, MongoClient } from "mongodb";
import {readAccount,isAccountOrigin} from "../scripts/account-session.ts";
import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import {validateLivePriorities,type LivePrioritySnapshot} from "../src/sharedLivePriority.ts";
import { summarizeSources, validateTelemetry, type SourceSummary } from "../src/sourceTelemetry.ts";

type DaySummary = SourceSummary & {_id:string; day:string; expiresAt:Date};
let client: MongoClient | undefined;
let ttl: Promise<string> | undefined;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control","no-store");
  if (req.query?.mode === "live-priorities") return priorities(req,res);
  if (process.env.VERCEL_ENV !== "preview" && !(process.env.VERCEL_ENV === "production" && process.env.VELYON_LIVE_MONITOR_ENABLED === "1")) return res.status(404).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).end();
  const admin = process.env.VELYON_CATALOG_ADMIN_KEY;
  if (req.method === "GET" && (!admin || admin.length < 32 || !catalogAdminAuthorized(req.headers.authorization,admin))) {
    return res.status(401).json({error:"Chave de administração inválida."});
  }
  if (req.method === "POST" && req.headers.origin !== "https://" + req.headers.host) return res.status(403).end();

  if(req.method==="POST"&&process.env.VERCEL_ENV==="production"&&(!readAccount(req.headers.cookie)||!isAccountOrigin(req.headers.origin,req.headers.host)))return res.status(401).end();
  let groups: SourceSummary[] = [];
  if (req.method === "POST") {
    try {
      const data = req.body;
      if (typeof data === "string" && data.length > 8192) throw new Error();
      groups = summarizeSources(validateTelemetry(typeof data === "string" ? JSON.parse(data) : data));
    } catch { return res.status(400).end(); }
  }
  const uri = process.env.VELYON_MONGODB_URI?.trim();
  if (!uri) return res.status(503).json({error:"MongoDB indisponível nesta prévia."});
  try {
    client ??= new MongoClient(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:3});
    const collection = client.db("velyon_play").collection<DaySummary>(process.env.VERCEL_ENV === "production"?"live_source_monitor":"preview_source_monitor");
    if (req.method === "GET") {
      const firstDay = new Date(Date.now()-6*86400000).toISOString().slice(0,10);
      const rows = await collection.aggregate([
        {$match:{day:{$gte:firstDay}}},
        {$group:{_id:{source:"$source",platform:"$platform",channel:"$channel",sourceId:"$sourceId"},
          starts:{$sum:"$starts"}, failures:{$sum:"$failures"}, stalls:{$sum:"$stalls"},
          timingCount:{$sum:"$timingCount"}, timingTotal:{$sum:"$timingTotal"}}},
        {$sort:{failures:-1,stalls:-1,starts:-1}}, {$limit:100},
        {$project:{_id:0,source:"$_id.source",platform:"$_id.platform",channel:"$_id.channel",sourceId:"$_id.sourceId",starts:1,failures:1,stalls:1,timingCount:1,timingTotal:1}},
      ],{maxTimeMS:5000}).toArray();
      return res.json({rows});
    }
    ttl ??= collection.createIndex({expiresAt:1},{expireAfterSeconds:0}).catch(error => {
      ttl = undefined;
      throw error;
    });
    await ttl;
    const day = new Date().toISOString().slice(0,10);
    const expiresAt = new Date(Date.parse(day) + 7*86400000);
    try {
      await collection.bulkWrite(groups.map(({source,platform,channel,sourceId,...counts}) => {
        // A finite number of slots prevents arbitrary domain names from growing storage without bound.
        const slot = createHash("sha256").update(JSON.stringify([platform,source,channel,sourceId])).digest().readUInt16BE() % 2048;
        return {updateOne:{
          filter:{_id:day + ":" + slot,source,platform,channel:channel??null,sourceId:sourceId??null},
          update:{$setOnInsert:{day,expiresAt,source,platform,...(channel?{channel,sourceId}:{})},$inc:counts},
          upsert:true,
        }};
      }),{ordered:false});
    } catch (error) {
      if (!(error instanceof MongoBulkWriteError) || !error.writeErrors.length ||
          error.writeErrors.some(entry => entry.code !== 11000)) throw error;
    }
    return res.status(204).end();
  } catch {
    return res.status(503).json({error:"Monitoramento indisponível no momento."});
  }
}

async function priorities(req:any,res:any){
 if(!["preview","production"].includes(process.env.VERCEL_ENV||""))return res.status(404).end();
 if(!["GET","PUT"].includes(req.method))return res.status(405).end();
 const admin=process.env.VELYON_CATALOG_ADMIN_KEY;
 if(req.method==="PUT"&&(!admin||admin.length<32||!catalogAdminAuthorized(req.headers.authorization,admin)))return res.status(401).end();
 let requested:LivePrioritySnapshot|undefined;
 if(req.method==="PUT"){
  try{
   if(typeof req.body==="string"&&req.body.length>100000)throw Error();
   requested=validateLivePriorities(typeof req.body==="string"?JSON.parse(req.body):req.body);
  }catch{return res.status(400).json({error:"Prioridades inválidas."})}
 }
 const uri=process.env.VELYON_MONGODB_URI?.trim();
 if(!uri)return res.status(503).end();
 try{
  client??=new MongoClient(uri,{serverSelectionTimeoutMS:5000,maxPoolSize:3});
  const collection=client.db("velyon_play").collection<LivePrioritySnapshot&{_id:string}>("live_source_priorities");
  const _id=process.env.VERCEL_ENV==="production"?"production":"preview";
  if(requested){
   try{
    const {revision,rows}=requested;
    const result=await collection.updateOne({_id,revision},{$set:{rows},$inc:{revision:1}},{upsert:revision===0});
    if(!result.matchedCount&&!result.upsertedCount)return res.status(409).end();
    return res.json({revision:revision+1,rows});
   }catch(error){if((error as {code?:number}).code===11000)return res.status(409).end();throw error}
  }
  const data=await collection.findOne({_id});
  return res.json(data?validateLivePriorities(data):{revision:0,rows:[]});
 }catch{return res.status(503).json({error:"Prioridades compartilhadas indisponíveis."})}
}
