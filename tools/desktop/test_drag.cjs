const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const releases=path.resolve(__dirname,'../../releases');fs.mkdirSync(releases,{recursive:true});
const root=fs.mkdtempSync(path.join(releases,'sprite-drag-test-'));
const dir=path.join(root,'默认导出'),video=path.join(root,'视频 剪辑');
fs.mkdirSync(dir);fs.mkdirSync(video);
let calls=0,dragged,revealed;
const handlers=new Map(),events=new Map(),lifecycle=new Map();
const electron={app:{getPath:()=>root,whenReady:()=>({then:()=>{}}),on:(n,f)=>lifecycle.set(n,f)},ipcMain:{handle:(n,f)=>handlers.set(n,f),on:(n,f)=>events.set(n,f)},nativeImage:{createFromBuffer:()=>({resize:()=>({})})},shell:{}};
const context=vm.createContext({require:n=>n==='electron'?electron:n==='node:os'?{tmpdir:()=>root}:require(n),__dirname,console,URL,Buffer,process:Object.assign(Object.create(process),{resourcesPath:require('node:path').resolve(__dirname,'..')}),setTimeout,clearTimeout,fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)})});
vm.runInContext(fs.readFileSync(__dirname+'/main.cjs','utf8'),context);
context.fakeApi=async(route,body)=>{
 if(route.startsWith('/api/variant'))return {frames:[{image:'images/test.png'},{image:'images/test.png'}]};
 if(route==='/api/validate-output')return {output_dir:body.output_dir};
 if(route==='/api/export'){
  calls++;assert.equal(body.remember_output,false);assert.equal(body.output_dir,vm.runInContext('temporary',context));
  const folder=path.join(body.output_dir,'Test-package','job'+calls);fs.mkdirSync(folder,{recursive:true});
  if(body.options.format==='png')assert.equal(body.options.fps,3.75);
  const names=body.options.format!=='png'?['animation.png']:body.options.frame_index===undefined?['frame0.png','frame1.png']:['frame'+body.options.frame_index+'.png'];
  names.forEach(name=>fs.writeFileSync(path.join(folder,name),'test image bytes'));
  fs.writeFileSync(path.join(folder,'manifest.json'),JSON.stringify({signature:JSON.stringify(body.options),file_hashes:Object.fromEntries(names.map(name=>[name,require('node:crypto').createHash('sha256').update('test image bytes').digest('hex')])),records:[body.options.format==='png'?{files:names.map(file=>({file}))}:{file:names[0]}]}));
  return {id:folder};
 }
 return {state:'done',success:1,errors:0,category:'Test-package',folder:route.slice('/api/job/'.length)};
};
vm.runInContext("api=fakeApi;win={webContents:{mainFrame:{url:'http://127.0.0.1:8930/'}}};base='http://127.0.0.1:8930'",context);
const event=vm.runInContext('({sender:win.webContents,senderFrame:win.webContents.mainFrame})',context);
event.sender.startDrag=item=>{dragged=item};event.sender.send=()=>{};
electron.shell.showItemInFolder=file=>{revealed=file};
function assertExpired(token){
 dragged=null;events.get('sprite:drag')(event,token);assert.equal(dragged,null);
 revealed=null;handlers.get('sprite:reveal')(event,token);assert.equal(revealed,null);
}
function drag(token){
 dragged=null;events.get('sprite:drag')(event,token);
 assert.ok(dragged,'expected a native drag');
 assert.equal(dragged.file,dragged.files[0]);
 assert.ok(dragged.files.every(file=>fs.readFileSync(file,'utf8')==='test image bytes'));
 return [...dragged.files];
}
(async()=>{try{
 const prepare=handlers.get('sprite:prepare');
 const request={id:'test',format:'apng',scale:5,fps:3.75,output:dir};
 const png={...request,format:'png-all',fps:undefined},category=path.join(dir,'Test-package','drag');
 const a=await prepare(event,request);assert.equal(fs.readdirSync(dir).length,0);
 const b=await prepare(event,png);assert.equal(b.count,2);assert.equal(fs.readdirSync(dir).length,0);
 assert.equal(vm.runInContext('ready.size',context),1);
 assertExpired(a.token);
 const first=drag(b.token);assert.equal(first.length,2);assert.ok(first.every(f=>f.startsWith(category)));
 assert.deepEqual(drag(b.token),first);assert.equal(fs.readdirSync(category).length,1);
 // Keep the same token live while another program edits or moves a single frame.
 fs.writeFileSync(first[1],'user image bytes');
 const repaired=drag(b.token);
 assert.notEqual(path.dirname(repaired[0]),path.dirname(first[0]));
 assert.equal(fs.readFileSync(first[1],'utf8'),'user image bytes');
 assert.deepEqual(drag(b.token),repaired);
 // Even if an older manifest describes the edited file, it no longer matches the preview.
 const oldManifest=path.join(path.dirname(first[0]),'manifest.json');
 const edited=JSON.parse(fs.readFileSync(oldManifest,'utf8'));
 edited.file_hashes['frame1.png']=require('node:crypto').createHash('sha256').update('user image bytes').digest('hex');
 fs.writeFileSync(oldManifest,JSON.stringify(edited));
 fs.renameSync(repaired[0],repaired[0]+'.moved');
 assert.equal((await prepare(event,{...png,fps:NaN})).token,b.token);
 assert.equal((await prepare(event,{...png,fps:60})).token,b.token);
 const saved=drag(b.token);
 assert.equal(calls,2,'reuse the original preview without re-encoding');
 assert.equal(fs.readdirSync(category).length,3);
 assert.ok(!fs.existsSync(repaired[0])&&fs.existsSync(repaired[0]+'.moved')&&fs.existsSync(repaired[1]));
 handlers.get('sprite:reveal')(event,b.token);assert.equal(revealed,saved[0]);
 const c=await prepare(event,request);
 context.tokenForTest=c.token;const legacy=JSON.parse(vm.runInContext('JSON.stringify(ready.get(tokenForTest).manifest)',context));
 const legacyFolder=path.join(dir,'Test-package','drag','000-legacy');fs.mkdirSync(legacyFolder);
 legacy.file_hashes={'old-name.png':Object.values(legacy.file_hashes)[0]};fs.writeFileSync(path.join(legacyFolder,'old-name.png'),'test image bytes');
 fs.writeFileSync(path.join(legacyFolder,'manifest.json'),JSON.stringify(legacy));
 const single=drag(c.token);assert.equal(single.length,1);assert.equal(path.basename(single[0]),'animation.png');
 const again=await prepare(event,png);assert.notEqual(again.token,b.token);assert.deepEqual(drag(again.token),saved);
 assert.equal(fs.readdirSync(category).length,5);
 fs.writeFileSync(saved[0],'user image bytes');
 const restored=drag(again.token);assert.deepEqual(drag(again.token),restored);
 assert.equal(fs.readFileSync(saved[0],'utf8'),'user image bytes');
 assert.equal(fs.readdirSync(category).length,6);
 // Only the destination changes. A preview must not write into either saved location.
 const videoRequest={...png,output:video},videoCategory=path.join(video,'Test-package','drag');
 const clip=await prepare(event,videoRequest);
 assertExpired(again.token);
 assert.equal((await prepare(event,videoRequest)).token,clip.token);
 assert.deepEqual(fs.readdirSync(video),[]);
 const clipFiles=drag(clip.token);
 assert.equal(clipFiles.length,2);
 assert.ok(clipFiles.every(file=>path.dirname(path.dirname(file))===videoCategory));
 assert.deepEqual(drag(clip.token),clipFiles);
 handlers.get('sprite:reveal')(event,clip.token);assert.equal(revealed,clipFiles[0]);
 const back=await prepare(event,png);
 assertExpired(clip.token);assertExpired(again.token);
 assert.deepEqual(drag(back.token),restored);
 assert.equal(fs.readdirSync(category).length,6);
 assert.equal(fs.readdirSync(videoCategory).length,1);
 const frame={...png,format:'png',frame:1};
 const current=await prepare(event,frame);
 assert.equal((await prepare(event,{...frame,fps:0})).token,current.token);
 assert.equal(current.count,1);assert.equal(current.name,'frame1.png');
 for(const format of ['gif','apng','mov']){
  for(const fps of [undefined,NaN,0,121])await assert.rejects(prepare(event,{...request,format,fps}),/参数无效/);
 }
 lifecycle.get('before-quit')({preventDefault(){}});assert.ok(saved.every(f=>fs.existsSync(f)));assert.equal(fs.existsSync(vm.runInContext('temporary',context)),false);
 assert.ok(restored.every(f=>fs.existsSync(f)));
 assert.ok(clipFiles.every(f=>fs.existsSync(f)));
 console.log('PASS: APNG and PNG-all previews, repeat drag integrity, edited and missing frames, destination switching, new tokens, reveal and cleanup');
 }finally{console.log('Test outputs retained:',root)}})().catch(e=>{console.error(e);process.exitCode=1});
