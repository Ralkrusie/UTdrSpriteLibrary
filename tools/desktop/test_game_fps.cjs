// node tools/desktop/test_game_fps.cjs releases/windows-…
const {_electron:electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture,importFixture}=require('./test_browse.cjs');

const defaults=['30','7.5','3.75','custom'];
const shared=[7.5,10,10.02,15,30],fifth=[10.02,15,30],precise=12.626506,manual=6.125;
const card=(page,name)=>page.locator('.card .open').filter({hasText:name});

async function open(page,name,rates,fallback,enabled=true){
 await card(page,name).click();
 await page.waitForFunction(name=>document.querySelector('#name').textContent.startsWith(name+' · '),name);
 const menu=page.locator('#detail-speed'),hint=page.locator('#game-fps-hint');
 if(rates.length)await menu.locator('option.recommended').first().waitFor({state:'attached'});
 else if(enabled)await hint.waitFor();
 assert.equal(await hint.isVisible(),enabled);
 if(enabled)assert.equal(await hint.innerText(),rates.length?rates.length+' 个推荐速度':'无可靠推荐速度');
 const values=[...new Set([...rates.map(String),...defaults])];
 assert.deepEqual(await menu.locator('option').evaluateAll(items=>items.map(o=>o.value)),values);
 assert.deepEqual(await menu.locator('option.recommended').evaluateAll(items=>items.map(o=>+o.value)),rates);
 assert.deepEqual(await menu.locator('option.recommended').allTextContents(),rates.map(rate=>rate+' FPS'));
 const fps=rates[0]??fallback;
 const mode=values.includes(String(fps))?String(fps):'custom';
 assert.equal(await menu.inputValue(),mode);
 assert.equal(await page.locator('#detail-fps').isVisible(),mode==='custom');
 assert.equal(await page.locator('#detail-fps').inputValue(),String(fps));
}

async function testLoading(page,mode){
 // Changes made while the table loads take precedence over automatic selection.
 const pattern='**/dr-game-fps.v1.json';
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 await page.route(pattern,async route=>{await gate;await route.continue()},{times:1});
 const pending=page.waitForRequest(pattern);
 await card(page,'spr_shared').click();
 await pending;
 await page.locator('#detail-speed').selectOption(mode);
 if(mode==='custom')await page.locator('#detail-fps:focus').waitFor();
 release();
 await page.locator('#detail-speed .recommended').first().waitFor({state:'attached'});
 assert.equal(await page.locator('#detail-speed').inputValue(),mode);
 if(mode==='custom')assert(await page.locator('#detail-fps:focus').isVisible());
 assert.equal(await page.locator('#detail-fps').inputValue(),mode==='custom'?'3.75':mode);
 await page.locator('#close').click();
}

