/* 練習單產生器「下載備份／匯入備份」自動測試。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/backup.test.js（需要 UTF-8 語系，例如前面加 LANG=C.UTF-8，中文檔名才正確） */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [], dialogs = []; let accept = true;
  async function open() {   // 全新的瀏覽器環境（模擬換瀏覽器／裝置）
    const c = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    await c.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => { dialogs.push(d.message()); accept ? d.accept() : d.dismiss(); });
    await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(800); return p;
  }
  const a = await open();
  await a.evaluate(() => {
    state.meta.points = ['淹到', '', '']; syncGrammar(); state.meta.title = 'Javier-1203'; state.opts.script = 'simp';
    state.sections = [{ id: 's', type: 'sentence', enabled: true, bank: [], points: [], items: [normItem('sentence', { cue: '淹到', ctx: '中文情境', es: 'ES', en: 'EN', answer: '水淹到膝蓋。' })] }];
    state.vocab = [{ zh: '膝蓋', es: 'rodilla', en: 'knee', esSrc: '膝蓋' }];
    lsSet(LS.read, { '垃圾': 'lè sè' }); setErrorsFor(state.meta.grammar, '常見錯誤'); save(); goStep(2);
  });
  // 三個步驟都按得到
  for (const n of [1, 2, 3]) { await a.evaluate(n => goStep(n), n); assert.ok(await a.isVisible('#btnBackup') && await a.isVisible('#btnRestore')); }
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#btnBackup')]);
  assert.match(dl.suggestedFilename(), /^Javier-1203 備份 \d{8}-\d{4}\.json$/);
  const file = '/tmp/bk.json'; await dl.saveAs(file);
  const want = await a.evaluate(() => JSON.stringify([state.meta, state.sections, state.vocab, state.opts]));
  // 另一個瀏覽器匯入：內容一樣、讀音表合併
  const p = await open(); await p.evaluate(() => lsSet(LS.read, { '和': 'hàn' }));
  await p.setInputFiles('#backupFile', file); await p.waitForTimeout(500);
  assert.deepStrictEqual(JSON.parse(await p.evaluate(() => JSON.stringify([state.meta, state.sections, state.vocab, state.opts]))), JSON.parse(want));
  const rd = await p.evaluate(() => readingsDict()); assert.strictEqual(rd['垃圾'], 'lè sè'); assert.strictEqual(rd['和'], 'hàn');
  assert.strictEqual(await p.evaluate(() => errorsFor(state.meta.grammar)), '常見錯誤');
  await p.evaluate(() => goStep(3)); await p.waitForTimeout(300); assert.strictEqual(await p.inputValue('#pjName'), 'Javier-1203');
  await p.click('#btnSaveList'); assert.deepStrictEqual(await p.evaluate(() => PL.map(x => x.name)), ['Javier-1203']);
  // 畫面有題目：按取消就不取代
  await p.evaluate(() => { state.sections[0].items[0].es = '改過'; }); accept = false; dialogs.length = 0;
  await p.setInputFiles('#backupFile', file); await p.waitForTimeout(400);
  assert.ok(dialogs[0].includes('取代')); assert.strictEqual(await p.evaluate(() => state.sections[0].items[0].es), '改過');
  // 按確定就取代（同一個檔案可以再選一次）
  accept = true; await p.setInputFiles('#backupFile', file); await p.waitForTimeout(400);
  assert.strictEqual(await p.evaluate(() => state.sections[0].items[0].es), 'ES');
  // 壞檔案、別的 JSON：提示，內容不動
  for (const bad of ['not json', '{"a":1}']) {
    dialogs.length = 0; await p.setInputFiles('#backupFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(bad) }); await p.waitForTimeout(300);
    assert.ok(dialogs[0].includes('不是練習單產生器的備份檔')); assert.strictEqual(await p.evaluate(() => state.sections[0].items[0].es), 'ES');
  }
  // 手機寬度不會超出畫面
  await p.setViewportSize({ width: 375, height: 800 }); await p.evaluate(() => goStep(2)); await p.waitForTimeout(300);
  const right = await p.evaluate(() => Math.max(...['btnBackup', 'btnRestore'].map(i => document.getElementById(i).getBoundingClientRect().right)));
  assert.ok(right <= 375, 'right=' + right);
  await p.screenshot({ path: '/tmp/m.png', clip: { x: 0, y: 0, width: 375, height: 330 } });
  await a.evaluate(() => goStep(3)); await a.waitForTimeout(300); await a.screenshot({ path: '/tmp/d.png', clip: { x: 0, y: 0, width: 1280, height: 330 } });
  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
