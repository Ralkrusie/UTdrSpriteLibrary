'use strict';
// Keep the selection in package IDs. Shift ranges follow the current filtered and sorted order.
const size=48;
let all=[], filtered=[], page=0, selected=new Set();
let selectionAnchor=null, favoriteAnchor=null, favoriteBusy=false;
let multiOverride=null;
const nameCounts=new Map();
const nameOrder=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const ranges=['width','height','frames'].map(field=>({
  key:field==='frames'?'count':field, min:$('min-'+field), max:$('max-'+field)
}));

function syncCatalogFilters(){
  nameCounts.clear();
  for(const v of all)nameCounts.set(v.name,(nameCounts.get(v.name)||0)+1);
  $('multi').checked=multiOverride??all.some(v=>v.count>1);
}

function rangeIds(id,anchor,shift){
  if(!shift||!anchor)return [id];
  const from=filtered.findIndex(v=>v.id===anchor), to=filtered.findIndex(v=>v.id===id);
  return from<0||to<0?[id]:filtered.slice(Math.min(from,to),Math.max(from,to)+1).map(v=>v.id);
}

function eligible(v){
  return v.complete&&(v.count>1||$('format').value==='png');
}

function selectRange(id,enabled,shift){
  const ids=new Set(rangeIds(id,selectionAnchor,shift));
  for(const v of filtered){
    if(ids.has(v.id)&&eligible(v))enabled?selected.add(v.id):selected.delete(v.id);
  }
  selectionAnchor=id;
  selection();
}

function selection(){
  for(const check of $('grid').querySelectorAll('.pick input')){
    check.checked=selected.has(check.value);
  }
  $('selection').textContent='已选 '+selected.size+' 个变体';
  $('export-selected').disabled=!selected.size||exportBusy()||!batchValid();
  $('select-filtered').disabled=!filtered.some(eligible);
  $('select-page').disabled=!filtered.slice(page*size,(page+1)*size).some(eligible);
}

function readRanges(){
  const bounds=[];
  for(const {key,min,max} of ranges){
    max.setCustomValidity('');
    const low=min.value===''?0:min.valueAsNumber;
    const high=max.value===''?Infinity:max.valueAsNumber;
    if(low>high)max.setCustomValidity('上限不能小于下限');
    if(min.value||max.value||!min.validity.valid||!max.validity.valid){
      bounds.push({key,low,high,valid:min.validity.valid&&max.validity.valid});
    }
  }
  $('more-filters').classList.toggle('active',bounds.length>0);
  $('more-filters').textContent='更多筛选'+(bounds.length?' ('+bounds.length+')':'');
  $('clear-ranges').disabled=!bounds.length;
  return bounds;
}

function filter(keepPage=false){
  const include=[], exclude=[];
  for(const word of $('search').value.toLowerCase().split(/\s+/)){
    if(word.startsWith('-')&&word.length>1)exclude.push(word.slice(1));
    else if(word)include.push(word);
  }
  const ch=+$('chapter').value, multi=$('multi').checked;
  const different=$('differences').checked, favorites=$('favorites-only').checked;
  const bounds=readRanges();
  filtered=all.filter(v=>{
    if((ch&&!v.chapters.includes(ch))||(multi&&v.count<2)||(different&&nameCounts.get(v.name)<2)||(favorites&&!v.favorite))return false;
    for(const b of bounds){
      if(!b.valid||!(v[b.key]>=b.low&&v[b.key]<=b.high))return false;
    }
    if(!include.length&&!exclude.length)return true;
    const name=v.name.toLowerCase();
    return include.every(w=>name.includes(w))&&!exclude.some(w=>name.includes(w));
  });
  const [key,desc]=$('sort').value.split('-');
  if(key!=='catalog'){
    const compare=key==='name'?(a,b)=>nameOrder.compare(a.name,b.name):
      key==='frames'?(a,b)=>a.count-b.count:(a,b)=>a.width*a.height-b.width*b.height;
    filtered.sort(desc?(a,b)=>compare(b,a):compare);
  }
  if(keepPage!==true){page=0;selectionAnchor=null;favoriteAnchor=null}
  render();
}

function clearRanges(){
  for(const {min,max} of ranges)min.value=max.value='';
  filter();
}

