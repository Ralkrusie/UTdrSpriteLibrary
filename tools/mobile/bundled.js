import {SpriteArchive} from './archive.js';
import {storage} from './storage.js';

// Present only in APKs built with --bundle; each package is installed once.
export async function installBundled(progress){
 for(const pack of window.UTDR_BUNDLED_PACKS||[]){
  const key='bundled:'+pack.sha256;
  if(await storage('settings','get',key))continue;
  progress('正在准备内置素材包：'+pack.name);
  const response=await fetch('./'+pack.file);
  if(!response.ok)throw Error('内置素材包读取失败');
  const file=await response.blob();
  const archive=await SpriteArchive.open(file);
  await archive.verify((n,total)=>progress(`首次导入 ${pack.name} · ${Math.floor(n/total*100)}%`));
  if(!await storage('packs','get',archive.id))await storage('packs','put',{id:archive.id,name:archive.meta.name,file});
  // Write only after the package transaction completes; interrupted imports retry.
  await storage('settings','put',true,key);
 }
}
