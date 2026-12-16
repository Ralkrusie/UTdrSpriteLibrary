// node tools/desktop/test_browse.cjs releases/windows-…
// Requires Playwright and a Python interpreter with Pillow (PYTHON or the repository's .venv).
const {_electron:electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');

function createFixture(prefix){
 const repo=path.resolve(__dirname,'../..');
 const work=fs.mkdtempSync(path.join(repo,'releases',prefix));
 const fixtures=path.join(work,'fixtures');
 const env={...process.env,UTDR_DATA_DIR:path.join(work,'data')};
 delete env.ELECTRON_RUN_AS_NODE;
 const local=path.join(repo,'.venv/Scripts/python.exe');
 const python=process.env.PYTHON||(fs.existsSync(local)?local:'python');
 execFileSync(python,['-B',path.join(__dirname,'browse_fixture.py'),fixtures],{env,windowsHide:true});
 return {work,fixtures,env};
}

async function importFixture(page,fixtures,file,name=file){
 await page.locator('#manage-library').click();
 await page.locator('#import-mode').selectOption('zip');
 await page.locator('#import-path').fill(path.join(fixtures,file+'.zip'));
 // Even a duplicate triggers a fresh package listing before the dialog updates.
 const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/libraries')&&r.request().method()==='GET');
 await page.locator('#start-import').click();
 await refreshed;
 await page.waitForFunction(label=>document.querySelector('#library-name').value===label&&
  !document.querySelector('#rename-library').disabled,name);
 const status=await page.locator('#import-status').innerText();
 const info=await page.locator('#library-info').innerText();
 await page.locator('#close-library').click();
 return {status,info};
}
module.exports={createFixture,importFixture};

async function testPackageState(page,fixtures){
 const mixed=await importFixture(page,fixtures,'mixed');
 const counts='完整可用 58 · 部分缺帧 1 · 无位图 1';
 assert.equal(mixed.status,'已导入 · '+counts);
 assert(mixed.info.includes('60 个精灵 / '+counts));
 assert(await page.locator('#multi').isChecked());
 await page.locator('#chapter').selectOption('5');
 const picks=page.locator('.card .pick input');
 await picks.nth(46).click();
 await page.locator('#next').click();
 const checkPosition=async n=>{
  assert.equal(await page.locator('#chapter').inputValue(),'5');
  assert.equal(await page.locator('#page-number').inputValue(),'2');
  assert.equal(await page.locator('.resource-name').first().innerText(),'spr_lane_48');
  assert.equal(await page.locator('#selection').innerText(),'已选 '+n+' 个变体');
 };
 await checkPosition(1);
 await page.locator('#manage-library').click();
 await page.locator('#library-name').fill('renamed');
 await page.locator('#library-version').fill('2');
 await page.locator('#rename-library').click();
 await page.waitForFunction(()=>document.querySelector('#manager-status').textContent==='已保存信息');
 await page.locator('#close-library').click();
 assert.equal(await page.locator('#library option:checked').innerText(),'renamed');
 assert.equal(await page.locator('#library-summary').innerText(),'DR · 2');
 await checkPosition(1);
 await picks.nth(1).click({modifiers:['Shift']});
 await checkPosition(4);
 const duplicate=await importFixture(page,fixtures,'mixed','renamed');
 assert.equal(duplicate.status,'素材包已存在 · '+counts);
 assert.equal(await page.locator('#library option').count(),1);
 await checkPosition(4);
 await picks.nth(3).click({modifiers:['Shift']});
 await checkPosition(6);
 assert.equal(await page.locator('.pick input:checked').count(),4);
 await page.locator('#clear').click();
}

async function testBatchPng(page,work){
 const output=path.join(work,'exports');
 await page.locator('#output-dir').fill(output);
 await page.locator('#output-dir').press('Tab');
 await page.locator('.card .pick input').first().click();
 await page.locator('#speed-mode').selectOption('custom');
 await page.locator('#fps').fill('');
 for(const id of ['export-selected','save-preset'])assert(await page.locator('#'+id).isDisabled());
 await page.locator('#format').selectOption('png');
 assert(await page.locator('#batch-speed-label').isHidden());
 for(const id of ['export-selected','save-preset'])assert(await page.locator('#'+id).isEnabled());
 await page.locator('#export-selected').click();
 await page.waitForFunction(()=>document.querySelector('#job-status').textContent==='已导出 1 项');
 const files=fs.readdirSync(output,{recursive:true}).filter(file=>file.endsWith('.png'));
 assert.equal(files.length,2);
 await page.locator('#preset-summary').click();
 await page.locator('#preset-name').fill('逐帧 PNG');
 await page.locator('#save-preset').click();
 await page.waitForFunction(()=>document.querySelector('#preset-status').textContent==='已保存');
 assert(await page.locator('#use-preset').isChecked());
 const {presets}=await page.evaluate(()=>fetch('/api/settings').then(r=>r.json()));
 assert.equal(presets.length,1);
 assert.equal(presets[0].format,'png');
 assert.equal(presets[0].fps,3.75);
}

async function testStatic(page,fixtures){
 const result=await importFixture(page,fixtures,'static');
 assert.equal(result.status,'已导入 · 完整可用 2 · 部分缺帧 0 · 无位图 0');
 assert(await page.locator('#chapter').isDisabled());
 assert.equal(await page.locator('#multi').isChecked(),false);
 assert.equal(await page.locator('#page-number').inputValue(),'1');
 assert.equal(await page.locator('#selection').innerText(),'已选 0 个变体');
 assert.deepEqual(await page.locator('.resource-name').allTextContents(),['spr_badge','spr_marker']);
 await page.locator('#select-page').click();
 assert.equal(await page.locator('.pick input:checked').count(),2);
 await page.locator('#library').selectOption({label:'renamed'});
 await page.waitForFunction(()=>document.querySelector('.resource-name')?.textContent==='spr_lane_00');
 assert(await page.locator('#multi').isChecked());
 assert(await page.locator('#chapter').isEnabled());
 assert.equal(await page.locator('#selection').innerText(),'已选 0 个变体');
}

async function testFilters(page){
 const search=page.locator('#search'),sort=page.locator('#sort');
 const expectWalk=async suffixes=>assert.deepEqual(await page.locator('.resource-name').allTextContents(),
  suffixes.map(suffix=>'spr_probe_walk_'+suffix));
 await page.locator('#chapter').selectOption('2');
 await search.fill('  PROBE   wAlK -left ');
 await expectWalk(['z','a','b']);
 await search.fill('probe walk');
 // Area ties (z, a) and frame count ties (a, b) must retain catalog order in both directions.
 for(const [value,names] of [
  ['name',['a','b','left','z']],['name-desc',['z','left','b','a']],
  ['area',['left','z','a','b']],['area-desc',['b','z','a','left']],
  ['frames',['a','b','z','left']],['frames-desc',['left','z','a','b']],
  ['catalog',['z','a','left','b']]
 ]){
  await sort.selectOption(value);
  await expectWalk(names);
 }
 await page.locator('#more-filters').click();
 const range=async(field,min,max)=>{
  await page.locator('#min-'+field).fill(min);
  await page.locator('#max-'+field).fill(max);
 };
 await range('width','8','12');
 await expectWalk(['z','a']);
 await range('height','8','8');
 await expectWalk(['z']);
 await range('frames','2','2');
 assert(await page.locator('#no-results').isVisible());
 await page.locator('#clear-ranges').click();
 assert.equal(await search.inputValue(),'probe walk');
 assert.equal(await page.locator('#chapter').inputValue(),'2');
 await expectWalk(['z','a','left','b']);
 await range('frames','2','2');
 await expectWalk(['a','b']);
 await range('frames','3','2');
 assert(await page.locator('#no-results').isVisible());
 assert(await page.locator('#max-frames').evaluate(input=>!input.validity.valid));
 await page.locator('#reset-filters').click();
 assert.equal(await search.inputValue(),'');
 assert.equal(await page.locator('#chapter').inputValue(),'');
 assert(await page.locator('#clear-ranges').isDisabled());
 assert.match(await page.locator('#stats').innerText(),/^60 个精灵变体/);
}

async function main(){
 const root=path.resolve(process.argv[2]);
 const {work,fixtures,env}=createFixture('browse-');
 const app=await electron.launch({executablePath:path.join(root,'SpriteLibrary.exe'),env});
 try{
  const page=await app.firstWindow(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector('#library-summary')?.textContent==='导入素材包以开始');
  await testPackageState(page,fixtures);
  await testBatchPng(page,work);
  await testStatic(page,fixtures);
  await testFilters(page);
  const empty=await importFixture(page,fixtures,'incomplete');
  const warning='没有完整可用的精灵 · 部分缺帧 1 · 无位图 1';
  assert.equal(empty.status,'已导入 · '+warning);
  assert(empty.info.includes(warning));
  assert(await page.locator('#select-filtered').isDisabled());
  assert.equal(await page.locator('#error').textContent(),'');
  assert.deepEqual(errors,[]);
  console.log('PASS package statistics, selection and Shift, PNG export and preset, static packages, search, ranges, sorting');
  console.log('Test data:',work);
 }finally{await app.close()}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