$('more-filters').onclick=()=>{
  const panel=$('range-filters');
  panel.hidden=!panel.hidden;
  $('more-filters').setAttribute('aria-expanded',String(!panel.hidden));
};
$('clear-ranges').onclick=clearRanges;
$('reset-filters').onclick=()=>{
  $('search').value=$('chapter').value='';
  $('multi').checked=$('favorites-only').checked=$('differences').checked=false;
  multiOverride=null;
  clearRanges();
};
$('multi').onchange=()=>{multiOverride=$('multi').checked;filter()};
for(const id of ['chapter','sort','differences','favorites-only'])$(id).onchange=()=>filter();
$('search').oninput=()=>filter();
$('range-filters').oninput=()=>filter();

function jumpPage(){
  const value=Number($('page-number').value);
  if(!Number.isFinite(value)||value<1){$('page-number').value=page+1;return}
  page=Math.floor(value)-1;
  render();
}
$('page-number').onchange=jumpPage;
$('page-number').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jumpPage()}};
$('prev').onclick=()=>{page--;render()};
$('next').onclick=()=>{page++;render()};
$('select-filtered').onclick=()=>{filtered.filter(eligible).forEach(v=>selected.add(v.id));selection()};
$('select-page').onclick=()=>{filtered.slice(page*size,(page+1)*size).filter(eligible).forEach(v=>selected.add(v.id));selection()};
$('clear').onclick=()=>{selected.clear();selectionAnchor=null;selection()};

// Enlarge pixel art in whole steps. Large frames may shrink fractionally to fit.
function fitImage(img,width,height){
  if(!img.naturalWidth||!width||!height)return;
  const ratio=Math.min(width/img.naturalWidth,height/img.naturalHeight);
  const scale=ratio>=1?Math.floor(ratio):ratio;
  img.style.width=Math.max(1,Math.floor(img.naturalWidth*scale))+'px';
  img.style.height=Math.max(1,Math.floor(img.naturalHeight*scale))+'px';
}
function fitThumbnail(box){
  const img=box.querySelector('img');
  if(img)fitImage(img,box.clientWidth-16,box.clientHeight-12);
}
const thumbnailResize=new ResizeObserver(entries=>{for(const entry of entries)fitThumbnail(entry.target)});
function spriteSource(v){return v.chapters.length?'Ch'+v.chapters.join('/'):v.game}

function spriteCard(v){
  const card=el('article',undefined,'card'), label=el('label',undefined,'pick'), check=el('input');
  check.type='checkbox';
  check.value=v.id;
  check.disabled=!eligible(v);
  if(check.disabled&&v.complete)label.title='批量导出单帧素材请选择 PNG';
  check.setAttribute('aria-label','选择 '+v.name+' '+spriteSource(v));
  check.onclick=e=>selectRange(v.id,check.checked,e.shiftKey);
  label.append(check,el('span',spriteSource(v)+' · '+v.count+' 帧'));
  const button=el('button',undefined,'open'), preview=el('div',undefined,'preview');
  if(v.thumbnail){
    const img=el('img');
    img.alt='';
    img.loading='lazy';
    img.onload=()=>fitThumbnail(preview);
    img.src='/'+v.thumbnail;
    preview.append(img);
    thumbnailResize.observe(preview);
  }else preview.textContent='无位图帧';
  button.append(preview,el('div',v.name,'resource-name'),el('small',v.width+'×'+v.height+(v.complete?'':' · 帧不完整')));
  button.onclick=()=>openSprite(v.id);
  const star=el('button',undefined,'favorite');
  setFavoriteIcon(star,v.favorite);
  star.onclick=e=>toggleFavorite(v.id,e.shiftKey);
  const head=el('div',undefined,'card-head');
  head.append(label,star);
  card.append(head,button);
  return card;
}

function render(){
  const pages=Math.max(1,Math.ceil(filtered.length/size));
  $('stats').textContent=filtered.length.toLocaleString()+' 个精灵变体 · 每页 '+size+' 个';
  $('no-results').hidden=!all.length||!!filtered.length;
  page=Math.max(0,Math.min(page,pages-1));
  $('page-number').value=page+1;
  $('page-number').max=pages;
  $('page').textContent='/ '+pages;
  $('prev').disabled=page===0;
  $('next').disabled=page+1>=pages;
  thumbnailResize.disconnect();
  $('grid').replaceChildren(...filtered.slice(page*size,(page+1)*size).map(spriteCard));
  selection();
}
