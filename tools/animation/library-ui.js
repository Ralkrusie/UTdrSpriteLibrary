'use strict';
let libraryInfo={packages:[],selected:''},currentPackage='',catalogTicket=0,importJob=null;
function syncFavorite(){const v=active&&all.find(v=>v.id===active.id);$('detail-favorite').disabled=!v;setFavoriteIcon($('detail-favorite'),v?.favorite)}
async function toggleFavorite(id,shift=false){const v=all.find(v=>v.id===id);if(!v||favoriteBusy)return;const enabled=!v.favorite,ids=rangeIds(id,favoriteAnchor,shift);favoriteBusy=true;const source=currentPackage;try{await api('/api/favorite',{ids,enabled});if(source!==currentPackage)return;const changed=new Set(ids);for(const item of all)if(changed.has(item.id))item.favorite=enabled;favoriteAnchor=id;syncFavorite();filter(true)}catch(e){$('error').textContent=e.message}finally{favoriteBusy=false}}
$('detail-favorite').onclick=()=>active&&toggleFavorite(active.id);
async function loadLibrary(pid){
 const p=libraryInfo.packages.find(p=>p.id===pid);
 $('library-summary').textContent=p?[p.game,p.version||'版本未标注',p.language].filter(Boolean).join(' · '):'导入素材包以开始';
 // Package contents are immutable. A metadata edit or duplicate import only changes the labels.
 if(pid&&pid===currentPackage&&all.length)return;
 const ticket=++catalogTicket;
 currentPackage=pid;selected.clear();all=[];active=null;pause();
 if($('detail').open)$('detail').close();
 filter();
 $('chapter').replaceChildren(el('option','全部章节'));
 $('chapter').firstChild.value='';
 for(const ch of p?.chapters||[]){
  const o=el('option','第 '+ch+' 章');o.value=ch;$('chapter').append(o);
 }
 $('chapter').disabled=!p?.chapters.length;
 if(!pid)return;
 try{
  const result=await api('/api/catalog?package='+encodeURIComponent(pid));
  if(ticket!==catalogTicket)return;
  all=result;
  syncCatalogFilters();
  filter();
 }catch(e){if(ticket===catalogTicket)$('error').textContent=e.message}
}
function spriteCountLabel(counts){
 const usable=counts.complete?'完整可用 '+counts.complete:'没有完整可用的精灵';
 return [usable,'部分缺帧 '+counts.partial,'无位图 '+counts.no_bitmap].join(' · ');
}
function managerDetails(){
 const p=libraryInfo.packages.find(p=>p.id===currentPackage);
 $('library-name').value=p?.name||'';
 $('library-version').value=p?.version||'';
 $('library-language').value=p?.language||'';
 $('library-info').textContent=p?[p.game,p.version||'版本未标注',p.language,p.count+' 个精灵',spriteCountLabel(p.sprite_counts),
  ...p.sources.map(s=>s.file+' · '+s.sha256.slice(0,12))].filter(Boolean).join(' / '):'尚未导入素材包';
 for(const id of ['rename-library','delete-library','save-library'])$(id).disabled=!p||!!importJob;
 $('import-mode').querySelector('[value=legacy]').hidden=!libraryInfo.legacy;
 const game=$('import-mode').querySelector('[value=game]');
 game.disabled=libraryInfo.game_import===false;
 game.textContent=game.disabled?'从游戏制作（此平台暂不支持）':'从游戏制作素材包';
}
async function refreshLibraries(preferred,info){
 libraryInfo=info||await api('/api/libraries');
 if(libraryInfo.game_import===false)$('help-packages').textContent='在「管理素材包」中导入已有 ZIP、编辑包信息或导出素材包。macOS／Linux 当前支持 ZIP 素材包浏览与导出。';
 const pid=libraryInfo.packages.some(p=>p.id===preferred)?preferred:libraryInfo.selected;
 $('library').replaceChildren();
 for(const p of libraryInfo.packages){
  const o=el('option',p.name);o.value=p.id;$('library').append(o);
 }
 $('library').value=pid;
 $('library').disabled=!pid;
 if(!$('import-umt').value)$('import-umt').value=libraryInfo.umt;
 await loadLibrary(pid);
 managerDetails();
 if(libraryInfo.errors.length)$('error').textContent=libraryInfo.errors.join('；');
}
$('library').onchange=async()=>{
 try{
  clearImportStatus();
  await api('/api/library/select',{id:$('library').value});
  await loadLibrary($('library').value);
  managerDetails();
 }catch(e){$('error').textContent=e.message}
};
$('manage-library').onclick=()=>{managerDetails();$('manager-status').textContent='';$('library-manager').showModal()};$('close-library').onclick=()=>$('library-manager').close();
$('rename-library').onclick=async()=>{
 try{
  const info=await api('/api/library/metadata',{id:currentPackage,name:$('library-name').value,version:$('library-version').value,language:$('library-language').value});
  await refreshLibraries(currentPackage,info);
  $('manager-status').textContent='已保存信息';
 }catch(e){$('manager-status').textContent=e.message}
};
$('delete-library').onclick=async()=>{
 const p=libraryInfo.packages.find(p=>p.id===currentPackage);
 if(!p||!confirm('删除素材包「'+p.name+'」？导出文件会保留。'))return;
 try{
  const info=await api('/api/library/delete',{id:currentPackage});
  clearImportStatus();
  await refreshLibraries(undefined,info);
 }catch(e){$('manager-status').textContent=e.message}
};
$('save-library').onclick=async()=>{const button=$('save-library');button.disabled=true;try{let r;if(window.spriteDesktop){r=await window.spriteDesktop.exportPackage(currentPackage)}else{const target=await api('/api/library/export-path',{id:currentPackage});const file=prompt('素材包导出路径（含文件名）',target.file);if(!file)return;r=await api('/api/library/save',{id:currentPackage,path:file})}if(!r.cancelled)$('manager-status').textContent='已导出：'+r.file}catch(e){$('manager-status').textContent=e.message}finally{button.disabled=false}};
function clearImportStatus(){if(!importJob)$('import-status').textContent=''}
function syncImportPath(){
 const mode=$('import-mode').value,game=$('import-game').value,input=$('import-path');
 const picker=mode==='zip'?'package':game==='GM'?'win':'game';
 if(input.dataset.picker!==picker)input.value='';
 input.dataset.picker=picker;
 input.placeholder=mode==='zip'?'ZIP 素材包完整路径':game==='GM'?'GameMaker .win 文件完整路径':
  game==='UT'?'游戏目录（包含 data.win）':'游戏目录（包含 chapterN_windows）';
 $('pick-import').textContent=picker==='game'?'选择目录…':'选择文件…';
 clearImportStatus();
}
function importMode(){
 const mode=$('import-mode').value;
 $('start-import').textContent=mode==='game'?'制作素材包':mode==='legacy'?'迁移素材包':'导入素材包';
 $('import-path-row').hidden=mode==='legacy';
 $('import-game-label').hidden=$('import-metadata').hidden=mode==='zip';
 $('import-game').querySelector('[value=GM]').hidden=mode!=='game';
 $('umt-row').hidden=mode!=='game';
 if(mode==='legacy'){$('import-game').value='DR';if(!$('import-name').value)$('import-name').value='本地 DR 素材'}
 $('pick-import').hidden=!window.spriteDesktop;
 $('pick-umt').hidden=!window.spriteDesktop;
 syncImportPath();
}
$('import-mode').onchange=importMode;
$('import-game').onchange=syncImportPath;
$('import-path').oninput=clearImportStatus;
importMode();
$('pick-import').onclick=async()=>{
 try{
  const input=$('import-path'),path=await window.spriteDesktop.pick(input.dataset.picker);
  if(path){input.value=path;clearImportStatus()}
 }catch(e){$('import-status').textContent=e.message}
};
$('pick-umt').onclick=async()=>{try{const path=await window.spriteDesktop.pick('umt');if(path)$('import-umt').value=path}catch(e){$('import-status').textContent=e.message}};
$('use-bundled-extractor').onclick=async()=>{const button=$('use-bundled-extractor');button.disabled=true;try{const info=await api('/api/libraries');if(!info.bundled_extractor){$('import-status').textContent='未找到默认位置的自带提取器，请使用完整桌面包或选择 UTMT CLI。';return}$('import-umt').value=info.bundled_extractor;$('import-status').textContent='已使用自带提取器'}catch(e){$('import-status').textContent=e.message}finally{button.disabled=false}};
$('start-import').onclick=async()=>{try{const r=await api('/api/library/import',{mode:$('import-mode').value,path:$('import-path').value,game:$('import-game').value,name:$('import-name').value,version:$('import-version').value,language:$('import-language').value,umt:$('import-umt').value});importJob=r.id;$('start-import').disabled=true;$('import-mode').disabled=$('import-game').disabled=true;$('cancel-import').hidden=false;pollImport()}catch(e){$('import-status').textContent=e.message}};
$('cancel-import').onclick=()=>importJob&&api('/api/cancel',{id:importJob}).catch(e=>$('import-status').textContent=e.message);
async function pollImport(){
 let j;
 try{
  j=await api('/api/job/'+importJob);
 }catch(e){
  $('import-status').textContent=e.message;
  setTimeout(pollImport,1500);
  return;
 }
 $('import-status').textContent=j.current||stateNames[j.state];
 if(['queued','running'].includes(j.state)){setTimeout(pollImport,500);return}
 importJob=null;
 $('start-import').disabled=false;
 $('import-mode').disabled=$('import-game').disabled=false;
 $('cancel-import').hidden=true;
 if(j.state==='done'){
  $('import-status').textContent+=' · '+spriteCountLabel(j.sprite_counts);
  try{await refreshLibraries(j.package_id)}catch(e){$('manager-status').textContent=e.message}
 }else{
  managerDetails();
 }
}
if(!window.spriteDesktop){$('pick-output').hidden=true;$('cancel-pick').hidden=true}
refreshLibraries().catch(e=>$('error').textContent=e.message);
