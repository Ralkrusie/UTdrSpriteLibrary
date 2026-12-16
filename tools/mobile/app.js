import {isAndroid,nativeExport} from './native.js';
import {SpriteArchive} from './archive.js';
import {storage} from './storage.js';
import {installBundled} from './bundled.js';
import {apng,zip} from './encode.js';
import {gif} from './gif.js';
import {matchingSprites,outputSize} from './browse.js';
const $=id=>document.getElementById(id),scales=[1,2,3,4,5,6,7,8,9,10,15,20],pageSize=36;
let all=[],filtered=[],page=0,selected=new Set(),active=null,images=[],frame=0,playing=false,raf=0,epoch=0,generation=0,busy=false,cancelled=false,downloadURLs=[];
let archive=null,packId='',favorites=new Set(),settings={},packBusy=false;
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
async function detail(v){return v}
async function loadImage(path){if(!path)throw Error('此资源存在缺失帧');const source=archive,url=await source.image(path),i=new Image();try{i.src=url;await i.decode();return i}finally{URL.revokeObjectURL(url)}}
async function thumbnail(img,path,source){try{const url=await source.image(path);if(!img.isConnected){URL.revokeObjectURL(url);return}img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url}catch{img.alt='图片读取失败'}}
function saveSettings(){storage('settings','put',settings,'ui').catch(()=>{$('pack-status').textContent='设置保存失败，请检查存储空间'})}
function favorite(id){favorites.has(id)?favorites.delete(id):favorites.add(id);storage('settings','put',[...favorites],'favorites:'+packId).catch(()=>{$('pack-status').textContent='收藏保存失败'});if($('favorites').checked)filter();else render();if(active)$('favorite-detail').textContent=favorites.has(active.id)?'★':'☆'}
function scaleValue(prefix=''){return +$(prefix+'scale').value || +$(prefix+'custom-scale').value}
function fps(prefix=''){const mode=$(prefix?prefix+'-speed':'speed').value;return mode==='custom'?+$(prefix?prefix+'-fps':'fps').value:+mode}
const historyKey='sprites-'+Date.now();
function showPanel(id){$(id).showModal();try{history.pushState({spritePage:historyKey,layer:id},'')}catch{}}
function closePanel(id){if(history.state?.spritePage===historyKey&&history.state.layer===id)history.back();else $(id).close()}
addEventListener('popstate',event=>{const layer=event.state?.spritePage===historyKey?event.state.layer:null;if($('job').open&&layer!=='job'){cancelled=true;$('job').close()}if($('detail').open&&!['detail','job'].includes(layer))$('detail').close()});
function pause(){playing=false;cancelAnimationFrame(raf);$('play').textContent='播放'}
function fitPreview(){
 const c=$('canvas'),stage=c.parentElement;if(!active||!c.width||!c.height)return;
 const style=getComputedStyle(stage),width=stage.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),height=stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
 let ratio=Math.min(width/c.width,height/c.height);if(ratio<=0)return;
 if(ratio>=1)ratio=Math.max(1,Math.floor(ratio));
 c.style.width=Math.max(1,Math.floor(c.width*ratio))+'px';c.style.height=Math.max(1,Math.floor(c.height*ratio))+'px';
}
new ResizeObserver(fitPreview).observe($('canvas').parentElement);
let waitingForFrame=false;
function dimensions(){
 if(!active)return;
 const scale=scaleValue();
 if(!Number.isFinite(scale)||scale<.25||scale>20){$('dimensions').textContent='缩放范围为 0.25–20×';return}
 const {width,height}=outputSize(active,scale);
 $('dimensions').textContent=`${active.width}×${active.height} · ${scale}× → ${width} × ${height} px`;
}
async function paint(){
 if(!active||!images.length)return;
 const token=generation,index=frame;
 $('scrub').value=index;$('frame').textContent=`帧 ${index} / ${images.length-1}`;
 waitingForFrame=true;
 try{
  // Decode on first use. Keep the same bounded preview budget as before.
  const image=await (images[index]??=loadImage(active.frames[index]));
  if(token!==generation||frame!==index)return;
  const canvas=$('canvas'),ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0);
  $('detail-status').textContent='';$('export').disabled=!active.complete;
 }catch(e){
  if(token!==generation||frame!==index)return;
  images[index]=null;pause();$('export').disabled=true;
  $('canvas').getContext('2d').clearRect(0,0,$('canvas').width,$('canvas').height);
  $('detail-status').textContent=e.message;
 }finally{
  if(token===generation&&frame===index)waitingForFrame=false;
 }
}
function play(){
 pause();const rate=fps();
 if(images.length<2||!$('frame-grid').hidden||!Number.isFinite(rate)||rate<.1||rate>120)return;
 playing=true;$('play').textContent='暂停';epoch=performance.now()-frame*1000/rate;
 function tick(t){
  if(!playing)return;
  const next=Math.floor(Math.max(0,t-epoch)*rate/1000)%images.length;
  if(!waitingForFrame&&next!==frame){frame=next;paint()}
  raf=requestAnimationFrame(tick);
 }
 raf=requestAnimationFrame(tick);
}
const frameGrid=$('frame-grid');
const frameObserver=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(!target.isConnected||!active)continue;
  if(!isIntersecting){target.replaceChildren();continue}
  const path=active.frames[+target.dataset.index];
  if(!path){target.textContent='缺帧';continue}
  const img=node('img');img.alt='';target.replaceChildren(img);thumbnail(img,path,archive);
 }
},{root:frameGrid,rootMargin:'80px 0px'});
function showFrameGrid(open){
 pause();frameObserver.disconnect();frameGrid.replaceChildren();
 $('all-frames').textContent=open?'单帧预览':'全部帧';
 $('all-frames').setAttribute('aria-expanded',String(open));
 frameGrid.hidden=!open;$('player').hidden=open;
 if(!open){fitPreview();return}
 const cards=document.createDocumentFragment();
 for(let i=0;i<images.length;i++){
  const button=node('button'),tile=node('span');
  button.dataset.index=tile.dataset.index=i;
  button.setAttribute('aria-label','第 '+i+' 帧');
  if(i===frame)button.setAttribute('aria-current','true');
  tile.className='tile';button.append(tile,node('span',i));cards.append(button);
  frameObserver.observe(tile);
 }
 frameGrid.append(cards);
 centerFrame();
}
function centerFrame(){
 const current=frameGrid.children[frame];
 if(current)frameGrid.scrollTop+=current.getBoundingClientRect().top-frameGrid.getBoundingClientRect().top-(frameGrid.clientHeight-current.offsetHeight)/2;
}
new ResizeObserver(centerFrame).observe(frameGrid);
$('all-frames').onclick=()=>showFrameGrid(frameGrid.hidden);
frameGrid.onclick=event=>{
 const button=event.target.closest('button');
 if(!button)return;
 frame=+button.dataset.index;showFrameGrid(false);paint();
};
function selection(){$('selected').textContent=selected.size+' 项';$('export-batch').disabled=!selected.size||busy}
const rangeFields=['width','height','frames'].map(id=>({
 key:id==='frames'?'count':id,low:$('min-'+id),high:$('max-'+id),
}));
function filter(){
 const ranges=[];
 let valid=true;
 for(const {key,low,high} of rangeFields){
  const min=low.value===''?0:low.valueAsNumber,max=high.value===''?Infinity:high.valueAsNumber;
  high.setCustomValidity(max<min?'最大值不能小于最小值':'');
  if(!low.validity.valid||!high.validity.valid)valid=false;
  if(low.value||high.value)ranges.push({key,min,max});
 }
 const sort=$('sort').value;
 $('filter-state').textContent=!valid?'范围无效':ranges.length||sort!=='catalog'?'已启用':'';
 filtered=valid?matchingSprites(all,{
  search:$('search').value,chapter:+$('chapter').value,multi:$('multi').checked,
  different:$('different').checked,favorites:$('favorites').checked?favorites:null,ranges,sort,
 }):[];
 page=0;render();
}
for(const {low,high} of rangeFields){low.oninput=filter;high.oninput=filter}
$('sort').onchange=filter;
$('reset-filters').onclick=()=>{
 for(const {low,high} of rangeFields)low.value=high.value='';
 $('sort').value='catalog';filter();
};
function render(){const pages=Math.max(1,Math.ceil(filtered.length/pageSize));$('status').textContent=`${filtered.length.toLocaleString()} 个变体`;$('page').textContent=`${page+1} / ${pages}`;$('prev').disabled=page===0;$('next').disabled=page+1===pages;$('grid').replaceChildren();for(const v of filtered.slice(page*pageSize,(page+1)*pageSize)){const card=node('article');card.className='card'+(favorites.has(v.id)?' favorite':'');const label=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(v.id);check.disabled=!v.complete;check.setAttribute('aria-label','选择 '+v.name);check.onchange=()=>{check.checked?selected.add(v.id):selected.delete(v.id);selection()};label.append(check,node('span',`${v.chapters.length?'Ch'+v.chapters.join('/'):archive.meta.game} · ${v.count} 帧`));const star=node('button',favorites.has(v.id)?'★':'☆');star.className='star';star.setAttribute('aria-label','收藏 '+v.name);star.setAttribute('aria-pressed',favorites.has(v.id));star.onclick=()=>favorite(v.id);const top=node('div');top.className='card-top';top.append(label,star);const button=node('button'),thumb=node('div');thumb.className='thumb';if(v.thumbnail){const img=node('img');thumbnail(img,v.thumbnail,archive);img.loading='lazy';img.alt='';thumb.append(img)}button.append(thumb,node('div',v.name));button.onclick=()=>open(v);card.append(top,button);$('grid').append(card)}selection()}
function open(v){
 generation++;
 active=v;images=[];frame=0;waitingForFrame=false;
 $('export').disabled=true;$('name').textContent=v.name;
 $('favorite-detail').textContent=favorites.has(v.id)?'★':'☆';
 $('detail-status').textContent='正在读取帧…';
 $('canvas').width=1;$('canvas').height=1;
 $('scrub').max=Math.max(0,v.count-1);$('scrub').value=0;
 $('frame').textContent='';$('all-frames').hidden=true;
 for(const id of ['play','back','scrub','forward'])$(id).disabled=true;
 showFrameGrid(false);dimensions();showPanel('detail');
 document.querySelector('#detail .detail-body').scrollTop=0;
 if(!v.count){$('detail-status').textContent='此资源没有位图帧';return}
 if(v.previewPixels>16000000||v.width*v.height>16000000){$('detail-status').textContent='此资源过大，请使用桌面版预览';return}
 images=new Array(v.count);
 for(const id of ['play','back','scrub','forward'])$(id).disabled=v.count<2;
 $('all-frames').hidden=v.count<2;
 $('canvas').width=v.width;$('canvas').height=v.height;fitPreview();
 paint();if(v.complete)play();
}
function abort(){if(cancelled)throw Error('已取消')}
async function exportItems(items,format,scale,rate,current){if(busy)return;if(!Number.isFinite(scale)||scale<.25||scale>20){$('detail-status').textContent=$('status').textContent='缩放范围为 0.25–20×';return}if((format==='gif'||format==='apng')&&(!Number.isFinite(rate)||rate<.1||rate>120)){$('detail-status').textContent=$('status').textContent='FPS 范围为 0.1–120';return}pause();busy=true;cancelled=false;selection();showPanel('job');$('save-all').hidden=true;$('downloads').replaceChildren();$('job-close').hidden=true;$('cancel').hidden=false;for(const url of downloadURLs)URL.revokeObjectURL(url);downloadURLs=[];
 try{
  if(items.length>50)throw Error('手机端每批最多 50 个精灵，请减少勾选');
  let pixels=0;
  for(const v of items){
   if(!v.complete)throw Error(v.name+' 存在缺失帧');
   if(v.previewPixels>16000000)throw Error('此资源原始帧过大，请使用桌面版');
   const {width,height}=outputSize(v,scale);
   pixels+=width*height*(format==='png'?1:v.count);
   if(width>8192||height>8192)throw Error('尺寸过大，请降低缩放');
  }
  if(pixels>16000000)throw Error('本批导出超过手机处理上限，请降低缩放或减少勾选');
  const files=[];let totalBytes=0,done=0;const total=items.reduce((n,v)=>n+(format==='png'?1:v.count),0);$('progress').max=total;$('progress').value=0;
  for(const v of items){abort();const d=await detail(v),indices=format==='png'?[current]:d.frames.map((_,i)=>i),pngs=[],gifFrames=[],prefix=v.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+'_'+(v.chapters.length?'Ch'+v.chapters.join('-'):archive.meta.game)+(format==='gif'||format==='apng'?'_'+rate+'fps':'')+'_'+scale+'x';const canvas=document.createElement('canvas');Object.assign(canvas,outputSize(v,scale));const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
   for(const i of indices){abort();$('job-status').textContent=`正在处理 ${++done}/${total} · ${v.name}`;const image=await loadImage(d.frames[i]);abort();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);if(format==='gif')gifFrames.push(ctx.getImageData(0,0,canvas.width,canvas.height).data);const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('浏览器无法生成此尺寸的图片');totalBytes+=blob.size;if(totalBytes>64000000)throw Error('导出文件过大，请减少本批内容');if(format==='apng')pngs.push(new Uint8Array(await blob.arrayBuffer()));else if(format!=='gif')files.push({name:prefix+'_'+String(i).padStart(4,'0')+'.png',blob});$('progress').value=done;await new Promise(r=>setTimeout(r,0))}
   if(format==='apng')files.push({name:prefix+'.png',blob:apng(pngs,rate)});if(format==='gif')files.push({name:prefix+'.gif',blob:gif(gifFrames,canvas.width,canvas.height,rate)});canvas.width=canvas.height=1;
  }
  abort();const used=new Set();for(const file of files){const original=file.name;let n=2;while(used.has(file.name))file.name=original.replace(/(\.[^.]+)$/,'_'+n+++'$1');used.add(file.name)}if(files.length>1)files.splice(0,files.length,{name:'UTdrSpriteLibrary-export.zip',blob:await zip(files)});for(const file of files){const url=URL.createObjectURL(file.blob);downloadURLs.push(url);const link=node('a','保存 '+file.name);link.href=url;link.download=file.name;link.className='save-file';if(isAndroid)link.onclick=e=>{e.preventDefault();nativeExport(file.blob,file.name,'save').catch(e=>{$('job-status').textContent=e.message})};$('downloads').append(link);const share=node('button','分享文件');const f=new File([file.blob],file.name,{type:file.blob.type});if(isAndroid||navigator.canShare?.({files:[f]})){share.onclick=()=>(isAndroid?nativeExport(file.blob,file.name,'share'):navigator.share({files:[f]})).catch(e=>{if(e.name!=='AbortError')$('job-status').textContent='分享失败，可使用保存链接'});$('downloads').append(share)}}
  $('save-all').hidden=files.length<2;$('job-status').textContent=`已生成 ${files.length} 个文件。`;

 }catch(e){$('job-status').textContent=e.message}finally{busy=false;selection();$('cancel').hidden=true;$('job-close').hidden=false}
}
for(const id of ['scale','batch-scale'])for(const n of scales){const o=node('option',n+'×');o.value=n;$(id).append(o);$(id).value='5'}
for(const prefix of ['','batch-']){const speed=$(prefix+'speed'),custom=$(prefix+'fps');speed.onchange=()=>{custom.hidden=speed.value!=='custom';if(!prefix)play()};custom.oninput=()=>{if(!prefix)play()}}
$('play').onclick=()=>playing?pause():play();$('scrub').oninput=()=>{pause();frame=+$('scrub').value;paint()};for(const [id,delta]of[['back',-1],['forward',1]])$(id).onclick=()=>{if(!images.length)return;pause();frame=(frame+delta+images.length)%images.length;paint()};$('close').onclick=()=>closePanel('detail');$('detail').oncancel=e=>{e.preventDefault();closePanel('detail')};$('detail').onclose=()=>{generation++;showFrameGrid(false);images=[];active=null};let resumePlayback=false;document.addEventListener('visibilitychange',()=>{if(document.hidden){resumePlayback=playing;pause()}else if(resumePlayback&&$('detail').open&&!$('job').open){resumePlayback=false;play()}});
$('export').onclick=()=>active&&exportItems([active],$('format').value,scaleValue(),fps(),frame);$('export-batch').onclick=()=>exportItems(all.filter(v=>selected.has(v.id)),$('batch-format').value,scaleValue('batch-'),fps('batch'));$('cancel').onclick=()=>{cancelled=true;$('job-status').textContent='正在取消…'};$('job').oncancel=e=>{e.preventDefault();cancelled=true;closePanel('job')};$('job-close').onclick=()=>closePanel('job');$('save-all').onclick=async()=>{const links=[...$('downloads').querySelectorAll('a')];$('save-all').disabled=true;for(const link of links){if(!$('job').open)break;link.click();await new Promise(r=>setTimeout(r,350))}$('save-all').disabled=false;$('job-status').textContent='已请求逐张下载；若浏览器拦截，可点击下方单张保存。'};$('select-page').onclick=()=>{filtered.slice(page*pageSize,(page+1)*pageSize).filter(v=>v.complete).forEach(v=>selected.add(v.id));render()};$('clear').onclick=()=>{selected.clear();render()};$('prev').onclick=()=>{page--;render()};$('next').onclick=()=>{page++;render()};for(const id of ['search','chapter','multi','different','favorites'])$(id).addEventListener(id==='search'?'input':'change',filter);

