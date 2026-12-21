// Run against a built PWA on localhost, with generated non-game fixtures.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const http=require('node:http'),fs=require('node:fs');
 const root=path.resolve(process.argv[2]||'releases/mobile-pwa-20261030-v2');
 const fixture=name=>path.join(path.resolve(process.argv[3]||'releases/mobile-pwa-test'),name);
 const out=fs.mkdtempSync(path.resolve('releases/mobile-pwa-check-'));
 const server=http.createServer((req,res)=>{
  const url=decodeURIComponent(req.url.split('?')[0]),file=path.join(root,url==='/'?'index.html':url);
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return}
  try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file))}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.PWA_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForFunction(()=>document.querySelector('#offline-status').textContent.includes('已就绪'));
  const version=fs.readFileSync(path.join(__dirname,'android/AndroidManifest.xml'),'utf8').match(/android:versionName="([^"]+)"/)[1];
  assert.equal(await page.locator('#app-version').textContent(),'v'+version);
  await page.setViewportSize({width:360,height:780});
  const [title,badge,subtitle,helpButton]=await Promise.all(['h1','#app-version','.app-heading p','#open-help'].map(s=>page.locator(s).boundingBox()));
  assert(title.y+title.height<=badge.y&&badge.y+badge.height<=subtitle.y);
  assert(helpButton.x>=title.x+title.width&&helpButton.y===title.y);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const toggle=page.locator('.browse-heading label');
  assert.equal(await toggle.getAttribute('title'),'详情见右上角“使用说明”');
  await toggle.click();assert(await page.locator('#game-fps').isChecked());
  await toggle.click();assert(!await page.locator('#game-fps').isChecked());
  await page.screenshot({path:path.join(out,'version-360.png')});
  await page.locator('#open-help').click();
  assert(await page.locator('#help').isVisible());assert.equal(await page.locator('#help a').count(),4);
  const section=page.locator('#help p').filter({hasText:'游戏原速推荐'});
  const heading='游戏原速推荐（测试，仅限DR，不完整）';
  assert.equal(await section.locator('b').textContent(),heading);
  assert.equal(await section.textContent(),heading+'开启后，打开精灵时会自动选中游戏中出现过的推荐速度。推荐按帧率从低到高排列，在速度菜单顶部标黄，可手动改选。没有推荐时沿用上次手动设置的速度。批量导出不受影响。已核对的好人汉化版中，同章相同变体也可参考原版速度。有些速度只用于一段动作，无法还原停顿或变速。');
  assert(await page.locator('#help .detail-body').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(out,'help-360.png')});
  await page.locator('#close-help').click();assert(!(await page.locator('#help').isVisible()));
  await page.setViewportSize({width:390,height:844});
  // Full verification must still reject damaged PNG payloads after read batching.
  const stored=[...fs.readFileSync(fixture('stored.zip'))];
  const corrupted=await page.evaluate(async bytes=>{
   const data=new Uint8Array(bytes);
   const marker=data.findIndex((v,i)=>v===137&&data[i+1]===80&&data[i+2]===78&&data[i+3]===71);
   if(marker<0)throw Error('Missing fixture PNG');data[marker+32]^=1;
   const {SpriteArchive}=await import('./archive.js');const archive=await SpriteArchive.open(new Blob([data]));
   try{await archive.verify(()=>{});return {rejected:false}}catch(e){return {rejected:e.message.includes('校验失败'),released:archive.blocks===null}}
  },stored);
  assert.deepEqual(corrupted,{rejected:true,released:true});
  await page.locator('#pack-input').setInputFiles(fixture('sample.zip'));
  await page.locator('.card').waitFor();await page.waitForFunction(()=>!document.querySelector('#import-pack').disabled);
  assert.equal(await page.locator('#chapter option').count(),3);
  await page.locator('.star').first().click();assert.equal(await page.locator('.card.favorite').count(),1);
  await page.locator('#chapter').selectOption('2');
  await page.locator('.card input[type=checkbox]').check();
  await page.locator('#pack-input').setInputFiles(fixture('stored.zip'));
  await page.waitForFunction(()=>document.querySelector('#pack-status').textContent.includes('已导入'));
  assert.equal(await page.locator('#packs option').count(),1);
  assert.equal(await page.locator('#chapter').inputValue(),'2');
  assert(await page.locator('.card input[type=checkbox]').isChecked());
  await page.locator('#batch summary').click();
  assert.equal(await page.locator('#batch-speed').inputValue(),'3.75');
  await page.locator('#batch-speed').selectOption('30');
  assert(await page.locator('#batch-fps').isHidden());
  await page.locator('#batch-format').selectOption('apng');
  await page.locator('#export-batch').click();await page.locator('.save-file').waitFor();
  assert.match(await page.locator('.save-file').getAttribute('download'),/_30fps_/);
  await page.locator('#job-close').click();
  await page.locator('#batch-format').selectOption('png-all');
  await page.locator('#batch summary').click();
  await page.locator('.card input[type=checkbox]').uncheck();
  await page.locator('#chapter').selectOption('0');
  await page.locator('#pack-input').setInputFiles(fixture('bad.zip'));
  await page.waitForFunction(()=>document.querySelector('#pack-status').textContent.includes('无效'));
  assert.equal(await page.locator('.card').count(),1);
  await page.locator('.thumb').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);
  assert.equal(await page.locator('#speed').inputValue(),'3.75');
  await page.locator('#speed').selectOption('30');
  assert(await page.locator('#fps').isHidden());
  await page.locator('#scale').selectOption('custom');await page.locator('#custom-scale').fill('2.5');await page.locator('#custom-scale').blur();
  assert.equal(await page.locator('#copy').count(),0);
  assert.equal(await page.locator('#close').textContent(),'返回');
  // Footer stays at the lower right while detail content scrolls, in both orientations.
  for(const viewport of [{width:390,height:780},{width:780,height:390}]){
   await page.setViewportSize(viewport);
   const before=await page.locator('#close').boundingBox();
   await page.locator('#detail .detail-body').evaluate(e=>e.scrollTop=e.scrollHeight);
   const after=await page.locator('#close').boundingBox(),dialog=await page.locator('#detail').boundingBox();
   assert.deepEqual(after,before);assert(after.x>dialog.x+dialog.width/2);
   assert(after.y+after.height<=viewport.height);assert(after.y>dialog.y+dialog.height-100);
   await page.locator('#detail .detail-body').evaluate(e=>e.scrollTop=0);
  }
  await page.setViewportSize({width:390,height:844});
  // Wait for ResizeObserver to refit the preview after switching back to portrait.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const previewBefore=await page.locator('#canvas').boundingBox();await page.locator('#custom-scale').fill('20');await page.locator('#custom-scale').blur();assert.deepEqual(await page.locator('#canvas').boundingBox(),previewBefore);await page.locator('#custom-scale').fill('2.5');await page.locator('#custom-scale').blur();
  for(const format of ['png','apng','gif','png-all']){
   await page.locator('#format').selectOption(format);await page.locator('#export').click();await page.locator('.save-file').waitFor();
   const download=page.waitForEvent('download');await page.locator('.save-file').click();const file=await download;
   if(format==='apng'||format==='gif')assert.match(file.suggestedFilename(),/_30fps_/);
   await file.saveAs(path.join(out,format+'-'+file.suggestedFilename()));
   await page.locator('#job-close').click();await page.waitForFunction(()=>!document.querySelector('#job').open);
  }
  await page.locator('#close').click();await page.waitForFunction(()=>!document.querySelector('#detail').open);
  await context.setOffline(true);await page.reload();await page.locator('.card.favorite').waitFor();
  assert.equal(await page.locator('#batch-speed').inputValue(),'30');
  assert.equal(await page.locator('#speed').inputValue(),'30');
  await page.locator('.thumb').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);
  assert.equal(await page.locator('#custom-scale').inputValue(),'2.5');
  for(const width of [320,390,768]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await page.locator('#detail').evaluate(e=>e.scrollWidth<=e.clientWidth));await page.waitForFunction(()=>{const c=document.querySelector('#canvas').getBoundingClientRect(),s=document.querySelector('.stage').getBoundingClientRect();return c.width<=s.width&&c.height<=s.height});}
  await page.screenshot({path:path.join(out,'detail.png')});
  await page.locator('#close').click();await page.waitForFunction(()=>!document.querySelector('#detail').open);
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(out,'browse.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  await context.setOffline(false);
  const native=await context.newPage();native.on('pageerror',e=>console.error('Native page error:',e.message));
  await native.addInitScript(()=>{
   window.nativeFiles=[];let current;
   window.AndroidExports={begin(name){current={name,parts:[]};return 'test'},append(id,data){current.parts.push(atob(data));return true},finish(id,action){nativeFiles.push({...current,action,bytes:current.parts.join('')});return true}};
  });
  await native.goto('http://127.0.0.1:'+server.address().port+'/');
  await native.waitForFunction(()=>!document.querySelector('body > footer'));assert.equal(await native.locator('body > footer').count(),0);
  await native.locator('.thumb').click();await native.waitForFunction(()=>!document.querySelector('#export').disabled);
  await native.locator('#format').selectOption('gif');await native.locator('#export').click();await native.locator('.save-file').waitFor();
  await native.locator('.save-file').click();await native.waitForFunction(()=>nativeFiles.length===1);
  await native.getByRole('button',{name:'分享文件',exact:true}).click();await native.waitForFunction(()=>nativeFiles.length===2);
  const files=await native.evaluate(()=>nativeFiles.map(f=>({action:f.action,header:f.bytes.slice(1,4)})));
  assert.deepEqual(files.map(f=>f.action),['save','share']);assert.equal(files[0].header,'IF8');
  await native.close();
  await page.bringToFront();
  await page.locator('#pack-input').setInputFiles(fixture('gm.zip'));
  await page.waitForFunction(()=>document.querySelector('.card-top label')?.textContent.includes('GM · 2 帧'));
  assert.equal(await page.locator('#chapter option').count(),1);
  await page.locator('.thumb').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);
  await page.locator('#scale').selectOption('custom');await page.locator('#custom-scale').fill('2.5');await page.locator('#custom-scale').blur();
  assert.match(await page.locator('#dimensions').textContent(),/22 × 18 px/);
  await page.locator('#format').selectOption('png');await page.locator('#export').click();
  await page.locator('.save-file').waitFor();
  assert.match(await page.locator('.save-file').getAttribute('download'),/^sample_GM_/);
  assert.deepEqual(errors,[]);
  const size=await page.locator('.save-file').evaluate(async el=>{
   const bitmap=await createImageBitmap(await(await fetch(el.href)).blob());
   return [bitmap.width,bitmap.height];
  });
  assert.deepEqual(size,[22,18]);
  const $=selector=>page.locator(selector);
  async function close(id){
   await $(id==='job'?'#job-close':'#close').click();
   await page.waitForFunction(id=>!document.getElementById(id).open,id);
  }
  async function mount(name){
   await $('#pack-input').setInputFiles(fixture(name+'.zip'));
   await page.waitForFunction(name=>document.querySelector('#packs').selectedOptions[0]?.textContent.toLowerCase()===name&&!document.querySelector('#import-pack').disabled,name);
  }
  await close('job');await close('detail');
  await mount('incomplete');
  assert.equal(await $('#grid .card').count(),1);
  assert.match(await $('#pack-status').innerText(),/3 个精灵\s+没有完整可用的精灵 · 部分缺帧 1 · 无位图 2/);
  await mount('static');
  assert.match(await $('#pack-status').innerText(),/3 个精灵\s+完整可用 2 · 部分缺帧 0 · 无位图 1/);
  assert.equal(await $('#multi').isChecked(),false);
  const names=()=>$('#grid .card button:not(.star) > div:last-child').allTextContents();
  const original=['spr_Cat_Idle','Spr_cat-run','empty'];
  assert.deepEqual(await names(),original);
  await $('#search').fill(' CAT   spr -IDLE ');
  assert.deepEqual(await names(),['Spr_cat-run']);
  await $('#search').fill('-');assert.deepEqual(await names(),['Spr_cat-run']);
  await $('#search').fill('');
  await $('#more-filters summary').click();
  await $('#min-width').fill('8');await $('#max-height').fill('7');
  assert.deepEqual(await names(),['spr_Cat_Idle']);
  await $('#max-width').fill('5');assert.equal(await $('#filter-state').textContent(),'范围无效');
  await $('#reset-filters').click();
  await $('#max-frames').fill('0');assert.deepEqual(await names(),['empty']);
  await $('#reset-filters').click();
  await $('#min-frames').fill('1');assert.deepEqual(await names(),original.slice(0,2));
  await $('#reset-filters').click();
  for(const [key,order] of [['area-desc',[1,0,2]],['area',[2,0,1]],['name',[2,0,1]],['name-desc',[1,0,2]],['frames-desc',[0,1,2]],['frames',[2,0,1]],['catalog',[0,1,2]]]){
   await $('#sort').selectOption(key);
   assert.deepEqual(await names(),order.map(i=>original[i]),key);
  }
  await page.setViewportSize({width:320,height:750});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(out,'filters.png'),fullPage:true});
  await $('#multi').check();assert.equal(await $('.card').count(),0);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#packs').value);
  assert(await $('#multi').isChecked());assert.equal(await $('.card').count(),0);
  await $('#multi').uncheck();
  await mount('long');
  assert.equal(await $('#multi').isChecked(),false);
  await $('.thumb').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled);
  await $('#all-frames').click();
  assert.equal(await $('#frame-grid button').count(),128);
  assert.equal(await $('#frame-grid button').first().textContent(),'0');
  await page.waitForFunction(()=>document.querySelector('#frame-grid img')?.naturalWidth===9);
  assert(await $('#frame-grid img').count()<128);
  for(const viewport of [{width:320,height:750},{width:780,height:390}]){
   await page.setViewportSize(viewport);
   await $('#frame-grid').scrollIntoViewIfNeeded();
   assert(await $('#detail').evaluate(e=>e.scrollWidth<=e.clientWidth));
   assert(await $('#frame-grid').evaluate(e=>e.scrollWidth<=e.clientWidth));
   await page.screenshot({path:path.join(out,'frames-'+viewport.width+'.png')});
  }
  const last=$('#frame-grid button').last();
  await last.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('#frame-grid button:last-child img')?.naturalWidth===9);
  await last.click();
  assert(await $('#frame-grid').isHidden());assert.equal(await $('#play').textContent(),'播放');
  assert.equal(await $('#scrub').inputValue(),'127');
  await $('#speed').selectOption('custom');await $('#fps').fill('');
  await $('#all-frames').click();await last.click();
  await $('#format').selectOption('png');await $('#export').click();await $('.save-file').waitFor();
  assert.match(await $('.save-file').getAttribute('download'),/_0127\.png$/);
  await close('job');await close('detail');
  await $('#batch summary').click();await $('#batch-speed').selectOption('custom');await $('#batch-fps').fill('');
  await $('#select-page').click();await $('#export-batch').click();await $('.save-file').waitFor();
  assert.match(await $('.save-file').getAttribute('download'),/\.zip$/);
  await close('job');
  // The same synthetic sprites use known original, known translated and older source hashes.
  await page.setViewportSize({width:320,height:750});
  await mount('rates');
  const values=()=>$('#speed option').evaluateAll(list=>list.map(o=>o.value));
  const defaults=['3.75','7.5','30','custom'];
  const allRates=['7.5','10','10.02','15','30'];
  const openRate=async(i=0)=>{
   await $('.thumb').nth(i).click();
   await page.waitForFunction(()=>!document.querySelector('#export').disabled);
  };
  async function expectRates(rates){
   await $('#game-fps-hint').waitFor();
   assert.equal(await $('#game-fps-hint').textContent(),rates.length?rates.length+' 个推荐速度':'无可靠推荐速度');
   assert.deepEqual(await $('#speed option.recommended').allTextContents(),rates);
   assert.deepEqual(await values(),[...rates,...defaults.filter(value=>!rates.includes(value))]);
   if(rates.length)assert.equal(await $('#speed').inputValue(),rates[0]);
  }
  assert(!await $('#game-fps').isChecked());
  await openRate();
  assert.deepEqual(await values(),defaults);
  assert(await $('#game-fps-hint').isHidden());
  await $('#speed').selectOption('3.75');await close('detail');
  await $('#game-fps').check();
  await openRate();
  await expectRates(allRates);
  assert.equal(await $('#favorite-detail').textContent(),'☆');
  assert.deepEqual(await $('#batch-speed option').evaluateAll(list=>list.map(o=>o.value)),defaults);
  await $('#speed').click();await page.screenshot({path:path.join(out,'game-fps.png')});
  assert(await $('#speed option.recommended').evaluateAll(list=>list.every(o=>getComputedStyle(o).color==='rgb(255, 233, 67)')));
  await page.keyboard.press('Escape');
  await $('#speed').selectOption('10.02');await close('detail');
  await openRate();await expectRates(allRates);await close('detail');
  await $('#chapter').selectOption('4');await openRate();
  await expectRates(['10.02','30']);await close('detail');
  async function checkFifth(translated){
   await $('#chapter').selectOption('5');await openRate();
   await expectRates(['10.02','15','30']);await close('detail');
   await openRate(1);
   await expectRates(['5']);await close('detail');
   await openRate(2);
   await expectRates([]);
   assert.equal(await $('#speed').inputValue(),'custom');
   assert.equal(await $('#fps').inputValue(),'10.02');await close('detail');
   await openRate(3);
   await expectRates(translated?[]:['1.5']);await close('detail');
  }
  await checkFifth(false);
  await mount('rates-zh');await openRate();
  await expectRates(allRates);await close('detail');
  await checkFifth(true);
  await openRate(1);await expectRates(['5']);
  await $('#format').selectOption('apng');await $('#export').click();await $('.save-file').waitFor();
  assert.match(await $('.save-file').getAttribute('download'),/_5fps_/);
  await close('job');await close('detail');
  await mount('old-fifth');await openRate();
  await expectRates(['7.5','10','10.02','30']);await close('detail');
  await $('#chapter').selectOption('5');await openRate();
  await expectRates([]);
  assert.equal(await $('#speed').inputValue(),'custom');
  assert.equal(await $('#fps').inputValue(),'10.02');await close('detail');
  await $('#chapter').selectOption('0');await openRate(1);
  await expectRates(['12.626506']);
  await $('#speed').selectOption('custom');assert.equal(await $('#fps').inputValue(),'12.626506');
  await $('#speed').selectOption('12.626506');await close('detail');
  await context.setOffline(true);await page.reload();await openRate(1);
  await expectRates(['12.626506']);
  assert(await $('#game-fps').isChecked());
  assert.equal(await $('#speed').inputValue(),'12.626506');await close('detail');
  await $('#game-fps').uncheck();await openRate(1);
  assert.deepEqual(await values(),defaults);
  assert(await $('#game-fps-hint').isHidden());
  assert.equal(await $('#fps').inputValue(),'12.626506');
  await $('#format').selectOption('apng');await $('#export').click();await $('.save-file').waitFor();
  assert.match(await $('.save-file').getAttribute('download'),/_12\.626506fps_/);
  await close('job');
  await $('#fps').fill('5.125');await $('#fps').blur();await close('detail');
  await $('#game-fps').check();await page.reload();await openRate();
  await expectRates(['7.5','10','10.02','30']);await close('detail');
  await $('#game-fps').uncheck();await openRate();
  assert.deepEqual(await values(),defaults);
  assert(await $('#game-fps-hint').isHidden());
  assert.equal(await $('#speed').inputValue(),'custom');
  assert.equal(await $('#fps').inputValue(),'5.125');await close('detail');
  await $('#game-fps').check();
  await mount('legacy');await openRate();
  await expectRates([]);
  await close('detail');
  for(const name of ['null-source','bad-source']){
   await $('#pack-input').setInputFiles(fixture(name+'.zip'));
   await page.waitForFunction(()=>!document.querySelector('#import-pack').disabled&&document.querySelector('#pack-status').textContent.includes('来源摘要无效'));
   assert.equal(await $('#packs option:checked').textContent(),'legacy');
  }
  await $('#packs').selectOption({label:'GM 测试包'});
  await page.waitForFunction(()=>document.querySelector('#pack-status').textContent.startsWith('GM'));
  await openRate();
  await expectRates([]);
  assert.equal(await $('#fps').inputValue(),'5.125');
  assert.deepEqual(errors,[]);
  console.log('PASS: mobile filters, sorting, lazy frame grid, nearest-even scaling, PNG without FPS, DR/GM import, game speed menu, offline restore and mock Android bridge:',out);
 }catch(e){console.error('Page status:',await page.locator('#detail-status').textContent(), 'Errors:',errors);throw e}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
