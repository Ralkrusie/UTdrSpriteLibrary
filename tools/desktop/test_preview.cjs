// node tools/desktop/test_preview.cjs releases/windows-…
const {_electron:electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture,importFixture}=require('./test_browse.cjs');

async function openSprite(page,name){
 await page.locator('.card .open').filter({hasText:name}).click();
 await page.waitForFunction(name=>document.querySelector('#name').textContent.startsWith(name+' · '),name);
}

async function testShortCycle(page,work){
 await openSprite(page,'spr_bounce');
 await page.locator('#detail-format').selectOption('png');
 await page.locator('#scrub').press('Home');
 const scale=page.locator('#detail-scale'),grid=page.locator('#frame-grid');
 const checkSize=async(width,height)=>{
  await page.waitForFunction(([w,h])=>{
   const grid=document.querySelector('#frame-grid'),images=grid.querySelectorAll('.frame-tile img');
   return grid.scrollWidth<=grid.clientWidth&&images.length>0&&
    [...images].every(img=>img.naturalWidth===64&&img.clientWidth===w&&img.clientHeight===h);
  },[width,height]);
 };
 await scale.selectOption('1');
 await page.locator('#view-all').click();
 await page.waitForFunction(()=>document.querySelectorAll('.frame-tile img').length===12);
 await checkSize(64,42);
 assert(await grid.evaluate(g=>g.scrollHeight<=g.clientHeight));
 await page.locator('#detail').screenshot({path:path.join(work,'all-frames.png')});
 await scale.selectOption('5');
 await checkSize(320,210);
 assert(await grid.evaluate(g=>g.scrollHeight>g.clientHeight));
 await page.locator('#detail').screenshot({path:path.join(work,'grid-5x.png')});
 await page.setViewportSize({width:430,height:900});
 await checkSize(320,210);
 assert.equal(await page.locator('#columns-value').innerText(),'1');
 await page.setViewportSize({width:1250,height:900});
 await page.waitForFunction(()=>document.querySelector('#columns-value').value==='3');
 await checkSize(320,210);
 await page.setViewportSize({width:430,height:900});
 await scale.selectOption('custom');
 await page.locator('#detail-custom-scale').fill('2.25');
 await checkSize(144,94); // 42 × 2.25 = 94.5, nearest even.
 await scale.selectOption('15');
 await page.waitForFunction(()=>document.querySelector('.frame-tile img')?.clientWidth===960);
 await grid.scrollIntoViewIfNeeded();
 assert(await grid.evaluate(g=>{
  const img=g.querySelector('.frame-tile img'),box=g.getBoundingClientRect();
  const style=getComputedStyle(g),dialog=g.closest('dialog');
  if(img.clientHeight!==630||dialog.scrollWidth>dialog.clientWidth)return false;
  if(![style.overflowX,style.overflowY].every(v=>v==='auto'||v==='scroll'))return false;
  for(const edge of ['end','start']){
   img.scrollIntoView({block:edge,inline:edge,container:'nearest'});
   const r=img.getBoundingClientRect(),x=edge==='start'?r.left:r.right,y=edge==='start'?r.top:r.bottom;
   if(x<box.left-1||x>box.left+g.clientWidth+1||y<box.top-1||y>box.top+g.clientHeight+1)return false;
  }
  img.scrollIntoView({block:'end',inline:'start',container:'nearest'});
  return true;
 }));
 await page.screenshot({path:path.join(work,'grid-oversized.png')});
 await scale.selectOption('1');
 await checkSize(64,42);
 await page.setViewportSize({width:1250,height:900});
 await checkSize(64,42);
 await page.locator('#close').click();
}

