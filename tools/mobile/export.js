import {outputSize} from './browse.js';
import {apngEncoder,pngFrame,zipEncoder} from './encode.js';
import {gifEncoder} from './gif.js';

export const maxFramePixels=16000000;
const maxExportBytes=64000000;

function outputName(v,game,format,rate,scale){
 const safe=v.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
 const chapter=v.chapters.length?'Ch'+v.chapters.join('-'):game;
 const speed=format==='gif'||format==='apng'?'_'+rate+'fps':'';
 return safe+'_'+chapter+speed+'_'+scale+'x';
}

// The number of output files is known before decoding. Start the ZIP on the
// first file so we never need a second pass over all encoded frames.
function outputFiles(count,abort){
 if(count>65534)throw Error('ZIP 内文件过多，请减少勾选');
 const zip=count>1?zipEncoder(maxExportBytes):null,used=new Set();
 let single;
 return {
  get remaining(){return zip?zip.remaining:maxExportBytes},
  async add(name,blob){
   abort();
   if(!zip){
    if(blob.size>maxExportBytes)throw Error('导出文件过大，请降低缩放');
    single={name,blob};return;
   }
   const original=name;
   for(let n=2;used.has(name);n++)name=original.replace(/(\.[^.]+)$/,'_'+n+'$1');
   used.add(name);
   await zip.add(name,blob,abort);
  },
  finish(){
   abort();
   return zip?{name:'UTdrSpriteLibrary-export.zip',blob:zip.finish()}:single;
  }
 };
}

async function drawFrame(ctx,archive,path,width,height,scale,abort){
 const png=new Blob([await archive.bytes(path)],{type:'image/png'});
 abort();
 const image=await createImageBitmap(png);
 try{
  abort();
  // Fractional scaling and mismatched source sizes retain canvas rounding.
  const repeat=Number.isInteger(scale)&&image.width*scale===width&&image.height*scale===height?scale:1;
  const w=width/repeat,h=height/repeat;
  if(ctx.canvas.width!==w||ctx.canvas.height!==h){ctx.canvas.width=w;ctx.canvas.height=h}
  ctx.imageSmoothingEnabled=false;
  ctx.clearRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
  return repeat;
 }finally{image.close()}
}

export async function exportSprites(archive,items,{format,scale,rate,current},abort,progress){
 if(!items.length)throw Error('请先选择精灵');
 if(items.length>50)throw Error('手机端每批最多 50 个精灵，请减少勾选');
 let total=0,done=0;
 for(const v of items){
  if(!v.complete)throw Error(v.name+' 存在缺失帧');
  if(v.maxFramePixels>maxFramePixels)throw Error('原始单帧过大，请使用桌面版');
  const {width,height}=outputSize(v,scale);
  if(width>8192||height>8192||width*height>maxFramePixels)throw Error('单帧尺寸过大，请降低缩放');
  total+=format==='png'?1:v.count;
 }
 const files=outputFiles(format==='png-all'?total:items.length,abort);
 const canRepeat=format==='gif'||typeof CompressionStream==='function';
 for(const v of items){
  abort();
  const prefix=outputName(v,archive.meta.game,format,rate,scale);
  const {width,height}=outputSize(v,scale);
  const gif=format==='gif'?gifEncoder(width,height,rate,files.remaining):null;
  const apng=format==='apng'?apngEncoder(v.count,rate,files.remaining):null;
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('无法创建导出画布，请关闭其他应用后重试');
  try{
   const first=format==='png'?current:0,end=format==='png'?first+1:v.count;
   progress(done,total,v.name);
   for(let i=first;i<end;i++){
    abort();
    const repeat=await drawFrame(ctx,archive,v.frames[i],width,height,canRepeat?scale:1,abort);
    if(gif)gif.add(ctx.getImageData(0,0,canvas.width,canvas.height),repeat);
    else if(apng)await apng.add(ctx,repeat);
    else await files.add(prefix+'_'+String(i).padStart(4,'0')+'.png',await pngFrame(ctx,repeat));
    abort();
    progress(++done,total,v.name);
    await new Promise(resolve=>setTimeout(resolve,0));
   }
   abort();
   if(gif)await files.add(prefix+'.gif',gif.finish());
   if(apng)await files.add(prefix+'.png',apng.finish());
  }finally{canvas.width=canvas.height=1}
 }
 return files.finish();
}
