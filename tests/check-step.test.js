/* 「2 檢查」：標題區預設展開、段落填空收合時看得到全文與答案。
   用法：LANG=C.UTF-8 NODE_PATH=<裝了 playwright-core 的 node_modules> node tests/check-step.test.js */
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\//, '') || 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html;charset=utf-8' : f.endsWith('.js') ? 'application/javascript;charset=utf-8' : 'application/json' }); r.end(d); } }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', rt => rt.request().url().startsWith('http://localhost') ? rt.continue() : rt.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(800);
  const text = '小華最近很喜歡在網路上買二手書，因為比去 {1} 買便宜很多。昨天他用手機 {2} 以後，覺得這套書很重，所以請賣家 {3} 包裹寄到他家附近的便利商店，下課以後再去拿，這樣就不用擔心沒有人收了。';
  await p.evaluate(t => {
    state = newState();
    state.sections = [{ id: 's1', type: 'cloze', enabled: true, pageBreak: false, bank: ['實體店', '付錢', '把', '在'], items: [normItem('cloze', { text: t, answers: ['實體店', '付錢', '把'] })] }];
    renderCheck(); document.querySelectorAll('[id^="step"]').forEach(e => { e.hidden = e.id !== 'step2'; e.style.display = e.id === 'step2' ? 'block' : 'none'; });
  }, text);
  const open = () => p.evaluate(() => document.getElementById('metaDet').open);
  assert.strictEqual(await open(), true);
  await p.click('#metaDet > summary'); await p.waitForTimeout(100); await p.evaluate(() => renderCheck()); assert.strictEqual(await open(), false);
  await p.click('#metaDet > summary'); await p.waitForTimeout(100); await p.evaluate(() => renderCheck()); assert.strictEqual(await open(), true);
  const want = text.replace('{1}', '{1實體店}').replace('{2}', '{2付錢}').replace('{3}', '{3把}');
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 900 });
    const pv = p.locator('.cprev').first();
    assert.strictEqual(await pv.textContent(), want);
    assert.ok(await pv.evaluate(e => e.scrollWidth <= e.clientWidth + 1), '內文被截斷 ' + width);
    await p.locator('.card').first().screenshot({ path: `/tmp/cloze${width}.png` });
  }
  // 展開後改答案，收合的文字跟著更新
  await p.locator('.cprev').first().click();
  await p.locator('.clozeAns input').first().fill('書店');
  assert.ok((await p.locator('.cprev').first().textContent()).includes('{1書店}'));
  assert.deepStrictEqual(errs, []);
  console.log('OK'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
