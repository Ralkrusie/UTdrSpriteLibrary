'use strict';
let active=null, frame=0, playing=false;
let ticket=0, raf=0, complete=false, mixedSize=false, frameWidth=1, frameHeight=1;
let previewWidth=1, previewHeight=1;
const canvas=$('canvas'), stage=$('stage'), frameGrid=$('frame-grid');
const cache=new Map();
let columnPreference=null, gridScale=1;

const gameSpeedMenu=createGameSpeedMenu($('detail-speed'),$('detail-fps'),$('game-fps-hint'),$('detail-custom-label'),' FPS',()=>{
  // A first lookup may finish after the animation has already started.
  if(playing)play();
  updateDetailOptions();
});
function refreshGameSpeeds(opening=false){
  const pkg=libraryInfo.packages.find(p=>p.id===currentPackage);
  gameSpeedMenu.update($('game-fps').checked,pkg,active,+$('chapter').value||null,opening);
}
$('chapter').addEventListener('change',()=>refreshGameSpeeds());

function detailFps(){
  const fps=$('detail-fps').valueAsNumber;
  return !validFps(fps)&&$('detail-format').value.startsWith('png')?3.75:fps;
}

function detailEligible(){
  return !!active&&complete&&scaleValue(true)!==null&&validFps(detailFps())&&
    (active.frames.length>=2||$('detail-format').value.startsWith('png'));
}

function updateDetailOptions(){
  syncScale(true);
  $('detail-custom-label').hidden=$('detail-speed').value!=='custom';
  $('export-one').disabled=exportBusy()||!detailEligible();
  $('open-folder').disabled=exportBusy()||!active||!complete;
  if(!active)return;
  const format=$('detail-format').value, scale=scaleValue(true);
  // PNG scales individual frames. Animation encoders pad them to the largest frame.
  const current=format.startsWith('png')?active.frames[frame]:null;
  const w=current?.width||frameWidth, h=current?.height||frameHeight;
  const width=scaledPixels(w,scale??1), height=scaledPixels(h,scale??1);
  canvas.style.width=width+'px';
  canvas.style.height=height+'px';
  if(!frameGrid.hidden&&gridScale!==(scale??1))layoutGrid();
  if(w!==previewWidth||h!==previewHeight){
    previewWidth=w;
    previewHeight=h;
    // Limit the backing buffer without changing the displayed pixel dimensions.
    const factor=Math.min(1,4096/w,4096/h);
    canvas.width=Math.max(1,Math.round(w*factor));
    canvas.height=Math.max(1,Math.round(h*factor));
    const image=cache.get(frame);
    if(image?.complete)drawFrame(image);
  }
  let text='原始 '+w+' × '+h+' px';
  if(!complete)text+=' · '+(active.frames.some(f=>f.image)?'帧不完整':'无位图');
  else if(!format.startsWith('png')&&active.frames.length===1)text+=' · 单帧素材请选择 PNG';
  else if(scale===null)text+=' · 缩放范围为 0.25–20×';
  else if(!validFps(detailFps()))text+=' · FPS 范围为 0.1–120';
  else if(format==='png-all'&&mixedSize)text='帧尺寸不一 · 按各帧原始尺寸的 '+scale+'× 导出';
  else text+=' · 导出 '+width+' × '+height+' px';
  if($('detail-size').textContent!==text)$('detail-size').textContent=text;
}

function frameMessage(message){
  canvas.hidden=!!message;
  $('frame-message').hidden=!message;
  $('frame-message').textContent=message;
}

function drawFrame(image){
  if(!image.naturalWidth){frameMessage('图像加载失败');return}
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(image,0,0,image.naturalWidth*canvas.width/previewWidth,image.naturalHeight*canvas.height/previewHeight);
  frameMessage('');
}

function evictExcept(keep){
  for(const [index,image] of cache){
    if(keep.has(index))continue;
    image.onload=image.onerror=null;
    image.removeAttribute('src');
    cache.delete(index);
  }
}

function loadFrame(index){
  if(cache.has(index))return cache.get(index);
  if(!active.frames[index]?.image)return null;
  const image=new Image();
  cache.set(index,image);
  image.onload=image.onerror=()=>{
    if(cache.get(index)===image&&frame===index)drawFrame(image);
  };
  image.src='/'+active.frames[index].image;
  return image;
}

