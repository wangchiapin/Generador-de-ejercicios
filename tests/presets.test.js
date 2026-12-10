/* 輸出設定「常用組合」自動測試（雲端用假的）。
   用法：LANG=C.UTF-8 NODE_PATH=<裝了 playwright-core 的 node_modules> node tests/presets.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const cloud = {}, errs = []; let answer = '', accept = true; const dialogs = [];
  async function open(width = 1280) {   // 每次是一台新裝置，共用同一個假雲端
    const c = await b.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
    await c.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
    await c.exposeFunction('cList', () => Object.values(cloud));
    await c.exposeFunction('cPut', r => { cloud[r.id] = r; });
    await c.exposeFunction('cDel', id => { delete cloud[id]; });
    await c.addInitScript(() => { window.__pjAdapter = { init: async cb => { window.signIn = () => { localStorage; return cb({ uid: 'u', email: 'x@y' }); }; }, login: async () => {}, logout: async () => {}, list: () => cList(), put: r => cPut(r), remove: id => cDel(id) }; });
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => { dialogs.push(d.message()); if (!accept) return d.dismiss(); d.accept(d.type() === 'prompt' ? answer : undefined); });
    await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(700);
    await p.evaluate(() => { state.sections = [{ id: 's', type: 'fill', enabled: true, bank: ['比'], points: [], items: [normItem('fill', { zh: '我__你高', answer: '比', es: 'x' })] }]; save(); goStep(3); });
    await p.waitForTimeout(300); return p;
  }
  const signIn = async p => { await p.evaluate(async () => { await startPjCloud(); await signIn(); }); await p.waitForTimeout(500); };
  const opts = p => p.evaluate(() => [state.opts.print, state.opts.script, state.opts.cueEs, state.opts.fontPct, state.meta.footer]);
  const names = p => p.locator('#presetPick option').allTextContents();
  const openAdv = p => p.evaluate(() => { document.querySelector('#outControls .advdet').open = true; });
  const a = await open();
  assert.ok(await a.isDisabled('#presetUpd') && await a.isDisabled('#presetDel'));
  // 存一組
  await a.selectOption('[data-m="opts.print"]', 'student'); await a.selectOption('[data-m="opts.script"]', 'simp'); await openAdv(a); await a.uncheck('[data-m="opts.cueEs"]'); await a.fill('[data-m="meta.footer"]', '頁尾A');
  answer = '學生版'; await a.click('#presetAdd'); await a.waitForTimeout(200);
  const A = ['student', 'simp', false, 100, '頁尾A']; assert.deepStrictEqual(await opts(a), A);
  // 第二組，兩組來回套用
  await a.selectOption('[data-m="opts.print"]', 'key'); await a.selectOption('[data-m="opts.script"]', 'trad');
  assert.ok((await a.textContent('#presetNote')).includes('不一樣'));
  answer = '答案版'; await a.click('#presetAdd'); await a.waitForTimeout(200);
  assert.strictEqual((await names(a)).length, 3);
  await a.selectOption('#presetPick', { label: '學生版' }); assert.deepStrictEqual(await opts(a), A);
  assert.strictEqual(await a.inputValue('[data-m="opts.print"]'), 'student');
  assert.ok(await a.isVisible('[data-m="opts.cueEs"]'), '套用後進階設定保持展開');
  // 臨時改 → 重新套用
  await a.selectOption('[data-m="opts.print"]', 'both'); await a.click('#presetRe'); assert.deepStrictEqual(await opts(a), A);
  // 重名擋下
  dialogs.length = 0; answer = '答案版'; await a.click('#presetAdd'); await a.waitForTimeout(200); assert.ok(dialogs.some(d => d.includes('已經有叫'))); assert.strictEqual((await names(a)).length, 3);
  // 更新、改名
  await a.selectOption('[data-m="opts.print"]', 'both'); await a.click('#presetUpd'); await a.waitForTimeout(200); assert.strictEqual((await a.textContent('#presetNote')).trim(), '');
  answer = '學生版2'; await a.click('#presetRen'); await a.waitForTimeout(200); assert.ok((await names(a)).includes('學生版2'));
  // 重新整理後還在
  await a.reload(); await a.waitForTimeout(700); await a.evaluate(() => goStep(3)); await a.waitForTimeout(200); assert.strictEqual((await names(a)).length, 3);
  // 登入 → 上傳；另一台裝置登入看得到；組合文件不會出現在練習單清單
  await signIn(a); assert.ok(cloud._outputPresets);
  const p2 = await open(); await signIn(p2); assert.deepStrictEqual((await names(p2)).slice(1).sort(), ['學生版2', '答案版'].sort());
  assert.strictEqual(await p2.evaluate(() => PL.length), 0);
  // 一台刪除 → 另一台同步後也不見（不會復活）
  await p2.selectOption('#presetPick', { label: '答案版' }); await p2.click('#presetDel'); await p2.waitForTimeout(400);
  await a.evaluate(() => pjPull()); await a.waitForTimeout(500); assert.deepStrictEqual((await names(a)).slice(1), ['學生版2']);
  // 備份帶著組合
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#btnBackup')]); await dl.saveAs('/tmp/bk2.json');
  const p3 = await open(); await p3.setInputFiles('#backupFile', '/tmp/bk2.json'); await p3.waitForTimeout(500); await p3.evaluate(() => goStep(3)); await p3.waitForTimeout(200);
  assert.deepStrictEqual((await names(p3)).slice(1), ['學生版2']);
  await a.selectOption('#presetPick', { label: '學生版2' }); await a.screenshot({ path: '/tmp/pre.png', clip: { x: 0, y: 180, width: 1280, height: 560 } });
  const m = await open(375); await m.setInputFiles('#backupFile', '/tmp/bk2.json'); await m.waitForTimeout(400); await m.evaluate(() => goStep(3)); await m.waitForTimeout(300);
  assert.ok(await m.evaluate(() => [...document.querySelectorAll('.presets *')].every(e => e.getBoundingClientRect().right <= 376)));
  // 常用電腦寬度：輸出設定、組合、輸出按鈕在同一排
  const w = await open(1536); await w.setInputFiles('#backupFile', '/tmp/bk2.json'); await w.waitForTimeout(400); await w.evaluate(() => goStep(3)); await w.waitForTimeout(300);
  await w.evaluate(() => document.body.classList.add('owner'));   // 本人的畫面按鈕最多
  const mids = await w.evaluate(() => ['.outhead h2', '#presetPick', '#presetDel', '#btnPrint', '#btnHwQuick'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
  assert.ok(Math.max(...mids) - Math.min(...mids) <= 6, 'mids=' + mids);
  await w.screenshot({ path: '/tmp/row.png', clip: { x: 0, y: 220, width: 1536, height: 260 } });
  await m.screenshot({ path: '/tmp/rowm.png', clip: { x: 0, y: 220, width: 375, height: 520 } });
  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