async function testPreviewScale(page,work){
 await openSprite(page,'spr_long');
 await page.locator('#detail-format').selectOption('png');
 await page.locator('#scrub').press('Home');
 await page.locator('#canvas').waitFor({state:'visible'});
 const displaySize=()=>page.locator('#canvas').evaluate(canvas=>[canvas.clientWidth,canvas.clientHeight]);
 for(const scale of ['1','2','10']){
  await page.locator('#detail-scale').selectOption(scale);
  const dimensions=[128*scale,56*scale];
  assert((await page.locator('#detail-size').innerText()).includes('导出 '+dimensions.join(' × ')+' px'));
  assert.deepEqual(await displaySize(),dimensions);
 }
 await page.setViewportSize({width:430,height:900});
 assert.deepEqual(await displaySize(),[1280,560]);
 assert(await page.locator('#stage').evaluate(stage=>{
  const canvas=stage.querySelector('canvas'), box=stage.getBoundingClientRect();
  if(stage.scrollWidth<=stage.clientWidth||stage.scrollHeight<=stage.clientHeight)return false;
  for(const right of [false,true])for(const bottom of [false,true]){
   stage.scrollLeft=right?stage.scrollWidth:0;
   stage.scrollTop=bottom?stage.scrollHeight:0;
   const rect=canvas.getBoundingClientRect();
   const x=right?rect.right:rect.left, y=bottom?rect.bottom:rect.top;
   if(x<box.left||x>box.left+stage.clientWidth||y<box.top||y>box.top+stage.clientHeight)return false;
  }
  stage.scrollTo(0,0);
  return true;
 }));
 await page.locator('#stage').scrollIntoViewIfNeeded();
 await page.screenshot({path:path.join(work,'preview-narrow.png')});
 await page.locator('#detail-scale').selectOption('2');
 assert.deepEqual(await displaySize(),[256,112]);
 await page.setViewportSize({width:1250,height:900});
 assert.deepEqual(await displaySize(),[256,112]);
}