function showFrame(index){
  if(!active)return;
  const count=active.frames.length;
  frame=count?(index+count)%count:0;
  $('scrub').value=frame;
  $('frame-label').textContent=count?'帧 '+frame+' / '+(count-1):'';
  if(mixedSize&&$('detail-format').value.startsWith('png'))updateDetailOptions();
  if(!count){frameMessage('无位图帧');return}
  // Keep a sliding window, including at most two decoded frames ahead on long animations.
  const limit=Math.max(1,Math.floor(8000000/(frameWidth*frameHeight)));
  const length=playing?(count<=Math.min(8,limit)?count:Math.min(count,3,limit)):1;
  const keep=new Set();
  for(let i=0;i<length;i++)keep.add((frame+i)%count);
  evictExcept(keep);
  for(const i of keep)loadFrame(i);
  const image=cache.get(frame);
  if(!image)frameMessage('此帧无位图');
  else if(image.complete)drawFrame(image);
  else if(!playing||canvas.hidden)frameMessage('加载中…');
}

function pause(){
  playing=false;
  cancelAnimationFrame(raf);
  $('play').textContent='播放';
}
function play(){
  pause();
  if(!active||active.frames.length<2||stage.hidden)return;
  playing=true;
  $('play').textContent='暂停';
  const fps=validFps(detailFps())?detailFps():3.75;
  const interval=1000/fps;
  let due=performance.now()+interval;
  showFrame(frame);
  function tick(t){
    if(!playing)return;
    // A slow decoder must get to finish before evicting the current frame.
    if(t>=due){
      if(cache.get(frame)?.complete===false)due=t;
      else{
        const steps=1+Math.floor((t-due)/interval);
        due+=steps*interval;
        showFrame(frame+steps);
      }
    }
    raf=requestAnimationFrame(tick);
  }
  raf=requestAnimationFrame(tick);
}

function sizeFrameImage(img,ref){
  img.width=scaledPixels(ref.width,gridScale);
  img.height=scaledPixels(ref.height,gridScale);
}

// Tiles keep their positions for scrolling and keyboard navigation. Only nearby tiles own images.
const visibleFrames=new IntersectionObserver(entries=>{
  for(const entry of entries){
    const tile=entry.target;
    if(!active||tile.parentNode!==frameGrid)continue;
    const box=tile.firstChild, ref=active.frames[+tile.dataset.index];
    if(!entry.isIntersecting){
      if(ref.image)box.replaceChildren();
    }else if(ref.image&&!box.firstChild){
      const img=new Image();
      img.alt='';
      sizeFrameImage(img,ref);
      img.onerror=()=>{if(img.parentNode===box)box.textContent='加载失败'};
      img.src='/'+ref.image;
      box.append(img);
    }
  }
},{root:frameGrid,rootMargin:'100px 0px'});

// After scrolling away from the selection, keep the row being inspected in view.
function visibleGridAnchor(selected,gap){
  const top=frameGrid.getBoundingClientRect().top, rect=selected.getBoundingClientRect();
  if(rect.bottom>top&&rect.top<top+frameGrid.clientHeight)return selected;
  const middle=frameGrid.scrollTop+frameGrid.clientHeight/2;
  const row=Math.floor(middle/(rect.height+gap));
  return frameGrid.children[row*Number($('frame-columns').value)]??selected;
}

function layoutGrid(opening=false){
  if(!active||frameGrid.hidden||!frameGrid.childElementCount)return;
  const available=frameGrid.clientWidth;
  if(!available)return;
  const gap=parseFloat(getComputedStyle(frameGrid).columnGap), n=active.frames.length;
  const selected=frameGrid.children[frame];
  const anchor=opening?selected:visibleGridAnchor(selected,gap);
  const scale=scaleValue(true)??1;
  if(gridScale!==scale){
    gridScale=scale;
    for(const img of frameGrid.querySelectorAll('img')){
      sizeFrameImage(img,active.frames[img.closest('.frame-tile').dataset.index]);
    }
  }
  // Reserve room for the largest frame even before lazy loading. Trim padding, never pixels.
  const width=scaledPixels(frameWidth,scale), height=scaledPixels(frameHeight,scale);
  const minWidth=Math.max(60,width+2); // Frame number and 1px borders.
  const max=Math.max(1,Math.min(12,n,Math.floor((available+gap)/(minWidth+gap))));
  const cols=Math.min(max,columnPreference??Math.ceil(n/Math.ceil(n/max)));
  const tileWidth=Math.max(minWidth,Math.min(width+12,Math.floor((available+gap)/cols)-gap));
  $('frame-columns').max=max;
  $('frame-columns').disabled=max===1;
  $('frame-columns').value=cols;
  $('columns-value').value=cols;
  frameGrid.style.setProperty('--columns',cols);
  frameGrid.style.setProperty('--tile-width',tileWidth+'px');
  frameGrid.style.setProperty('--frame-height',height+'px');
  anchor.scrollIntoView({block:'nearest',inline:'nearest',container:'nearest'});
}
new ResizeObserver(()=>layoutGrid()).observe(frameGrid);

