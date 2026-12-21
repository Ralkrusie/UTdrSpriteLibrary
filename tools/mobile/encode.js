const table=Uint32Array.from({length:256},(_,n)=>{
 for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;
 return n>>>0;
});
export function crc(bytes,previous=0){
 let c=previous^0xffffffff;
 for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}

const utf8=new TextEncoder();
const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
function chunk(name,data,sequence){
 const start=sequence===undefined?8:12;
 const out=new Uint8Array(start+data.length+4),v=new DataView(out.buffer);
 v.setUint32(0,out.length-12);out.set(utf8.encode(name),4);
 if(sequence!==undefined)v.setUint32(8,sequence);
 out.set(data,start);v.setUint32(out.length-4,crc(out.subarray(4,-4)));
 return out;
}
const endPng=chunk('IEND',new Uint8Array());

function canvasPng(canvas){
 return new Promise((resolve,reject)=>canvas.toBlob(
  blob=>blob?resolve(blob):reject(Error('浏览器无法生成此尺寸的图片')),'image/png'));
}

// Expand pixels a few rows at a time. Repeated rows use PNG's Up filter:
// their difference from the previous row is zero, including the alpha channel.
async function scaledFrame(ctx,repeat){
 const {width,height}=ctx.canvas;
 const stride=1+4*width*repeat,group=stride*repeat;
 const rowsPerChunk=Math.max(1,Math.floor(262144/group));
 const pixels=ctx.getImageData(0,0,width,height).data;
 let y=0;
 const rows=new ReadableStream({
  pull(controller){
   const count=Math.min(rowsPerChunk,height-y);
   const bytes=new Uint8Array(group*count);
   for(let row=0;row<count;row++,y++){
    let at=row*group+1;
    for(let p=y*width*4,end=p+width*4;p<end;p+=4){
     for(let x=0;x<repeat;x++){
      bytes[at++]=pixels[p];bytes[at++]=pixels[p+1];
      bytes[at++]=pixels[p+2];bytes[at++]=pixels[p+3];
     }
    }
    for(let r=1;r<repeat;r++)bytes[row*group+r*stride]=2;
   }
   controller.enqueue(bytes);
   if(y===height)controller.close();
  }
 });
 const compressed=rows.pipeThrough(new CompressionStream('deflate'));
 const ihdr=new Uint8Array(13),v=new DataView(ihdr.buffer);
 v.setUint32(0,width*repeat);v.setUint32(4,height*repeat);
 ihdr[8]=8;ihdr[9]=6; // 8-bit RGBA
 return {ihdr,blocks:[new Uint8Array(await new Response(compressed).arrayBuffer())]};
}

export async function pngFrame(ctx,repeat){
 if(repeat===1)return canvasPng(ctx.canvas);
 const {ihdr,blocks}=await scaledFrame(ctx,repeat);
 return new Blob([signature,chunk('IHDR',ihdr),chunk('IDAT',blocks[0]),endPng],{type:'image/png'});
}

// Only inspect PNGs produced by our canvas. Retain views for this frame only.
async function canvasFrame(canvas){
 const bytes=new Uint8Array(await (await canvasPng(canvas)).arrayBuffer());
 const view=new DataView(bytes.buffer),blocks=[];
 for(let p=8;p<bytes.length;){
  const size=view.getUint32(p);
  if(view.getUint32(p+4)===0x49444154)blocks.push(bytes.subarray(p+8,p+8+size));
  p+=size+12;
 }
 if(!blocks.length)throw Error('PNG 缺少图像数据');
 return {ihdr:bytes.subarray(16,29),blocks};
}

function checkSize(bytes,limit){
 if(bytes>limit)throw Error('导出文件过大，请降低缩放或减少勾选');
}

export function apngEncoder(frameCount,fps,limit){
 if(!frameCount||!Number.isFinite(fps)||fps<.1||fps>120)throw Error('APNG 参数无效');
 // APNG delays are two unsigned 16-bit integers. 60 kHz represents the
 // standard rates exactly. Scale it down for delays longer than one second.
 const timebase=Math.min(60000,Math.floor(fps*60000));
 const ticks=timebase/fps;
 const parts=[];
 let sequence=0,count=0,header,size=endPng.length;
 function write(bytes){
  size+=bytes.length;checkSize(size,limit);
  parts.push(new Blob([bytes]));
 }
 return {
  async add(ctx,repeat){
   const {ihdr,blocks}=repeat===1?await canvasFrame(ctx.canvas):await scaledFrame(ctx,repeat);
   if(!count){
    header=ihdr.slice();
    const control=new Uint8Array(8);
    new DataView(control.buffer).setUint32(0,frameCount);
    write(signature);write(chunk('IHDR',header));write(chunk('acTL',control));
   }else if(!header.every((byte,i)=>byte===ihdr[i]))throw Error('APNG 帧格式不一致');
   // Full-frame source replacement clears pixels that became transparent.
   const ctl=new Uint8Array(26),v=new DataView(ctl.buffer);
   v.setUint32(0,sequence++);ctl.set(header.subarray(0,8),4);
   // Round timestamps rather than rounding the same duration for every frame.
   v.setUint16(20,Math.round((count+1)*ticks)-Math.round(count*ticks));
   v.setUint16(22,timebase);
   write(chunk('fcTL',ctl));
   for(const data of blocks)write(count?chunk('fdAT',data,sequence++):chunk('IDAT',data));
   count++;
  },
  finish(){
   if(count!==frameCount)throw Error('APNG 帧数不完整');
   return new Blob([...parts,endPng],{type:'image/png'});
  }
 };
}

// PNG and GIF are already compressed. Keep the original blobs as stored ZIP
// entries and compute CRCs incrementally, without another copy of each file.
export function zipEncoder(limit){
 const body=[],directory=[];
 let offset=0,dirSize=0;
 return {
  get remaining(){return limit-offset-dirSize-22},
  async add(filename,blob,abort){
   const name=utf8.encode(filename);
   if(name.length>65535)throw Error('导出文件名过长');
   if(directory.length>=65534)throw Error('ZIP 内文件过多，请减少勾选');
   checkSize(30+46+2*name.length+blob.size,this.remaining);
   let sum=0;
   const reader=blob.stream().getReader();
   try{
    while(true){
     abort();
     const {value,done}=await reader.read();
     if(done)break;
     sum=crc(value,sum);
    }
   }finally{reader.releaseLock()}
   const local=new Uint8Array(30+name.length),v=new DataView(local.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
   v.setUint32(14,sum,true);v.setUint32(18,blob.size,true);v.setUint32(22,blob.size,true);
   v.setUint16(26,name.length,true);local.set(name,30);
   const central=new Uint8Array(46+name.length),d=new DataView(central.buffer);
   d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);
   central.set(local.subarray(4,30),6);
   d.setUint32(42,offset,true);central.set(name,46);
   body.push(local,blob);directory.push(central);
   offset+=local.length+blob.size;dirSize+=central.length;
  },
  finish(){
   const end=new Uint8Array(22),v=new DataView(end.buffer);
   v.setUint32(0,0x06054b50,true);v.setUint16(8,directory.length,true);
   v.setUint16(10,directory.length,true);v.setUint32(12,dirSize,true);v.setUint32(16,offset,true);
   return new Blob([...body,...directory,end],{type:'application/zip'});
  }
 };
}