async function testGrid(page,work,index,requests){
 await page.locator('#view-all').click();
 const grid=page.locator('#frame-grid'),tiles=grid.locator('.frame-tile');
 assert.equal(await tiles.count(),128);
 assert.equal(await page.locator('#view-all').getAttribute('aria-pressed'),'true');
 assert(await page.locator('#stage').isHidden());
 await page.locator('#frame-columns').press('Home');
 await page.locator('#frame-columns').press('ArrowRight');
 await page.locator('#frame-columns').press('ArrowRight');
 assert.equal(await page.locator('#columns-value').innerText(),'3');
 await page.waitForFunction(()=>document.querySelector('.frame-tile img')?.naturalWidth===128);
 assert.equal(await tiles.last().locator('img').count(),0);
 assert((await grid.locator('img').count())<64);
 assert(requests.size<64,'Opening the grid fetched too many frames');
 const tile=tiles.nth(index);
 await tile.scrollIntoViewIfNeeded();
 await page.waitForFunction(i=>{
  const tiles=document.querySelectorAll('.frame-tile');
  return !tiles[0].querySelector('img')&&tiles[i].querySelector('img')?.naturalWidth===128;
 },index);
 assert((await grid.locator('img').count())<64);
 await page.screenshot({path:path.join(work,'preview-grid.png')});
 // Zooming while inspecting late frames must not jump back to the selection at frame 0.
 await page.locator('#detail-scale').selectOption('5');
 await page.waitForFunction(()=>document.querySelector('.frame-tile img')?.clientWidth===640);
 assert(await grid.evaluate(g=>g.scrollTop>g.scrollHeight/2&&g.scrollWidth<=g.clientWidth));
 await page.locator('#detail-scale').selectOption('2');
 assert.equal(await page.locator('#columns-value').innerText(),'3');
 await tile.scrollIntoViewIfNeeded();
 await tile.click();
 await page.locator('#canvas').waitFor({state:'visible'});
 assert.equal(await page.locator('#view-single').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#play').innerText(),'播放');
 assert.equal(await page.locator('#scrub').inputValue(),String(index));
 assert.equal(await page.locator('#frame-label').innerText(),'帧 '+index+' / 127');
 assert.equal(await tiles.count(),0);
 const pixel=await page.locator('#canvas').evaluate((canvas,x)=>
  Array.from(canvas.getContext('2d').getImageData(x,2,1,1).data),index);
 assert.deepEqual(pixel,[36,192,140,255]);
 // Returning to the grid should bring the selected frame into view without manual scrolling.
 await page.locator('#view-all').click();
 assert.equal(await grid.locator('[aria-current=true]').getAttribute('data-index'),String(index));
 await page.waitForFunction(()=>{
  const grid=document.querySelector('#frame-grid'),tile=grid.querySelector('[aria-current=true]');
  const a=grid.getBoundingClientRect(),b=tile.getBoundingClientRect();
  return b.bottom>a.top&&b.top<a.bottom&&tile.querySelector('img')?.naturalWidth===128;
 });
 await page.locator('#view-single').click();
 await page.locator('#canvas').waitFor({state:'visible'});
 await page.screenshot({path:path.join(work,'preview-frame.png')});
}

async function testExport(page,output,index){
 await page.locator('#detail-speed').selectOption('custom');
 await page.locator('#detail-fps').fill('');
 assert(await page.locator('#export-one').isEnabled());
 await page.locator('#detail-format').selectOption('apng');
 assert(await page.locator('#export-one').isDisabled());
 await page.locator('#detail-format').selectOption('png');
 await page.waitForFunction(()=>document.querySelector('#canvas').draggable);
 await page.locator('#export-one').click();
 await page.waitForFunction(()=>document.querySelector('#detail-status').textContent==='已导出 1 项');
 const files=fs.readdirSync(output,{recursive:true}).filter(file=>file.endsWith('.png'));
 assert.equal(files.length,1);
 const png=path.join(output,files[0]);
 const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(png),'manifest.json'),'utf8'));
 assert.equal(manifest.options.frame_index,index);
 assert.deepEqual(manifest.records[0].files,[{file:path.basename(png),frame:index}]);
 // Decode the exported PNG independently. The 2× marker in row 4 identifies the source frame.
 const result=await page.evaluate(async encoded=>{
  const bytes=Uint8Array.from(atob(encoded),character=>character.charCodeAt(0));
  const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const context=new OffscreenCanvas(image.width,image.height).getContext('2d');
  context.drawImage(image,0,0);
  const row=context.getImageData(0,4,image.width,1).data;
  const markers=[];
  for(let x=0;x<image.width;x++)if(row[x*4+3])markers.push(x);
  return {width:image.width,height:image.height,markers};
 },fs.readFileSync(png,'base64'));
 assert.deepEqual(result,{width:256,height:112,markers:[index*2,index*2+1]});
 assert(await page.locator('#open-folder').isEnabled());
 // Preparing a drag must not pause playback. A slow image must still reach the canvas.
 await page.locator('#detail-fps').fill('30');
 const connection=await page.context().newCDPSession(page);
 await connection.send('Network.enable');
 const conditions={offline:false,downloadThroughput:-1,uploadThroughput:-1};
 await connection.send('Network.emulateNetworkConditions',{...conditions,latency:160});
 await page.locator('#play').click();
 await page.waitForFunction(index=>{
  const canvas=document.querySelector('#canvas');
  const row=canvas.getContext('2d').getImageData(0,2,128,1).data;
  return row.some((v,i)=>i%4===3&&v&&i!==index*4+3);
 },index,{timeout:5000});
 await page.waitForTimeout(500);
 assert.equal(await page.locator('#play').innerText(),'暂停');
 await page.locator('#play').click();
 await connection.send('Network.emulateNetworkConditions',{...conditions,latency:0});
 await connection.detach();
 await page.locator('#close').click();
 await openSprite(page,'spr_uneven');
 await page.locator('#detail-format').selectOption('png-all');
 assert.match(await page.locator('#detail-size').innerText(),/按各帧原始尺寸/);
 await page.locator('#view-all').click();
 await page.waitForFunction(()=>document.querySelectorAll('.frame-tile img').length===2);
 assert.deepEqual(await page.locator('.frame-tile img').evaluateAll(imgs=>
  imgs.map(img=>[img.clientWidth,img.clientHeight])),[[24,16],[16,24]]);
 await page.locator('#view-single').click();
 await page.locator('#detail-format').selectOption('png');
 assert.match(await page.locator('#detail-size').innerText(),/24 × 16/);
 const size=()=>page.locator('#canvas').evaluate(c=>[c.clientWidth,c.clientHeight]);
 await page.locator('#canvas').waitFor({state:'visible'});
 assert.deepEqual(await size(),[24,16]);
 await page.locator('#frame-next').click();
 assert.match(await page.locator('#detail-size').innerText(),/16 × 24/);
 await page.locator('#canvas').waitFor({state:'visible'});
 assert.deepEqual(await size(),[16,24]);
 await page.locator('#detail-format').selectOption('gif');
 assert.deepEqual(await size(),[24,24]);
 await page.locator('#detail-format').selectOption('png');
 await page.locator('#close').click();
}