function switchView(grid){
  pause();
  visibleFrames.disconnect();
  frameGrid.replaceChildren();
  frameGrid.hidden=$('columns-label').hidden=!grid;
  stage.hidden=document.querySelector('.frame-controls').hidden=grid;
  $('view-single').setAttribute('aria-pressed',String(!grid));
  $('view-all').setAttribute('aria-pressed',String(grid));
  if(!active)return;
  if(!grid){showFrame(frame);return}
  evictExcept(new Set());
  const fragment=document.createDocumentFragment();
  active.frames.forEach((ref,index)=>{
    const tile=el('button',undefined,'frame-tile');
    tile.dataset.index=index;
    tile.setAttribute('aria-label','帧 '+index+(ref.image?'':'，无位图'));
    if(index===frame)tile.setAttribute('aria-current','true');
    tile.append(el('div',ref.image?'':'无位图','preview'),el('span',index,'frame-index'));
    fragment.append(tile);
    visibleFrames.observe(tile);
  });
  frameGrid.append(fragment);
  layoutGrid(true);
}
$('view-all').onclick=()=>{if(frameGrid.hidden)switchView(true)};
$('view-single').onclick=()=>{if(stage.hidden)switchView(false)};
$('frame-columns').oninput=()=>{
  columnPreference=+$('frame-columns').value;
  layoutGrid();
};
frameGrid.onclick=e=>{
  const tile=e.target.closest('.frame-tile');
  if(!tile)return;
  frame=+tile.dataset.index;
  switchView(false);
  $('view-single').focus({preventScroll:true});
};

function resetPreview(){
  ticket++;
  active=null;
  refreshGameSpeeds();
  frame=0;
  complete=false;
  evictExcept(new Set());
  switchView(false);
  previewWidth=previewHeight=canvas.width=canvas.height=1;
  frameMessage('加载中…');
  $('detail-size').textContent=$('frame-label').textContent='';
  $('view-switch').hidden=true;
  syncFavorite();
  updateDetailOptions();
}

async function openSprite(id){
  resetPreview();
  const tag=ticket;
  $('name').textContent='加载中';
  $('detail-status').textContent='';
  $('detail-result').hidden=true;
  for(const id of ['play','scrub','frame-prev','frame-next'])$(id).disabled=true;
  $('detail').showModal();
  try{
    const v=await api('/api/variant/'+id);
    if(tag!==ticket||!$('detail').open)return;
    active=v;
    complete=!!v.frames.length&&v.frames.every(f=>f.image);
    frameWidth=frameHeight=0;
    for(const f of v.frames){
      frameWidth=Math.max(frameWidth,f.width||0);
      frameHeight=Math.max(frameHeight,f.height||0);
    }
    frameWidth=frameWidth||v.width||1;
    frameHeight=frameHeight||v.height||1;
    mixedSize=v.frames.some(f=>f.image&&(f.width!==frameWidth||f.height!==frameHeight));
    syncFavorite();
    $('name').textContent=v.name+' · '+spriteSource(v);
    $('scrub').max=Math.max(0,v.frames.length-1);
    $('view-switch').hidden=v.frames.length<2;
    for(const id of ['play','scrub','frame-prev','frame-next'])$(id).disabled=v.frames.length<2;
    refreshGameSpeeds(true);
    updateDetailOptions();
    if(v.frames.length>1&&$('detail-format').value!=='png')play();
    else showFrame(0);
  }catch(e){if(tag===ticket)frameMessage(e.message)}
}

$('close').onclick=()=>$('detail').close();
$('detail').onclose=()=>{if(!$('detail').open)resetPreview()};
$('play').onclick=()=>playing?pause():play();
$('scrub').oninput=()=>{pause();showFrame(+$('scrub').value)};
$('frame-prev').onclick=()=>{pause();showFrame(frame-1)};
$('frame-next').onclick=()=>{pause();showFrame(frame+1)};
function detailChanged(event){
  const id=event.target.id;
  if(id==='detail-speed'){
    if(event.target.value==='custom'){
      $('detail-custom-label').hidden=false;
      $('detail-fps').focus();
    }
    else $('detail-fps').value=event.target.value;
  }
  if(id==='detail-format'&&event.target.value==='png')pause();
  if(playing&&(id==='detail-speed'||id==='detail-fps'))play();
  updateDetailOptions();
  rememberView(true);
}
for(const id of ['detail-format','detail-speed','detail-scale'])$(id).onchange=detailChanged;
for(const id of ['detail-fps','detail-custom-scale'])$(id).oninput=detailChanged;
$('export-one').onclick=()=>{
  if(!detailEligible())return;
  const format=$('detail-format').value;
  if(format==='png')pause();
  exportIds([active.id],{format:format==='png-all'?'png':format,scale:scaleValue(true),fps:detailFps(),
    ...(format==='png'?{frame_index:frame}:{})});
};
