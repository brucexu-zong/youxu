// 功能测试：记事、勾掉、撤销、重要、改重复、删除一次、底部按钮切换页面、左右滑、周/月格子、备份、日历文件内容、不联网
const { chromium } = (() => { try { return require('playwright'); } catch (e) { return require('/opt/npm-tools/node_modules/playwright'); } })();
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const path = require('path');
const start = require('./server');
(async () => {
  const S0 = await start(), url = S0.base + 'index.html';
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const errs = [], check = (n, ok) => { console.log((ok ? '✓ ' : '✗ ') + n); if (!ok) errs.push(n); };
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale: 'zh-CN', acceptDownloads: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  await p.goto(url);
  const S = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__jinri.S())));
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const T = ymd(new Date()), add = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const tab = (v) => p.tap('#tabs [data-v="' + v + '"]');
  const setDate = (d) => p.evaluate((d) => { window.__jinri.ui.date = d; window.__jinri.render(); }, d);
  const addItem = async (text) => { await p.tap('#tabs .plus'); await p.fill('#add-t', text); await p.dispatchEvent('#add-t', 'input'); await p.tap('.big[data-a="add"]'); await p.waitForTimeout(400); };

  check('+ button focuses input', await (async () => { await p.tap('#tabs .plus'); const f = await p.evaluate(() => document.activeElement && document.activeElement.id); await p.tap('[data-a="close"]'); await p.waitForTimeout(350); return f === 'add-t'; })());
  await addItem('买牛奶');
  let s = await S();
  check('plain item goes to the viewed day', s.items[0].title === '买牛奶' && s.items[0].date === T && !s.items[0].time);
  await p.tap('#tabs .plus'); await p.fill('#add-t', '明天下午3点 看牙医 1小时'); await p.dispatchEvent('#add-t', 'input');
  check('live tags show parsed date/time', /明天/.test(await p.textContent('#add-tags')) && /15:00/.test(await p.textContent('#add-tags')));
  await p.tap('[data-a="d-star"]');
  check('important chip toggles', /重要/.test(await p.textContent('#add-tags')));
  await p.press('#add-t', 'Enter'); await p.waitForTimeout(400);
  s = await S(); const den = s.items[1];
  check('date+time+duration+important saved', den.title === '看牙医' && den.date === add(1) && den.time === '15:00' && den.dur === 60 && den.star === true);
  check('toast offers to jump', /已添加到 明天/.test(await p.textContent('#toast')));
  await addItem('周六都要 去超市');
  s = await S(); const sup = s.items[2];
  check('weekly repeat', sup.rep && sup.rep.k === 'week' && JSON.stringify(sup.rep.days) === '[5]');
  await addItem('每天早上8点 吃药');
  s = await S(); check('daily repeat at 08:00', s.items[3].rep.k === 'day' && s.items[3].time === '08:00');

  // 勾掉 = 做完；撤销
  await p.tap('.row:has-text("买牛奶") .hitbox');
  check('crossed off immediately', await p.$eval('.row:has-text("买牛奶")', (e) => e.classList.contains('done')));
  check('undo offered', /撤销/.test(await p.textContent('#toast')));
  s = await S(); check('saved as done', !!s.items[0].done);
  await p.tap('#toast button'); await p.waitForTimeout(100);
  s = await S(); check('undo works', !s.items[0].done);
  await p.tap('.row:has-text("买牛奶") .hitbox'); await p.waitForTimeout(600);

  // 底部按钮：周
  await tab('week');
  check('week tab active', await p.$eval('#tabs [data-v="week"]', (e) => e.getAttribute('aria-current') === 'page'));
  check('week shows 7 columns', (await p.$$('.wcol')).length === 7);
  check('done item struck in week', await p.$eval('.wcol.now .pl:has-text("买牛奶")', (e) => e.classList.contains('done')));
  check('daily repeat not repeated in week grid', !(await p.$('.wgrid .pl:has-text("吃药")')));
  const tomorrowInWeek = await p.$('.wcol[data-v="' + add(1) + '"] .pl:has-text("看牙医")');
  if (tomorrowInWeek) {
    check('important shown red in week', await tomorrowInWeek.evaluate((e) => e.classList.contains('imp')));
    await tomorrowInWeek.tap(); await p.waitForTimeout(300);
    check('tap event in week opens it', /看牙医/.test(await p.inputValue('.title-in')));
    await p.tap('[data-a="close"]'); await p.waitForTimeout(350);
  } else console.log('  (tomorrow is next week; skipped week tap check)');
  await p.tap('[data-a="next"]');
  check('week › moves forward', /下周/.test(await p.textContent('.title p')));
  await p.tap('[data-a="today"]');
  check('week 今天 pill returns', /这周/.test(await p.textContent('.title p')));

  // 底部按钮：月
  await tab('month');
  check('month grid', (await p.$$('.mc')).length >= 28);
  check('month shows events in cells', !!(await p.$('.mc.now .pl:has-text("买牛奶")')));
  check('page itself never scrolls', await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
  await p.tap('.mc[data-v="' + add(1) + '"]');
  check('tap a day in month opens it', await p.$eval('#tabs [data-v="day"]', (e) => e.getAttribute('aria-current') === 'page') && /明天/.test(await p.textContent('.title p')));

  // 滑动换天
  const before = await p.textContent('.title h1');
  await p.evaluate(() => {
    const el = document.querySelector('#fit') || document.querySelector('#view'), mk = (type, x) => { const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: 500 }); el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true })); };
    mk('touchstart', 300); mk('touchend', 120);
  });
  check('swipe left goes to next day', (await p.textContent('.title h1')) !== before);

  // 重复的事：只删除这一次
  const sat = (() => { const t = new Date(), d = new Date(t); d.setDate(t.getDate() + ((5 - ((t.getDay() + 6) % 7) + 7) % 7 || 7)); return ymd(d); })();
  await setDate(sat);
  await p.tap('.row:has-text("去超市") .main');
  check('repeat shown in sheet', (await p.$eval('[data-f="rep"]', (e) => e.value)) === 'week');
  await p.tap('[data-a="del-one"]'); await p.tap('[data-a="del-one"]'); await p.waitForTimeout(400);
  s = await S(); check('skip one occurrence', Object.keys(s.items[2].skip || {}).length === 1);
  check('gone from that day', !(await p.$('.row:has-text("去超市")')));

  // 每天的事（明天开始）：改成每两天、再改每周两天
  await setDate(add(1));
  await p.tap('.ev:has-text("吃药") .main');
  await p.selectOption('[data-f="rep"]', 'nday:2'); await p.waitForTimeout(100);
  s = await S(); check('change repeat to every 2 days', s.items[3].rep.k === 'nday' && s.items[3].rep.n === 2);
  await p.selectOption('[data-f="rep"]', 'week'); await p.tap('[data-a="f-wd"][data-v="' + ((new Date(add(1) + 'T12:00').getDay() + 6 + 1) % 7) + '"]');
  s = await S(); check('weekday chips', s.items[3].rep.k === 'week' && s.items[3].rep.days.length === 2);
  // 重要开关
  await p.check('[data-f="star"]'); s = await S(); check('important switch in sheet', s.items[3].star === true);

  // 日历文件内容
  const ics = await p.evaluate(() => window.__jinri.makeICS(window.__jinri.S().items.filter((x) => x.date)));
  check('ics has events', (ics.match(/BEGIN:VEVENT/g) || []).length === 4);
  check('ics weekly rule + skipped date', /RRULE:FREQ=WEEKLY;BYDAY=SA/.test(ics) && /EXDATE;VALUE=DATE:\d{8}/.test(ics));
  check('ics timed + alarm', /DTSTART:\d{8}T150000/.test(ics) && /TRIGGER:-PT10M/.test(ics));
  check('ics lines folded', ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  await p.tap('[data-a="close"]'); await p.waitForTimeout(350);

  // 我的：统计、备份
  await tab('me');
  check('me page shows counts', /今天做完/.test(await p.textContent('.stats')));
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 3000 }).catch(() => null), p.tap('[data-a="backup"]')]);
  // 这台测试机的 Chrome 不保留中文文件名（显示为 download），所以检查文件内容
  const bk = dl ? JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8')) : null;
  check('backup file produced', !!bk && bk.app === 'jinri' && bk.items.length === 4);
  await p.reload(); s = await S();
  check('data persists locally after reload', s.items.length === 4);
  await tab('me'); await p.tap('[data-a="wipe"]'); await p.tap('[data-a="wipe"]');
  s = await S(); check('wiped', s.items.length === 0);
  await p.setInputFiles('[data-c="restore"]', await dl.path()); await p.waitForTimeout(300);
  s = await S(); check('restored from backup', s.items.length === 4);

  // 联网校准：读到了国务院的放假安排，标在日历上；只留一年
  let H = await p.evaluate(() => window.__jinri.H());
  check('calibrated from holidays/CN.json', H.at > 0 && Object.keys(H.r).length > 5 && H.day === new Date().toLocaleDateString('sv'));
  const keys = Object.keys(H.r).concat(Object.keys(H.w)).sort();
  check('only about one year kept on the phone (' + keys[0] + ' … ' + keys[keys.length - 1] + ')', keys[0] >= add(-62) && keys[keys.length - 1] <= add(367));
  await setDate('2027-01-15'); await tab('month');
  check('元旦 marked 休 in January 2027', await p.$eval('.mc[data-v="2027-01-01"]', (e) => !!e.querySelector('.hb.r') && /元旦/.test(e.textContent)));
  check('调休上班 marked 班 (2027-01-31)', await p.$eval('.mc[data-v="2027-01-31"] .hb', (e) => e.textContent === '班').catch(() => false));
  check('holiday marks are not counted as things to do', !/元旦/.test(JSON.stringify(await S())));
  await tab('me');
  check('me page shows calibration and clock ok', /已标好/.test(await p.textContent('.mepage')) && /准确/.test(await p.textContent('.mepage')));

  // 不上传：除了读放假安排，没有别的请求；放假安排的请求不带任何内容
  S0.log.length = 0; const ext = [];
  p.on('request', (r) => { if (!r.url().startsWith(S0.base.replace(/youxu\/jinri\/$/, '')) && !/^(data|blob):/.test(r.url())) ext.push(r.url()); });
  await p.evaluate(() => localStorage.removeItem('jinri.hol'));
  await p.reload(); await addItem('测试离线 私人内容'); await tab('month'); await tab('week'); await tab('me'); await tab('day'); await p.waitForTimeout(500);
  const calls = S0.log.filter((x) => !/\/youxu\/jinri\/(index\.html|manifest\.webmanifest|icon-\d+\.png)?$/.test(x.url.split('?')[0]));
  check('only request besides the app itself is reading CN.json: ' + JSON.stringify(calls), calls.length === 1 && calls[0].url === '/youxu/holidays/CN.json' && calls[0].method === 'GET' && !calls[0].len);
  check('nothing typed is ever sent', !S0.log.some((x) => /%E7%A7%81|私人|测试离线/.test(x.url)) && ext.length === 0);

  // 手机时间不准时提醒；连不上时保留上次的标记
  const S1 = await start({ skewMs: 11 * 60e3 });
  await p.goto(S1.base + 'index.html?tab=me'); await p.evaluate(() => localStorage.removeItem('jinri.hol')); await p.reload(); await p.waitForTimeout(600);
  check('clock 11 min slow is flagged', /慢了 11 分钟/.test(await p.textContent('.mepage')) && /自动设置/.test(await p.textContent('.mepage')));
  S1.opts.down = true; await p.tap('[data-a="calib"]'); await p.waitForTimeout(400);
  H = await p.evaluate(() => window.__jinri.H());
  check('offline/unreachable keeps last marks', Object.keys(H.r).length > 5 && /先用上次/.test(await p.textContent('#toast')));
  S1.close(); S0.close();
  await b.close();
  console.log(errs.length ? '\nFAILED\n' + errs.join('\n') : '\nall ok');
  process.exit(errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
