// A deterministic transaction double. It is intentionally NOT a MongoDB emulator;
// the same contract suite runs against a real replica set in the catalog CI job.
import {BSON} from "mongodb";
const copy=v=>BSON.deserialize(BSON.serialize({v},{ignoreUndefined:true})).v;
const get=(row,key)=>key.split(".").reduce((v,k)=>v?.[k],row);
function matches(row,filter={}){
  return Object.entries(filter).every(([key,value])=>{
    if(key==="$or")return value.some(f=>matches(row,f));
    const found=get(row,key);
    if(value&&typeof value==="object"){
      if("$in" in value)return value.$in.includes(found);
      if("$gt" in value)return found>value.$gt;
      if("$ne" in value)return found!==value.$ne;
      if("$exists" in value)return (found!==undefined)===value.$exists;
    }
    return found===value;
  });
}

export function memoryDatabase(){
  let collections=new Map(),indexMap=new Map(),sequence=0,queue=Promise.resolve(),backup;
  const all=name=>{
    if(!collections.has(name))collections.set(name,[]);
    return collections.get(name);
  };
  const dirty=()=>{
    if(backup===undefined)backup=Symbol("outside");
    if(backup===null)backup=new Map(collections);
  };
  function verify(name,rows){
    const indexes=[{key:{_id:1},unique:true},...(indexMap.get(name)??[]).filter(i=>i.unique)];
    for(const index of indexes){
      const seen=new Set();
      for(const row of rows){
        if(index.partialFilterExpression&&!matches(row,index.partialFilterExpression))continue;
        const key=JSON.stringify(Object.keys(index.key).map(k=>get(row,k)));
        if(seen.has(key))throw Error("Duplicate key in fixture");
        seen.add(key);
      }
    }
  }
  function set(name,rows){dirty();verify(name,rows);collections.set(name,rows)}
  const collection=name=>({
    async createIndex(key,options){indexMap.set(name,[...(indexMap.get(name)??[]),{key,...options}]);return options.name},
    async createIndexes(indexes){indexMap.set(name,[...(indexMap.get(name)??[]),...indexes]);verify(name,all(name));return indexes.map(i=>i.name)},
    async indexes(){return indexMap.get(name)??[]},
    async findOne(filter){const row=all(name).find(r=>matches(r,filter));return row?copy(row):null},
    async countDocuments(filter){return all(name).filter(r=>matches(r,filter)).length},
    find(filter,options={}){
      let rows=all(name).filter(r=>matches(r,filter));
      const result=()=>rows.map(r=>{const c=copy(r);if(options.projection?._id===0)delete c._id;return c});
      return {
        sort(fields){rows.sort((a,b)=>{
          for(const [k,d] of Object.entries(fields)){const x=get(a,k),y=get(b,k);if(x!==y)return (x<y?-1:1)*d}return 0;
        });return this},
        limit(n){rows=rows.slice(0,n);return this},batchSize(){return this},
        async toArray(){return result()},async close(){},async *[Symbol.asyncIterator](){yield* result()}
      };
    },
    async replaceOne(filter,replacement,options={}){
      const rows=all(name),i=rows.findIndex(r=>matches(r,filter));
      if(i<0&&!options.upsert)return {matchedCount:0,upsertedCount:0};
      const row=copy({...replacement,_id:replacement._id??rows[i]?._id??filter._id??String(++sequence)});
      set(name,i<0?[...rows,row]:rows.map((r,n)=>n===i?row:r));
      return {matchedCount:i<0?0:1,upsertedCount:i<0?1:0};
    },
    async updateOne(filter,op,options={}){
      const rows=all(name),i=rows.findIndex(r=>matches(r,filter));
      if(i<0&&!options.upsert)return {matchedCount:0,upsertedCount:0};
      const row=copy({...i<0?{...filter,...op.$setOnInsert}:rows[i],...op.$set});
      set(name,i<0?[...rows,row]:rows.map((r,n)=>n===i?row:r));
      return {matchedCount:i<0?0:1,upsertedCount:i<0?1:0};
    },
    async insertOne(row){return this.insertMany([row])},
    async insertMany(rows){set(name,[...all(name),...rows.map(r=>copy({...r,_id:r._id??String(++sequence)}))]);return {insertedCount:rows.length}},
    async deleteOne(filter){const rows=all(name),i=rows.findIndex(r=>matches(r,filter));if(i>=0)set(name,rows.filter((_,n)=>n!==i));return {deletedCount:i>=0?1:0}},
    async deleteMany(filter){const rows=all(name);set(name,rows.filter(r=>!matches(r,filter)));return {deletedCount:rows.length-all(name).length}},
    async bulkWrite(operations){
      const remove=operations.map(op=>op.deleteOne.filter),keys=new Set(remove.map(r=>JSON.stringify([r.scope,r.group,r.key])));
      set(name,all(name).filter(r=>!keys.has(JSON.stringify([r.scope,r.group,r.key]))));
      return {};
    }
  });
  const db={collection,async dropDatabase(){collections.clear();indexMap.clear()}};
  const client={
    db:()=>db,async close(){},
    withSession(fn){return fn({withTransaction(work){
      const run=queue.then(async()=>{
        backup=null;
        try{return await work()}catch(error){if(backup instanceof Map)collections=backup;throw error}finally{backup=undefined}
      });
      queue=run.catch(()=>{});return run;
    }})}
  };
  return {client,db};
}
