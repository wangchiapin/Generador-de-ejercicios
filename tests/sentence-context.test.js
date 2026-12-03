/* 造句題「中文情境」與第 2 步標題帶到第 3 步 的自動測試。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/sentence-context.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${port}/index.html`); await pg.waitForTimeout(800);
  // 出題指令、換題指令都有 ctx
  const pr = await pg.evaluate(() => { state.counts.sentence = 3; state.meta.wantEn = true; const sec = { type: 'sentence', bank: [], items: [blankItem('sentence')] }; return [buildPrompt(), buildSwapPrompt(sec, sec.items[0])]; });
  pr.forEach(p => { assert.ok(p.includes('"ctx": "…"'), p); assert.ok(p.includes('中文情境')); });
  // 舊題目（沒有 ctx）＋匯入的新題目（有 ctx）
  await pg.evaluate(() => {
    state.meta.wantEn = true;
    const old = Object.assign(blankItem('sentence'), { cue: '淹到', es: 'ES viejo', en: 'EN old', answer: '舊答案。' }); stampEs('sentence', old);
    const nw = normItem('sentence', { cue: '甚至', ctx: '說天氣很怪。', es: 'ES2', en: 'EN2', answer: '甚至下雪了。' });
    state.sections = [{ id: 's', type: 'sentence', enabled: true, bank: [], points: [], items: [old, nw] }]; save(); goStep(2);
  });
  await pg.click('[data-act="openAll"]');
  assert.strictEqual(await pg.locator('[data-f="ctx"]').count(), 2);
  assert.ok((await pg.textContent('#staleNote')).includes('1 題造句缺中文情境'));
  const paste = async arr => { await pg.click('#staleNote [data-act="staleOpen"]'); await pg.click('[data-act="staleCopy"]'); await pg.fill('#staleIn', JSON.stringify(arr)); await pg.click('[data-act="staleApply"]'); await pg.waitForTimeout(150); };
  const items = () => pg.evaluate(() => state.sections[0].items.map(i => ({ ctx: i.ctx, es: i.es, en: i.en, answer: i.answer })));
  await paste([{ es: '', en: '', zh: '描述淹水。', answer: '' }]);
  assert.deepStrictEqual((await items())[0], { ctx: '描述淹水。', es: 'ES viejo', en: 'EN old', answer: '舊答案。' });
  assert.strictEqual((await pg.textContent('#staleNote')).trim(), '');
  // 改中文情境 → 提醒 → 西文、英文、示範答案一起換
  await pg.click('[data-act="openAll"]');
  await pg.locator('[data-f="ctx"]').nth(1).fill('說今天熱到不想出門。');
  assert.ok((await pg.textContent('#staleNote')).includes('1 句中文改過了'));
  assert.ok((await pg.locator('.card .issues').nth(1).textContent()).includes('中文情境改過了'));
  await paste([{ es: 'ES nuevo', en: 'EN new', zh: '', answer: '熱到我甚至不想出門。' }]);
  assert.deepStrictEqual((await items())[1], { ctx: '說今天熱到不想出門。', es: 'ES nuevo', en: 'EN new', answer: '熱到我甚至不想出門。' });
  assert.strictEqual((await pg.textContent('#staleNote')).trim(), '');
  // 中文情境不印出來
  const html = await pg.evaluate(() => { state.opts.print = 'both'; return buildSheetHTML(); });
  assert.ok(html.includes('ES nuevo') && !html.includes('說今天熱到'));
  // 第 2 步改標題 → 第 3 步存檔旁的標題欄跟著帶入；重新整理後也在
  await pg.evaluate(() => { document.querySelector('#step2 details.metadet').open = true; });
  await pg.fill('[data-m="meta.title"]', 'Alexa-1203');
  await pg.evaluate(() => goStep(3)); await pg.waitForTimeout(300);
  assert.strictEqual(await pg.inputValue('#pjName'), 'Alexa-1203');
  await pg.reload(); await pg.waitForTimeout(800); await pg.evaluate(() => goStep(3)); await pg.waitForTimeout(300);
  assert.strictEqual(await pg.inputValue('#pjName'), 'Alexa-1203');
  await pg.evaluate(() => goStep(2)); await pg.evaluate(() => { document.querySelector('#step2 details.metadet').open = true; });
  await pg.fill('[data-m="meta.title"]', 'Alexa-1204'); await pg.evaluate(() => goStep(3)); await pg.waitForTimeout(300);
  assert.strictEqual(await pg.inputValue('#pjName'), 'Alexa-1204');
  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