function showPackSummary({meta,all}){
 let complete=0,partial=0,noBitmap=0;
 for(const sprite of all){
  if(sprite.complete)complete++;
  else if(sprite.thumbnail)partial++;
  else noBitmap++;
 }
 const usable=complete?'完整可用 '+complete:'没有完整可用的精灵';
 const info=[meta.game,meta.version,meta.language,all.length+' 个精灵'].filter(Boolean).join(' · ');
 const status=$('pack-status');
 status.replaceChildren(info,document.createElement('br'),node('span',usable),' · ',
  node('span','部分缺帧 '+partial),' · ',node('span','无位图 '+noBitmap));
}
async function mount(record){
 const candidate=await SpriteArchive.open(record.file),savedFavorites=await storage('settings','get','favorites:'+record.id);
 pause();generation++;active=null;images=[];selected.clear();archive=candidate;packId=record.id;favorites=new Set(savedFavorites||[]);all=archive.all;
 if(settings.multi===undefined)$('multi').checked=all.some(item=>item.count>1);
 $('chapter').replaceChildren(new Option('全部章节','0'));for(const ch of [...new Set(all.flatMap(v=>v.chapters))].sort((a,b)=>a-b))$('chapter').append(new Option('第 '+ch+' 章',ch));
 showPackSummary(archive);settings.pack=packId;saveSettings();filter();
}
async function packList(){const records=await storage('packs','getAll');$('packs').replaceChildren(...records.map(p=>new Option(p.name,p.id)));$('packs').value=packId;$('packs').disabled=!records.length;$('remove-pack').disabled=!records.length;return records}
async function importPack(file){if(packBusy||!file)return;packBusy=true;$('import-pack').disabled=true;$('packs').disabled=true;$('remove-pack').disabled=true;
 try{$('pack-status').textContent='正在校验素材包…';const candidate=await SpriteArchive.open(file);const started=performance.now();await candidate.verify((n,total)=>{$('pack-status').textContent=`校验 ${Math.floor(n/total*100)}% · ${n.toLocaleString()} / ${total.toLocaleString()} · ${Math.floor((performance.now()-started)/1000)} 秒`});$('pack-status').textContent='校验完成，正在保存到本机…';
 let record=await storage('packs','get',candidate.id),duplicate=!!record;
 if(!record){record={id:candidate.id,name:candidate.meta.name,file};await storage('packs','put',record)}
 if(duplicate&&archive&&record.id===packId)showPackSummary(archive);
 else await mount(record);
 if(duplicate)$('pack-status').append(' · 此素材包已导入');
 navigator.storage?.persist?.().catch(()=>{});
 }catch(e){$('pack-status').textContent=e.name==='QuotaExceededError'?'空间不足，请移除不用的素材包后重试':e.message}finally{packBusy=false;$('import-pack').disabled=false;$('pack-input').value='';await packList()}
}
$('import-pack').onclick=()=>$('pack-input').click();$('pack-input').onchange=e=>importPack(e.target.files[0]);
$('packs').onchange=async()=>{if(packBusy)return;packBusy=true;try{await mount(await storage('packs','get',$('packs').value))}catch(e){$('pack-status').textContent=e.message}finally{packBusy=false}};
$('remove-pack').onclick=async()=>{if(packBusy||!packId||!confirm('移除此设备保存的素材包？原始 ZIP 和收藏会保留。'))return;packBusy=true;try{await storage('packs','delete',packId);archive=null;packId='';all=[];selected.clear();filter();const records=await packList();if(records.length)await mount(records[0]);else{$('pack-status').textContent='导入桌面版导出的 ZIP 素材包';settings.pack='';saveSettings()}await packList()}catch(e){$('pack-status').textContent=e.message}finally{packBusy=false}};
$('favorite-detail').onclick=()=>active&&favorite(active.id);
const remember=['scale','custom-scale','speed','fps','format','batch-scale','batch-custom-scale','batch-speed','batch-fps','batch-format','card-size','multi','different','favorites'];
for(const prefix of ['','batch-']){
 const option=new Option('自定义缩放','custom');$(prefix+'scale').append(option);
 $(prefix+'scale').addEventListener('change',()=>{$(prefix+'custom-scale').hidden=$(prefix+'scale').value!=='custom';if(!prefix)dimensions()});
 $(prefix+'custom-scale').oninput=()=>{if(!prefix)dimensions()};
}
function cardSize(){document.documentElement.style.setProperty('--card-size',$('card-size').value+'px')}
for(const id of remember)$(id).addEventListener('change',()=>{const e=$(id);if(e.type==='number'&&(!e.value||!e.checkValidity()))return;settings[id]=e.type==='checkbox'?e.checked:e.value;saveSettings();if(id==='card-size')cardSize()});
if(!isAndroid){
let installPrompt;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false});
$('install').onclick=async()=>{await installPrompt?.prompt();installPrompt=null;$('install').hidden=true};
}
async function init(){
 $('retry').hidden=true;
 packBusy=true;$('import-pack').disabled=true;$('packs').disabled=true;$('remove-pack').disabled=true;
 try{await installBundled(message=>$('pack-status').textContent=message)}catch(e){$('pack-status').textContent='内置素材包导入失败：'+e.message;$('retry').hidden=false;$('retry').onclick=init;packBusy=false;return}
 packBusy=false;$('import-pack').disabled=false;
 try{settings=await storage('settings','get','ui')||{};for(const id of remember)if(settings[id]!==undefined){const e=$(id);if(e.type==='checkbox')e.checked=settings[id];else e.value=settings[id]}
 for(const prefix of ['','batch-']){$(prefix+'fps').hidden=$(prefix+'speed').value!=='custom';$(prefix+'custom-scale').hidden=$(prefix+'scale').value!=='custom'}cardSize();
 const records=await packList(),record=records.find(r=>r.id===settings.pack)||records[0];if(record){await mount(record);await packList()}else filter();
 }catch(e){$('pack-status').textContent='本地存储不可用：'+e.message}
 if(isAndroid){document.querySelector('body > footer')?.remove();return}
 if('serviceWorker' in navigator&&isSecureContext){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('offline-status').textContent='离线资源已就绪 · 可添加到主屏幕'}catch{$('offline-status').textContent='离线资源准备失败，请联网刷新重试'}}else $('offline-status').textContent='请通过 HTTPS 打开，以启用安装和离线';
}
init();

document.getElementById('open-help').onclick=()=>document.getElementById('help').showModal();
document.getElementById('close-help').onclick=()=>document.getElementById('help').close();
