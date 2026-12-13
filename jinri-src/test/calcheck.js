// 日历正确性检查 · 第一步：从真实页面里取出 App 显示的日期格子、重复规则算出的日子、生成的苹果日历文件、中文识别结果
// 第二步由 calcheck.py 用 Python 标准日期库和 RFC 5545 规则独立核对。
const { chromium } = (() => { try { return require('playwright'); } catch (e) { return require('/opt/npm-tools/node_modules/playwright'); } })();
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const fs = require('fs'), path = require('path');
const start = require('./server');
const OUT = process.env.CAL_OUT || '/tmp/calcheck'; fs.mkdirSync(OUT, { recursive: true });
const TZS = (process.env.CAL_TZ || 'Asia/Shanghai').split(',');   // 只在中国用：默认北京时间
const Y0 = 2026, Y1 = 2035;

(async () => {
  const SV = await start(), url = SV.base + 'index.html';
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  for (const tz of TZS) {
    const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, locale: 'zh-CN', timezoneId: tz });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url + '?demo=1');
    await p.waitForFunction(() => window.__jinri.H().at > 0, null, { timeout: 10000 });   // 等联网校准完成（读国务院放假安排）
    const hol = await p.evaluate(() => window.__jinri.H());
    // 1. 月视图：2026–2035 每个月
    const months = await p.evaluate(([y0, y1]) => {
      const J = window.__jinri, out = [];
      for (let y = y0; y <= y1; y++) for (let m = 1; m <= 12; m++) {
        J.ui.tab = 'month'; J.ui.date = y + '-' + String(m).padStart(2, '0') + '-15'; J.render();
        out.push({ y, m, h1: document.querySelector('.title h1').textContent, head: [...document.querySelectorAll('.mwh span')].map((s) => s.textContent),
          cells: [...document.querySelectorAll('.mc')].map((c) => [c.dataset.v, c.querySelector('b').textContent, c.classList.contains('out'), (c.querySelector('.hb') || {}).textContent || '', (c.querySelector('.pl.hol') || {}).textContent || '']) });
      }
      return out;
    }, [Y0, Y1]);
    // 2. 周视图和“今天”上方的日期条：每隔 3 天取一个日子
    const weeks = await p.evaluate(([y0, y1]) => {
      const J = window.__jinri, out = [], pad = (n) => String(n).padStart(2, '0');
      for (let d = new Date(y0, 0, 1, 12); d.getFullYear() <= y1; d.setDate(d.getDate() + 3)) {
        const s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        J.ui.tab = 'week'; J.ui.date = s; J.render();
        const wk = { d: s, h1: document.querySelector('.title h1').textContent, cols: [...document.querySelectorAll('.wcol')].map((c) => [c.dataset.v, c.querySelector('.wh small').textContent, c.querySelector('.wh b').textContent]) };
        J.ui.tab = 'day'; J.render();
        wk.strip = [...document.querySelectorAll('.strip button')].map((x) => [x.dataset.v, x.querySelector('small').textContent, x.querySelector('b').textContent, x.classList.contains('sel')]);
        wk.dayh1 = document.querySelector('.title h1').textContent;
        out.push(wk);
      }
      return out;
    }, [Y0, Y1]);
    // 3. 重复的事：App 算出的每一次 + 生成的苹果日历文件
    const reps = await p.evaluate(() => {
      const J = window.__jinri, pad = (n) => String(n).padStart(2, '0');
      const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const add = (s, n) => { const a = s.split('-').map(Number), d = new Date(a[0], a[1] - 1, a[2] + n, 12); return ymd(d); };
      const starts = ['2026-01-29', '2026-01-30', '2026-01-31', '2028-02-29', '2026-12-13', '2026-12-14', '2026-03-29', '2026-10-31', '2027-12-31', '2026-08-31', '2026-11-01'];
      const rules = [{ k: 'day' }, { k: 'weekday' }, { k: 'week' }, { k: 'week', days: [5] }, { k: 'week', days: [5, 6] }, { k: 'week', days: [0, 2, 4] }, { k: 'nweek', n: 2 }, { k: 'nweek', n: 2, days: [1, 3] }, { k: 'nweek', n: 3, days: [6] },
        { k: 'nday', n: 2 }, { k: 'nday', n: 3 }, { k: 'month' }, { k: 'month', day: 1 }, { k: 'month', day: -1 }, { k: 'month', day: 31 }, { k: 'month', day: 30 }, { k: 'nmonth', n: 3 }, { k: 'nmonth', n: 6 }, { k: 'year' }];
      const out = []; let i = 0;
      starts.forEach((st) => rules.forEach((r) => {
        i++;
        const it = { id: 'c' + i, title: '测试' + i, date: st, time: i % 2 ? '08:30' : null, dur: i % 3 ? 45 : null, rep: JSON.parse(JSON.stringify(r)), note: i % 5 ? '' : '带上卡; 注意，换行\n第二行', done: null, doneOn: {}, skip: {}, createdAt: 1, updatedAt: 1 };
        const occ = []; const end = add(st, 3 * 366);
        for (let d = add(st, -10); d <= end; d = add(d, 1)) if (J.occurs(it, d)) occ.push(d);
        if (i % 4 === 0 && occ.length > 3) { it.skip[occ[1]] = 1; occ.splice(1, 1); }   // 删除过其中一次
        out.push({ item: it, occ, end, ics: J.makeICS([it]) });
      }));
      const one = { id: 'o1', title: '跨午夜', date: '2026-12-31', time: '23:30', dur: 90, rep: null, note: '', skip: {}, doneOn: {} };
      out.push({ item: one, occ: ['2026-12-31'], end: '2027-01-02', ics: J.makeICS([one]) });
      return out;
    });
    // 4. 中文识别：同一句话在一周里每一天、几个月底年底的日子说出来
    const parses = await p.evaluate(() => {
      const phrases = ['明天 买菜', '后天 买菜', '大后天 买菜', '周一 交表', '周三 交表', '周六 去超市', '星期日 爬山', '下周一 复诊', '下周三 开会', '下周日 爬山', '下下周二 复查',
        '12月25日 聚餐', '1月3日 聚会', '3号 交费', '28号 交费', '31号 对账', '下个月5号 体检', '下个月31号 对账',
        '每月1号 交房租', '每月15号 还款', '每月最后一天 对账', '每周六 去超市', '周六都要 去超市', '每周二四 钢琴课', '每天早上8点 吃药', '工作日 7点 起床', '每两天 浇花',
        '下午3点 看牙医', '晚上8点半 看电视', '早上7:30 跑步', '中午12点 吃饭', '上午10点 开会', '明天下午3点 看牙医 1小时', '后天下午两点 接人'];
      const nows = ['2026-12-14T09:00', '2026-12-15T09:00', '2026-12-16T09:00', '2026-12-17T09:00', '2026-12-18T09:00', '2026-12-19T09:00', '2026-12-20T09:00', '2026-12-20T22:00',
        '2026-12-31T09:00', '2027-01-31T09:00', '2028-02-28T09:00', '2028-02-29T09:00', '2027-03-28T09:00', '2027-10-31T09:00'];
      const out = [];
      nows.forEach((n) => phrases.forEach((ph) => { const r = window.Core.parseCapture(ph, new Date(n)); out.push({ now: n, ph, title: r.title, due: r.due, time: r.time, est: r.est, rep: r.repeat, n: r.repeatN, days: r.repeatDays }); }));
      return out;
    });
    fs.writeFileSync(path.join(OUT, tz.replace('/', '_') + '.json'), JSON.stringify({ tz, hol, months, weeks, reps, parses, errs }));
    console.log(tz, 'months', months.length, 'weeks', weeks.length, 'reps', reps.length, 'parses', parses.length, errs.length ? 'ERR ' + errs.join(';') : '');
    await ctx.close();
  }
  await b.close(); SV.close();
})().catch((e) => { console.error(e); process.exit(1); });