async function testUnavailable(page,work){
 await openSprite(page,'spr_incomplete');
 assert.match(await page.locator('#detail-size').innerText(),/帧不完整/);
 assert(await page.locator('#export-one').isDisabled());
 assert(await page.locator('#open-folder').isDisabled());
 await page.locator('#view-all').click();
 const missing=page.locator('.frame-tile').nth(1);
 assert.equal(await missing.locator('.preview').innerText(),'无位图');
 await missing.click();
 assert.equal(await page.locator('#frame-message').innerText(),'此帧无位图');
 assert(await page.locator('#canvas').isHidden());
 await page.screenshot({path:path.join(work,'preview-missing.png')});
 await page.locator('#frame-prev').click();
 await page.locator('#canvas').waitFor({state:'visible'});
 assert.equal(await page.locator('#scrub').inputValue(),'0');
 await page.locator('#close').click();
 await page.locator('#multi').uncheck();
 await openSprite(page,'spr_no_bitmap');
 assert.equal(await page.locator('#frame-message').innerText(),'无位图帧');
 assert(await page.locator('#canvas').isHidden());
 assert(await page.locator('#view-switch').isHidden());
 for(const id of ['play','scrub','frame-prev','frame-next','export-one','open-folder']){
  assert(await page.locator('#'+id).isDisabled(),id);
 }
 await page.locator('#close').click();
 await openSprite(page,'spr_long');
 await page.locator('#canvas').waitFor({state:'visible'});
 assert.equal(await page.locator('#scrub').inputValue(),'0');
 assert(await page.locator('#export-one').isEnabled());
 await page.locator('#close').click();
}

(async()=>{
 const root=path.resolve(process.argv[2]);
 const {work,fixtures,env}=createFixture('preview-');
 const output=path.join(work,'exports');
 const app=await electron.launch({executablePath:path.join(root,'SpriteLibrary.exe'),env});
 try{
  const page=await app.firstWindow(),errors=[],requests=new Set();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',request=>{
   const pathname=new URL(request.url()).pathname;
   if(pathname.includes('/128x56-'))requests.add(pathname);
  });
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await page.setViewportSize({width:1250,height:900});
  await importFixture(page,fixtures,'preview');
  await page.locator('#output-dir').fill(output);
  await page.locator('#output-dir').press('Tab');
  await testShortCycle(page,work);
  await testPreviewScale(page,work);
  const index=111;
  await testGrid(page,work,index,requests);
  assert(requests.size>0);
  await testExport(page,output,index);
  await testUnavailable(page,work);
  assert.equal(await page.locator('#error').textContent(),'');
  assert.deepEqual(errors,[]);
  console.log('PASS preview at export scale, scrollable overflow, lazy frame grid, selected PNG pixels, incomplete sprites');
  console.log('Screenshots:',work);
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
