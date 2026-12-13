/* 改錯題的錯誤說明翻譯：提示詞、第 2 步欄位、更新翻譯、答案頁開關、Word。
   用法：NODE_PATH=<裝了 playwright-core 的 node_modules> CHROME=/usr/bin/google-chrome node tests/fix-tip.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' }); r.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://localhost:${port}/index.html`); await pg.waitForTimeout(800);
  const $ev = (f, a) => pg.evaluate(f, a);
  const setup = (es, en, items) => $ev(([es, en, items]) => {
    state = newState(); state.meta.wantEs = es; state.meta.wantEn = en;
    applyImport(fromAI({ title: '比', fix: { items } }), true); goStep(2);
  }, [es, en, items]);
  const item = () => $ev(() => state.sections[0].items[0]);
  const stale = () => $ev(() => staleList().map(x => ({ zh: x.zh, es: x.es, miss: x.miss, nEs: x.nEs, nEn: x.nEn })));
  const key = () => $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return [...d.querySelectorAll('.s-key .s-note')].map(e => e.textContent); });
  const paste = async arr => { await pg.click('[data-act="staleOpen"]'); await pg.click('[data-act="staleCopy"]'); await pg.fill('#staleIn', JSON.stringify(arr)); await pg.click('[data-act="staleApply"]'); };
  const base = { wrong: '他比我很高。', correct: '他比我高。', es: 'Él es más alto que yo.', en: 'He is taller than me.', tip: '形容詞前面不能放很。' };

  for (const [es, en, fields] of [[true, false, ['tip_es']], [false, true, ['tip_en']], [true, true, ['tip_es', 'tip_en']]]) {
    const ps = await $ev(([es, en]) => {
      state = newState(); state.meta.wantEs = es; state.meta.wantEn = en; state.counts.fix = 2; state.meta.points = ['比', '', '']; syncGrammar();
      const sec = { type: 'fix', bank: [], items: [blankItem('fix')] };
      return [buildPrompt(), buildSwapPrompt(sec, sec.items[0])];
    }, [es, en]);
    for (const p of ps) for (const f of ['tip_es', 'tip_en']) assert.strictEqual(p.includes(`"${f}": "…"`), fields.includes(f), `${es}/${en} ${f}`);
  }

  // 西文：匯入帶翻譯，答案頁印西文；改中文後提醒並更新
  await setup(true, false, [Object.assign({ tip_es: 'No se pone 很.' }, base)]);
  assert.deepStrictEqual(await stale(), []);
  assert.deepStrictEqual(await key(), ['No se pone 很.']);
  await pg.click('[data-act="openAll"]');
  assert.strictEqual(await pg.inputValue('[data-f="tipEs"]'), 'No se pone 很.');
  assert.strictEqual(await pg.locator('[data-f="tipEn"]').count(), 0);
  await pg.fill('[data-f="tip"]', '很要拿掉。');
  assert.ok((await pg.textContent('#step2 .card .issues')).includes('修改了錯誤說明'));
  assert.deepStrictEqual(await stale(), [{ zh: '很要拿掉。', es: 'No se pone 很.', miss: false, nEs: true, nEn: false }]);
  await paste(['Quita 很.']);
  assert.strictEqual((await item()).tipEs, 'Quita 很.');
  assert.deepStrictEqual(await stale(), []);

  // 舊題目沒有翻譯：先印中文，列入更新翻譯
  await setup(true, false, [base]);
  assert.deepStrictEqual(await key(), [base.tip]);
  assert.strictEqual((await stale())[0].miss, true);
  await paste(['No se pone 很.']);
  assert.deepStrictEqual(await key(), ['No se pone 很.']);

  // 開關
  await $ev(() => { state.opts.keyTip = false; });
  assert.deepStrictEqual(await key(), []);
  await $ev(() => { state.opts.keyTip = true; goStep(3); });
  assert.strictEqual(await pg.locator('[data-m="opts.keyTip"]').count(), 1);

  // 英文
  await setup(false, true, [Object.assign({ tip_en: 'Do not use 很.' }, base)]);
  assert.deepStrictEqual(await key(), ['Do not use 很.']);
  assert.deepStrictEqual(await stale(), []);

  // 兩種語言：缺的一起補，跟著列印語言
  await setup(true, true, [base]);
  await paste([{ es: 'No se pone 很.', en: 'Do not use 很.' }]);
  assert.deepStrictEqual(await key(), ['No se pone 很.']);
  await $ev(() => { state.opts.printLang = 'en'; });
  assert.deepStrictEqual(await key(), ['Do not use 很.']);

  // 正確句子的翻譯提示：練習單與答案頁、開關、改正確句子後更新
  await setup(true, false, [{ wrong: '我是累', correct: '我很累', es: 'Estoy cansado.', tip: '要用很。', tip_es: 'Se usa 很.' }]);
  const hint = () => $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return [[...d.querySelectorAll('.s-item .s-es')].map(e => e.textContent), [...d.querySelectorAll('.s-key .s-d')].some(e => e.textContent === 'Estoy cansado.')]; });
  assert.deepStrictEqual(await hint(), [['Estoy cansado.'], true]);
  await $ev(() => { state.opts.cueEs = false; state.opts.keyEs = false; });
  assert.deepStrictEqual(await hint(), [[], false]);
  await pg.click('[data-act="openAll"]');
  await pg.fill('[data-f="correct"]', '我很忙');
  assert.deepStrictEqual(await stale(), [{ zh: '我很忙', es: 'Estoy cansado.', miss: false, nEs: true, nEn: false }]);
  await paste(['Estoy ocupado.']);
  assert.strictEqual((await item()).es, 'Estoy ocupado.');

  // 手動新增一題：題目上要有提醒，下面也要列入更新翻譯
  await pg.click('[data-act="add"]');
  const card = pg.locator('.card').last();
  for (const [f, v] of [['wrong', '我是高'], ['correct', '我很高'], ['tip', '要用很。']]) await card.locator(`[data-f="${f}"]`).fill(v);
  const warn = await card.locator('.issues').textContent();
  assert.ok(warn.includes('沒有翻譯提示') && warn.includes('沒有西文錯誤說明'), warn);
  assert.strictEqual((await stale()).length, 2);
  await paste(['Se usa 很.', 'Soy alto.']);
  const added = await $ev(() => state.sections[0].items[1]);
  assert.deepStrictEqual([added.es, added.tipEs], ['Soy alto.', 'Se usa 很.']);
  assert.strictEqual(await card.locator('.issues').textContent(), '');

  // 翻譯題只填一邊：中文→外語、外語→中文
  await $ev(() => { state = newState(); state.meta.wantEs = true; state.meta.wantEn = false; applyImport(fromAI({ title: 'x', translate: { items: [{ es: '', answer: '我很忙。' }] }, zh2es: { items: [{ zh: '我很累。', answer: '' }] } }), true); state.sections.find(s => s.type === 'translate').items.push(Object.assign(blankItem('translate'), { es: 'Estoy cansado.' })); state.sections.find(s => s.type === 'zh2es').items.push(Object.assign(blankItem('zh2es'), { answer: 'Soy alto.' })); goStep(2); });
  assert.strictEqual((await stale()).length, 4);
  const w = await $ev(() => { const it = state.sections.find(s => s.type === 'translate').items[1]; return validate().items[it.id]; });
  assert.ok(w.join().includes('更新翻譯'), w);
  await pg.click('[data-act="staleOpen"]'); await pg.click('[data-act="staleCopy"]');
  const order = await $ev(() => staleSnap.map(x => x.sent || 'n'));
  await pg.fill('#staleIn', JSON.stringify(order.map(o => o === 'zhb' ? { es: '', en: '', zh: '我很累嗎', answer: '' } : { es: 'ES', en: '' })));
  await pg.click('[data-act="staleApply"]');
  const r = await $ev(() => state.sections.map(s => s.items.map(i => [i.zh, i.answer, i.es])));
  assert.strictEqual(r[0][0][2], 'ES'); assert.strictEqual(r[0][1][1], '我很累嗎'); assert.strictEqual(r[1][0][1], 'ES'); assert.strictEqual(r[1][1][0], '我很累嗎');
  assert.deepStrictEqual(await stale(), []);

  // 配對：只填外語 → 補中文；只填中文 → 補外語
  await $ev(() => { state = newState(); state.meta.wantEs = true; state.meta.wantEn = false; applyImport(fromAI({ title: 'x', match: { items: [{ zh: '套房', es: '' }, { zh: '', es: 'cancelar' }] } }), true); goStep(2); });
  assert.strictEqual((await stale()).length, 2);
  await pg.click('[data-act="staleOpen"]'); await pg.click('[data-act="staleCopy"]');
  const mo = await $ev(() => staleSnap.map(x => x.sent || 'n'));
  await pg.fill('#staleIn', JSON.stringify(mo.map(o => o === 'zhb' ? { es: '', en: '', zh: '取消', answer: '' } : { es: 'monoambiente' })));
  await pg.click('[data-act="staleApply"]');
  assert.deepStrictEqual(await $ev(() => state.sections[0].items.map(i => [i.zh, i.es])), [['套房', 'monoambiente'], ['取消', 'cancelar']]);
  assert.deepStrictEqual(await stale(), []);

  // 造句示範答案開關
  await $ev(() => { state = newState(); applyImport(fromAI({ title: 'x', sentence: { items: [{ cue: '被', ctx: '情境', es: 'Situación.', answer: '我被罵了。' }] } }), true); goStep(2); });
  const sk = () => $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return d.querySelector('.s-key').textContent; });
  assert.ok((await sk()).includes('我被罵了。'));
  await $ev(() => { state.opts.keySample = false; });
  const t2 = await sk(); assert.ok(t2.includes('被') && !t2.includes('我被罵了。'), t2);
  await $ev(() => { state.opts.keySample = true; state.sections[0].items[0].es = ''; state.sections[0].items[0].ctx = ''; });
  assert.ok((await $ev(() => validate().items[state.sections[0].items[0].id])).join().includes('可自由造句'));
  assert.deepStrictEqual(await stale(), []);

  // 練習頁拼音／注音：兩個勾選框，一次只能一種
  await $ev(() => { goStep(3); });
  await pg.check('[data-stu="pinyin"]'); assert.strictEqual(await $ev(() => state.opts.student), 'pinyin');
  await pg.check('[data-stu="zhuyin"]');
  assert.deepStrictEqual(await $ev(() => [state.opts.student, document.querySelector('[data-stu="pinyin"]').checked]), ['zhuyin', false]);
  await pg.uncheck('[data-stu="zhuyin"]'); assert.strictEqual(await $ev(() => state.opts.student), 'none');

  // 生詞表：拼音、注音可同時顯示；簡體相關勾選已移除
  // 答案頁、生詞表的拼音／注音也是一次只能一種
  for (const [x, y] of [['pinyin', 'zhuyin'], ['vocabPy', 'vocabZy']]) {
    await pg.check(`[data-m="opts.${x}"]`); await pg.check(`[data-m="opts.${y}"]`);
    assert.deepStrictEqual(await $ev(([x, y]) => [state.opts[x], state.opts[y], document.querySelector(`[data-m="opts.${x}"]`).checked], [x, y]), [false, true, false]);
    await pg.check(`[data-m="opts.${x}"]`);
    assert.deepStrictEqual(await $ev(([x, y]) => [state.opts[x], state.opts[y]], [x, y]), [true, false]);
  }
  await $ev(() => { state.vocab = [{ zh: '你好', es: 'hola', en: 'hi' }]; state.opts.vocab = true; state.opts.vocabPy = true; state.opts.vocabZy = true; });  // 直接寫入兩個都開，只驗版面能印兩行
  const vt = await $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return (d.querySelector('.s-vt td.py') || {}).innerHTML || ''; });
  assert.ok(vt.includes('<br>'), vt);  // 兩行：拼音＋注音（離線測試時字庫未載入，只驗行數）
  await $ev(() => { state.opts.vocabZy = false; });
  assert.ok(!(await $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return d.querySelector('.s-vt td.py').innerHTML; })).includes('<br>'));
  assert.strictEqual(await pg.locator('[data-m="opts.simp"],[data-m="opts.simpPhrases"]').count(), 0);

  // 文法說明（先看一下）可開關；有勾拼音／注音時走加讀音的版面
  await $ev(() => { state.grammarBox.points = [{ pattern: '主詞 + 被 + 動詞', example: '我被罵了。', es: 'x' }]; state.opts.print = 'both'; state.opts.showGrammar = true; state.opts.student = 'none'; });
  const gb = () => $ev(() => { const d = document.createElement('div'); d.innerHTML = buildSheetHTML(); return d.querySelectorAll('.s-box h3').length; });
  assert.strictEqual(await gb(), 1);
  await $ev(() => { state.opts.student = 'pinyin'; }); assert.strictEqual(await gb(), 1);
  await $ev(() => { state.opts.showGrammar = false; }); assert.strictEqual(await gb(), 0);
  assert.strictEqual(await pg.locator('[data-m="opts.showGrammar"]').count(), 1);

  // 訂閱狀態判斷（只判斷與顯示，不限制功能）
  const pl = (user, plan) => $ev(([user, plan]) => { pjCloud.user = user; pjCloud.state = user ? 'in' : 'off'; pjCloud.plan = plan; renderPjCloud(); const i = planInfo(); return [i && i.active, i && i.label, document.querySelector('#siteUser').textContent, isSubscriber()]; }, [user, plan]);
  const now = Date.now(), day = 86400000;
  assert.deepStrictEqual((await pl({ uid: 'a', email: 'a@x', owner: true }, null)).slice(0, 2), [true, '管理員']);
  assert.strictEqual((await pl({ uid: 'b', email: 'b@x' }, { plan: 'free', expiresAt: null }))[1], '免費版');
  const act = await pl({ uid: 'b', email: 'b@x' }, { plan: 'month', expiresAt: now + 5 * day });
  assert.ok(act[0] && act[1].startsWith('月訂閱・到 ') && act[2].includes('b@x（月訂閱') && act[3]);
  const exp = await pl({ uid: 'b', email: 'b@x' }, { plan: 'year', expiresAt: now - day });
  assert.ok(!exp[0] && exp[1].startsWith('訂閱已到期') && !exp[3]);
  assert.strictEqual((await pl({ uid: 'b', email: 'b@x' }, null))[1], null);   // 讀不到方案資料時不顯示、不擋功能
  await $ev(() => { pjCloud.user = null; pjCloud.state = 'off'; pjCloud.plan = null; renderPjCloud(); });

  assert.deepStrictEqual(errs, []);
  console.log('fix-tip: OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
