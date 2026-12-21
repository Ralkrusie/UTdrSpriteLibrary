// Test an isolated copy: the supplied public runtime remains untouched.
const {_electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const original=path.resolve(process.argv[2]);
 assert(!fs.existsSync(path.join(original,'data')),'Public runtime contains data');
 const work=fs.mkdtempSync(path.resolve('releases/public-check-')),root=path.join(work,'runtime');
 fs.cpSync(original,root,{recursive:true});
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const app=await _electron.launch({executablePath:path.join(root,'SpriteLibrary.exe'),env});
 try{
  const page=await app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await page.locator('.game-title').evaluate(image=>image.decode());
  const version=JSON.parse(fs.readFileSync(path.join(root,'resources/app/package.json'),'utf8')).version;
  await page.locator('#app-version').waitFor();
  assert.equal(await page.locator('#app-version').innerText(),'v'+version);
  const recommendation=page.locator('.game-fps-control');
  await recommendation.hover();
  assert.equal(await recommendation.getAttribute('title'),'详情见右上角“使用说明”');
  await recommendation.click();
  assert(await page.locator('#game-fps').isChecked());
  await recommendation.click();
  assert(!await page.locator('#game-fps').isChecked());
  await page.locator('#open-help').click();
  const title=page.locator('#help dt').filter({hasText:'游戏原速推荐'});
  assert.equal(await title.innerText(),'游戏原速推荐（测试，仅限DR，不完整）');
  assert(await title.evaluate(dt=>parseInt(getComputedStyle(dt).fontWeight)>=600));
  assert.equal(await title.evaluate(dt=>dt.nextElementSibling.innerText),'开启后，打开精灵时会自动选中游戏中出现过的推荐速度。推荐按帧率从低到高排列，在速度菜单顶部标黄，可手动改选。没有推荐时沿用上次手动设置的速度。批量导出不受影响。已核对的好人汉化版中，同章相同变体也可参考原版速度。有些速度只用于一段动作，无法还原停顿或变速。');
  await title.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(work,'help.png')});
  await page.locator('#close-help').click();
  const state=await page.evaluate(async()=>({
   libraries:await (await fetch('/api/libraries')).json(),
   settings:await (await fetch('/api/settings')).json(),
   title:await (await fetch('/ui-title.svg')).text(),
   heart:(await fetch('/ui-heart.png')).status,
  }));
  assert.deepEqual(state.libraries.packages,[]);assert.deepEqual(state.libraries.errors,[]);
  assert.deepEqual(state.settings.presets,[]);assert.equal(state.heart,200);
  assert.deepEqual(state.settings.output_locations,[]);
  assert(!state.title.includes('<image'));assert(!state.title.includes('base64'));
  assert(state.libraries.umt.endsWith('SpriteExtractor.exe'));assert(fs.existsSync(state.libraries.umt));
  assert.equal(await page.locator('#library').isDisabled(),true);
  await page.locator('#manage-library').click();
  assert.equal(await page.locator('#start-import').isEnabled(),true);
  await page.locator('#import-mode').selectOption('game');
  assert.equal(await page.locator('#start-import').textContent(),'制作素材包');
  const game=page.locator('#import-game'),input=page.locator('#import-path');
  await game.selectOption({label:'其它（直接提供.win文件）'});
  assert.match(await input.getAttribute('placeholder'),/\.win/);
  await app.evaluate(({dialog})=>{
   dialog.showOpenDialog=async(_,options)=>{
    const win=options.properties.includes('openFile')&&options.filters[0].extensions[0]==='win';
    return {canceled:false,filePaths:[win?'sample.win':options.properties.includes('openDirectory')?'directory':'unexpected']};
   };
  });
  await page.locator('#pick-import').click();
  await page.waitForFunction(()=>document.querySelector('#import-path').value==='sample.win');
  for(const kind of ['UT','DR']){
   await game.selectOption(kind);
   await input.fill('');
   await page.locator('#pick-import').click();
   await page.waitForFunction(()=>document.querySelector('#import-path').value==='directory');
  }
  await game.selectOption('GM');
  assert.equal(await input.inputValue(),'');
  await page.locator('#import-mode').selectOption('zip');
  assert(await game.isHidden());
  assert.match(await input.getAttribute('placeholder'),/ZIP/);
  await page.locator('#close-library').click();
  // Optional original title reference stays local and is never included in the public package.
  if(process.argv[3]){
   const reference=fs.readFileSync(path.resolve(process.argv[3]),'utf8');
   const equal=await page.evaluate(async({reference,current})=>{
    async function pixels(svg){
     const image=new Image();image.src='data:image/svg+xml;base64,'+btoa(svg);await image.decode();
     const canvas=document.createElement('canvas');canvas.width=357;canvas.height=48;
     const context=canvas.getContext('2d');context.imageSmoothingEnabled=false;context.drawImage(image,0,0,357,48);
     return context.getImageData(0,0,357,48).data;
    }
    const a=await pixels(reference),b=await pixels(current);return a.every((value,index)=>value===b[index]);
   },{reference,current:state.title});
   assert(equal,'Visible title pixels differ');
  }
  for(const width of [1250,851,640,581,500,421,420,360]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const [logo,number,description,help]=await page.locator('.game-title, #app-version, .app-description, #open-help').evaluateAll(nodes=>
    nodes.map(n=>n.getBoundingClientRect().toJSON()));
   assert.equal(logo.width,width>420?357:238);
   assert.equal(logo.height,width>420?48:32);
   assert(logo.right<=number.left||logo.bottom<=number.top);
   assert(number.right<=description.left||number.bottom<=description.top);
   assert(help.right>=width-70);
   for(const item of [logo,number,description]){
    assert(item.right<=help.left||item.bottom<=help.top||help.bottom<=item.top);
   }
   if(width===1250)assert(logo.right<number.left&&number.right<description.left&&logo.bottom===number.bottom);
   await page.screenshot({path:path.join(work,`empty-${width}.png`)});
  }
  assert.deepEqual(errors,[]);assert(!fs.existsSync(path.join(original,'data')));
  fs.writeFileSync(path.join(work,'result.json'),JSON.stringify({empty_start:true,no_default_presets:true,embedded_extractor:true,title_pixels_match:!!process.argv[3],errors},null,2));
  console.log('PASS empty public startup, UI assets, import controls, responsive layout:',work);
 }finally{await app.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
