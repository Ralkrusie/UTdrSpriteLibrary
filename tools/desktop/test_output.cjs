// node tools/desktop/test_output.cjs releases/windows-…
const {_electron:electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture,importFixture}=require('./test_browse.cjs');

async function checkSettings(page,dir,locations){
 await page.waitForFunction(async dir=>document.querySelector('#output-dir').value===dir&&
  (await fetch('/api/settings').then(r=>r.json())).output_dir===dir,dir);
 const settings=await page.evaluate(()=>fetch('/api/settings').then(r=>r.json()));
 const byPath=(a,b)=>a.path.localeCompare(b.path);
 assert.deepEqual(settings.output_locations.sort(byPath),[...locations].sort(byPath));
}

async function enterPath(page,dir,locations){
 await page.locator('#output-dir').fill(dir);
 await page.locator('#output-dir').press('Tab');
 await checkSettings(page,dir,locations);
}

function row(page,location){
 return page.locator('#location-list .location-row').filter({hasText:location.path});
}

async function saveLocation(page,location){
 await page.locator('#location-name').fill(location.name);
 await page.locator('#save-location').click();
 await row(page,location).locator('.location-use').filter({hasText:location.name}).waitFor();
 assert(await page.locator('#output-manager').isVisible());
}

async function checkLayout(page,work,name,selector){
 for(const width of [430,1250]){
  await page.setViewportSize({width,height:900});
  await page.screenshot({path:path.join(work,name+'-'+width+'.png')});
  for(const target of ['html',selector]){
   const overflow=await page.locator(target).evaluate(el=>el.scrollWidth-el.clientWidth);
   assert(overflow<=1,target+' overflows by '+overflow+'px at '+width+'px');
  }
 }
}

async function openSprite(page){
 await page.locator('.card .open').filter({hasText:'spr_bounce'}).click();
 await page.waitForFunction(()=>document.querySelector('#name').textContent.startsWith('spr_bounce · '));
}

async function testDetail(app,page,work,a,b){
 // Keep native drag delivery inside the test. File preparation and saving run normally.
 await app.evaluate(({BrowserWindow})=>{
  const view=BrowserWindow.getAllWindows()[0].webContents;
  view.startDrag=({file})=>{view.lastDrag=file};
 });
 await openSprite(page);
 await page.locator('#detail-format').selectOption('png');
 await page.locator('#view-all').click();
 await page.locator('.frame-tile').nth(7).click();
 const select=page.locator('#detail-output');
 assert.equal(await select.inputValue(),a.path);
 await page.waitForFunction(()=>document.querySelector('#canvas').draggable);
 await select.selectOption(b.path);
 await checkSettings(page,b.path,[a,b]);
 assert.equal(await select.inputValue(),b.path);
 assert.equal(await select.locator('option:checked').textContent(),b.name);
 assert.equal(await select.getAttribute('title'),b.path);
 assert.equal(await page.locator('#frame-label').innerText(),'帧 7 / 11');
 assert.equal(await page.locator('#play').innerText(),'播放');
 await page.locator('#canvas').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#canvas').draggable);
 await checkLayout(page,work,'detail-output','#detail');
 await page.locator('#export-one').click();
 await page.waitForFunction(()=>document.querySelector('#detail-status').textContent==='已导出 1 项');
 const pngs=dir=>fs.readdirSync(dir,{recursive:true}).filter(file=>file.endsWith('.png'));
 assert.deepEqual(pngs(a.path),[]);
 const files=pngs(b.path);
 assert.equal(files.length,1);
 assert(files[0].split(path.sep).includes('normal'));
 const png=path.join(b.path,files[0]);
 const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(png),'manifest.json'),'utf8'));
 assert.equal(manifest.options.frame_index,7);
 assert.deepEqual(manifest.records[0].files,[{file:path.basename(png),frame:7}]);
 await page.waitForFunction(()=>document.querySelector('#canvas').draggable);
 await page.locator('#canvas').dispatchEvent('dragstart');
 await page.getByRole('button',{name:'查看拖拽文件'}).waitFor();
 const dragged=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.lastDrag);
 const relative=path.relative(b.path,dragged).split(path.sep);
 assert.equal(relative.length,4);
 assert.equal(relative[1],'drag');
 assert.deepEqual(fs.readFileSync(dragged),fs.readFileSync(png));
 assert.deepEqual(pngs(a.path),[]);
 await page.locator('#close').click();
 return png;
}

(async()=>{
 const {work,fixtures,env}=createFixture('output-');
 const a={name:'常用素材',path:path.join(work,'素材 A')};
 const b={name:'视频剪辑',path:path.join(work,'项目 B','剪辑 素材')};
 const temporary=path.join(work,'临时导出');
 for(const dir of [a.path,b.path,temporary])fs.mkdirSync(dir,{recursive:true});
 const errors=[];
 const launch=()=>electron.launch({executablePath:path.resolve(process.argv[2],'SpriteLibrary.exe'),env});
 let app=await launch();
 try{
  let page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await importFixture(page,fixtures,'preview');
  await enterPath(page,a.path,[]);
  await openSprite(page);
  assert(await page.locator('#detail-output').isHidden());
  await page.locator('#close').click();
  await page.locator('#manage-output').click();
  await saveLocation(page,{...a,name:'待整理'});
  await saveLocation(page,a);
  await checkSettings(page,a.path,[a]);
  await page.locator('#close-output').click();
  await page.locator('#manage-output').click();
  await app.evaluate(({dialog},dir)=>{
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});
  },b.path);
  await page.locator('#pick-location').click();
  await checkSettings(page,b.path,[a]);
  await saveLocation(page,b);
  await checkSettings(page,b.path,[a,b]);
  await checkLayout(page,work,'output-manager','#output-manager');
  await row(page,a).locator('.location-use').click();
  await page.locator('#output-manager').waitFor({state:'hidden'});
  await checkSettings(page,a.path,[a,b]);
  const png=await testDetail(app,page,work,a,b);
  const original=fs.readFileSync(png);
  await app.close();
  app=await launch();
  page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(e.message));
  await page.locator('.card').first().waitFor();
  await checkSettings(page,b.path,[a,b]);
  // Move the empty test directory to simulate a disconnected drive.
  fs.renameSync(a.path,path.join(work,'已移动的目录'));
  await openSprite(page);
  await page.locator('#detail-output').selectOption(a.path);
  await page.locator('#detail-output-status').waitFor();
  assert.equal(await page.locator('#detail-output').inputValue(),b.path);
  assert(!fs.existsSync(a.path));
  await checkSettings(page,b.path,[a,b]);
  await page.locator('#detail-output').selectOption('manage');
  await page.locator('#output-manager').waitFor();
  await page.locator('#close-output').click();
  await page.locator('#close').click();
  await enterPath(page,temporary,[a,b]);
  await checkLayout(page,work,'output-home','.output-settings');
  await page.locator('#manage-output').click();
  await row(page,b).locator('.location-remove').click();
  await row(page,b).waitFor({state:'detached'});
  await checkSettings(page,temporary,[a]);
  assert.deepEqual(fs.readFileSync(png),original);
  await row(page,a).locator('.location-remove').click();
  await row(page,a).waitFor({state:'detached'});
  await page.locator('#close-output').click();
  await checkSettings(page,temporary,[]);
  await openSprite(page);
  assert(await page.locator('#detail-output').isHidden());
  assert.deepEqual(errors,[]);
  console.log('PASS saved folders, rename, detail switch, PNG frame and drag, restart, missing directory, temporary path, removal and layout');
  console.log('Screenshots:',work);
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
