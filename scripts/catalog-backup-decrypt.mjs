// Run only on a trusted operator computer; keep the result outside the repo.
import {readFile,writeFile} from "node:fs/promises";
import {backupKey,unseal,fingerprint} from "./catalog-production-cutover.mjs";
try{
  const [input,output]=process.argv.slice(2);
  if(!input||!output)throw Error();
  const key=backupKey(process.env.VELYON_CATALOG_BACKUP_KEY);
  const snapshot=unseal(JSON.parse(await readFile(input,"utf8")),key);key.fill(0);
  await writeFile(output,JSON.stringify(snapshot,null,2)+"\n",{mode:0o600,flag:"wx"});
  console.log(JSON.stringify({revision:snapshot.revision,items:snapshot.items.length,fingerprint:fingerprint(snapshot)}));
}catch{console.error("Não foi possível decifrar o backup. Verifique chave, arquivo e destino (não sobrescreve).");process.exitCode=1;}
