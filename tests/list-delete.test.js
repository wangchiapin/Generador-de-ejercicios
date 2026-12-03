/* 「練習單」清單：勾選刪除、全選、取消勾選的自動測試（雲端用假的，不會真的刪）。
   用法：LANG=C.UTF-8 NODE_PATH=<裝了 playwright-core 的 node_modules> node tests/list-delete.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
  const p = await ctx.newPage(); const errs = [], dialogs = []; let accept = false; p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => { dialogs.push(d.message()); accept ? d.accept() : d.dismiss(); });
  await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(800);
  await p.evaluate(() => { PL = ['Mauricio-1203', 'Javier-1203', 'Alexa-1203', 'Mauricio-1201'].map((n, i) => ({ id: 'p' + i, name: n, grammar: '', ts: 100 - i, upd: 100 - i, count: 1, state: newState() })); currentPid = 'p1'; });
  await p.click('#btnProjList');
  const names = () => p.evaluate(() => PL.map(x => x.name));
  const n = () => p.locator('.pjsel:checked').count();
  const label = () => p.textContent('#pjDelSel');
  assert.strictEqual(await p.locator('[data-a="over"]').count(), 0);
  assert.ok(await p.isDisabled('#pjDelSel'));
  await p.click('#pjAll'); assert.strictEqual(await n(), 4); assert.strictEqual(await label(), '刪除勾選的（4）');
  await p.click('#pjNone'); assert.strictEqual(await n(), 0); assert.ok(await p.isDisabled('#pjDelSel'));
  // 搜尋後全選只勾看得到的
  await p.fill('#pjFilter', 'Mauricio'); await p.click('#pjAll'); assert.strictEqual(await label(), '刪除勾選的（2）');
  await p.fill('#pjFilter', ''); assert.strictEqual(await n(), 2);
  // 藏起來的自動取消勾選
  await p.fill('#pjFilter', 'Javier'); assert.strictEqual(await label(), '刪除勾選的（0）'); await p.fill('#pjFilter', ''); assert.strictEqual(await n(), 0);
  // 點名稱也能勾；按取消不刪
  await p.locator('.pjitem', { hasText: 'Javier' }).locator('b').click(); await p.locator('.pjitem', { hasText: 'Alexa' }).locator('.pjsel').check();
  await p.screenshot({ path: '/tmp/list.png', clip: { x: 150, y: 0, width: 980, height: 420 } });
  await p.click('#pjDelSel'); assert.ok(dialogs[0].includes('2 份') && dialogs[0].includes('Javier-1203') && dialogs[0].includes('Alexa-1203'), dialogs[0]);
  assert.strictEqual((await names()).length, 4);
  // 確定才刪，雲端那份也一起刪
  await p.evaluate(() => { window.removed = []; pjCloud.user = { uid: 'u' }; pjSynced.add('p1'); pjSynced.add('p2'); pjAdapter.remove = async id => { removed.push(id); }; });
  accept = true; await p.click('#pjDelSel'); await p.waitForTimeout(300);
  assert.deepStrictEqual(await names(), ['Mauricio-1203', 'Mauricio-1201']);
  assert.deepStrictEqual((await p.evaluate(() => removed)).sort(), ['p1', 'p2']);
  assert.strictEqual(await p.evaluate(() => currentPid), null);
  assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem(PJ.list)).length), 2);
  // 單列刪除仍可用
  await p.locator('.pjitem', { hasText: 'Mauricio-1201' }).locator('[data-a="del"]').click(); await p.waitForTimeout(100);
  assert.deepStrictEqual(await names(), ['Mauricio-1203']);
  await p.setViewportSize({ width: 375, height: 700 }); await p.screenshot({ path: '/tmp/listm.png', clip: { x: 0, y: 0, width: 375, height: 320 } });
  assert.ok(await p.evaluate(() => document.getElementById('pjDelSel').getBoundingClientRect().right <= 375));
  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
