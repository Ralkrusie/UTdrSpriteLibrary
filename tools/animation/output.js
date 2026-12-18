'use strict';

// The header, detail view and native drag share one confirmed destination.
const outputPaths=(()=>{
 const input=$('output-dir'),status=$('output-status'),menu=$('detail-output');
 const manager=$('output-manager'),list=$('location-list'),name=$('location-name'),notice=$('location-status');
 let current='',locations=[],pending=null;

 function path(){return !pending&&current===input.value?current:null}
 function changed(){window.dispatchEvent(new Event('outputchange'))}
 async function destination(){
  if(pending&&!(await pending))throw Error('切换导出目录失败，请检查路径');
  if(!path())throw Error(status.textContent||'请输入完整的导出目录');
  return current;
 }
 function renderMenu(){
  $('detail-output-label').hidden=!locations.length;
  menu.replaceChildren();
  const active=path();
  const selected=locations.find(item=>item.path===active);
  input.title=selected?selected.name+' · '+active:active||'';
  if(!selected){
   menu.add(new Option(active||'请选择目录',active||''));
   menu.options[0].disabled=true;
  }
  const counts=new Map();
  for(const {name} of locations)counts.set(name,(counts.get(name)||0)+1);
  for(const {name,path} of locations){
   const option=new Option(counts.get(name)>1?name+' · '+path:name,path);
   option.title=path;
   menu.add(option);
  }
  menu.add(new Option('管理常用目录…','manage'));
  menu.value=active||'';
  menu.title=active||'';
 }
 function renderList(){
  const active=path(),saved=locations.find(item=>item.path===active);
  $('location-path').textContent=active||status.textContent||'请选择目录';
  name.value=saved?.name||'';
  name.disabled=$('save-location').disabled=!active;
  $('save-location').textContent=saved?'更新名称':'保存当前目录';
  list.replaceChildren();
  for(const item of locations){
   const row=el('div',undefined,'location-row');
   const use=el('button',undefined,'location-use'),remove=el('button','移除','location-remove');
   use.append(el('strong',item.name),el('span',item.path));
   if(item.path===active){
    use.setAttribute('aria-current','true');
    use.onclick=()=>name.select();
   }else{
    use.onclick=async()=>{if(await switchTo(item.path,true))manager.close()};
   }
   remove.title='仅从常用目录移除，保留原文件';
   remove.setAttribute('aria-label','移除 '+item.name);
   remove.onclick=()=>edit({action:'remove',path:item.path});
   row.append(use,remove);
   list.append(row);
  }
 }
 function initialize(settings){
  if(current||pending)return;
  current=settings.output_dir;
  locations=settings.output_locations;
  if(!input.value)input.value=current;
  renderMenu();
  changed();
 }
 function busy(value){
  input.readOnly=menu.disabled=value;
  $('location-form').inert=list.inert=$('pick-location').disabled=value;
 }
 function switchTo(dir,saved=false){
  if(pending)return pending;
  const target=manager.open?notice:$('detail').open?$('detail-output-status'):status;
  target.textContent='';
  busy(true);
  // Invalidate the previous drag token before waiting for disk validation.
  pending=api('/api/settings',{output_dir:dir,use_saved_output:saved}).then(settings=>{
   input.value=current=settings.output_dir;
   locations=settings.output_locations;
   status.textContent='';
   $('detail-output-status').textContent='';
   return true;
  }).catch(error=>{
   target.textContent=error.message;
   return false;
  }).finally(()=>{
   pending=null;
   busy(false);
   renderMenu();
   if(manager.open)renderList();
   changed();
  });
  changed();
  return pending;
 }
 async function edit(action){
  notice.textContent='';
  busy(true);
  try{
   const settings=await api('/api/settings',{output_location:action});
   locations=settings.output_locations;
   renderList();
   renderMenu();
  }catch(error){notice.textContent=error.message}
  finally{busy(false)}
 }
 async function manage(){
  await pending;
  notice.textContent='';
  renderList();
  manager.showModal();
 }
 async function pick(){
  await pending;
  try{
   const dir=await window.spriteDesktop.pick('output');
   if(dir)await switchTo(dir);
  }catch(error){(manager.open?notice:status).textContent=error.message}
 }

 input.oninput=()=>{input.title=status.textContent='';changed()};
 input.onchange=()=>switchTo(input.value);
 input.onkeydown=event=>{if(event.key==='Enter')input.blur()};
 $('pick-output').hidden=$('pick-location').hidden=!window.spriteDesktop;
 $('pick-output').onclick=$('pick-location').onclick=pick;
 $('open-output').onclick=async()=>{
  try{await api('/api/open-export',{output_dir:await destination()})}
  catch(error){status.textContent=error.message}
 };
 $('manage-output').onclick=manage;
 $('detail').addEventListener('close',()=>{$('detail-output-status').textContent=''});
 $('close-output').onclick=()=>manager.close();
 $('location-form').onsubmit=event=>{
  event.preventDefault();
  if(path())edit({action:'save',path:current,name:name.value.trim()});
 };
 menu.onchange=()=>{
  if(menu.value==='manage'){menu.value=path()||'';manage()}
  else switchTo(menu.value,true);
 };
 return {initialize,destination,get path(){return path()}};
})();
