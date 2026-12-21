/* 「課後摘要例句」(recap) 的自動測試：提示詞、貼回解析、不出現在練習單、跟著發布、重新匯入不殘留。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/recap.test.js */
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
  let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

  // 1. 提示詞：簡報模式有課後摘要段落和 recap 格式；語法點模式沒有
  const pr = await pg.evaluate(() => {
    state.meta.wantEs = true; state.meta.wantEn = true;
    state.meta.source = 'slides'; state.counts.vocab = 8; const a = buildPrompt();
    state.meta.source = 'points'; const b = buildPrompt();
    return { a, b };
  });
  ok(pr.a.includes('【課後摘要例句'), '簡報模式要有課後摘要段落');
  ok(pr.a.includes('"recap": [{"point"'), '簡報模式要有 recap 格式');
  ok(pr.a.includes('不要拿去出題'), '要說明例句不拿去出題');
  ok(!pr.b.includes('recap') && !pr.b.includes('課後摘要'), '語法點模式不該有 recap');

  // 2. 貼回：recap 解析（西英都有／只有英文）
  const full = { title: 't', grammar_box: { points: [{ pattern: '把', es: 'x', en: 'x', example: 'e' }], warning: '' }, vocab: [{ zh: '書', es: 'libro', en: 'book' }],
    recap: [{ point: '把字句', examples: [{ zh: '我把書放在桌子上。', es: 'Puse el libro.', en: 'I put the book.' }, { zh: '請把門關上。', es: 'Cierra la puerta.', en: 'Close the door.' }] }, { point: '空的', examples: [] }, { point: '', examples: [{ zh: 'x' }] }],
    fill: { items: [{ q: '我＿＿書放好。', answer: '把', es: 'es', en: 'en' }] } };
  const r1 = await pg.evaluate(j => { state.meta.wantEs = true; state.meta.wantEn = true; return fromAI(j).recap; }, full);
  assert.deepStrictEqual(r1, [{ point: '把字句', examples: [{ zh: '我把書放在桌子上。', es: 'Puse el libro.', en: 'I put the book.' }, { zh: '請把門關上。', es: 'Cierra la puerta.', en: 'Close the door.' }] }]); n++;
  const r2 = await pg.evaluate(j => { state.meta.wantEs = false; state.meta.wantEn = true; const r = fromAI(j).recap; state.meta.wantEs = true; return r; }, full);
  ok(r2[0].examples[0].es === '' && r2[0].examples[0].en === 'I put the book.', '只有英文時 es 清空、en 保留');
  ok(await pg.evaluate(() => fromAI({ title: 't', fill: { items: [] } }).recap === undefined), '沒有 recap 欄位時不出錯');

  // 3. 匯入：存進 state、toast 有提示；不出現在練習單；跟著發布資料走
  await pg.evaluate(j => { const r = fromAI(j); applyImport(r, true); }, full);
  ok(await pg.evaluate(() => state.recap.length === 1 && state.recap[0].examples.length === 2), 'state.recap 要有資料');
  const html = await pg.evaluate(() => buildSheetHTMLRaw());
  ok(!html.includes('我把書放在桌子上') && !html.includes('Puse el libro'), '練習單（含答案頁）不能出現摘要例句');
  const rec = await pg.evaluate(() => { const o = JSON.parse(JSON.stringify(state)); return JSON.parse(JSON.stringify({ data: JSON.stringify(o) })); });
  ok(JSON.parse(rec.data).recap[0].point === '把字句', '發布用的 data 要帶著 recap');

  // 4. 存檔再讀回（loadState）還在；舊存檔（沒有 recap）讀進來是空陣列
  const back = await pg.evaluate(() => { const s = JSON.parse(JSON.stringify(state)); loadState(JSON.parse(JSON.stringify(s))); const a = state.recap.length; const old = JSON.parse(JSON.stringify(s)); delete old.recap; loadState(old); return [a, Array.isArray(state.recap) && state.recap.length === 0]; });
  ok(back[0] === 1 && back[1], 'loadState 保留 recap；舊存檔不壞');

  // 5. 重新匯入（整份取代）沒有 recap 的內容 → 舊例句要清掉
  await pg.evaluate(j => { applyImport(fromAI(j), true); }, full);
  await pg.evaluate(() => { applyImport(fromAI({ title: 't2', fill: { items: [{ q: 'a＿＿', answer: 'b', es: 'e', en: 'n' }] } }), true); });
  ok(await pg.evaluate(() => state.recap.length === 0), '重新匯入沒有 recap 的內容，舊例句要清掉');

  assert.deepStrictEqual(errs, []);
  console.log('recap 測試通過：' + n + ' 項');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
