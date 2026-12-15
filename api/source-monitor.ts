import { createHash } from "node:crypto";
import { MongoBulkWriteError, MongoClient } from "mongodb";
import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";
import { summarizeSources, validateTelemetry, type SourceSummary } from "../src/sourceTelemetry.ts";

type DaySummary = SourceSummary & {_id:string; day:string; expiresAt:Date};
let client: MongoClient | undefined;
let ttl: Promise<string> | undefined;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control","no-store");
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).end();
  const admin = process.env.VELYON_CATALOG_ADMIN_KEY;
  if (req.method === "GET" && (!admin || admin.length < 32 || !catalogAdminAuthorized(req.headers.authorization,admin))) {
    return res.status(401).json({error:"Chave de administração inválida."});
  }
  if (req.method === "POST" && req.headers.origin !== "https://" + req.headers.host) return res.status(403).end();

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
    const collection = client.db("velyon_play").collection<DaySummary>("preview_source_monitor");
    if (req.method === "GET") {
      const firstDay = new Date(Date.now()-6*86400000).toISOString().slice(0,10);
      const rows = await collection.aggregate([
        {$match:{day:{$gte:firstDay}}},
        {$group:{_id:{source:"$source",platform:"$platform"},
          starts:{$sum:"$starts"}, failures:{$sum:"$failures"}, stalls:{$sum:"$stalls"},
          timingCount:{$sum:"$timingCount"}, timingTotal:{$sum:"$timingTotal"}}},
        {$sort:{failures:-1,stalls:-1,starts:-1}}, {$limit:100},
        {$project:{_id:0,source:"$_id.source",platform:"$_id.platform",starts:1,failures:1,stalls:1,timingCount:1,timingTotal:1}},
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
      await collection.bulkWrite(groups.map(({source,platform,...counts}) => {
        // A finite number of slots prevents arbitrary domain names from growing storage without bound.
        const slot = createHash("sha256").update(platform + ":" + source).digest().readUInt16BE() % 2048;
        return {updateOne:{
          filter:{_id:day + ":" + slot,source,platform},
          update:{$setOnInsert:{day,expiresAt,source,platform},$inc:counts},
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
