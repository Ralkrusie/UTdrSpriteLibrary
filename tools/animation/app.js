'use strict';
const $=id=>document.getElementById(id);
let jobId=null, startingExport=false;
function exportBusy(){return startingExport||!!jobId}
function el(t,text,cls){let e=document.createElement(t);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
async function api(path,body){const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const d=await r.json();if(!r.ok)throw Error(d.error||r.statusText);return d}
function setFavoriteIcon(button,enabled){
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 15.3 8.2 22.7 9.3 17.35 14.5 18.6 21.9 12 18.4 5.4 21.9 6.65 14.5 1.3 9.3 8.7 8.2Z"/></svg>';
 button.classList.toggle('is-favorite',!!enabled);button.setAttribute('aria-pressed',String(!!enabled));button.setAttribute('aria-label',enabled?'取消收藏':'收藏');button.title=enabled?'取消收藏':'收藏';
}
function scaleValue(detail=false){const prefix=detail?'detail-':'',custom=$(prefix+'scale').value==='custom',input=$(prefix+'custom-scale'),value=custom?input.valueAsNumber:Number($(prefix+'scale').value);return Number.isFinite(value)&&value>=.25&&value<=20?value:null}
function syncScale(detail=false){const prefix=detail?'detail-':'';$(prefix+'custom-scale-label').hidden=$(prefix+'scale').value!=='custom'}
function setScale(value,detail=false){const prefix=detail?'detail-':'',menu=$(prefix+'scale');menu.value=[...menu.options].some(o=>o.value===String(value))?String(value):'custom';$(prefix+'custom-scale').value=value;syncScale(detail)}
// Match the encoder's integer pixel dimensions, including nearest-even rounding.
function scaledPixels(pixels,scale){const n=pixels*scale,whole=Math.floor(n);return Math.max(1,n-whole===.5?whole+whole%2:Math.round(n))}
function validFps(value){return Number.isFinite(value)&&value>=.1&&value<=120}
function options(){
  const format=$('format').value;
  const fps=$('speed-mode').value==='custom'?$('fps').valueAsNumber:+$('speed-mode').value;
  return {format,scale:scaleValue(),fps:format==='png'&&!validFps(fps)?3.75:fps};
}
function batchValid(){
  const o=options();
  return o.scale!==null&&validFps(o.fps);
}

const stateNames={queued:'排队中',running:'导出中',cancelled:'已取消',failed:'导出失败',done:'已完成',interrupted:'已中断'};
let lastJob=null;
async function confirmedExport(route,body){let r=await api(route,body);if(r.duplicate){if(!confirm('已在以下位置导出过完全相同的内容：\n'+r.duplicate.folder+'\n\n仍要再导出一份吗？'))return null;r=await api(route,{...body,allow_duplicate:true})}return r}
async function startExport(route,body){
 if(exportBusy())return;
 startingExport=true;
 selection();
 updateDetailOptions();
 try{
  $('error').textContent='';
  const result=await confirmedExport(route,{...body,output_dir:$('output-dir').value});
  if(!result)return;
  jobId=result.id;
  $('job').hidden=$('cancel').hidden=$('progress').hidden=false;
  $('open-result').hidden=$('detail-result').hidden=true;
  $('detail-status').textContent='正在导出…';
  poll();
 }catch(e){
  $('error').textContent=$('detail-status').textContent=e.message;
 }finally{
  startingExport=false;
  selection();
  updateDetailOptions();
 }
}
function exportIds(ids,options){
 if(!ids.length||!Number.isFinite(options.scale)||!validFps(options.fps))return;
 return startExport('/api/export',{ids,options});
}
async function poll(){if(!jobId)return;try{
 const j=await api('/api/job/'+jobId);$('progress').max=j.total||1;$('progress').value=j.done;
 const status=`${stateNames[j.state]||j.state} ${j.done}/${j.total} · 成功 ${j.success} · 失败 ${j.errors} ${j.current}`;
 $('job-status').textContent=status;$('detail-status').textContent=status;
 if(!['queued','running'].includes(j.state)){
 $('cancel').hidden=true;$('progress').hidden=true;lastJob=j.id;const result=j.state==='done'&&!j.errors?`已导出 ${j.success} 项`:status;$('job-status').textContent=result;$('detail-status').textContent=result;$('open-result').hidden=false;$('detail-result').hidden=false;
 jobId=null;selection();updateDetailOptions();
 }else setTimeout(poll,700);
 }catch(e){$('error').textContent='进度读取失败：'+e.message;setTimeout(poll,2500)}}
$('export-selected').onclick=()=>exportIds([...selected],options());
$('cancel').onclick=()=>jobId&&api('/api/cancel',{id:jobId}).catch(e=>$('error').textContent=e.message);

$('open-folder').onclick=()=>active&&startExport('/api/open-folder',{id:active.id});


$('output-dir').onchange=async()=>{try{const r=await api('/api/settings',{output_dir:$('output-dir').value});$('output-dir').value=r.output_dir;$('output-status').textContent=''}catch(e){$('output-status').textContent=e.message}};
$('pick-output').onclick=async()=>{if(window.spriteDesktop){try{const path=await window.spriteDesktop.pick('output');if(path){const r=await api('/api/settings',{output_dir:path});$('output-dir').value=r.output_dir}}catch(e){$('output-status').textContent=e.message}return}const button=$('pick-output');button.disabled=true;$('cancel-pick').hidden=false;$('output-status').textContent='选择窗口未出现时可直接填路径。';try{const r=await api('/api/pick-output',{});$('output-dir').value=r.output_dir;$('output-status').textContent=''}catch(e){$('output-status').textContent=e.message}finally{button.disabled=false;$('cancel-pick').hidden=true}};
$('open-output').onclick=async()=>{try{const r=await api('/api/settings',{output_dir:$('output-dir').value});$('output-dir').value=r.output_dir;await api('/api/open-export',{})}catch(e){$('output-status').textContent=e.message}};
let outputEdited=false,cardSizeEdited=false;$('output-dir').addEventListener('input',()=>outputEdited=true);
function applyCardSize(value){const width=Number.isFinite(value)?Math.max(180,Math.min(360,Math.round(value/10)*10)):230;const panel=document.querySelector('.browser-panel');panel.style.setProperty('--card-width',width+'px');panel.style.setProperty('--preview-height',Math.round(140*width/230)+'px');$('card-size').value=width;$('card-size-value').textContent=width+' px'}
$('card-size').oninput=()=>{cardSizeEdited=true;applyCardSize(+$('card-size').value)};
$('card-size').onchange=()=>api('/api/settings',{card_width:+$('card-size').value}).catch(e=>$('error').textContent=e.message);
window.addEventListener('DOMContentLoaded',async()=>{
  try{
    const r=await api('/api/settings');
    if(!outputEdited)$('output-dir').value=r.output_dir;
    if(!cardSizeEdited)applyCardSize(r.card_width);
    restoreViews(r.view_options||{});
    savedPresets=r.presets||[];
    presetMenu();
  }catch(e){$('error').textContent=e.message}
});


$('cancel-pick').onclick=()=>api('/api/cancel-pick',{}).catch(e=>$('output-status').textContent=e.message);

async function openResult(){if(lastJob)try{await api('/api/open-export',{id:lastJob})}catch(e){$('error').textContent=e.message;$('detail-status').textContent=e.message}}
$('open-result').onclick=openResult;$('detail-result').onclick=openResult;

let savedPresets=[];
function chosenPreset(){return savedPresets.find(p=>p.id===$('batch-preset').value)}
function presetMenu(value='',enable=false){
 $('batch-preset').replaceChildren();if(!savedPresets.length){const blank=el('option','暂无预设');blank.value='';blank.disabled=true;$('batch-preset').append(blank)}
 for(const p of savedPresets){const o=el('option',p.name);o.value=p.id;$('batch-preset').append(o)}
 $('batch-preset').value=savedPresets.some(p=>p.id===value)?value:(savedPresets[0]?.id||'');$('batch-preset').disabled=!savedPresets.length;if(enable)useSelectedPreset();else{$('use-preset').checked=false;syncPreset()}
}
function syncPreset(){
 const p=chosenPreset();if(!p)$('use-preset').checked=false;
 $('use-preset').disabled=!p;const locked=$('use-preset').checked;
 $('preset-summary').textContent=locked&&p?'预设设置 · 使用「'+p.name+'」':'预设设置';
 $('export-selected').textContent=locked&&p?`按预设【${p.name}】批量导出已勾选内容`:'批量导出已勾选内容';
 for(const id of ['speed-mode','fps','scale','custom-scale','format','preset-name','save-preset'])$(id).disabled=locked;
 $('save-preset').disabled=locked||!batchValid();
 $('delete-preset').disabled=locked||!p;$('preset-info').hidden=!p;
 $('preset-info').textContent=p?`${p.format==='png'?'PNG 全部帧':p.format.toUpperCase()+' 动图'} · ${p.scale}×${p.format==='png'?'':' · '+p.fps+' FPS'}`:'';
}
function batchChanged(){
 syncScale();syncPreset();
 const png=$('format').value==='png';$('batch-speed-label').hidden=png;$('custom-label').hidden=png||$('speed-mode').value!=='custom';
 if(!png&&selected.size){
   const valid=new Set(all.filter(eligible).map(v=>v.id));
   selected=new Set([...selected].filter(id=>valid.has(id)));
 }
 render();
}
function loadPreset(p){
 $('format').value=p.format;setScale(p.scale);$('speed-mode').value=['7.5','3.75'].includes(String(p.fps))?String(p.fps):'custom';$('fps').value=p.fps;$('preset-name').value=p.name;batchChanged();
}
function useSelectedPreset(){const p=chosenPreset();$('use-preset').checked=!!p;if(p)loadPreset(p);$('preset-status').textContent='';syncPreset()}
$('batch-preset').onchange=useSelectedPreset;
$('use-preset').onchange=()=>{if($('use-preset').checked&&chosenPreset())loadPreset(chosenPreset());$('preset-status').textContent='';syncPreset()};
for(const id of ['speed-mode','fps','scale','format'])$(id).addEventListener('change',batchChanged);
for(const id of ['custom-scale','fps'])$(id).oninput=()=>{syncPreset();selection()};
$('save-preset').onclick=async()=>{
 if($('use-preset').checked)return;
 const name=$('preset-name').value.trim(),o=options();
 if(!name){$('preset-status').textContent='请填写名称';return}
 if(o.scale===null){$('preset-status').textContent='缩放范围为 0.25–20×';return}
 if(!Number.isFinite(o.fps)||o.fps<.1||o.fps>120){$('preset-status').textContent='FPS 范围为 0.1–120';return}
 const prior=savedPresets.find(p=>p.name===name),p={id:prior?.id||'saved-'+Date.now(),name,...o};
 const next=savedPresets.filter(p=>p.name!==name).concat(p);
 try{await api('/api/settings',{presets:next});savedPresets=next;presetMenu(p.id,true);$('preset-status').textContent='已保存'}catch{$('preset-status').textContent='无法保存预设'}
};
$('delete-preset').onclick=async()=>{
 if($('use-preset').checked)return;
 const p=chosenPreset();if(!p)return;const next=savedPresets.filter(item=>item.id!==p.id);
 try{await api('/api/settings',{presets:next});savedPresets=next;$('preset-name').value='';presetMenu();$('preset-status').textContent='已删除'}catch{$('preset-status').textContent='无法删除预设'}
};
presetMenu();

// Each export view keeps its own last valid parameters.
const viewEdited={batch:false,detail:false};let viewSave=Promise.resolve();
$('detail-format').value=window.spriteDesktop?'gif':'apng';$('detail-fps').value=3.75;
function rememberView(detail=false){
 const key=detail?'detail':'batch';viewEdited[key]=true;
 const value=detail?{format:$('detail-format').value,scale:scaleValue(true),fps:detailFps()}:options();
 if(value.scale===null||!Number.isFinite(value.fps)||value.fps<.1||value.fps>120)return;
 viewSave=viewSave.catch(()=>{}).then(()=>api('/api/settings',{view_options:{[key]:value}})).catch(e=>$('error').textContent=e.message);
}
function restoreViews(views){
 for(const key of ['batch','detail']){
  const v=views[key];if(!v||viewEdited[key])continue;const detail=key==='detail';
  $(detail?'detail-format':'format').value=v.format;setScale(v.scale,detail);
  $(detail?'detail-fps':'fps').value=v.fps;
  $(detail?'detail-speed':'speed-mode').value=['3.75','7.5'].includes(String(v.fps))?String(v.fps):'custom';
  if(detail){$('detail-custom-label').hidden=$('detail-speed').value!=='custom';updateDetailOptions()}else batchChanged();
 }
}
for(const id of ['format','scale','custom-scale','speed-mode','fps'])$(id).addEventListener('change',()=>rememberView());
for(const id of ['custom-scale','fps'])$(id).addEventListener('input',()=>rememberView());
$('batch-preset').addEventListener('change',()=>rememberView());
$('use-preset').addEventListener('change',()=>rememberView());
$('open-help').onclick=()=>{$('help-status').textContent='';$('help').showModal()};
$('close-help').onclick=()=>$('help').close();
$('help').addEventListener('click',async event=>{
 const link=event.target.closest('a[href]');if(!link||!window.spriteDesktop?.openExternal)return;
 event.preventDefault();try{await window.spriteDesktop.openExternal(link.href)}catch(error){$('help-status').textContent='无法打开链接：'+error.message}
});