async function testPicker(page,work){
 await open(page,'spr_shared',shared);
 await page.locator('#detail-speed').click();
 await page.locator('#detail-speed:open').waitFor();
 const choices=await page.locator('#detail-speed option.recommended').evaluateAll(items=>items.map(o=>{
  const {x,y,width,height}=o.getBoundingClientRect();
  return {x:x+width/2,y:y+height/2,visible:width>0&&height>0,color:getComputedStyle(o).color};
 }));
 for(const choice of choices){
  assert(choice.visible);
  const [r,g,b]=choice.color.match(/\d+/g).map(Number);
  assert(r>220&&g>190&&b<120,'Expected yellow text, got '+choice.color);
 }
 await page.screenshot({path:path.join(work,'recommended.png')});
 await page.mouse.click(choices[2].x,choices[2].y);
 assert.equal(await page.locator('#detail-fps').inputValue(),'10.02');
 await page.locator('#close').click();
 // A manual selection is remembered as a fallback, even when reopening the same sprite.
 await open(page,'spr_shared',shared);
 await page.locator('#close').click();
 for(const [chapter,rates] of [['2',[7.5,10,10.02]],['4',[10.02,30]],['5',fifth]]){
  await page.locator('#chapter').selectOption(chapter);
  await open(page,'spr_shared',rates);
  await page.locator('#close').click();
 }
 await open(page,'spr_fifth',[5]);
 await page.locator('#close').click();
 await page.locator('#chapter').selectOption('');
 await open(page,'spr_unrated',[],10.02);
 await page.setViewportSize({width:430,height:900});
 await page.screenshot({path:path.join(work,'unrated.png')});
 assert(await page.locator('#detail').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
 await page.setViewportSize({width:1250,height:900});
 await page.locator('#detail-fps').fill(String(manual));
 await page.locator('#close').click();
}

async function testLateResponse(page){
 // Deliver a successful variant response only after a different sprite is on screen.
 const pattern='**/api/variant/*';
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 await page.route(pattern,async route=>{await gate;await route.continue()},{times:1});
 const pending=page.waitForRequest(pattern);
 await card(page,'spr_precise').click();
 const delayed=await pending;
 await page.locator('#close').click();
 await open(page,'spr_unrated',[],manual);
 release();
 await (await delayed.response()).finished();
 await page.evaluate(()=>new Promise(requestAnimationFrame));
 assert.match(await page.locator('#name').innerText(),/^spr_unrated /);
 assert(await page.locator('#game-fps-hint').isVisible());
 assert.equal(await page.locator('#detail-speed .recommended').count(),0);
 await page.locator('#close').click();
}

async function exportApng(page,fps){
 // Let background drag encoding finish before asking the single export worker for a manual copy.
 await page.waitForFunction(()=>document.querySelector('#canvas').draggable&&
  document.querySelector('.drag-controls [role=status]').innerText.endsWith('APNG · '+document.querySelector('#detail-scale').value+'×'));
 // Average across several loops so one delayed image decode cannot dominate the sample.
 const measured=await page.locator('#scrub').evaluate(async slider=>{
  const start=performance.now(),count=Number(slider.max)+1;
  let previous=Number(slider.value),advanced=0;
  while(performance.now()-start<3500){
   await new Promise(resolve=>setTimeout(resolve,50));
   const current=Number(slider.value);
   advanced+=(current-previous+count)%count;
   previous=current;
  }
  return advanced*1000/(performance.now()-start);
 });
 console.log('Preview',measured.toFixed(2),'FPS, selected',fps);
 assert(Math.abs(measured-fps)<=2,'Preview at '+measured+' FPS, expected '+fps);
 const request=page.waitForRequest('**/api/export');
 await page.locator('#export-one').click();
 assert.equal((await request).postDataJSON().options.fps,fps);
 await page.waitForFunction(()=>document.querySelector('#detail-status').textContent==='已导出 1 项');
}

async function testRestart(app,page,output,fixtures){
 await page.locator('.card').first().waitFor();
 await page.locator('#game-fps:checked').waitFor();
 assert.equal(await page.locator('#speed-mode').inputValue(),'30');
 await open(page,'spr_precise',[precise]);
 await exportApng(page,precise);
 // Only replace the final native hand-off. Both encoding paths and their manifests are real.
 await app.evaluate(({BrowserWindow})=>{
  const view=BrowserWindow.getAllWindows()[0].webContents;
  view.startDrag=({file})=>{view.lastDrag=file};
 });
 await page.locator('#canvas').dispatchEvent('dragstart');
 await page.getByRole('button',{name:'查看拖拽文件'}).waitFor();
 const drag=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.lastDrag);
 const files=fs.readdirSync(output,{recursive:true}).filter(f=>f.endsWith('.png'));
 assert.equal(files.length,2);
 const normal=path.join(output,files.find(f=>f.split(path.sep).includes('normal')));
 assert.equal(path.relative(output,drag).split(path.sep)[1],'drag');
 for(const file of [normal,drag]){
  const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(file),'manifest.json'),'utf8'));
  assert.equal(manifest.options.fps,precise);
  assert.equal(manifest.options.format,'apng');
 }
 assert.deepEqual(fs.readFileSync(normal),fs.readFileSync(drag));
 await page.locator('#close').click();
 await importFixture(page,fixtures,'rates-zh');
 await page.locator('#chapter').selectOption('5');
 await open(page,'spr_shared',fifth);
 await page.locator('#close').click();
 await open(page,'spr_fifth',[5]);
 await page.locator('#close').click();
 await importFixture(page,fixtures,'unverified');
 await open(page,'spr_precise',[],manual);
 await page.locator('#close').click();
 await importFixture(page,fixtures,'preview');
 await open(page,'spr_bounce',[],manual);
 await page.locator('#close').click();
 await page.locator('#library').selectOption({label:'rates'});
 await open(page,'spr_precise',[precise]);
 await page.locator('#close').click();
 await page.locator('#game-fps').uncheck();
 await open(page,'spr_precise',[],manual,false);
 await page.locator('#detail-scale').selectOption('1');
 await exportApng(page,manual);
 await page.locator('#close').click();
 await page.waitForFunction(async()=>(await fetch('/api/settings').then(r=>r.json())).game_fps_enabled===false);
 await page.route('**/dr-game-fps.v1.json',route=>route.fulfill({status:404}),{times:1});
 await page.reload();
 await page.locator('.card').first().waitFor();
 await page.locator('#game-fps').check();
 await open(page,'spr_precise',[],manual);
 await page.locator('#close').click();
 await page.waitForFunction(async()=>(await fetch('/api/settings').then(r=>r.json())).game_fps_enabled===true);
 await page.reload();
 await page.locator('#game-fps:checked').waitFor();
 await testLoading(page,'30');
 await open(page,'spr_shared',shared);
 await page.locator('#close').click();
 await open(page,'spr_unrated',[],30);
}

