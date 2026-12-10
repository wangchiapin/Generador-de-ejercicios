/* 翻譯語言（西班牙文／英文）三種組合的自動測試。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/languages.test.js */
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
  const $ev = f => pg.evaluate(f);
  const reload = async () => { await pg.waitForTimeout(500); await pg.reload(); await pg.waitForTimeout(700); };
  const prompts = () => $ev(() => {
    Object.keys(state.counts).forEach(k => state.counts[k] = 2); state.meta.source = 'slides'; state.meta.points = ['比', '', '']; syncGrammar();
    const types = ['fill','cloze','order','choice','fix','translate','zh2es','match','sentence'];
    const swaps = types.map(t => { const sec = { type: t, bank: [], items: [blankItem(t)] }; return buildSwapPrompt(sec, sec.items[0]); });
    return [buildPrompt(), ...swaps];
  });

  // 預設只勾西班牙文
  assert.deepStrictEqual(await $ev(() => [$('#fWantEs').checked, $('#fWantEn').checked]), [true, false]);
  let p = await prompts();
  assert.ok(!/英文|英語|answer_en|"en"|title_en/.test(p.join('\n')), '西文模式不該要英文');
  // 不能兩個都不勾
  await pg.click('#fWantEs'); assert.strictEqual(await pg.isChecked('#fWantEs'), true);
  // 只勾英文
  await pg.click('#fWantEn'); await pg.click('#fWantEs');
  p = await prompts();
  const all = p.join('\n');
  const bad = all.split('\n').filter(l => /西班牙|西文|西翻中|中翻西|"es"|\bes\b|español|title_en/.test(l));
  assert.deepStrictEqual(bad, [], '英文模式還出現西文');
  ['"vocab_en"', '"answer_en"', '"en": "…"', '英翻中', '中翻英', '英語母語者'].forEach(k => assert.ok(p[0].includes(k), k));
  assert.ok(!p[0].includes('"vocab": "…"')); assert.ok(p[0].includes('"zh2es": {"items": [{"zh": "…", "vocab_en": "…", "answer_en": "…"}]}'), p[0]);
  assert.ok(p[0].includes('"translate": {"items": [{"en": "…", "vocab_en": "…", "answer": "…"}]}'), p[0]);
  // 記住上次的選擇
  await $ev(() => { state = newState(); save(); }); await reload();
  assert.deepStrictEqual(await $ev(() => [$('#fWantEs').checked, $('#fWantEn').checked]), [false, true]);

  // 匯入英文回覆（含 AI 誤用 es／answer／vocab 的情況）
  const reply = { title: '比 · Comparisons', grammar_box: { points: [{ pattern: 'A 比 B', en: 'A is more than B', example: '我比他高。' }], warning: '' },
    fill: { bank: ['比'], items: [{ zh: '我__他高。', answer: '比', en: 'I am taller than him.' }] },
    choice: { items: [{ es: 'He is tall.', options: ['他很高。', '他是高。', '他高很。'], answer: 'A' }] },
    translate: { items: [{ en: 'I am busier.', vocab_en: '忙 busy', answer: '我比較忙。' }] },
    zh2es: { items: [{ zh: '我很忙。', vocab: '忙 busy', answer: 'I am busy.' }] },
    match: { items: [{ zh: '高', en: 'tall' }, { zh: '矮', en: 'short' }, { zh: '胖', en: 'fat' }] },
    sentence: { items: [{ cue: '比', ctx: '比身高。', en: 'Compare heights.', answer: '我比他高。' }] } };
  await pg.fill('#pasteBox', JSON.stringify(reply)); await pg.click('#btnImport'); await pg.waitForTimeout(300);
  await pg.click('[data-act="openAll"]');
  assert.strictEqual(await pg.locator('#step2 [data-f="es"], #step2 [data-f="vocab"], #step2 [data-m$=".es"]').count(), 0);
  assert.ok(await pg.locator('#step2 [data-f="en"]').count() >= 5);
  const t2 = await pg.textContent('#step2');
  assert.ok(!/西班牙|西文|西翻中|中翻西|缺英文/.test(t2), (t2.match(/.{20}(西班牙|西文|西翻中|中翻西|缺英文).{20}/) || [''])[0]);
  assert.strictEqual(await pg.locator('#staleNote .msg').count(), 0);
  const z = await $ev(() => state.sections.find(s => s.type === 'zh2es').items[0]);
  assert.deepStrictEqual([z.answer, z.answerEn, z.vocab, z.vocabEn], ['', 'I am busy.', '', '忙 busy']);
  const out = async () => { await $ev(() => goStep(3)); await pg.waitForTimeout(300); return $ev(() => ({ html: buildSheetHTML(), sel: !!document.querySelector('[data-m="opts.printLang"]') })); };
  let o = await out();
  assert.strictEqual(o.sel, false);
  ['I am taller than him.', 'I am busy.', 'Translate into English', 'Vocabulary', '英翻中'].forEach(k => assert.ok(k === 'Vocabulary' || o.html.includes(k), k));
  assert.ok(!/Respuesta|Nombre|西翻中|中翻西|Traduce/.test(o.html));
  const doc = await $ev(() => window.__buildDocxParts()['word/document.xml']);   // Word 內容
  assert.ok(doc.includes('I am taller than him.') && doc.includes('I am busy.') && !/Respuesta|Nombre|西翻中|中翻西/.test(doc));

  // 之後加勾西班牙文：列出缺西文、可補翻譯，列印語言才出現
  await $ev(() => goStep(1)); await pg.click('#fWantEs'); await $ev(() => goStep(2)); await pg.waitForTimeout(200);
  assert.ok((await pg.textContent('#staleNote')).includes('缺西文'), await pg.textContent('#staleNote'));
  await pg.click('#staleNote [data-act="staleOpen"]'); await pg.click('[data-act="staleCopy"]');
  const n = await $ev(() => staleSnap.length);
  await pg.fill('#staleIn', JSON.stringify(Array.from({ length: n }, (_, i) => ({ es: 'ES' + i, en: '', zh: '', answer: '' })))); await pg.click('[data-act="staleApply"]'); await pg.waitForTimeout(200);
  assert.strictEqual(await pg.locator('#staleNote .msg').count(), 0, await pg.textContent('#staleNote'));
  const z2 = await $ev(() => state.sections.find(s => s.type === 'zh2es').items[0]);
  assert.ok(z2.answer.startsWith('ES') && z2.vocab.startsWith('ES') && z2.answerEn === 'I am busy.');
  o = await out(); assert.strictEqual(o.sel, true); assert.ok(o.html.includes('Respuesta') && o.html.includes('ES'));

  // 舊練習單（沒有 wantEs）：西文一定勾，英文照原本設定
  for (const en of [true, false]) {
    const got = await pg.evaluate(en => { const s = newState(); delete s.meta.wantEs; s.meta.wantEn = en; loadState(s); return [hasEs(), hasEn()]; }, en);
    assert.deepStrictEqual(got, [true, en]);
  }
  assert.deepStrictEqual(errs, []);
  await b.close(); srv.close(); console.log('languages OK');
})().catch(e => { console.error(e); process.exit(1); });
