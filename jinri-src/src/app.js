/* 今日事 · iPhone 网页版
   底部五个按钮：今天（日视图） · 周 · ＋（记一件事） · 月 · 我的。每一页都正好一屏，不用上下左右拖动。
   分类只有两种：做了（划掉）和没做；另外可以把一件事标成“重要”（红色）。
   所有记录只存在这台手机上（localStorage），不上传，不联网也能用。 */
(function () {
  'use strict';
  const C = window.Core;
  const KEY = 'jinri.v1', HINT = 'jinri.hint';
  const Q = new URLSearchParams(location.search), DEMO = Q.get('demo') === '1';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
  const wd = (s) => (parse(s).getDay() + 6) % 7;   // 0 = 周一
  const monday = (s) => addDays(s, -wd(s));
  const WD = ['一', '二', '三', '四', '五', '六', '日'];
  const today = () => ymd(new Date());
  const toMin = (t) => { const p = t.split(':').map(Number); return p[0] * 60 + p[1]; };
  const hm = (m) => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const md = (s) => { const d = parse(s); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; };
  const wdName = (s) => '周' + WD[wd(s)];
  const STANDALONE = !!(window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
  const UA = navigator.userAgent || '';
  const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  const WECHAT = /MicroMessenger|QQ\//i.test(UA);
  const SAFARI_VER = +((UA.match(/Version\/(\d+)/) || [])[1] || 0);

  function rel(s) {
    const n = diffDays(s, today());
    return n === 0 ? '今天' : n === 1 ? '明天' : n === 2 ? '后天' : n === -1 ? '昨天' : n === -2 ? '前天' : n > 0 ? n + ' 天后' : (-n) + ' 天前';
  }
  function fmtDur(m) { if (m < 60) return m + ' 分钟'; const h = Math.floor(m / 60), r = m % 60; return h + ' 小时' + (r ? ' ' + r + ' 分' : ''); }
  function fmtDurShort(m) { if (m < 60) return m + '分'; const h = m / 60; return (Number.isInteger(h) ? h : h.toFixed(1)) + '小时'; }

  /* ---------- 数据：只在本机 ---------- */
  const fresh = () => ({ v: 1, items: [], meta: { created: Date.now() } });
  let S = null;
  if (DEMO) S = demoState();
  else { try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; } }
  if (!S || !Array.isArray(S.items)) S = fresh();
  function save() {
    if (DEMO) return;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('手机存储空间不够，这次没能保存'); }
    if (carryOn) writeCarry();
  }
  if (!DEMO && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const live = () => S.items.filter((it) => !it.deleted);
  const byId = (id) => S.items.find((it) => it.id === id && !it.deleted);
  const touch = (it) => { it.updatedAt = Date.now(); };

  /* ---------- 重复规则 ---------- */
  function occurs(it, d) {
    const r = it.rep;
    if (!r) return it.date === d;
    if (!it.date || d < it.date || (it.until && d > it.until) || (it.skip && it.skip[d])) return false;
    const w = wd(d), days = r.days && r.days.length ? r.days : [wd(it.date)];
    switch (r.k) {
      case 'day': return true;
      case 'weekday': return w < 5;
      case 'week': return days.indexOf(w) >= 0;
      case 'nweek': return (Math.floor(diffDays(monday(d), monday(it.date)) / 7) % (r.n || 2)) === 0 && days.indexOf(w) >= 0;
      case 'nday': return diffDays(d, it.date) % (r.n || 2) === 0;
      case 'month': case 'nmonth': {
        const a = parse(it.date), x = parse(d), months = (x.getFullYear() - a.getFullYear()) * 12 + x.getMonth() - a.getMonth();
        if (r.k === 'nmonth' && months % (r.n || 3) !== 0) return false;
        const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
        return x.getDate() === (r.day === -1 ? last : Math.min(r.day || a.getDate(), last));
      }
      case 'year': { const a = parse(it.date), x = parse(d); if (x.getMonth() !== a.getMonth()) return false; return x.getDate() === Math.min(a.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()); }
    }
    return false;
  }
  const isDone = (it, d) => it.rep ? !!(it.doneOn && it.doneOn[d]) : !!it.done;
  function repFromParse(p) {
    if (!p.repeat) return null;
    const k = p.repeat, days = p.repeatDays && p.repeatDays.length ? p.repeatDays.filter((x) => x >= 0 && x <= 6) : null;
    if (k === '2week') return { k: 'nweek', n: 2, days: days };
    if (k === 'week') return { k: 'week', days: days };
    if (k === 'month') return { k: 'month', day: p.repeatDays && p.repeatDays.length ? p.repeatDays[0] : null };
    if (k === 'nday' || k === 'nweek' || k === 'nmonth') return { k: k, n: p.repeatN || 2, days: k === 'nweek' ? days : null };
    return { k: k };
  }
  function repLabel(r, date) {
    if (!r) return '';
    const cn = (n) => n === 2 ? '两' : String(n), days = r.days && r.days.length ? r.days.slice().sort() : (date ? [wd(date)] : []);
    const dl = days.map((i) => WD[i]).join('、');
    switch (r.k) {
      case 'day': return '每天';
      case 'weekday': return '工作日';
      case 'week': return days.join() === '5,6' ? '每周末' : days.join() === '0,1,2,3,4' ? '每个工作日' : '每周' + dl;
      case 'nweek': return '每' + cn(r.n || 2) + '周的周' + dl;
      case 'nday': return '每' + cn(r.n || 2) + '天';
      case 'month': { const dd = r.day || (date ? parse(date).getDate() : 1); return dd === -1 ? '每月最后一天' : '每月 ' + dd + ' 号'; }
      case 'nmonth': return r.n === 3 ? '每季度' : r.n === 6 ? '每半年' : '每' + cn(r.n) + '个月';
      case 'year': return date ? '每年 ' + md(date) : '每年';
    }
    return '重复';
  }
  const repCode = (r) => !r ? '' : r.k === 'week' ? (r.days && r.days.join() === '5,6' ? 'week:5,6' : 'week') : r.k === 'nday' ? 'nday:' + (r.n || 2) : r.k === 'nweek' ? 'nweek' : r.k === 'month' ? (r.day === -1 ? 'month:-1' : 'month') : r.k;
  function repFromCode(code, date, old) {
    if (!code) return null;
    const p = code.split(':');
    if (p[0] === 'week') return { k: 'week', days: p[1] ? p[1].split(',').map(Number) : (old && old.k === 'week' && old.days && old.days.length && old.days.join() !== '5,6' ? old.days : [wd(date || today())]) };
    if (p[0] === 'nday') return { k: 'nday', n: +p[1] || 2 };
    if (p[0] === 'nweek') return { k: 'nweek', n: 2, days: [wd(date || today())] };
    if (p[0] === 'month') return { k: 'month', day: p[1] === '-1' ? -1 : null };
    if (p[0] === 'nmonth') return { k: 'nmonth', n: 3 };
    return { k: p[0] };
  }
  function repOptions(date, cur) {
    const d = date || today();
    const o = [['', '不重复'], ['day', '每天'], ['weekday', '每个工作日（周一到周五）'], ['week', '每周' + WD[wd(d)]], ['week:5,6', '每周末'], ['nday:2', '每两天'], ['nweek', '每两周'], ['month', '每月 ' + parse(d).getDate() + ' 号'], ['month:-1', '每月最后一天'], ['nmonth', '每季度'], ['year', '每年 ' + md(d)]];
    if (cur && cur.k === 'nday' && cur.n !== 2) o.splice(6, 0, ['nday:' + cur.n, '每' + cur.n + '天']);
    if (cur && cur.k === 'week' && cur.days && cur.days.length && cur.days.join() !== '5,6' && !(cur.days.length === 1 && cur.days[0] === wd(d))) o.splice(4, 0, ['week', repLabel(cur, d)]);
    return o;
  }
  const RP = '<svg class="rpi" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6.5A5 5 0 0 1 12.2 4M13 9.5A5 5 0 0 1 3.8 12M12.5 1.8v2.6H10M3.5 14.2v-2.6H6"/></svg>';

  /* ---------- 某一天的事 ---------- */
  function dayItems(d) {
    const t = today(), out = [];
    live().forEach((it) => {
      if (occurs(it, d)) out.push({ it: it, d: d });
      else if (d === t && !it.rep && it.date && it.date < t && !it.done) out.push({ it: it, d: it.date, carry: true });   // 之前没做完的，放到今天
      else if (d === t && !it.date && (!it.done || ymd(new Date(it.done)) === t)) out.push({ it: it, d: null });   // 没定日子的，放在今天
    });
    return out;
  }
  const xDone = (x) => isDone(x.it, x.d);
  const byTime = (a, b) => toMin(a.it.time) - toMin(b.it.time) || a.it.createdAt - b.it.createdAt;
  /* 周 / 月格子里列的事：先按钟点，再是不限时间的；每天都有的事（吃药、散步）不在每一格里重复，在“今天”里看 */
  function gridItems(d) {
    const xs = dayItems(d).filter((x) => !x.carry && !(x.it.rep && x.it.rep.k === 'day') && (x.it.date || d === today()));
    return xs.filter((x) => x.it.time).sort(byTime).concat(xs.filter((x) => !x.it.time).sort((a, b) => (b.it.star ? 1 : 0) - (a.it.star ? 1 : 0) || a.it.createdAt - b.it.createdAt));
  }
  const hasDaily = () => live().some((it) => it.rep && it.rep.k === 'day');

  /* ---------- 日历校准（只在中国用）：有网时读一次国务院公布的放假和调休安排，直接标在日历上；
     没网时用上次标好的。顺便用网站服务器的标准时间核对手机时间。只读取，不上传任何内容。 ---------- */
  const HOL = 'jinri.hol', HOL_URL = '../holidays/CN.json';
  let H = null; try { H = JSON.parse(localStorage.getItem(HOL)); } catch (e) { H = null; }
  if (!H || !H.r) H = { r: {}, w: {}, yrs: [], at: 0, tried: 0, skew: null };
  const holOf = (d) => H.r[d] ? { k: '休', name: H.r[d] } : H.w[d] ? { k: '班', name: '调休上班' } : null;
  const holStart = (d) => !!H.r[d] && (H.r[addDays(d, -1)] !== H.r[d] || wd(d) === 0);   // 一段假期的第一天（跨周时每周一也写）：写上节日名称
  let calBusy = false;
  async function calibrate(force) {
    if (calBusy || !/^https?:$/.test(location.protocol)) return;
    if (!force && (H.day === today() || Date.now() - (H.tried || 0) < 3600e3)) return;   // 每天有网时更新一次；没成功的话一小时后再试
    calBusy = true; H.tried = Date.now();
    try {
      const t0 = Date.now(), res = await fetch(HOL_URL, { cache: 'no-cache', credentials: 'omit' }), t1 = Date.now();
      if (!res.ok) throw new Error('http ' + res.status);
      const j = await res.json(), srv = Date.parse(res.headers.get('Date') || '');
      const tent = j.t || [], yrs = (j.y || []).filter((y) => tent.indexOf(y) < 0);   // 只用国务院已经公布的年份
      const t = today(), from = addDays(t.slice(0, 8) + '01', -31), to = addDays(t, 366);   // 手机上只留上个月到往后一年
      const inY = (d) => yrs.indexOf(+d.slice(0, 4)) >= 0 && d >= from && d <= to, r = {}, w = {};
      (j.h || []).forEach((x) => { if (inY(x[0])) r[x[0]] = x[1]; });
      (j.x || []).forEach((x) => { if (inY(x)) w[x] = 1; });
      if (!Object.keys(r).length) throw new Error('empty');
      H = { r: r, w: w, yrs: yrs.filter((y) => y >= +from.slice(0, 4) && y <= +to.slice(0, 4)), day: t, at: Date.now(), tried: H.tried, skew: isNaN(srv) || t1 - t0 > 10000 ? null : Math.round((srv - (t0 + t1) / 2) / 1000) };
      if (force) toast('已校准：放假和调休已标到日历上');
    } catch (e) { if (force) toast(navigator.onLine === false ? '没联网，先用上次标好的安排' : '暂时连不上，先用上次标好的安排'); }
    try { localStorage.setItem(HOL, JSON.stringify(H)); } catch (e) { }
    calBusy = false;
    if (!ui.sheet) render();
  }
  function calStatus() {
    const yrs = H.yrs || [], t = today();
    const when = H.at ? (ymd(new Date(H.at)) === t ? '今天 ' + hm(new Date(H.at).getHours() * 60 + new Date(H.at).getMinutes()) : md(ymd(new Date(H.at)))) : '';
    const need = +t.slice(0, 4) + (+t.slice(5, 7) >= 11 ? 1 : 0);   // 每年 11 月前后公布下一年的安排
    return {
      hol: yrs.length ? yrs.filter((y) => y >= +t.slice(0, 4)).join('、') + ' 年已标好' : '还没校准（需要联网一次）',
      missing: yrs.length && yrs.indexOf(need) < 0 ? need + ' 年的安排国务院还没公布，公布后会自动标上' : '',
      clock: H.skew == null ? '' : Math.abs(H.skew) <= 120 ? '准确' : '手机时间' + (H.skew > 0 ? '慢了' : '快了') + ' ' + Math.round(Math.abs(H.skew) / 60) + ' 分钟',
      when: when,
    };
  }

  /* ---------- 界面状态 ---------- */
  const TABS = ['day', 'week', 'month', 'me'];
  const ui = { tab: TABS.indexOf(Q.get('tab')) >= 0 ? Q.get('tab') : 'day', date: Q.get('date') || today(), sheet: null, draft: null, confirm: null };

  /* ---------- 小组件 ---------- */
  const CHK = '<span class="chk"><svg viewBox="0 0 16 16"><path d="M3.6 8.4l2.9 2.9 5.9-6.6"/></svg></span>';
  const chk = (it, d) => '<button class="hitbox" data-a="tog" data-id="' + it.id + '" data-d="' + (d || '') + '" aria-label="' + (isDone(it, d) ? '标为没做' : '标为做完') + '">' + CHK + '</button>';
  const STAR = '<i class="star" aria-label="重要"></i>';
  function rowHtml(x) {
    const it = x.it, meta = [];
    if (x.carry) meta.push('<span class="late">原定 ' + md(it.date) + '</span>');
    if (it.rep) meta.push('<span class="rp">' + RP + repLabel(it.rep, it.date) + '</span>');
    if (it.note) meta.push('<span>' + esc(it.note.split('\n')[0].slice(0, 30)) + '</span>');
    return '<div class="row' + (xDone(x) ? ' done' : '') + (it.star ? ' imp' : '') + '" data-row>' + chk(it, x.d) + '<button class="main" data-a="open" data-id="' + it.id + '" data-d="' + (x.d || '') + '"><span class="t">' + (it.star ? STAR : '') + esc(it.title) + '</span>' + (meta.length ? '<span class="meta">' + meta.join('') + '</span>' : '') + '</button></div>';
  }
  const tod = (min) => min < 720 ? 'am' : min < 1080 ? 'pm' : 'evn';
  function evHtml(x) {
    const it = x.it, s = toMin(it.time), dur = it.dur || 30;
    const meta = '<span class="num">' + hm(s) + '–' + hm(Math.min(1439, s + dur)) + '</span>' + (it.rep ? '<span class="rp">' + RP + repLabel(it.rep, it.date) + '</span>' : '') + (it.note ? '<span>' + esc(it.note.split('\n')[0].slice(0, 24)) + '</span>' : '');
    return '<div class="ev ' + (it.star ? 'imp' : tod(s)) + (xDone(x) ? ' done' : '') + '" data-row style="--d:' + dur + '"><div class="tm num">' + it.time + '</div>' +
      '<div class="cap"><button class="main" data-a="open" data-id="' + it.id + '" data-d="' + x.d + '"><span class="t">' + (it.star ? STAR : '') + esc(it.title) + '</span><span class="meta">' + meta + '</span></button>' + chk(it, x.d) + '</div></div>';
  }
  function dotsFor(d) {
    const xs = gridItems(d); if (!xs.length) return '<span class="dots"></span>';
    const dn = xs.filter(xDone).length, n = Math.min(3, xs.length);
    let h = ''; for (let i = 0; i < n; i++) h += '<i' + (i < Math.round(dn / xs.length * n) ? ' class="ok"' : '') + '></i>';
    return '<span class="dots">' + h + '</span>';
  }
  /* 周 / 月格子里的一条事：缩写显示；做完的划掉；重要的标红；过了日子还没做的字变红 */
  const pillHtml = (x, withTime) => {
    const dn = xDone(x), late = !dn && !x.it.rep && x.d < today();   // 一次性的事过了日子还没做：红字（重复的事错过一次不算）
    return '<span class="pl' + (dn ? ' done' : '') + (x.it.star ? ' imp' : '') + (late ? ' late' : '') + '" data-id="' + x.it.id + '" data-d="' + x.d + '">' + (withTime && x.it.time ? '<em class="num">' + x.it.time + '</em>' : '') + '<span>' + esc(x.it.title) + '</span></span>';
  };

  const holBadge = (d) => { const h = holOf(d); return h ? '<i class="hb' + (h.k === '休' ? ' r' : '') + '" title="' + esc(h.name) + '">' + h.k + '</i>' : ''; };
  const holPill = (d) => holStart(d) ? '<span class="pl hol"><span>' + esc(H.r[d]) + '</span></span>' : '';

  /* ---------- 顶部提示：放到主屏幕 / 微信里打开 ---------- */
  let carryOn = /#d=/.test(location.hash);
  function hintBar() {
    if (DEMO && !Q.get('hint')) return '';
    if (WECHAT) return '<div class="hint-bar wx"><div><b>请换到 Safari 里打开</b>：点右上角「···」→「在 Safari 中打开」。在微信里记的内容可能会丢。</div></div>';
    if (!(IOS || Q.get('hint')) || STANDALONE) return '';
    let st = {}; try { st = JSON.parse(localStorage.getItem(HINT)) || {}; } catch (e) { st = {}; }
    if (st.off) return '';
    const n = live().length;
    const how = SAFARI_VER >= 26 || !SAFARI_VER ? '点地址栏右边「···」→「分享」→「添加到主屏幕」' : '点下方分享按钮 →「添加到主屏幕」';
    return '<div class="hint-bar"><span class="ico"><img src="icon-180.png" alt=""></span><div><b>放到主屏幕，像 App 一样用</b><br>' + how + '。' +
      (n && !carryOn ? '<br>已经记了 ' + n + ' 件事？先点 <button class="lk" data-a="carry">带上记录</button> 再添加。' : '') +
      (n && carryOn ? '<br><span style="color:var(--accent)">记录已准备好，现在添加就行。</span>' : '') +
      '</div><button class="x" data-a="hint-off" aria-label="不再提示">×</button></div>';
  }

  /* ---------- 标题 ---------- */
  const NAV = '<button class="round" data-a="prev" aria-label="上一个">‹</button><button class="round" data-a="next" aria-label="下一个">›</button>';
  function head() {
    const t = today(), d = ui.date;
    let h1 = '', sub = '', away = false, nav = '';
    if (ui.tab === 'day') {
      const xs = dayItems(d), left = xs.filter((x) => !xDone(x)).length;
      h1 = md(d) + '<small>' + wdName(d) + '</small>';
      const hd = holOf(d);
      sub = '<b>' + rel(d) + '</b>' + (hd ? ' · <span class="' + (hd.k === '休' ? 'hr' : 'hw') + '">' + (hd.k === '休' ? esc(hd.name) + '放假' : '调休上班') + '</span>' : '') + ' · ' + (xs.length ? (left ? '还有 ' + left + ' 件没做' : '全部做完了 ✓') : '没有安排');
      away = d !== t;
    } else if (ui.tab === 'week') {
      const m = monday(d), e = addDays(m, 6), n = Math.round(diffDays(m, monday(t)) / 7);
      h1 = m.slice(0, 7) === e.slice(0, 7) ? (parse(m).getMonth() + 1) + '月' + parse(m).getDate() + '–' + parse(e).getDate() + '日' : md(m) + '–' + md(e);
      let all = 0, dn = 0; for (let i = 0; i < 7; i++) gridItems(addDays(m, i)).forEach((x) => { all++; if (xDone(x)) dn++; });
      sub = '<b>' + (n === 0 ? '这周' : n === 1 ? '下周' : n === -1 ? '上周' : n > 0 ? n + ' 周后' : (-n) + ' 周前') + '</b> · ' + (all ? all + ' 件，做完 ' + dn + ' 件' : '没有安排') + (hasDaily() ? ' · 不含每天的事' : '');
      away = n !== 0; nav = NAV;
    } else if (ui.tab === 'month') {
      const x = parse(d), now = new Date(), n = (x.getFullYear() - now.getFullYear()) * 12 + x.getMonth() - now.getMonth();
      h1 = (x.getMonth() + 1) + '月<small>' + x.getFullYear() + '</small>';
      let all = 0, dn = 0; const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
      for (let i = 1; i <= last; i++) gridItems(ymd(new Date(x.getFullYear(), x.getMonth(), i))).forEach((y) => { all++; if (xDone(y)) dn++; });
      sub = '<b>' + (n === 0 ? '这个月' : n === 1 ? '下个月' : n === -1 ? '上个月' : n > 0 ? n + ' 个月后' : (-n) + ' 个月前') + '</b> · ' + (all ? all + ' 件，做完 ' + dn + ' 件' : '没有安排') + (hasDaily() ? ' · 不含每天的事' : '');
      away = n !== 0; nav = NAV;
    } else {
      h1 = '我的'; sub = '记录只保存在这台手机上';
    }
    return '<div class="top"><div class="title"><h1>' + h1 + '</h1><p>' + sub + '</p></div><div class="tools">' + (away ? '<button class="pill" data-a="today">今天</button>' : '') + nav + '</div></div>';
  }

  /* ---------- 今天（日视图）：一屏放下，时间线按时长等比例，太多时自动收紧 ---------- */
  function vDay() {
    const d = ui.date, t = today(), m = monday(d), xs = dayItems(d);
    let h = '<div class="strip">';
    for (let i = 0; i < 7; i++) { const x = addDays(m, i); h += '<button class="' + (x === d ? 'sel ' : '') + (x === t ? 'now ' : '') + (x < t ? 'past' : '') + '" data-a="pick" data-v="' + x + '" aria-label="' + md(x) + wdName(x) + '"><small>' + WD[i] + '</small><b class="num">' + parse(x).getDate() + '</b>' + dotsFor(x) + '</button>'; }
    h += '</div><div class="fit" id="fit">';
    if (!xs.length) return h + '<div class="empty"><b>' + (d === t ? '今天还没有要做的事' : '这一天还空着') + '</b>点下面的 ＋ 记一件事<br><span class="try">比如：明天下午3点 看牙医</span></div></div>';
    const carry = xs.filter((x) => x.carry), any = xs.filter((x) => !x.carry && !x.it.time), timed = xs.filter((x) => !x.carry && x.it.time).sort(byTime);
    const order = (a, b) => (xDone(a) - xDone(b)) || ((b.it.star ? 1 : 0) - (a.it.star ? 1 : 0)) || (a.it.createdAt - b.it.createdAt);
    if (carry.length) h += '<section class="grp"><h2>之前没做完</h2><div class="list">' + carry.sort(order).map(rowHtml).join('') + '</div></section>';
    if (any.length) h += '<section class="grp"><h2>不限时间</h2><div class="list">' + any.sort(order).map(rowHtml).join('') + '</div></section>';
    if (timed.length) {
      const nowMin = d === t ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
      let tl = '', prevEnd = null, nowShown = nowMin < 0;
      timed.forEach((x) => {
        const s = toMin(x.it.time);
        if (!nowShown && s > nowMin) { tl += '<div class="nowl"><b class="num">' + hm(nowMin) + '</b></div>'; nowShown = true; }
        else if (prevEnd != null && s - prevEnd >= 60) tl += '<div class="gap">空闲 ' + fmtDur(s - prevEnd) + '</div>';
        tl += evHtml(x); prevEnd = Math.max(prevEnd || 0, s + (x.it.dur || 30));
      });
      if (!nowShown) tl += '<div class="nowl"><b class="num">' + hm(nowMin) + '</b></div>';
      h += '<section class="grp"><h2>按时间</h2><div class="tl">' + tl + '</div></section>';
    }
    const nd = xs.filter(xDone).length;   // 太满时把做完的收成一行
    if (nd) h += '<button class="donesum" data-a="showdone">' + CHK + '<span>做完的 ' + nd + ' 件已收起</span><em>点开看</em></button>';
    return h + '</div>';
  }
  /* 周：七列并排，每列从上到下列出这一天的事（标题可折两三行） */
  function vWeek() {
    const m = monday(ui.date), t = today();
    let h = '<div class="wgrid">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(m, i), xs = gridItems(d);
      h += '<div class="wcol' + (d === t ? ' now' : '') + (d < t ? ' past' : '') + (i >= 5 ? ' we' : '') + '" data-a="goday" data-v="' + d + '"><div class="wh"><small>' + (d === t ? '今天' : '周' + WD[i]) + '</small><b class="num">' + parse(d).getDate() + '</b>' + holBadge(d) + '</div>' +
        '<div class="pls">' + holPill(d) + xs.map((x) => pillHtml(x, true)).join('') + '</div></div>';
    }
    return h + '</div>';
  }
  /* 月：整月格子铺满一屏，每格列出当天的事（缩写），放不下时显示“+几” */
  function vMonth() {
    const x = parse(ui.date), first = ymd(new Date(x.getFullYear(), x.getMonth(), 1)), start = monday(first), ym = first.slice(0, 7), t = today();
    let n = 42; if (addDays(start, 35).slice(0, 7) !== ym) n = 35; if (addDays(start, 28).slice(0, 7) !== ym) n = 28;
    let h = '<div class="mgrid" style="--rows:' + n / 7 + '"><div class="mwh">' + WD.map((w, i) => '<span' + (i >= 5 ? ' class="we"' : '') + '>' + w + '</span>').join('') + '</div><div class="mcells">';
    for (let i = 0; i < n; i++) {
      const d = addDays(start, i), out = d.slice(0, 7) !== ym, xs = gridItems(d);
      h += '<div class="mc' + (out ? ' out' : '') + (d === t ? ' now' : '') + (d < t ? ' past' : '') + '" data-a="goday" data-v="' + d + '" role="button" aria-label="' + md(d) + (xs.length ? '，' + xs.length + ' 件事' : '') + '"><b class="num">' + parse(d).getDate() + '</b>' + holBadge(d) + '<div class="pls">' + holPill(d) + xs.map((y) => pillHtml(y, false)).join('') + '</div></div>';
    }
    return h + '</div></div>';
  }
  /* 我的：这周 / 这个月做了多少，苹果日历、备份、放到主屏幕 */
  function vMe() {
    const t = today(), m = monday(t);
    const count = (from, to) => { let a = 0, b = 0; for (let d = from; d <= to; d = addDays(d, 1)) dayItems(d).filter((x) => !x.carry && (x.it.date || d === t)).forEach((x) => { a++; if (xDone(x)) b++; }); return [b, a]; };
    const x = parse(t), td = count(t, t), wk = count(m, t), mo = count(ymd(new Date(x.getFullYear(), x.getMonth(), 1)), t);
    const stat = (n, label) => '<div class="stat"><b class="num">' + n[0] + '<small>/' + n[1] + '</small></b><span>' + label + '</span></div>';
    let h = '<div class="mepage"><div class="stats">' + stat(td, '今天做完') + stat(wk, '这周做完') + stat(mo, '这个月做完') + '</div>';
    const cs = calStatus();
    h += '<div class="set-h">日历校准</div><div class="form"><div class="fr"><span>放假和调休</span><span class="v">' + cs.hol + '</span></div>' +
      (cs.clock ? '<div class="fr"><span>手机时间</span><span class="v' + (cs.clock === '准确' ? '' : ' warn') + '">' + cs.clock + '</span></div>' : '') +
      '<button class="fr btn" data-a="calib"><span>现在校准</span><span class="chev">›</span></button></div>';
    h += '<p class="note">有网时自动读取国务院办公厅公布的放假安排，标在日历上（休、班）；只读取，不上传任何内容。' + (cs.when ? '上次校准：' + cs.when + '。' : '') + (cs.missing ? cs.missing + '。' : '') +
      (cs.clock && cs.clock !== '准确' ? '请到「设置 → 通用 → 日期与时间」打开「自动设置」。' : '') + '</p>';
    h += '<div class="set-h">苹果日历</div><div class="form"><button class="fr btn" data-a="ics-all"><span>把还没做的事都加到苹果日历</span><span class="chev">›</span></button></div>';
    h += '<p class="note">会打开苹果日历的“添加”页面，点「全部添加」即可，到点由苹果日历提醒。</p>';
    h += '<div class="set-h">备份</div><div class="form"><button class="fr btn" data-a="backup"><span>导出备份文件</span><span class="chev">›</span></button>' +
      '<label class="fr btn" style="cursor:pointer"><span>从备份文件恢复</span><span class="chev">›</span><input type="file" accept=".json,application/json,text/plain" data-c="restore" class="sr"></label></div>';
    h += '<p class="note">所有记录只保存在这台手机上，不上传，不联网也能用。删除主屏幕图标会同时删掉记录，换手机前先导出备份。现在共有 ' + live().length + ' 件事。</p>';
    h += '<div class="form" style="margin-top:12px">' + (IOS && !STANDALONE ? '<button class="fr btn" data-a="hint-on"><span>怎样放到主屏幕</span><span class="chev">›</span></button>' : '') +
      '<button class="fr btn danger" data-a="wipe"><span>' + (ui.confirm === 'wipe' ? '再点一次，清空全部 ' + live().length + ' 件事' : '清空所有记录') + '</span></button></div>';
    return h + '<p class="note" style="text-align:center">今日事 · ' + (window.__JINRI_VER || '') + '</p></div>';
  }

  /* ---------- 画页面，并让内容正好放进一屏 ---------- */
  let slide = '';
  function render() {
    $('#hint').innerHTML = hintBar();
    $('#head').innerHTML = head();
    const v = $('#view');
    v.className = 'v-' + ui.tab + (slide ? ' ' + slide : '');
    v.innerHTML = ui.tab === 'week' ? vWeek() : ui.tab === 'month' ? vMonth() : ui.tab === 'me' ? vMe() : vDay();
    slide = '';
    $$('#tabs [data-v]').forEach((b) => b.setAttribute('aria-current', b.dataset.v === ui.tab ? 'page' : 'false'));
    fit();
  }
  /* 放不下时：日视图逐级收紧；周、月格子里放不下的收成“+几” */
  function fit() {
    if (ui.tab === 'day') {
      const f = $('#fit'); if (!f) return;
      const lvs = ['lv1', 'lv2', 'lv3'].concat($('.donesum', f) ? ['lv4'] : []);
      for (const lv of lvs) { if (f.scrollHeight <= f.clientHeight + 1) return; f.classList.add(lv); }
      if (f.scrollHeight > f.clientHeight + 1) f.classList.add('scroll');   // 实在太多，才允许在这一块里上下滑
    } else if (ui.tab === 'week' || ui.tab === 'month') {
      const over = (box) => box.scrollHeight > box.clientHeight + 1;
      const steps = ui.tab === 'week' ? ['t1', 't2'] : ['t1'];   // 先收紧（周：标题从三行收成两行、一行），还放不下再收成“+几”
      $$('#view .pls').forEach((box) => {
        const pls = $$('.pl', box); if (!pls.length || !over(box)) return;
        for (const c of steps) { box.classList.add(c); if (!over(box)) return; }
        const more = document.createElement('span'); more.className = 'more'; box.appendChild(more);
        // 放不下时先收起做完的，再收起普通的，重要的最后收；显示出来的仍按时间顺序
        const rank = (el) => el.classList.contains('hol') ? 3 : el.classList.contains('done') ? 0 : el.classList.contains('imp') ? 2 : 1;
        const order = pls.map((el, i) => [rank(el), -i, el]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
        let n = 0;
        while (n < order.length && over(box)) { order[n].hidden = true; n++; more.textContent = '+' + n; }
      });
    }
  }
  window.addEventListener('resize', () => { clearTimeout(window.__rt); window.__rt = setTimeout(() => { if (!ui.sheet) render(); }, 120); });

  /* ---------- 底部弹出层 ---------- */
  function openSheet(kind, extra) {
    ui.sheet = Object.assign({ kind: kind }, extra || {}); ui.confirm = null;
    renderSheet();
    const sh = $('#sheet'), sc = $('#scrim');
    sh.hidden = false; sc.hidden = false; sh.scrollTop = 0;
    requestAnimationFrame(() => { sh.classList.add('on'); sc.classList.add('on'); });
  }
  function closeSheet() {
    const sh = $('#sheet'), sc = $('#scrim');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    sh.classList.remove('on'); sc.classList.remove('on'); ui.sheet = null; ui.draft = null;
    setTimeout(() => { if (!ui.sheet) { sh.hidden = true; sc.hidden = true; sh.innerHTML = ''; } }, 320);
    render();
  }
  function renderSheet() {
    const s = ui.sheet; if (!s) return;
    $('#sheet').innerHTML = '<div class="grab"></div>' + (s.kind === 'add' ? shAdd() : shItem(s));
  }

  /* 记一件事 */
  function draftView() {
    const dr = ui.draft, txt = dr.text.trim();
    const p = txt ? C.parseCapture(txt, new Date()) : {};
    const date = dr.date !== undefined ? dr.date : (p.due || (p.repeat ? today() : dr.base));
    const time = dr.time !== undefined ? dr.time : (p.time || null);
    const rep = dr.rep !== undefined ? dr.rep : repFromParse(p);
    return { title: (p.title || txt).trim(), date: date, time: time, rep: rep, dur: dr.dur || p.est || null };
  }
  function shAdd() {
    const dr = ui.draft, v = draftView(), t = today(), tags = [];
    if (dr.text.trim()) {
      tags.push('<span class="tag">' + (v.date ? (Math.abs(diffDays(v.date, t)) <= 2 ? rel(v.date) + ' ' + md(v.date) : md(v.date) + ' ' + wdName(v.date)) : '不定日期') + '</span>');
      if (v.time) tags.push('<span class="tag num">' + v.time + (v.dur ? ' · ' + fmtDur(v.dur) : '') + '</span>');
      else if (v.dur) tags.push('<span class="tag">' + fmtDur(v.dur) + '</span>');
      if (v.rep) tags.push('<span class="tag">' + RP + repLabel(v.rep, v.date) + '</span>');
      if (dr.star) tags.push('<span class="tag r">重要</span>');
    } else tags.push('<span class="tag g">写下要做的事，日期和时间会自动认出来</span>');
    const dchip = (d, label) => '<button class="chip' + (v.date === d ? ' on' : '') + '" data-a="d-date" data-v="' + (d || '') + '">' + label + '</button>';
    const sat = addDays(t, (5 - wd(t) + 7) % 7), nextMon = addDays(monday(t), 7);
    const quick = [t, addDays(t, 1), addDays(t, 2), sat, nextMon], other = v.date && quick.indexOf(v.date) < 0;
    return '<div class="sh-h"><button class="lnk muted" data-a="close">取消</button><b>记一件事</b><button class="lnk" data-a="add"' + (dr.text.trim() ? '' : ' disabled') + '>添加</button></div>' +
      '<input id="add-t" class="field" type="text" placeholder="要做什么？" value="' + esc(dr.text) + '" enterkeyhint="done" autocomplete="off" aria-label="要做什么">' +
      '<div class="parsed" id="add-tags">' + tags.join('') + '</div>' +
      '<div class="chips">' + dchip(t, '今天') + dchip(addDays(t, 1), '明天') + dchip(addDays(t, 2), '后天') + ([t, addDays(t, 1), addDays(t, 2)].indexOf(sat) < 0 ? dchip(sat, '周六') : '') + dchip(nextMon, '下周一') +
      '<span class="chip' + (other ? ' on' : '') + '"><svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>' + (other ? md(v.date) : '选日期') + '<input type="date" data-c="d-pick" value="' + (v.date || '') + '" aria-label="选日期"></span>' + dchip(null, '不定日期') + '</div>' +
      '<div class="chips"><span class="chip' + (v.time ? ' on' : '') + '"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.6"/></svg>' + (v.time || '加时间') + '<input type="time" data-c="d-time" value="' + (v.time || '') + '" aria-label="时间"></span>' +
      (v.time ? '<button class="chip" data-a="d-notime">不限时间</button>' : '') +
      '<span class="chip' + (v.rep ? ' on' : '') + '">' + RP + (v.rep ? repLabel(v.rep, v.date) : '重复') + '<select data-c="d-rep" aria-label="重复">' + repOptions(v.date, v.rep).map((o) => '<option value="' + o[0] + '"' + (o[0] === repCode(v.rep) ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></span>' +
      '<button class="chip' + (dr.star ? ' on r' : '') + '" data-a="d-star" aria-pressed="' + !!dr.star + '">' + STAR + '重要</button></div>' +
      '<button class="big" data-a="add"' + (dr.text.trim() ? '' : ' disabled') + '>添加</button>' +
      '<p class="note">可以直接写：「每天早上8点 吃药」「周六都要 去超市」「下周三 10:00 家长会 1小时」。</p>';
  }
  function refreshDraft() {
    const focus = document.activeElement && document.activeElement.id === 'add-t', inp = $('#add-t'), pos = inp ? inp.selectionStart : null;
    renderSheet();
    if (focus) { const n = $('#add-t'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } }
  }

  /* 一件事的详情 */
  function shItem(s) {
    const it = byId(s.id); if (!it) return '<div class="sh-h"><span></span><b>这件事已删除</b><button class="lnk" data-a="close">好</button></div>';
    const d = s.d || null, dn = isDone(it, d);
    const opt = (o) => '<option value="' + o[0] + '"' + (o[0] === repCode(it.rep) ? ' selected' : '') + '>' + o[1] + '</option>';
    let h = '<div class="sh-h"><span style="width:44px"></span><b>' + (it.rep ? '重复的事' : '待办') + '</b><button class="lnk" data-a="close">完成</button></div>';
    h += '<input class="title-in" data-f="title" value="' + esc(it.title) + '" aria-label="名称" enterkeyhint="done">';
    h += '<button class="done-row' + (dn ? ' done' : '') + '" data-a="tog-sheet">' + CHK + (dn ? '做完了' : '标为做完') + (it.rep && d ? '<small>（' + md(d) + '这次）</small>' : '') + '</button>';
    h += '<div class="form">' +
      '<div class="fr"><span>日期</span>' + (it.date ? '<input type="date" data-f="date" value="' + it.date + '">' : '<button class="mini" data-a="f-setdate">不定日期 · 设一个</button>') + '</div>' +
      '<div class="fr"><span>时间</span><span class="frr">' + (it.time ? '<button class="mini" data-a="f-notime">不限</button>' : '') + '<input type="time" data-f="time" value="' + (it.time || '') + '" aria-label="时间"></span></div>' +
      (it.time ? '<div class="fr"><span>时长</span><span class="durs">' + [15, 30, 60, 90, 120, 180].map((m) => '<button class="mini' + ((it.dur || 30) === m ? ' on' : '') + '" data-a="f-dur" data-v="' + m + '">' + fmtDurShort(m) + '</button>').join('') + '</span></div>' : '') +
      '<div class="fr"><span>重复</span><select data-f="rep" aria-label="重复">' + repOptions(it.date, it.rep).map(opt).join('') + '</select></div>' +
      (it.rep && (it.rep.k === 'week' || it.rep.k === 'nweek') ? '<div class="fr"><span>哪几天</span><span class="wdp">' + WD.map((w, i) => { const on = (it.rep.days && it.rep.days.length ? it.rep.days : [wd(it.date)]).indexOf(i) >= 0; return '<button class="' + (on ? 'on' : '') + '" data-a="f-wd" data-v="' + i + '" aria-pressed="' + on + '">' + w + '</button>'; }).join('') + '</span></div>' : '') +
      '<label class="fr"><span>重要<small class="hint">在日历上标红</small></span><span class="switch"><input type="checkbox" data-f="star"' + (it.star ? ' checked' : '') + '><i></i></span></label>' +
      '</div>';
    h += '<textarea class="field" style="margin-top:12px" data-f="note" placeholder="备注（地址、要带的东西……）" rows="2">' + esc(it.note || '') + '</textarea>';
    h += '<button class="big ghost" data-a="ics-one"' + (it.date ? '' : ' disabled') + '>加到苹果日历</button>';
    if (it.rep && d) h += '<button class="big danger" data-a="del-one">' + (ui.confirm === 'one' ? '再点一次，只删除 ' + md(d) + ' 这一次' : '只删除这一次') + '</button>';
    h += '<button class="big danger" data-a="del">' + (ui.confirm === 'all' ? '再点一次确认删除' + (it.rep ? '（以后都不再出现）' : '') : it.rep ? '删除这件重复的事' : '删除') + '</button>';
    h += '<p class="note">' + (it.date ? '加到苹果日历后，到点由苹果日历提醒' + (it.time ? '（提前 10 分钟）' : '') + '。之后在这里的改动不会同步过去。' : '先设一个日期，才能加到苹果日历。') + '</p>';
    return h;
  }

  /* ---------- 苹果日历：在手机上生成 .ics，交给系统的“添加到日历” ---------- */
  const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  /* 重复规则写成苹果日历能读的 RRULE，含义和 App 完全一致（已用 RFC 5545 解析器逐日核对）：
     “每月 29/30/31 号”遇到没有这一天的月份，App 按那个月最后一天算，这里用 BYSETPOS=-1 表达同样的意思 */
  function monthDay(day) {
    if (day === -1 || day >= 31) return 'BYMONTHDAY=-1';
    if (day >= 29) { const a = []; for (let k = 28; k <= day; k++) a.push(k); return 'BYMONTHDAY=' + a.join(',') + ';BYSETPOS=-1'; }
    return 'BYMONTHDAY=' + day;
  }
  function rrule(it) {
    const r = it.rep, d0 = parse(it.date), days = (r.days && r.days.length ? r.days : [wd(it.date)]).map((i) => BYDAY[i]).join(',');
    switch (r.k) {
      case 'day': return 'FREQ=DAILY';
      case 'weekday': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
      case 'week': return 'FREQ=WEEKLY;BYDAY=' + days;
      case 'nweek': return 'FREQ=WEEKLY;INTERVAL=' + (r.n || 2) + ';BYDAY=' + days + ';WKST=MO';
      case 'nday': return 'FREQ=DAILY;INTERVAL=' + (r.n || 2);
      case 'month': return 'FREQ=MONTHLY;' + monthDay(r.day || d0.getDate());
      case 'nmonth': return 'FREQ=MONTHLY;INTERVAL=' + (r.n || 3) + ';' + monthDay(d0.getDate());
      case 'year': return d0.getMonth() === 1 && d0.getDate() === 29 ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1' : 'FREQ=YEARLY';
    }
    return 'FREQ=DAILY';
  }
  /* 苹果日历把开始那天本身算作第一次，所以开始日期要落在真正的第一次上（比如周日记下的“每周六”从下一个周六开始） */
  function firstOcc(it) {
    if (!it.rep) return it.date;
    const probe = Object.assign({}, it, { skip: {}, until: null });
    for (let i = 0, d = it.date; i < 1500; i++, d = addDays(d, 1)) if (occurs(probe, d)) return d;
    return it.date;
  }
  const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const enc = new TextEncoder();
  function fold(line) { const out = []; let cur = ''; for (const ch of line) { if (enc.encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch; } out.push(cur); return out.join('\r\n'); }
  function makeICS(items) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jinri//今日事//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    items.forEach((it0) => {
      const it = Object.assign({}, it0, { date: firstOcc(it0) }), d = it.date.replace(/-/g, '');
      L.push('BEGIN:VEVENT', 'UID:' + it.id + '@jinri', 'DTSTAMP:' + stamp, 'SUMMARY:' + icsEsc(it.title));
      if (it.time) {
        const s = toMin(it.time), e = s + (it.dur || 30), dEnd = e >= 1440 ? addDays(it.date, 1).replace(/-/g, '') : d;
        L.push('DTSTART:' + d + 'T' + hm(s).replace(':', '') + '00', 'DTEND:' + dEnd + 'T' + hm(e % 1440).replace(':', '') + '00');
      } else L.push('DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + addDays(it.date, 1).replace(/-/g, ''));
      if (it.rep) {
        L.push('RRULE:' + rrule(it));
        const ex = Object.keys(it.skip || {}).filter((k) => it.skip[k]).sort();
        if (ex.length) L.push(it.time ? 'EXDATE:' + ex.map((x) => x.replace(/-/g, '') + 'T' + it.time.replace(':', '') + '00').join(',') : 'EXDATE;VALUE=DATE:' + ex.map((x) => x.replace(/-/g, '')).join(','));
      }
      if (it.note) L.push('DESCRIPTION:' + icsEsc(it.note));
      if (it.time) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(it.title), 'TRIGGER:-PT10M', 'END:VALARM');
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }
  /* 交给系统：日历文件只在手机里生成和流转 */
  async function openICS(ics, name) {
    const how = Q.get('ics') || window.__ICS_MODE || 'data';
    const viaData = () => { location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); };
    const viaShare = async () => {
      const f = new File([ics], name + '.ics', { type: 'text/calendar' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name + '.ics'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    };
    try {
      if (how === 'share') return await viaShare();
      if (how === 'sw' && window.caches && navigator.serviceWorker && navigator.serviceWorker.controller) {
        const url = 'ics/' + Date.now().toString(36) + '.ics', c = await caches.open('jinri-ics');
        (await c.keys()).forEach((k) => c.delete(k));
        await c.put(new Request(url), new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } }));
        location.href = url; return;
      }
      return viaData();
    } catch (e) { try { await viaShare(); } catch (e2) { toast('没能打开苹果日历'); } }
  }

  /* ---------- 备份（文件留在手机上，由你决定存到哪） ---------- */
  async function backup() {
    const txt = JSON.stringify({ app: 'jinri', v: 1, at: Date.now(), items: S.items }, null, 1);
    const name = '今日事备份-' + today() + '.json', f = new File([txt], name, { type: 'application/json' });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('备份文件已生成');
  }
  function restore(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result); if (!d || d.app !== 'jinri' || !Array.isArray(d.items)) throw new Error('bad');
        const have = new Map(S.items.map((it) => [it.id, it])); let n = 0;
        d.items.forEach((it) => { const o = have.get(it.id); if (!o) { S.items.push(it); n++; } else if ((it.updatedAt || 0) > (o.updatedAt || 0)) { Object.assign(o, it); n++; } });
        save(); render(); toast('已恢复 ' + n + ' 件事');
      } catch (e) { toast('这不是“今日事”的备份文件'); }
    };
    rd.readAsText(file);
  }

  /* ---------- 从 Safari 搬到主屏幕：把记录放进网址 # 后面（不会发到任何服务器），主屏幕 App 第一次打开时读回 ---------- */
  const b64u = (bytes) => { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
  async function pack(obj) {
    const raw = enc.encode(JSON.stringify(obj));
    if (window.CompressionStream) { const z = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); return 'z' + b64u(new Uint8Array(z)); }
    return 'j' + b64u(raw);
  }
  async function unpack(t) {
    const bytes = unb64u(t.slice(1));
    if (t[0] === 'z') return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function writeCarry() { try { history.replaceState(null, '', location.pathname + location.search + '#d=' + await pack({ items: S.items })); } catch (e) { } }
  async function readCarry() {
    const m = location.hash.match(/#d=([\w-]+)/); if (!m || !STANDALONE) return;   // 还在 Safari 里：保留，等添加到主屏幕
    try { const d = await unpack(m[1]); if (d && Array.isArray(d.items) && !live().length) { S.items = d.items; save(); toast('已带上 ' + d.items.filter((x) => !x.deleted).length + ' 件事'); } } catch (e) { }
    carryOn = false; history.replaceState(null, '', location.pathname + location.search); render();
  }

  /* ---------- 提示条 ---------- */
  let toastT = null;
  function toast(msg, act, fn) {
    const t = $('#toast'); t.innerHTML = '<span>' + esc(msg) + '</span>' + (act ? '<button>' + esc(act) + '</button>' : '');
    t.classList.add('on'); clearTimeout(toastT);
    if (act) t.querySelector('button').onclick = () => { t.classList.remove('on'); fn(); };
    toastT = setTimeout(() => t.classList.remove('on'), act ? 4500 : 2400);
  }

  /* ---------- 操作 ---------- */
  let rerenderT = null;
  const soon = () => { clearTimeout(rerenderT); rerenderT = setTimeout(render, 520); };
  function setDone(it, d, on) {
    if (it.rep) { it.doneOn = it.doneOn || {}; if (on) it.doneOn[d] = Date.now(); else delete it.doneOn[d]; }
    else it.done = on ? Date.now() : null;
    touch(it); save();
  }
  function shift(dir) {
    if (ui.tab === 'day') ui.date = addDays(ui.date, dir);
    else if (ui.tab === 'week') ui.date = addDays(ui.date, dir * 7);
    else if (ui.tab === 'month') { const x = parse(ui.date), n = new Date(x.getFullYear(), x.getMonth() + dir, 1), last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(); ui.date = ymd(new Date(n.getFullYear(), n.getMonth(), Math.min(x.getDate(), last))); }
    else return;
    slide = dir > 0 ? 'slide-l' : 'slide-r'; render();
  }
  const A = {
    tab(d) { if (ui.tab === d.v && d.v === 'day') ui.date = today(); ui.tab = d.v; ui.confirm = null; render(); },
    pick(d) { ui.date = d.v; render(); },
    goday(d, el, e) {
      const pl = e && e.target.closest && e.target.closest('.pl');
      if (pl && ui.tab === 'week') { openSheet('item', { id: pl.dataset.id, d: pl.dataset.d }); return; }   // 周视图里点某件事：直接打开它
      ui.date = d.v; ui.tab = 'day'; render();
    },
    today() { ui.date = today(); render(); },
    showdone() { const f = $('#fit'); if (f) { f.classList.remove('lv4'); f.classList.add('scroll'); } },
    prev() { shift(-1); }, next() { shift(1); },
    tog(d, el) {
      const it = byId(d.id); if (!it) return; const occ = d.d || null, on = !isDone(it, occ);
      const row = el.closest('[data-row]'); if (row) row.classList.toggle('done', on);
      setDone(it, occ, on); soon();
      if (on) toast('做完了：' + (it.title.length > 12 ? it.title.slice(0, 12) + '…' : it.title), '撤销', () => { setDone(it, occ, false); render(); });
    },
    'tog-sheet'() { const s = ui.sheet, it = byId(s.id); if (!it) return; setDone(it, s.d || null, !isDone(it, s.d || null)); renderSheet(); render(); },
    open(d) { openSheet('item', { id: d.id, d: d.d || null }); },
    close() { closeSheet(); },
    plus() {
      const t = today(), base = ui.tab === 'day' ? ui.date : ui.tab === 'week' ? (monday(ui.date) === monday(t) ? t : monday(ui.date)) : ui.tab === 'month' && ui.date.slice(0, 7) !== t.slice(0, 7) ? ui.date.slice(0, 8) + '01' : t;
      ui.draft = { text: '', base: base };
      openSheet('add'); const i = $('#add-t'); if (i) i.focus();
    },
    'd-date'(d) { ui.draft.date = d.v || null; refreshDraft(); },
    'd-notime'() { ui.draft.time = null; refreshDraft(); },
    'd-star'() { ui.draft.star = !ui.draft.star; refreshDraft(); },
    add() {
      const dr = ui.draft; if (!dr || !dr.text.trim()) return;
      const v = draftView(), t = Date.now();
      const it = { id: uid(), title: v.title || dr.text.trim(), date: v.date, time: v.time, dur: v.dur, rep: v.rep, star: !!dr.star, note: '', done: null, doneOn: {}, skip: {}, createdAt: t, updatedAt: t };
      if (it.rep && !it.date) it.date = today();
      S.items.push(it); save();
      const where = it.date, shown = ui.tab === 'day' ? (where === ui.date || (it.rep && occurs(it, ui.date)) || (!where && ui.date === today())) : true;
      closeSheet();
      if (!shown) toast('已添加到 ' + (where ? (Math.abs(diffDays(where, today())) <= 2 ? rel(where) : md(where)) : '今天'), '去看看', () => { ui.date = where || today(); render(); });
      else toast('已添加');
    },
    'f-setdate'() { const it = byId(ui.sheet.id); it.date = ui.date || today(); touch(it); save(); renderSheet(); render(); },
    'f-notime'() { const it = byId(ui.sheet.id); it.time = null; touch(it); save(); renderSheet(); render(); },
    'f-dur'(d) { const it = byId(ui.sheet.id); it.dur = +d.v; touch(it); save(); renderSheet(); render(); },
    'f-wd'(d) {
      const it = byId(ui.sheet.id); if (!it || !it.rep) return; const i = +d.v, a = (it.rep.days && it.rep.days.length ? it.rep.days : [wd(it.date)]).slice(), k = a.indexOf(i);
      if (k >= 0) { if (a.length > 1) a.splice(k, 1); } else a.push(i);
      it.rep.days = a.sort(); touch(it); save(); renderSheet(); render();
    },
    'ics-one'() { const it = byId(ui.sheet.id); if (it && it.date) openICS(makeICS([it]), it.title.slice(0, 20)); },
    'ics-all'() {
      const t = today(), xs = live().filter((it) => it.date && (it.rep ? !(it.until && it.until < t) : (!it.done && it.date >= t)));
      if (!xs.length) { toast('没有需要加的事（只加今天及以后、还没做的）'); return; }
      openICS(makeICS(xs), '今日事');
    },
    del() {
      if (ui.confirm !== 'all') { ui.confirm = 'all'; renderSheet(); return; }
      const it = byId(ui.sheet.id); if (it) { it.deleted = true; touch(it); save(); }
      closeSheet(); toast('已删除', '撤销', () => { it.deleted = false; touch(it); save(); render(); });
    },
    'del-one'() {
      if (ui.confirm !== 'one') { ui.confirm = 'one'; renderSheet(); return; }
      const it = byId(ui.sheet.id), d = ui.sheet.d; if (it && d) { it.skip = it.skip || {}; it.skip[d] = 1; touch(it); save(); }
      closeSheet(); toast('已删除 ' + md(d) + ' 这一次', '撤销', () => { delete it.skip[d]; touch(it); save(); render(); });
    },
    backup() { backup(); },
    calib() { calibrate(true); },
    wipe() {
      if (ui.confirm !== 'wipe') { ui.confirm = 'wipe'; render(); return; }
      S.items = []; ui.confirm = null; save(); render(); toast('已清空');
    },
    carry() { carryOn = true; writeCarry().then(() => { render(); toast('记录已准备好，现在添加到主屏幕'); }); },
    'hint-off'() { try { localStorage.setItem(HINT, JSON.stringify({ off: 1 })); } catch (e) { } render(); },
    'hint-on'() { try { localStorage.removeItem(HINT); } catch (e) { } ui.tab = 'day'; render(); },
  };

  document.addEventListener('click', (e) => {
    if (e.target.id === 'scrim') { closeSheet(); return; }
    const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
    const f = A[el.dataset.a]; if (f) { e.preventDefault(); f(el.dataset, el, e); }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'add-t' && ui.draft) { ui.draft.text = e.target.value; updateTags(); } });
  function updateTags() {   // 打字时只更新识别结果，不重画输入框（中文输入法不被打断）
    const tmp = document.createElement('div'); tmp.innerHTML = shAdd();
    const box = $('#add-tags'); if (box) box.innerHTML = tmp.querySelector('#add-tags').innerHTML;
    const on = !!ui.draft.text.trim();
    $$('#sheet [data-a="add"]').forEach((b) => { b.disabled = !on; });
    const chips = tmp.querySelectorAll('.chips'), cur = $$('#sheet .chips');
    if (chips.length === cur.length) cur.forEach((c, i) => { c.innerHTML = chips[i].innerHTML; });
  }
  document.addEventListener('change', (e) => {
    const t = e.target, c = t.dataset && t.dataset.c, f = t.dataset && t.dataset.f;
    if (c === 'd-pick') { if (t.value) { ui.draft.date = t.value; refreshDraft(); } return; }
    if (c === 'd-time') { ui.draft.time = t.value || null; refreshDraft(); return; }
    if (c === 'd-rep') { const v = draftView(); ui.draft.rep = repFromCode(t.value, v.date, v.rep); refreshDraft(); return; }
    if (c === 'restore') { if (t.files && t.files[0]) restore(t.files[0]); return; }
    if (f && ui.sheet && ui.sheet.kind === 'item') {
      const it = byId(ui.sheet.id); if (!it) return;
      if (f === 'title') { const v = t.value.trim(); if (v) it.title = v; else { t.value = it.title; return; } }
      else if (f === 'date') { if (!t.value) return; it.date = t.value; if (ui.sheet.d && !it.rep) ui.sheet.d = t.value; }
      else if (f === 'time') it.time = t.value || null;
      else if (f === 'rep') { it.rep = repFromCode(t.value, it.date, it.rep); if (it.rep && !it.date) it.date = today(); }
      else if (f === 'star') it.star = t.checked;
      else if (f === 'note') it.note = t.value.slice(0, 2000);
      touch(it); save(); if (f !== 'title' && f !== 'note' && f !== 'star') renderSheet(); render();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui.sheet) { closeSheet(); return; }
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;   // 中文输入法选字时的回车不算
    const t = e.target;
    if (t.id === 'add-t') { e.preventDefault(); A.add(); }
    else if (t.classList && t.classList.contains('title-in')) { e.preventDefault(); t.blur(); }
  });

  /* 左右滑动：换一天 / 一周 / 一个月 */
  let tx = null;
  document.addEventListener('touchstart', (e) => { if (ui.sheet || e.touches.length !== 1 || !e.target.closest('#view')) { tx = null; return; } const p = e.touches[0]; tx = { x: p.clientX, y: p.clientY, t: Date.now(), strip: !!e.target.closest('.strip') }; }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!tx || ui.sheet) return; const p = e.changedTouches[0], dx = p.clientX - tx.x, dy = p.clientY - tx.y, s = tx; tx = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - s.t > 700) return;
    shift((dx < 0 ? 1 : -1) * (s.strip && ui.tab === 'day' ? 7 : 1));
  }, { passive: true });

  /* 键盘弹出时，让弹出层跟着上移 */
  if (window.visualViewport) {
    const vv = window.visualViewport, onkb = () => { const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty('--kb', (kb > 60 ? kb : 0) + 'px'); };
    vv.addEventListener('resize', onkb); vv.addEventListener('scroll', onkb);
  }
  /* 过了零点、切回来时回到新的“今天” */
  let lastToday = today();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; const t = today(); if (t !== lastToday) { if (ui.date === lastToday) ui.date = t; lastToday = t; } if (!ui.sheet) render(); calibrate(); });
  window.addEventListener('online', () => calibrate());
  setInterval(() => { if (!ui.sheet && document.visibilityState === 'visible' && ui.tab === 'day' && ui.date === today()) render(); }, 60000);

  /* 离线：第一次打开后，整个 App 存在手机上，之后不联网也能打开 */
  if ('serviceWorker' in navigator && !DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

  /* ---------- 示例数据（只在 ?demo=1 时用，不保存） ---------- */
  function demoState() {
    const t = today(), d = (n) => addDays(t, n), ts = Date.now(), mk = (o, i) => Object.assign({ id: 'd' + i, note: '', done: null, doneOn: {}, skip: {}, createdAt: ts - 1e6 + i, updatedAt: ts }, o);
    const items = [
      { title: '吃降压药', date: d(-40), time: '08:00', dur: 10, rep: { k: 'day' }, doneOn: { [t]: ts, [d(-1)]: ts, [d(-2)]: ts } },
      { title: '陪妈妈去医院复查', date: t, time: '09:30', dur: 120, note: '带上医保卡和上次的化验单' },
      { title: '家长会', date: t, time: '15:00', dur: 60, star: true },
      { title: '全家散步', date: d(-40), time: '19:30', dur: 45, rep: { k: 'day' } },
      { title: '买菜：西红柿、鸡蛋、豆腐', date: t },
      { title: '给奶奶打电话', date: t, done: ts - 3600e3 },
      { title: '交水电费', date: d(-2) },
      { title: '去超市', date: d(-40), rep: { k: 'week', days: [5] } },
      { title: '钢琴课', date: d(-40), time: '18:00', dur: 60, rep: { k: 'week', days: [2] } },
      { title: '浇花', date: d(-11), rep: { k: 'nday', n: 2 } },
      { title: '带孩子打疫苗', date: d(3), time: '10:00', dur: 60, star: true },
      { title: '交房租', date: d(-60), rep: { k: 'month', day: 1 } },
      { title: '朋友聚餐', date: d(5), time: '18:30', dur: 120 },
      { title: '体检', date: d(9), time: '08:30', dur: 90 },
      { title: '寄快递', date: d(1) },
      { title: '休息', date: d(4) },
      { title: '换季衣服收纳', date: d(-3), done: ts - 3 * 864e5 },
      { title: '修热水器', date: d(-5), done: ts - 5 * 864e5 },
      { title: '同学聚会', date: d(12), time: '12:00', dur: 180 },
      { title: '年终奖申报材料', date: d(8), star: true },
      { title: '洗车', date: d(-8), done: ts - 8 * 864e5 },
      { title: '看电影', date: d(-6), time: '20:00', dur: 150, done: ts - 6 * 864e5 },
      { title: '给爸爸买生日礼物', date: d(6) },
      { title: '爸爸生日', date: d(7), star: true },
      { title: '订年夜饭', date: d(10) },
      { title: '缴物业费', date: d(2) },
      { title: '牙医复诊', date: d(-1), time: '14:00', dur: 60, done: ts - 864e5 },
      { title: '取快递', date: d(-4) },
    ];
    return { v: 1, items: items.map(mk), meta: { created: ts } };
  }

  render();
  readCarry();
  calibrate();
  if (Q.get('open') === 'add') A.plus();
  else if (/^item:/.test(Q.get('open') || '')) { const it = S.items[+Q.get('open').slice(5)]; if (it) openSheet('item', { id: it.id, d: Q.get('date') || today() }); }
  if (Q.get('type')) { A.plus(); ui.draft.text = Q.get('type'); refreshDraft(); }
  window.__jinri = { S: () => S, ui: ui, makeICS: makeICS, occurs: occurs, render: render, H: () => H, calibrate: calibrate };
})();