(async()=>{
 const {work,fixtures,env}=createFixture('game-fps-');
 const output=path.join(work,'exports'),errors=[];
 const launch=()=>electron.launch({executablePath:path.resolve(process.argv[2],'SpriteLibrary.exe'),env});
 console.log('Test data:',work);
 let app=await launch();
 try{
  let page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await importFixture(page,fixtures,'rates');
  assert(!await page.locator('#game-fps').isChecked());
  await open(page,'spr_shared',[],3.75,false);
  await page.locator('#close').click();
  await page.locator('#output-dir').fill(output);
  await page.locator('#output-dir').press('Tab');
  await page.locator('#speed-mode').selectOption('30');
  await page.locator('#preset-summary').click();
  await page.locator('#preset-name').fill('30 FPS');
  await page.locator('#save-preset').click();
  await page.waitForFunction(()=>document.querySelector('#use-preset').checked);
  await page.locator('#game-fps').check();
  await testLoading(page,'custom');
  await testPicker(page,work);
  await testLateResponse(page);
  assert(await page.locator('#speed-mode').isDisabled());
  assert.deepEqual(await page.locator('#speed-mode option').evaluateAll(items=>items.map(o=>o.value)),defaults);
  await open(page,'spr_precise',[precise]);
  await page.locator('#detail-format').selectOption('apng');
  await page.waitForFunction(async()=>(await fetch('/api/settings').then(r=>r.json())).view_options.detail?.format==='apng');
  const views=await page.evaluate(async()=>(await fetch('/api/settings').then(r=>r.json())).view_options);
  assert.equal(views.detail.fps,manual);
  assert.equal(views.batch.fps,30);
  await app.close();
  app=await launch();
  page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(e.message));
  await testRestart(app,page,output,fixtures);
  assert.deepEqual(errors,[]);
  console.log('PASS FPS counts, automatic first choice, manual fallback, late responses, original and translated Ch5, preset, persistence, APNG and drag');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
