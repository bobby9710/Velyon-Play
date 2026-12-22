/** Disk-backed conversion state. Files are kept only while an upload is pending. */
const folderName="velyon-converter-v3";
export const smartMkvLimit=10*1024**3;
export const smartMp4Limit=5*1024**3;
export async function conversionFolder(){
  if(!navigator.storage?.getDirectory)throw Error("Este navegador não possui armazenamento temporário para MKV grandes.");
  return (await navigator.storage.getDirectory()).getDirectoryHandle(folderName,{create:true});
}
