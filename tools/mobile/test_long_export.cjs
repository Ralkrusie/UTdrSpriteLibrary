// Run via test_long_export.py, which creates the test pack and checks decoded frames.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const [web, out] = process.argv.slice(2);
assert.equal(path.dirname(fs.realpathSync(out)), fs.realpathSync(path.resolve(__dirname, '../../releases')));
assert.match(path.basename(out), /^mobile-long-export-/);

async function exercise(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (url.origin !== 'https://mobile.test' || !/^[\w.-]+\.(js|html|css|json|png|webmanifest)$/.test(file)) return route.abort();
    return route.fulfill({path:path.join(web,file)});
  });
  await page.addInitScript(() => {
    let current, id = 0;
    window.AndroidExports = {
      begin(name) {
        if (current || window.sent) throw Error('Overlapping transfers');
        current = {id:String(++id), name, parts:[], size:0};
        return current.id;
      },
      append(token, data) {
        if (token !== current.id || data.length > 100000) throw Error('Invalid chunk');
        current.size += atob(data).length;
        if (current.size > 80*1024*1024) throw Error('Transfer exceeds Android limit');
        current.parts.push(data);
        return true;
      },
      finish(token, action) {
        if (token !== current.id) throw Error('Invalid token');
        window.sent = {...current, action};
        current = null;
        return true;
      }
    };
  });
  const $ = selector => page.locator(selector);
  async function transfer(button, action, name) {
    await button.click();
    await page.waitForFunction(() => window.sent, null, {timeout:90000});
    const file = await page.evaluate(() => {
      const result = window.sent;
      window.sent = null;
      return result;
    });
    assert.equal(file.name, name);
    assert.equal(file.action, action);
    const bytes = Buffer.concat(file.parts.map(part => Buffer.from(part, 'base64')));
    assert.equal(bytes.length, file.size);
    return bytes;
  }
  async function closeJob() {
    await $('#job-close').click();
    await $('#job').waitFor({state:'hidden'});
  }
  await page.goto('https://mobile.test/');
  await page.waitForFunction(() => !document.querySelector('#import-pack').disabled && !document.querySelector('body > footer'));
  await $('#pack-input').setInputFiles(path.join(out,'input.zip'));
  await $('.thumb').click();
  await page.waitForFunction(() => !document.querySelector('#export').disabled);
  await $('#speed').selectOption('custom');
  await $('#fps').fill('30');
  await $('#fps').blur();
  await $('#scrub').evaluate(e => {e.value='111'; e.dispatchEvent(new Event('input'))});
  assert.equal(await $('#frame').textContent(), '帧 111 / 163');

  // A single 6400x4800 frame must still be rejected, independently of frame count.
  await $('#scale').selectOption('20');
  await $('#format').selectOption('png');
  await $('#export').click();
  await $('#job-close').waitFor();
  assert.match(await $('#job-status').textContent(), /尺寸|单帧/);
  assert.equal(await $('.save-file').count(), 0);
  await closeJob();
  await $('#scale').selectOption('5');
  assert.match(await $('#dimensions').textContent(), /1600 × 1200 px/);
  for (const [format,name,destination] of [
    ['gif','synthetic_GM_30fps_5x.gif','animation.gif'],
    ['apng','synthetic_GM_30fps_5x.png','animation.png'],
    ['png-all','UTdrSpriteLibrary-export.zip','frames.zip'],
    ['png','synthetic_GM_5x_0111.png','current.png']
  ]) {
    await $('#format').selectOption(format);
    if (format !== 'png') {
      await $('#export').click();
      await page.waitForFunction(() => document.querySelector('#progress').value >= 4 || !document.querySelector('#job-close').hidden);
      assert(await $('#cancel').isVisible(), await $('#job-status').textContent());
      await $('#cancel').click();
      await $('#job-close').waitFor();
      assert.match(await $('#job-status').textContent(), /已取消/);
      assert.equal(await $('.save-file').count(), 0);
      assert(!await page.evaluate(() => !!window.sent));
      await closeJob();
    }
    const start = Date.now();
    await $('#export').click();
    await $('#job-close').waitFor({timeout:180000});
    const elapsed = Date.now()-start;
    assert.equal(await $('.save-file').count(), 1, await $('#job-status').textContent());
    const count = format === 'png' ? 1 : 164;
    assert.deepEqual(await $('#progress').evaluate(e => [e.value,e.max]), [count,count]);
    const saved = await transfer($('.save-file'), 'save', name);
    fs.writeFileSync(path.join(out,destination), saved, {flag:'wx'});
    if (format === 'gif') {
      const shared = await transfer(page.getByRole('button',{name:'分享文件',exact:true}), 'share', name);
      assert(saved.equals(shared), 'Save and share must transfer identical GIF bytes');
    }
    console.log(format, elapsed, 'ms', saved.length, 'bytes');
    await closeJob();
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const executablePath = process.env.PWA_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const browser = await chromium.launch({executablePath,headless:true});
  try { await exercise(browser) } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 });
