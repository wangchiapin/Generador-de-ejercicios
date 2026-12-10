/* 雲端分兩個 Firebase 專案的自動測試：用假的 Firebase SDK 跑真正的程式，不會碰任何真的資料。
   練習單存 subscription-48d3c；moneybook-50481 只用來搬舊練習單和傳給學生日誌（限本人）。
   用法：LANG=C.UTF-8 NODE_PATH=<裝了 playwright-core 的 node_modules> node tests/cloud-projects.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
const SUB = 'subscription-48d3c', MB = 'moneybook-50481';
// 假的 Firebase：資料放在 window.__db，登入狀態放在 localStorage（模擬瀏覽器記住登入）
const FAKE = {
  'firebase-app.js': `export const initializeApp = (c, n) => ({ p: c.projectId, n: n || '[DEFAULT]' });`,
  'firebase-auth.js': `const A = {};
    export const getAuth = a => A[a.p] || (A[a.p] = { p: a.p, cbs: [], get currentUser() { return JSON.parse(localStorage.getItem('fake.' + a.p)); }, authStateReady: async () => {} });
    export const onAuthStateChanged = (au, cb) => { au.cbs.push(cb); setTimeout(() => cb(au.currentUser), 0); };
    export class GoogleAuthProvider { setCustomParameters() {} }
    export const signInWithPopup = async au => { window.__popups.push(au.p); localStorage.setItem('fake.' + au.p, JSON.stringify(Object.assign({ uid: au.p + '-uid' }, window.__me))); au.cbs.forEach(f => f(au.currentUser)); };
    export const signOut = async au => { localStorage.removeItem('fake.' + au.p); au.cbs.forEach(f => f(null)); };`,
  'firebase-firestore.js': `export const getFirestore = a => a.p;
    export const collection = (db, ...s) => db + '/' + s.join('/');
    export const doc = (c, id) => c + '/' + id;
    const D = () => window.__db;
    export const getDocs = async c => ({ docs: Object.keys(D()).filter(k => k.startsWith(c + '/')).map(k => ({ data: () => JSON.parse(D()[k]) })) });
    export const setDoc = async (k, v) => { D()[k] = JSON.stringify(v); window.__save(); };
    export const deleteDoc = async k => { delete D()[k]; window.__save(); };`
};
const OWNER = { email: 'a2224907@gmail.com', emailVerified: true }, OTHER = { email: 'other@example.com', emailVerified: true };
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/index.html`;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  async function open(me, { db = {}, ls = {} } = {}) {
    const ctx = await b.newContext();
    await ctx.route('**/*', rt => {
      const u = rt.request().url(), n = u.split('/').pop();
      if (u.startsWith('http://localhost')) return rt.continue();
      return u.includes('/firebasejs/') && FAKE[n] ? rt.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE[n] }) : rt.abort();
    });
    await ctx.addInitScript(([me, db, ls]) => {
      window.__me = me; window.__popups = [];
      if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', 1); localStorage.setItem('fake.db', JSON.stringify(db)); Object.entries(ls).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); }
      window.__db = JSON.parse(localStorage.getItem('fake.db')); window.__save = () => localStorage.setItem('fake.db', JSON.stringify(window.__db));
    }, [me, db, ls]);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(url); await p.waitForTimeout(700);
    return p;
  }
  const keys = (p, prefix) => p.evaluate(x => Object.keys(window.__db).filter(k => k.startsWith(x)).map(k => k.split('/').pop()).sort(), prefix);
  const names = p => p.evaluate(() => PL.map(x => x.name).sort());
  const foot = p => p.evaluate(() => state.meta.footer);
  const state = { meta: { grammar: '把字句' }, sections: [] };
  const rec = (id, name) => ({ id, name, ts: 1, upd: 1, grammar: '', count: 0, data: JSON.stringify(state) });
  const mbDocs = { [`${MB}/users/${MB}-uid/worksheetProjects/p1`]: JSON.stringify(rec('p1', '舊一')), [`${MB}/users/${MB}-uid/worksheetProjects/p2`]: JSON.stringify(rec('p2', '舊二')) };
  const local = [{ id: 'p1', name: '舊一', ts: 1, upd: 1, state }, { id: 'p2', name: '舊二', ts: 1, upd: 1, state }];
  const oldLs = { 'gwm.projects.v1': local, 'gwm.projects.synced.v1': ['p1', 'p2'] };
  const subCol = `${SUB}/users/${SUB}-uid/worksheetProjects/`, mbCol = `${MB}/users/${MB}-uid/worksheetProjects/`;

  // 本人，瀏覽器原本就登入帳本：登入新專案後自動搬
  let p = await open(OWNER, { db: mbDocs, ls: Object.assign({ ['fake.' + MB]: Object.assign({ uid: MB + '-uid' }, OWNER) }, oldLs) });
  assert.deepStrictEqual(await names(p), ['舊一', '舊二']);   // 換專案後，本機原有的清單不能不見
  await p.click('#pjLogin'); await p.waitForTimeout(600);
  assert.deepStrictEqual(await p.evaluate(() => window.__popups), [SUB]);
  assert.deepStrictEqual(await keys(p, subCol), ['_mbMoved', 'p1', 'p2']);
  assert.deepStrictEqual(await keys(p, mbCol), ['p1', 'p2']);   // 帳本原件不動
  assert.deepStrictEqual(await names(p), ['舊一', '舊二']);
  assert.strictEqual(await foot(p), '每天一分鐘 · Un minuto al día');
  assert.ok(await p.evaluate(() => document.body.classList.contains('owner')));
  // 刪掉一份後重開：不會又從帳本搬回來
  await p.click('#btnProjList'); await p.locator('.pjitem', { hasText: '舊二' }).locator('[data-a="del"]').click(); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(700);
  assert.deepStrictEqual(await keys(p, subCol), ['_mbMoved', 'p1']);
  assert.deepStrictEqual(await names(p), ['舊一']);

  // 本人，這台沒登入過帳本：出現「搬過來」按鈕
  p = await open(OWNER, { db: mbDocs });
  await p.click('#pjLogin'); await p.waitForTimeout(500);
  assert.deepStrictEqual(await keys(p, subCol), []);
  await p.click('#btnProjList'); assert.ok(await p.isVisible('#pjMove'));
  await p.click('#pjMove'); await p.waitForTimeout(600);
  assert.deepStrictEqual(await keys(p, subCol), ['_mbMoved', 'p1', 'p2']);
  assert.deepStrictEqual(await names(p), ['舊一', '舊二']);
  assert.ok(!await p.isVisible('#pjMove'));

  // 傳給學生日誌寫到帳本專案
  await p.click('#pjClose');
  await p.evaluate(() => { document.querySelector('#hwTid').value = 'T'.repeat(28); state.sections.push({ id: 's1', type: 'fill', enabled: true, bank: [], items: [] }); return hwDoPublish(); });
  assert.strictEqual((await keys(p, `${MB}/portal/${'T'.repeat(28)}/hwPool/`)).length, 1);
  assert.strictEqual((await keys(p, `${SUB}/portal/`)).length, 0);

  // 別的老師
  p = await open(OTHER, { db: mbDocs });
  assert.strictEqual(await foot(p), '');
  await p.click('#pjLogin'); await p.waitForTimeout(500);
  assert.deepStrictEqual(await p.evaluate(() => window.__popups), [SUB]);
  assert.strictEqual(await foot(p), '');
  assert.ok(!await p.evaluate(() => document.body.classList.contains('owner')));
  assert.deepStrictEqual(await names(p), []);
  await p.click('#btnProjList'); assert.ok(!await p.isVisible('#pjMove'));

  // 在老師管理中心登入過（同一個專案）：打開就是登入狀態
  p = await open(OTHER, { ls: { ['fake.' + SUB]: Object.assign({ uid: SUB + '-uid' }, OTHER) } });
  assert.strictEqual(await p.textContent('#siteUser'), OTHER.email);
  // 匿名登入（遊戲學生）不算登入
  p = await open(OTHER, { ls: { ['fake.' + SUB]: { uid: 'anon', isAnonymous: true } } });
  assert.ok(await p.isVisible('#pjLogin'));

  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
