// Run on the target desktop (under Xvfb on Linux), against a native candidate.
const {_electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture,importFixture}=require('./test_browse.cjs');
(async()=>{
 const root=path.resolve(process.argv[2]);
 const {work,fixtures}=createFixture('native-ui-');
 const data=path.join(work,'用户 data');
 const executablePath=process.platform==='darwin'?path.join(root,'UTdrSpriteLibrary.app/Contents/MacOS/Electron'):path.join(root,'SpriteLibrary');
 const env={...process.env,UTDR_DATA_DIR:data};delete env.ELECTRON_RUN_AS_NODE;
 const app=await _electron.launch({executablePath,env});
 let backendPid;
 try{
  const page=await app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await page.locator('.game-title').evaluate(i=>i.decode());
  const state=await page.evaluate(async()=>({libraries:await(await fetch('/api/libraries')).json(),settings:await(await fetch('/api/settings')).json()}));
  assert.deepEqual(state.libraries.packages,[]);assert.deepEqual(state.settings.presets,[]);
  assert.equal(state.libraries.game_import,false);
  await page.locator('#manage-library').click();
  assert(await page.locator('#import-mode option[value=game]').evaluate(option=>option.disabled && option.matches(':disabled')));
  assert(await page.locator('#start-import').isEnabled());
  await page.locator('#close-library').click();
  for(const width of [1250,640,360]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.setViewportSize({width:1250,height:900});
  const {info}=await importFixture(page,fixtures,'preview');
  assert(info.includes('完整可用 3 · 部分缺帧 1 · 无位图 1'));
  await page.locator('#search').fill('spr bounce -long');
  assert.equal(await page.locator('.resource-name').innerText(),'spr_bounce');
  await page.locator('.card .open').click();
  await page.locator('#view-all').click();
  await page.locator('.frame-tile').nth(7).click();
  await page.locator('#detail-scale').selectOption('2');
  await page.locator('#canvas').waitFor({state:'visible'});
  assert.equal(await page.locator('#scrub').inputValue(),'7');
  assert.deepEqual(await page.locator('#canvas').evaluate(c=>[c.clientWidth,c.clientHeight]),[128,84]);
  await page.locator('#close').click();
  // Obtain the backend PID from its process tree, without requiring renderer IPC.
  const {execFileSync}=require('node:child_process');
  const lines=execFileSync('ps',['-axo','pid=,ppid=,args='],{encoding:'utf8'}).trim().split('\n');
  backendPid=lines.map(l=>l.trim().split(/\s+/)).filter(p=>+p[1]===app.process().pid&&p.slice(2).join(' ').includes('UTdrSpriteBackend')).map(p=>+p[0]);
  assert(backendPid.length>0);assert.deepEqual(errors,[]);
  assert(fs.existsSync(path.join(data,'personal')));
 }finally{await app.close()}
 for(let n=0;n<50;n++){
  if(backendPid.every(pid=>{try{process.kill(pid,0);return false}catch{return true}}))break;
  await new Promise(r=>setTimeout(r,100));
 }
 for(const pid of backendPid)assert.throws(()=>process.kill(pid,0));
 assert(!fs.existsSync(path.join(root,'data')));
 console.log('PASS native startup, GM ZIP, search, frame grid, preview scale, UI layout, user directory and backend exit');
})().catch(e=>{console.error(e);process.exitCode=1});
