const {_electron}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const {createFixture,importFixture}=require('./test_browse.cjs');

async function openCard(page,number){
 await page.locator('.card .open').nth(number).click();
 await page.waitForFunction(()=>document.querySelector('#name').textContent!=='加载中');
}

(async()=>{
 const {fixtures,env}=createFixture('view-memory-');
 const launch=()=>_electron.launch({executablePath:path.resolve(process.argv[2],'SpriteLibrary.exe'),env});
 let app=await launch();
 try{
  let page=await app.firstWindow();
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await importFixture(page,fixtures,'mixed');
  for(const id of ['speed-mode','detail-speed'])assert.equal(await page.locator('#'+id).inputValue(),'3.75');
  await page.locator('#format').selectOption('gif');
  await page.locator('#scale').selectOption('custom');
  await page.locator('#custom-scale').fill('2.5');
  await page.locator('#speed-mode').selectOption('7.5');
  await openCard(page,0);
  await page.locator('#detail-format').selectOption('png-all');
  await page.locator('#detail-scale').selectOption('custom');
  await page.locator('#detail-custom-scale').fill('.5');
  await page.locator('#detail-speed').selectOption('custom');
  await page.locator('#detail-fps').fill('9');
  await page.locator('#close').click();
  await openCard(page,1);
  assert.equal(Number(await page.locator('#detail-custom-scale').inputValue()),0.5);
  assert.equal(await page.locator('#detail-format').inputValue(),'png-all');
  await page.waitForFunction(async()=>{
   const s=await fetch('/api/settings').then(r=>r.json());
   return s.view_options.detail?.fps===9&&s.view_options.batch?.fps===7.5;
  });
  await app.close();
  app=await launch();
  page=await app.firstWindow();
  await page.waitForFunction(()=>document.querySelector('.card')&&document.querySelector('#custom-scale').value==='2.5');
  assert.equal(await page.locator('#format').inputValue(),'gif');
  assert.equal(await page.locator('#speed-mode').inputValue(),'7.5');
  await page.locator('#speed-mode').selectOption('30');
  await openCard(page,0);
  assert.equal(Number(await page.locator('#detail-custom-scale').inputValue()),0.5);
  assert.equal(await page.locator('#detail-fps').inputValue(),'9');
  assert.equal(await page.locator('#detail-speed').inputValue(),'custom');
  assert.equal(await page.locator('#detail-format').inputValue(),'png-all');
  await page.locator('#detail-format').selectOption('apng');
  // At half size the fixture's single moving pixel disappears from both frames.
  await page.locator('#detail-scale').selectOption('1');
  await page.locator('#detail-speed').selectOption('30');
  await page.waitForFunction(async()=>{
   const {view_options:v}=await fetch('/api/settings').then(r=>r.json());
   return v.batch.fps===30&&v.detail.fps===30;
  });
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('.card')&&document.querySelector('#custom-scale').value==='2.5');
  assert.equal(await page.locator('#speed-mode').inputValue(),'30');
  assert(await page.locator('#custom-label').isHidden());
  await openCard(page,0);
  assert.equal(await page.locator('#detail-speed').inputValue(),'30');
  assert(await page.locator('#detail-custom-label').isHidden());
  const request=page.waitForRequest(r=>r.url().endsWith('/api/export'));
  await page.locator('#export-one').click();
  assert.equal((await request).postDataJSON().options.fps,30);
  await page.waitForFunction(()=>document.querySelector('#detail-status').textContent==='已导出 1 项');
  console.log('PASS: independent batch/detail preferences, common 30 FPS after reload and APNG export');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
