/* 訂閱門檻：沒登入／免費／到期／讀不到訂閱資料 → 畫面看得到，但點任何東西只跳提示；訂閱中與本人帳號照常。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/gate.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' }); r.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  async function open(url, mock) {
    const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await c.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
    if (mock) await c.addInitScript(m => { window.__loginCalls = 0; window.__pjAdapter = { init: async cb => { window.signIn = (u, plan) => { window.__plan = plan; return cb(u); }; if (m.autoNull) setTimeout(() => cb(null), 50); }, login: async () => { window.__loginCalls++; }, logout: async () => {}, list: async () => [], put: async () => {}, remove: async () => {}, plan: async () => { if (window.__plan === 'ERR') throw new Error('x'); return window.__plan; } }; }, mock);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://localhost:${port}/${url}`); await p.waitForTimeout(600); return p;
  }
  const st = p => p.evaluate(() => [document.body.classList.contains('gated'), !document.getElementById('gateBar').hidden, gateKind()]);
  const login = (p, u, plan) => p.evaluate(async ([u, plan]) => { await startPjCloud(); await signIn(u, plan); }, [u, plan]).then(() => p.waitForTimeout(500));
  const day = 86400000;

  // 本機預設不擋（開發用）
  let p = await open('index.html', { autoNull: true });
  assert.deepStrictEqual(await st(p), [false, false, null]);

  // 沒登入：擋住
  p = await open('index.html?gate=1', { autoNull: true });
  assert.deepStrictEqual(await st(p), [true, true, 'login']);
  assert.ok((await p.textContent('#gateBar')).includes('前往訂閱') && await p.locator('#gateLogin').count() === 1);
  await p.click('[data-step="3"]');
  assert.strictEqual(await p.evaluate(() => document.querySelector('#step3').classList.contains('on')), false);   // 步驟沒切換
  assert.ok((await p.textContent('#toast')).includes('需要訂閱'));
  const before = await p.evaluate(() => { const i = document.querySelector('#step1 textarea, #step1 input[type=text], #step1 input:not([type])'); return i ? i.value : null; });
  const ta = p.locator('#step1 textarea').first();
  if (await ta.count()) { await ta.click({ force: true }).catch(() => {}); await p.keyboard.type('abc'); assert.strictEqual(await ta.inputValue(), before); }
  const cb = p.locator('#step1 input[type=checkbox]').first();
  if (await cb.count()) { const v = await cb.isChecked(); await cb.click({ force: true }).catch(() => {}); assert.strictEqual(await cb.isChecked(), v); }
  await p.click('#gateLogin'); assert.strictEqual(await p.evaluate(() => window.__loginCalls), 1);   // 登入鈕可用

  // 免費、到期、讀不到：擋住；訂閱中、本人：放行
  p = await open('index.html?gate=1', {});
  await login(p, { uid: 'u', email: 'u@x' }, { plan: 'free', expiresAt: null }); assert.strictEqual((await st(p))[2], 'free');
  await login(p, { uid: 'u', email: 'u@x' }, { plan: 'year', expiresAt: Date.now() - day }); assert.strictEqual((await st(p))[2], 'expired');
  assert.ok((await p.textContent('#gateBar')).includes('已到期'));
  await login(p, { uid: 'u', email: 'u@x' }, 'ERR'); assert.strictEqual((await st(p))[2], 'error');
  await login(p, { uid: 'u', email: 'u@x' }, { plan: 'month', expiresAt: Date.now() + 5 * day });
  assert.deepStrictEqual(await st(p), [false, false, null]);
  await p.click('[data-step="3"]'); assert.strictEqual(await p.evaluate(() => document.querySelector('#step3').classList.contains('on')), true);   // 放行後點得動
  await login(p, { uid: 'o', email: 'a@x', owner: true }, null); assert.deepStrictEqual(await st(p), [false, false, null]);

  // Firebase 載不進來（沒有假的轉接器）：當成讀不到，擋住
  p = await open('index.html?gate=1', null); await p.waitForTimeout(800);
  assert.strictEqual((await st(p))[2], 'error');

  // 頁尾版權文字：三個步驟共用一條，印出時不顯示
  const ft = await p.evaluate(() => { const f = document.querySelector('.sitefoot'); return [f.textContent, f.classList.contains('noprint'), getComputedStyle(f).display]; });
  assert.deepStrictEqual(ft, ['© 2026 @cadadiaunosminutos_ben_chino ｜ 保留所有權利', true, 'block']);

  assert.deepStrictEqual(errs, []);
  console.log('gate: OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
