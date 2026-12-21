// GIF89a, local 256-entry palettes and transparent index zero.
const u16=n=>[n&255,n>>8&255];
const text=s=>Array.from(s,c=>c.charCodeAt(0));

function indexed(rgba){
 const colors=new Map(),palette=new Uint8Array(768),indices=new Uint8Array(rgba.length/4);
 for(let p=0;p<rgba.length;p+=4){
  if(rgba[p+3]<128)continue;
  const rgb=rgba[p]<<16|rgba[p+1]<<8|rgba[p+2];
  let code=colors.get(rgb);
  if(!code){
   if(colors.size===255){
    // Same 6x6x6 fallback as before. Re-index all opaque pixels.
    for(let r=0;r<6;r++)for(let g=0;g<6;g++)for(let b=0;b<6;b++)
     palette.set([r*51,g*51,b*51],(1+r*36+g*6+b)*3);
    for(let q=0;q<rgba.length;q+=4)if(rgba[q+3]>=128)
     indices[q/4]=1+Math.round(rgba[q]/51)*36+Math.round(rgba[q+1]/51)*6+Math.round(rgba[q+2]/51);
    break;
   }
   code=colors.size+1;colors.set(rgb,code);
   palette[code*3]=rgba[p];palette[code*3+1]=rgba[p+1];palette[code*3+2]=rgba[p+2];
  }
  indices[p/4]=code;
 }
 return {palette,indices};
}

// A single reusable LZW dictionary. The key combines a 12-bit prefix and an
// 8-bit symbol. Only clear occupied slots when resetting a full dictionary.
function lzwEncoder(write){
 const codes=new Uint16Array(4096*256),keys=new Uint32Array(4096);
 const bytes=new Uint8Array(65536);
 return (pixels,width,height,repeat)=>{
  let used=0,acc=0,bits=0,size=9,next=258;
  function emit(code){
   acc|=code<<bits;bits+=size;
   while(bits>=8){
    // Every 256-byte block has one size byte and up to 255 data bytes.
    if(used===bytes.length){write(bytes);used=0}
    if((used&255)===0)bytes[used++]=255;
    bytes[used++]=acc&255;
    acc>>>=8;bits-=8;
   }
  }
  function reset(){
   while(next>258)codes[keys[--next]]=0;
   size=9;
  }
  function emitPrefix(prefix){
   emit(prefix);
   // The decoder adds an entry only after reading the next prefix.
   if(size<12&&next===(1<<size))size++;
  }
  emit(256);
  let prefix=pixels[0];
  const row=new Uint8Array(width*repeat);
  for(let y=0;y<height;y++){
   if(repeat===1)row.set(pixels.subarray(y*width,(y+1)*width));
   else for(let x=0;x<width;x++)row.fill(pixels[y*width+x],x*repeat,(x+1)*repeat);
   for(let dy=0;dy<repeat;dy++){
    for(let x=y===0&&dy===0?1:0;x<row.length;x++){
     const symbol=row[x],key=prefix<<8|symbol,match=codes[key];
     if(match){prefix=match;continue}
     emitPrefix(prefix);
     if(next<4096){keys[next]=key;codes[key]=next++}
     else {emit(256);reset()}
     prefix=symbol;
    }
   }
  }
  emitPrefix(prefix);emit(257);reset();
  if(bits){size=8-bits;emit(0)} // Pad the last partial byte with zeros.
  if(used&255)bytes[used&~255]=(used&255)-1;
  write(bytes.subarray(0,used));
  write(Uint8Array.of(0));
 };
}

export function gifEncoder(width,height,fps,byteLimit){
 if(!Number.isFinite(fps)||fps<.1||fps>120)throw Error('GIF 参数无效');
 const parts=[],chunk=new Uint8Array(65536);
 let count=0,remaining=byteLimit,used=0;
 function write(bytes){
  remaining-=bytes.length;
  if(remaining<0)throw Error('GIF 文件过大，请降低缩放或减少勾选');
  // Coalesce small headers, palettes and blocks. Snapshot each full chunk
  // before reusing its storage, even if the animation has thousands of frames.
  for(let offset=0;offset<bytes.length;){
   const n=Math.min(chunk.length-used,bytes.length-offset);
   chunk.set(bytes.subarray(offset,offset+n),used);
   used+=n;offset+=n;
   if(used===chunk.length){parts.push(new Blob([chunk]));used=0}
  }
 }
 const encode=lzwEncoder(write);
 write(new Uint8Array([...text('GIF89a'),...u16(width),...u16(height),0x80,0,0,0,0,0,0,0,0,0x21,0xff,11,...text('NETSCAPE2.0'),3,1,0,0,0]));
 return {
  add(image,repeat=1){
   if(image.width*repeat!==width||image.height*repeat!==height)throw Error('GIF 帧尺寸不一致');
   const {palette,indices}=indexed(image.data);
   const delay=Math.max(1,Math.round((count+1)*100/fps)-Math.round(count*100/fps));
   write(new Uint8Array([0x21,0xf9,4,9,...u16(delay),0,0,0x2c,0,0,0,0,...u16(width),...u16(height),0x87]));
   write(palette);write(Uint8Array.of(8));
   encode(indices,image.width,image.height,repeat);
   count++;
  },
  finish(){
   if(!count)throw Error('GIF 缺少帧');
   write(Uint8Array.of(0x3b));
   if(used)parts.push(chunk.subarray(0,used));
   return new Blob(parts,{type:'image/gif'});
  }
 };
}
