// 用 iPhone 尺寸截图检查各个页面（Chrome 模拟，真机外观另在 iOS 模拟器里看）
// 每一页都要正好一屏：同时检查页面本身没有出现滚动
const { chromium } = (() => { try { return require('playwright'); } catch (e) { return require('/opt/npm-tools/node_modules/playwright'); } })();
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const path = require('path');
const start = require('./server');
const out = path.join(__dirname, '..', 'shots');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
(async () => {
  const SV = await start(), base = SV.base + 'index.html';
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const errs = [], notes = [];
  const sizes = [['l', 393, 852, false], ['k', 393, 852, true], ['s', 375, 667, false]];
  for (const [tag, w, h, dark] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN', colorScheme: dark ? 'dark' : 'light', userAgent: UA });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const shot = async (q, name) => {
      await p.goto(base + q); await p.waitForTimeout(700);
      const info = await p.evaluate(() => {
        const f = document.getElementById('fit');
        return { page: document.documentElement.scrollHeight > innerHeight + 1, fit: f ? [...f.classList].join(' ') : '', more: document.querySelectorAll('.pls .more').length };
      });
      if (info.page) notes.push(`${tag}-${name}: 页面出现了滚动`);
      notes.push(`${tag}-${name}: fit=[${info.fit}] +N=${info.more}`);
      await p.screenshot({ path: `${out}/${tag}-${name}.png` });
    };
    await shot('?demo=1', 'day');
    await shot('?demo=1&tab=week', 'week');
    await shot('?demo=1&tab=month', 'month');
    if (tag !== 'l') { await ctx.close(); continue; }
    await shot('?demo=1&tab=me', 'me');
    await shot('?demo=1&tab=month&date=2027-02-10', 'month-cny');
    await shot('?demo=1&tab=week&date=2027-02-08', 'week-cny');
    await shot('?demo=1&date=2027-02-14', 'day-ban');
    await shot('?demo=1&open=add', 'add');
    await shot('?demo=1&type=' + encodeURIComponent('每周六上午10点 带孩子去游泳 1小时'), 'add-typed');
    await shot('?demo=1&open=item:1', 'item');
    await shot('?demo=1&open=item:7', 'item-rep');
    await shot('?hint=1', 'empty');
    await ctx.close();
  }
  console.log(notes.join('\n'));
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no errors');
  await b.close(); SV.close();
})();
