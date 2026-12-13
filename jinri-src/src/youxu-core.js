
/* 有序 · 核心引擎：纯逻辑，无界面、无网络。浏览器中挂在 window.Core，Node 中为 module.exports。 */
(function (root) {
  'use strict';

  /* ---------- 基础工具 ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseYmd = (s) => { const a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 864e5);
  const toMin = (t) => { const a = t.split(':').map(Number); return a[0] * 60 + a[1]; };
  const toHM = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  const nowHM = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekdayName = (s) => WD[parseYmd(s).getDay()];
  const mondayOf = (s) => { const d = parseYmd(s); return addDays(s, -((d.getDay() + 6) % 7)); };

  function fmtDate(s, today) {
    const n = diffDays(s, today);
    if (n === 0) return '今天';
    if (n === 1) return '明天';
    if (n === 2) return '后天';
    if (n === -1) return '昨天';
    const d = parseYmd(s);
    const md = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    if (n > 2 && n < 7) return weekdayName(s);
    if (n < -1) return md + ' · 逾期' + (-n) + '天';
    return md + ' ' + weekdayName(s);
  }
  function fmtDur(min) {
    if (min == null) return '';
    if (min < 60) return min + '分钟';
    const h = min / 60;
    return (Math.round(h * 10) / 10) + '小时';
  }

  const fmtDurX = (m) => m < 60 ? m + '分钟' : (m % 60 === 0 ? (m / 60) + '小时' : m % 60 === 30 ? (m / 60) + '小时' : Math.floor(m / 60) + '小时' + (m % 60) + '分');

  /* ---------- 中文数字 ---------- */
  const CN = { '零': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  function cnNum(s) {
    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    if (s === '半') return 0.5;
    const m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
    if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
    if (s.length === 1 && s in CN) return CN[s];
    return NaN;
  }
  const NUM = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3}|半)';
  // “前”后面跟这些字时是词的一部分（前驱体、前往、前期…），不是“之前”
  const SUF = '(?:之前|以前|前(?![往面期后提进沿景驱处置端者辈言列电])|截止|为止)?';
  const PERIOD = '(凌晨|清晨|早上|早晨|上午|中午|午后|下午|傍晚|晚上|夜里)';
  const CJK = '\\u4e00-\\u9fff';

  /* ---------- 随手记解析：从一句不规整的话里识别日期、起止时间、时长、截止、重复、地点 ---------- */
  // 口语短语 → 时间含义。内置一批；Claude 顾问会根据你的纠正记录继续补充（存在 state.phrases 里，本机生效）
  const PHRASES = [
    { text: '下班前', set: { day: 0, time: '18:00' } }, { text: '下班后', set: { day: 0, slot: 'evening' } },
    { text: '睡前', set: { day: 0, slot: 'evening', keep: true } },
    { text: '吃完午饭', set: { day: 0, slot: 'afternoon' } }, { text: '午饭后', set: { day: 0, slot: 'afternoon' } }, { text: '午休后', set: { day: 0, slot: 'afternoon' } },
    { text: '吃完晚饭', set: { day: 0, slot: 'evening' } }, { text: '晚饭后', set: { day: 0, slot: 'evening' } }, { text: '早饭后', set: { day: 0, slot: 'morning' } },
    { text: '一会儿', set: { day: 0 } }, { text: '待会儿', set: { day: 0 } }, { text: '待会', set: { day: 0 } }, { text: '等会儿', set: { day: 0 } }, { text: '等会', set: { day: 0 } },
    { text: '等下', set: { day: 0 } }, { text: '稍后', set: { day: 0 } }, { text: '晚点', set: { day: 0 } }, { text: '晚些时候', set: { day: 0 } }
  ];
  const FUZ = { '一两': 2, '两三': 3, '三四': 4, '四五': 5, '五六': 6, '七八': 8 };
  const NUMF = '(\\d+(?:\\.\\d+)?|一两|两三|三四|四五|五六|七八|[一二两三四五六七八九十]{1,3}|半)';
  const numF = (x) => (x in FUZ) ? FUZ[x] : cnNum(x);
  const SEP = '\\s*(?:到|至|-|–|—|~|～)\\s*';
  const CHN = '[一二两三四五六七八九十]{1,3}';
  const TT = '(\\d{1,2}|' + CHN + ')(?:[:：](\\d{2})|\\s*[点时](半|一刻|三刻|(\\d{1,2}|' + CHN + ')分?)?钟?)';
  const PLACE = '(?:楼|室|厅|馆|中心|办公室|会议室|实验室|教室|餐厅|食堂|咖啡厅|咖啡馆|机场|车站|酒店|医院|银行|校区|大厦|广场)';

  function parseCapture(text, now, skip, extra) {
    now = now || new Date(); skip = skip || {}; extra = extra || {};
    const today = ymd(now), nowMin = now.getHours() * 60 + now.getMinutes(), cur = (now.getDay() + 6) % 7;
    let s = ' ' + String(text).trim().replace(/大概|大约|差不多|约莫|左右/g, ' ') + ' ';
    const r = { title: '', due: null, until: null, time: null, est: null, priority: 1, projectHint: null, slot: null, follow: false, repeat: null, repeatN: null, repeatDays: null, by: false, when: null, where: null, found: {}, asks: [] };
    // 你的习惯：有歧义的说法，按你上次的选择来理解；asks 是这句话里仍可能有歧义的地方（界面会给出选择题）
    const H = extra.habits || {}, hv = (k) => (H[k] && H[k].v != null) ? H[k].v : null;
    const pick = (k, def, ok) => { const v = hv(k); return v != null && (!ok || ok.indexOf(String(v)) >= 0) ? v : def; };
    const cut = (re, fn) => {
      s = s.replace(re, function () {
        const a = Array.prototype.slice.call(arguments);
        const keep = fn.apply(null, a);
        return keep === false ? a[0] : (typeof keep === 'string' ? keep : ' ');
      });
    };
    const setDue = (d, raw, by) => { if (r.due) return false; r.due = d; r.found.due = raw.trim(); r.by = by != null ? by : /(之前|以前|前|截止|为止|之内|以内|内)$/.test(raw.trim()); return true; };
    const slotOf = (p) => /早|上午|清晨/.test(p) ? 'morning' : /中午/.test(p) ? 'noon' : /下午|午后/.test(p) ? 'afternoon' : /凌晨/.test(p) ? null : 'evening';
    const wd = (w) => w === '末' ? 5 : (w === '日' || w === '天') ? 6 : CN[w] - 1;
    // 只说了月日（没说年份）：取最近的那一天（今天也算）；2月30日这种不存在的日子不认
    const mdDate = (y, mo, d) => {
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      const make = (yy) => { const dt = new Date(yy, mo - 1, d); return dt.getMonth() === mo - 1 ? ymd(dt) : null; };
      if (y) return make(y);
      for (let k = 0; k <= 4; k++) { const x = make(now.getFullYear() + k); if (x && x >= today) return x; }
      return null;
    };
    // 只说了几号：最近的那一天（今天也算）；这个月没有这一天（如 2 月的 31 号）就顺延到有的月份。clamp=true 时按那个月最后一天算（用于“每月31号”）
    const dayOfMonth = (d, clamp) => {
      for (let k = 0; k < 14; k++) {
        const last = new Date(now.getFullYear(), now.getMonth() + k + 1, 0).getDate();
        if (d > last && !clamp) continue;
        const x = ymd(new Date(now.getFullYear(), now.getMonth() + k, Math.min(d, last)));
        if (x >= today) return x;
      }
      return null;
    };

    // 地点（明确写出的：地址是… / 地点：… / @…）
    if (!skip.where) {
      cut(/(?:地址|地点|位置)\s*(?:是|在|为|:|：)?\s*([^\s，,。;；]{2,30})/, (m, w) => { r.where = w; r.found.where = m.trim(); });
      if (!r.where) cut(/(\s)@([^\s，,。;；@]{2,30})/, (m, pre, w) => { r.where = w; r.found.where = m.trim(); });
    }
    // 项目标记 #项目
    if (!skip.project) cut(/#([^\s#]+)/, (m, p) => { r.projectHint = p; r.found.project = m; });
    // 优先级
    if (!skip.priority) {
      cut(/[!！]{2,}/, (m) => { r.priority = 3; r.found.priority = m; });
      cut(/[!！]/, (m) => { if (r.priority < 2) { r.priority = 2; r.found.priority = m; } });
      if (/紧急|加急|尽快|马上|立刻|asap/i.test(s)) { r.priority = 3; r.found.priority = r.found.priority || '紧急'; }
      else if (/重要|一定要|务必/.test(s) && r.priority < 2) { r.priority = 2; r.found.priority = '重要'; }
    }
    // 口语短语：先摘出来，等明确的日期时间都认完再补上（明确写的优先）
    const pend = [];
    if (!skip.phrase) {
      (extra.phrases || []).filter((p) => p && !p.deleted && p.text).map((p) => ({ text: String(p.text), set: p.set || {} })).concat(PHRASES)
        .sort((a, b) => b.text.length - a.text.length).forEach((ph) => { const i = s.indexOf(ph.text); if (i < 0) return; pend.push(ph); if (!ph.set.keep) s = s.slice(0, i) + ' ' + s.slice(i + ph.text.length); });
    }

    // 重复：每天 / 每晚 / 每两天 / 每隔两天 / 隔天 / 工作日 / 每周六 / 周六都 / 每周一三五 / 每周一到周五 / 每周末 / 每两周 / 每月5号 / 每月底 / 每季度 / 每年3月1日
    if (!skip.repeat) {
      const setRep = (v, raw, n, days) => { if (r.repeat) return false; r.repeat = v; r.found.repeat = raw.trim(); if (n) r.repeatN = n; if (days) r.repeatDays = days; return true; };
      const W = '[一二三四五六日天]', WK = '(?:周|星期|礼拜)';
      const dayList = (run) => Array.from(new Set((run.match(/[一二三四五六日天]/g) || []).map(wd))).sort();
      const span = (x, y) => { const out = []; for (let i = wd(x); i <= wd(y); i++) out.push(i); return out; };
      const nOf = (x) => { const v = /^\d+$/.test(x) ? +x : numF(x); return isNaN(v) ? null : Math.round(v); };
      cut(new RegExp('每个?工作日|工作日(?:每天|都)|(?:^|(?<=\\s))工作日(?=\\s|$|早|上午|中午|下午|晚|\\d)|(?:每' + WK + '|' + WK + ')一(?:到|至|-|~|～)' + WK + '?五(?:每天|都)?'), (m) => setRep('weekday', m));
      cut(new RegExp('(?:每(?:个|逢)?' + WK + '?末|' + WK + '?末(?:都|每次))'), (m) => setRep('week', m, null, [5, 6]));
      cut(new RegExp('每(?:个|逢)?' + WK + '(' + W + ')(?:到|至|-|~|～)' + WK + '?(' + W + ')'), (m, x, y) => wd(y) > wd(x) ? setRep('week', m, null, span(x, y)) : false);
      cut(new RegExp('每(两|2|隔一)个?' + WK + '的?(?:' + WK + ')?(' + W + ')?'), (m, two, w) => { if (!setRep('2week', m)) return false; if (w) r.repeatDays = [wd(w)]; });
      cut(new RegExp('每\\s*(\\d+|[三四五六七八九十]{1,2})\\s*个?' + WK + '(' + W + ')?'), (m, n, w) => { const k = nOf(n); if (!k || k < 3 || k > 52) return false; if (!setRep('nweek', m, k)) return false; if (w) r.repeatDays = [wd(w)]; });
      cut(new RegExp('每(?:个|逢)?' + WK + '(' + W + '(?:\\s*[、,，和及与/]?\\s*' + WK + '?' + W + ')*)'), (m, run) => setRep('week', m, null, dayList(run)));
      cut(new RegExp(WK + '(' + W + '(?:\\s*[、,，和及与/]\\s*' + WK + '?' + W + ')*)(?:都|每次都?)'), (m, run) => setRep('week', m, null, dayList(run)));
      cut(/每\s*隔\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(?:天|日)|隔天|隔日/, (m, n) => {
        const g = n ? nOf(n) : 1; if (!g || g > 60) return false;
        if (g === 1) return setRep('nday', m, 2);
        const c = pick('gap', 'skip', ['skip', 'every']), k = c === 'every' ? g : g + 1;
        r.asks.push({ key: 'gap', q: '“' + m.trim() + '”是指', cur: c, opts: [{ v: 'every', label: '每 ' + g + ' 天一次' }, { v: 'skip', label: '每 ' + (g + 1) + ' 天一次（中间空 ' + g + ' 天）' }] });
        return setRep(k === 1 ? 'day' : 'nday', m, k > 1 ? k : null);
      });
      cut(/每\s*(\d+|[两二三四五六七八九十]{1,3}|两三|三四|四五)\s*(?:天|日)(?:一次)?/, (m, n) => { const k = nOf(n); if (!k || k < 2 || k > 365) return false; return setRep('nday', m, k); });
      cut(/(?:每(?:天|日)?|天天)(早上|早晨|清晨|上午|中午|下午|傍晚|晚上|夜里|晚|早|夜)/, (m, p) => { if (!setRep('day', m)) return false; const sl = /早|上午|清晨/.test(p) ? 'morning' : /中午/.test(p) ? 'noon' : /下午/.test(p) ? 'afternoon' : 'evening'; r.slot = r.slot || sl; return ' ' + (p.length > 1 ? p : '') + ' '; });
      cut(/每(?:天|日)|天天/, (m) => setRep('day', m));
      cut(new RegExp('每(?:个|逢)?' + WK + '(?![' + '一二三四五六日天末' + '])'), (m) => setRep('week', m));
      cut(/每季度|每个季度|每三个月/, (m) => setRep('nmonth', m, 3));
      cut(/每半年/, (m) => setRep('nmonth', m, 6));
      cut(/每\s*(两|2|四|4|五|5|六|6|\d{1,2})\s*个月/, (m, n) => { const k = nOf(n); if (!k || k < 2 || k > 24) return false; return setRep('nmonth', m, k); });
      cut(/每个?月的?(?:底|末|最后一天)/, (m) => { if (!setRep('month', m, null, [-1])) return false; if (!r.due) r.due = ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)); });
      cut(/每个?月的?初/, (m) => { if (!setRep('month', m, null, [1])) return false; if (!r.due) r.due = dayOfMonth(1); });
      cut(/每个?月的?中/, (m) => { if (!setRep('month', m, null, [15])) return false; if (!r.due) r.due = dayOfMonth(15); });
      cut(/每个?月的?(?:(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[号日])?/, (m, d) => { const k = d ? nOf(d) : null; if (d && (!k || k < 1 || k > 31)) return false; if (!setRep('month', m, null, k ? [k] : null)) return false; if (k && !r.due) r.due = dayOfMonth(k, true); });
      cut(/每年的?(?:(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?)?/, (m, mo, d) => { if (!setRep('year', m)) return false; if (mo && !r.due) { const x = mdDate(0, +mo, +d); if (x) r.due = x < today ? mdDate(now.getFullYear() + 1, +mo, +d) : x; } });
      if (r.repeat) s = s.replace(/(^|\s)(?:都要|都得|都会|都|要)(?:\s+|(?=\S))/, '$1');
    }

    let attr = null;   // “明天的PPT”这类：日期是修饰语，只在没有别的日期时当作截止
    if (!skip.due) {
      // N小时后 / N分钟后
      cut(new RegExp(NUM + '\\s*个?(小时|钟头|h|分钟|min)(?:之后|以后|后)', 'i'), (m, n, u) => {
        const v = cnNum(n); if (isNaN(v) || r.due) return false;
        const t = nowMin + Math.round(v * (/分|min/i.test(u) ? 1 : 60));
        r.due = addDays(today, Math.floor(t / 1440)); r.time = toHM(t); r.found.due = m.trim(); r.found.time = m.trim();
      });
      // 跨多天：11月20日到22日 / 20号到22号 / 下周一到周三
      cut(new RegExp('(\\d{1,2})月(\\d{1,2})[日号]?' + SEP + '(?:(\\d{1,2})月)?(\\d{1,2})[日号]?(?!\\s*[点时:：\\d])'), (m, mo, d, mo2, d2) => {
        const a = mdDate(0, +mo, +d), b = mdDate(0, +(mo2 || mo), +d2); if (!a || !b || b < a || r.due) return false;
        r.due = a; r.until = b; r.found.due = m.trim();
      });
      cut(new RegExp('(^|[^\\d月])(\\d{1,2})[号日]' + SEP + '(\\d{1,2})[号日]'), (m, pre, d, d2) => {
        if (r.due || +d < 1 || +d > 31 || +d2 < +d || +d2 > 31) return false;
        const a = dayOfMonth(+d); r.due = a; r.until = addDays(a, +d2 - +d); r.found.due = m.slice(pre.length).trim(); return pre + ' ';
      });
      cut(new RegExp('(下下|下|这|本)?个?(?:周|星期|礼拜)([一二三四五六日天])' + SEP + '(?:周|星期|礼拜)?([一二三四五六日天])(?!\\s*[点时])'), (m, pre, w, w2) => {
        if (r.due) return false;
        let delta = wd(w) - cur; if (pre === '下') delta += 7; else if (pre === '下下') delta += 14; else if (!pre && delta < 0) delta += 7;
        const span = wd(w2) - wd(w); if (span <= 0) return false;
        r.due = addDays(today, delta); r.until = addDays(r.due, span); r.found.due = m.trim();
      });
      // 绝对日期
      cut(new RegExp('(\\d{4})[-/.年](\\d{1,2})[-/.月](\\d{1,2})[日号]?' + SUF), (m, y, mo, d) => { const x = mdDate(+y, +mo, +d); return x ? setDue(x, m) : false; });
      cut(new RegExp('(\\d{1,2})月(\\d{1,2})[日号]?' + SUF), (m, mo, d) => { const x = mdDate(0, +mo, +d); return x ? setDue(x, m) : false; });
      cut(new RegExp('(\\s)(\\d{1,2})/(\\d{1,2})(?![\\d/.])' + SUF), (m, sp, mo, d) => { const x = mdDate(0, +mo, +d); return x && setDue(x, m) ? ' ' : false; });
      cut(new RegExp('(^|[^\\d月])(\\d{1,2})[号日](?=\\s|前|之前|以前|上午|下午|晚上|早上|中午|[,，。;；])' + SUF), (m, pre, d) => {
        d = +d; if (d < 1 || d > 31) return false;
        return setDue(dayOfMonth(d), m.slice(pre.length)) ? pre + ' ' : false;
      });
      // 下个月5号 / 这个月20号 / 下下个月1号（没有那一天的月份，算那个月的最后一天）
      cut(new RegExp('(下下|下|这|本)个?月的?(\\d{1,2}|[一二三四五六七八九十]{1,3})\\s*[号日]' + SUF), (m, pre, d) => {
        const k = /^\\d+$/.test(d) ? +d : cnNum(d); if (!k || k < 1 || k > 31) return false;
        const add = pre === '下' ? 1 : pre === '下下' ? 2 : 0, last = new Date(now.getFullYear(), now.getMonth() + add + 1, 0).getDate();
        return setDue(ymd(new Date(now.getFullYear(), now.getMonth() + add, Math.min(k, last))), m);
      });
      // 相对日期：3天后 / 两三天内 / 一周内
      cut(new RegExp(NUMF + '\\s*个?(天|日|周|星期|礼拜|月)(之后|以后|后|之内|以内|内)'), (m, n, u, tail) => {
        const v = numF(n); if (isNaN(v)) return false;
        const k = u === '月' ? 30 : /周|星期|礼拜/.test(u) ? 7 : 1;
        return setDue(addDays(today, Math.round(v * k)), m, /内/.test(tail));
      });
      cut(new RegExp('明后天' + SUF), (m) => setDue(addDays(today, 2), m, true));
      cut(new RegExp('(大后天|后天|明天|明日|明早|明晚|今天|今日|今早|今晚)(的)?' + SUF), (m, w, de) => {
        const n = w === '大后天' ? 3 : w === '后天' ? 2 : /^明/.test(w) ? 1 : 0;
        if (de) { if (!attr) attr = addDays(today, n); return false; }
        if (!setDue(addDays(today, n), m)) return false;
        if (/早$/.test(w)) r.slot = 'morning'; if (/晚$/.test(w)) r.slot = 'evening';
      });
      // 星期
      cut(new RegExp('(下下|下|这|本)?个?(?:周|星期|礼拜)([一二三四五六日天末])' + SUF), (m, pre, w) => {
        let day = wd(w);
        if (w === '末') { const c = pick('weekend', 'sat', ['sat', 'sun']); day = c === 'sun' ? 6 : 5; r.asks.push({ key: 'weekend', q: '周末是指', cur: c, opts: [{ v: 'sat', label: '周六' }, { v: 'sun', label: '周日' }] }); }
        let delta = day - cur;
        if (pre === '下') delta += 7; else if (pre === '下下') delta += 14; else if (!pre && delta < 0) delta += 7;
        return setDue(addDays(today, delta), m);
      });
      // “下周”不带星期几：那一周内做完即可，按周五截止
      cut(new RegExp('(下下|下)个?(?:周|星期|礼拜)' + SUF), (m, pre) => {
        if (r.due) return false;
        const c = pick('nextweek', 'fri', ['fri', 'mon']), base = -cur + (pre === '下' ? 7 : 14);
        r.asks.push({ key: 'nextweek', q: '“' + m.trim() + '”是指', cur: c, opts: [{ v: 'fri', label: '那一周内做完' }, { v: 'mon', label: '周一就做' }] });
        return setDue(addDays(today, base + (c === 'mon' ? 0 : 4)), m, c !== 'mon');
      });
      cut(/(?:本|这)个?(?:周|星期)(?:之内|以内|内)?/, (m) => setDue(addDays(today, 6 - cur), m, true));
      cut(new RegExp('(这个?|本|下个?)?月底' + SUF), (m, nx) => setDue(ymd(new Date(now.getFullYear(), now.getMonth() + (nx && /下/.test(nx) ? 2 : 1), 0)), m, true));
      cut(new RegExp('(这个?|本|下个?)?月中' + SUF), (m, nx) => { let dt = new Date(now.getFullYear(), now.getMonth() + (nx && /下/.test(nx) ? 1 : 0), 15); if (ymd(dt) < today) dt = new Date(now.getFullYear(), now.getMonth() + 1, 15); return setDue(ymd(dt), m); });
      cut(new RegExp('(下个?)月初' + SUF), (m) => setDue(ymd(new Date(now.getFullYear(), now.getMonth() + 1, 1)), m));
      cut(new RegExp('年底' + SUF), (m) => setDue(now.getFullYear() + '-12-31', m, true));
    }

    // 时长（先于钟点，避免“2小时”被误读）。含口语：几十分钟、一个多小时、半天、一上午、两三个小时
    if (!skip.est) {
      const edge = (c) => c === undefined || /[\s,，。;；、()（）的]/.test(c);
      const dur = (re, calc, always) => cut(re, function () {
        const a = Array.prototype.slice.call(arguments), m = a[0], off = a[a.length - 2], str = a[a.length - 1];
        if (r.est != null) return false;
        const v = calc.apply(null, a); if (v == null || isNaN(v) || v <= 0) return false;
        r.est = Math.round(v); r.found.est = m.trim();
        return (always || (edge(str[off - 1]) && edge(str[off + m.length]))) ? ' ' : false;
      });
      const fz = (key, q, def, opts) => { const c = +pick(key, def, opts.map(String)); r.asks.push({ key: key, q: q, cur: String(c), opts: opts.map((o) => ({ v: String(o), label: fmtDurX(o) })) }); return c; };
      dur(/一(上午|下午|晚上|早上)/, (m, p) => { r.slot = r.slot || slotOf(p); return fz('dur:一上午', '“' + m + '”大约', 180, [120, 180, 240]); }, true);
      dur(/(?:一整天|一天时间|全天|整天)/, (m) => fz('dur:全天', '“' + m + '”大约', 480, [360, 480]));
      dur(/(小|大)?半天(?:时间)?/, (m, k) => k === '小' ? 180 : k === '大' ? 300 : fz('dur:半天', '“半天”大约', 240, [180, 240]));
      dur(/几十分钟/, () => fz('dur:几十分钟', '“几十分钟”大约', 30, [30, 45, 60])); dur(/十[几来多]分钟/, () => fz('dur:十几分钟', '“十几分钟”大约', 15, [15, 20])); dur(/几分钟/, () => 5);
      dur(/个把(?:小时|钟头)/, () => 60); dur(/半个多(?:小时|钟头)/, () => 45);
      dur(new RegExp(NUMF + '\\s*个多\\s*(?:小时|钟头)'), (m, n) => { const b = numF(n) * 60, x = +pick('dur:个多小时', 30, ['15', '30']); r.asks.push({ key: 'dur:个多小时', q: '“' + m.trim() + '”大约', cur: String(x), opts: [{ v: '15', label: fmtDurX(b + 15) }, { v: '30', label: fmtDurX(b + 30) }] }); return b + x; });
      dur(new RegExp(NUM + '\\s*个半\\s*(?:小时|钟头)'), (m, n) => (cnNum(n) + 0.5) * 60);
      dur(/半\s*个?\s*(?:小时|钟头)/, () => 30);
      dur(new RegExp('(\\d+(?:\\.\\d+)?)' + SEP + '(\\d+(?:\\.\\d+)?)\\s*个?\\s*(?:小时|钟头|h)(?![a-z0-9])', 'i'), (m, a, b) => (+a + +b) / 2 * 60);
      dur(new RegExp(NUMF + '\\s*个?\\s*(?:小时|钟头|hours?|hrs?|h)(?![a-z0-9])', 'i'), (m, n) => numF(n) * 60);
      dur(new RegExp(NUMF + '\\s*来?(?:分钟|mins?)(?![a-z0-9])', 'i'), (m, n) => numF(n));
    }

    // 钟点：支持 15:30、3点20、三点半、十点一刻；起止写法 3点到5点、15:00-17:30；以及隔开写的“…到4点半”
    if (!skip.time && !r.time) {
      const minOf = (mm, x, d) => mm ? +mm : x === '半' ? 30 : x === '一刻' ? 15 : x === '三刻' ? 45 : d ? cnNum(d) : 0;
      const pm = (p, h) => { if (p) { if (/下午|午后|傍晚|晚上|夜里/.test(p) && h < 12) h += 12; if (/中午/.test(p) && h < 11) h += 12; } return h; };
      const okHour = (hs, p, mm, x, after, ranged) => {
        if (/\d/.test(hs)) return true;                         // 数字钟点
        if (p || mm || x || ranged) return true;                // 有时段、分钟或是起止写法
        if (hs === '一') return false;                           // “早一点”“有一点”
        return !!r.due || /^\s*(开会|组会|上课|出发|集合|见|去|到|和|跟|找|给|打|在|有|前|之前|吃|接|送)/.test(after);
      };
      const setTime = (p, hs, mi, raw) => {
        let h = cnNum(hs); if (r.time || isNaN(h) || h > 24 || mi > 59) return false;
        if (p) { h = pm(p, h); r.slot = slotOf(p) || r.slot; }
        else if (r.slot === 'evening' || r.slot === 'afternoon') { if (h < 12) h += 12; }
        else if (r.slot === 'morning' || h < 1 || h > 11) { /* 不变 */ }
        else {                                                            // 没说上午下午：先按你的习惯，没有习惯时 1–6 点算下午
          const c = pick('hour:' + h, h <= 6 ? 'pm' : 'am', ['am', 'pm']);
          r.asks.unshift({ key: 'hour:' + h, q: h + '点是', cur: c, opts: [{ v: 'am', label: (h < 6 ? '凌晨 ' : '上午 ') + toHM(h * 60 + mi) }, { v: 'pm', label: (h < 6 ? '下午 ' : '晚上 ') + toHM((h + 12) * 60 + mi) }] });
          if (c === 'pm') h += 12;
        }
        r.time = toHM(h * 60 + mi); r.found.time = raw.trim(); return true;
      };
      const setEnd = (p2, h2s, mi2, raw) => {
        const st = toMin(r.time); let hh = pm(p2, cnNum(h2s)); if (isNaN(hh)) return;
        let en = hh * 60 + mi2; if (en <= st && hh < 12) en += 720;
        if (en > st && en - st <= 900 && r.est == null && !skip.est) { r.est = en - st; r.found.est = raw.trim(); r.found.range = true; }
      };
      cut(new RegExp(PERIOD + '?\\s*' + TT + SEP + PERIOD + '?\\s*' + TT), (m, p1, h1, mm1, x1, d1, p2, h2, mm2, x2, d2) => {
        if (!setTime(p1, h1, minOf(mm1, x1, d1), m)) return false;
        setEnd(p2, h2, minOf(mm2, x2, d2), m);
      });
      cut(new RegExp(PERIOD + '?\\s*' + TT + '(前|之前|以前)?'), function (m, p, h, mm, x, d, sfx) {
        const off = arguments[arguments.length - 2], str = arguments[arguments.length - 1];
        if (!okHour(h, p, mm, x, str.slice(off + m.length), false)) return false;
        return setTime(p, h, minOf(mm, x, d), m);
      });
      if (r.time && r.est == null) cut(new RegExp('[，,\\s]*(?:一直)?(?:到|至|直到)\\s*' + PERIOD + '?\\s*' + TT), (m, p2, h2, mm2, x2, d2) => { setEnd(p2, h2, minOf(mm2, x2, d2), m); return r.found.range ? ' ' : false; });
      // 只有时段、没有钟点
      if (!r.time) cut(new RegExp(PERIOD), (m, p) => { const sl = slotOf(p); if (!sl) return false; r.slot = sl; r.found.slot = m; });
    }

    // 补上口语短语的含义（明确写出的优先）
    pend.forEach((ph) => {
      const st = ph.set;
      if (st.day != null && !r.due && !skip.due) { r.due = addDays(today, +st.day || 0); r.found.due = ph.text; if (st.by) r.by = true; }
      if (st.time && !r.time && !skip.time && /^\d{1,2}:\d{2}$/.test(st.time)) { r.time = toHM(toMin(st.time)); r.found.time = ph.text; }
      if (st.slot && !r.slot && !r.time) r.slot = st.slot;
      if (st.est && r.est == null && !skip.est) { r.est = +st.est; r.found.est = ph.text; }
      if (st.when && !r.when) r.when = st.when;
      if (st.priority && r.priority < st.priority) r.priority = st.priority;
      if (st.repeat && !r.repeat && !skip.repeat) { r.repeat = st.repeat; r.repeatN = st.repeatN || null; r.repeatDays = st.repeatDays || null; r.found.repeat = ph.text; }
    });
    if (attr && !r.due) {
      const c = pick('attr', 'by', ['by', 'today', 'none']);
      r.asks.push({ key: 'attr', q: '这件事', cur: c, opts: [{ v: 'by', label: fmtDate(attr, today) + '之前做完' }, { v: 'today', label: '今天做' }, { v: 'none', label: '不设日期' }] });
      if (c === 'by') { r.due = attr; r.by = true; r.found.due = '（按提到的日期）'; } else if (c === 'today') { r.due = today; r.found.due = '（今天）'; }
    }
    if (r.repeat && !r.due) {
      if (r.repeat === 'weekday') r.due = cur > 4 ? addDays(today, 7 - cur) : today;
      else if ((r.repeat === 'week' || r.repeat === '2week' || r.repeat === 'nweek') && r.repeatDays && r.repeatDays.length) { let k = 0; while (r.repeatDays.indexOf((cur + k) % 7) < 0 && k < 7) k++; r.due = addDays(today, k); }
      else r.due = today;
    }
    if (r.repeat && r.due === today && !r.found.due && r.time && toMin(r.time) <= nowMin) r.due = nextDue(today, r.repeat, today, r.repeatDays, r.repeatN);   // 今天这个钟点已过：从下一次开始
    if (r.time && !r.due) { r.due = toMin(r.time) > nowMin ? today : addDays(today, 1); }
    if (r.slot && !r.due) r.due = today;
    if (r.time || r.until) r.by = false;

    // 没有日期时的模糊说法：近期做 / 以后再说
    if (!r.due && !skip.when && !r.when) {
      cut(/以后再说|有空再说|有空再做|等有空了?|不着急|不急|改天|回头再说?|哪天有空/, (m) => { r.when = 'someday'; r.found.when = m.trim(); });
      if (!r.when) cut(/最近(?:要|得|需要)?|近期(?:要|得|需要)?|这几天(?:要|得)?|这两天(?:要|得)?|过几天|过两天/, (m) => { r.when = 'soon'; r.found.when = m.trim(); });
    }
    if (r.due) r.when = null;
    // 地点（没明说，但写了“在××楼/会议室”）
    if (!r.where && !skip.where) { const m = s.match(new RegExp('在\\s*([^\\s，,。;；在]{0,14}?' + PLACE + '(?:[A-Za-z]?\\d{1,5}室?)?)')); if (m) { r.where = m[1]; r.found.where = m[1]; } }

    r.follow = /跟进|回访|复查|追踪|催一?下|催促|跟踪|复测|复盘/.test(s);

    let t = s.replace(/\s+/g, ' ').trim();
    t = t.replace(/有空的话|有时间的话|抽空|找个时间|找时间/g, ' ').replace(/^\s*(?:提醒我|记得|别忘了|别忘记)/, ' ');
    t = t.replace(/\s+/g, ' ').replace(/\s*([，,。;；、])\s*/g, '$1').replace(/[，,、;；]{2,}/g, '，').trim();
    t = t.replace(new RegExp('([' + CJK + '])\\s+(?=[' + CJK + '])', 'g'), '$1');
    t = t.replace(/^[，,。.;；:：、\-\s]+|[，,。;；:：、\-\s]+$/g, '');
    r.title = t || String(text).trim();
    return r;
  }

  /* ---------- 自动归类：用每个项目里已有的事项做样本，越用越准 ---------- */
  const STOP = new Set(['一下', '记得', '需要', '完成', '准备', '安排', '明天', '今天', '跟进', '联系', '确认', '提交', '检查', '整理', '更新', '修改', '处理', '一个', '这个', '那个', '进行', '开始', '继续', '问题', '时间', '事情', '可以', '还有', '以及', '关于', '看看', '看一', '下午', '上午', '晚上', '的', '了', '和', '与', '去', '要']);
  function tokens(text) {
    const out = [];
    const t = String(text || '').toLowerCase();
    const re = /[a-z0-9][a-z0-9+\-_.]*[a-z0-9]|[\u4e00-\u9fff]+/g;
    let m;
    while ((m = re.exec(t))) {
      const w = m[0];
      if (/[\u4e00-\u9fff]/.test(w)) {
        if (w.length === 1) { if (!STOP.has(w)) out.push(w); }
        for (let i = 0; i < w.length - 1; i++) { const b = w.slice(i, i + 2); if (!STOP.has(b)) out.push(b); }
      } else if (!/^\d+$/.test(w)) out.push(w);
    }
    return out;
  }
  function buildModel(state) {
    const P = {};
    const projects = state.projects.filter((p) => !p.deleted && !p.archived);
    projects.forEach((p) => {
      const c = new Map();
      tokens(p.name).forEach((t) => c.set(t, (c.get(t) || 0) + 3));
      P[p.id] = { counts: c, keywords: (p.keywords || []).map((k) => k.toLowerCase()).filter(Boolean) };
    });
    state.items.forEach((it) => {
      if (it.deleted || !it.projectId || !P[it.projectId]) return;
      const c = P[it.projectId].counts;
      new Set(tokens(it.title)).forEach((t) => c.set(t, (c.get(t) || 0) + 1));
    });
    const df = new Map();
    Object.keys(P).forEach((id) => P[id].counts.forEach((v, t) => df.set(t, (df.get(t) || 0) + 1)));
    return { P, df, n: Math.max(2, projects.length) };
  }
  function classify(model, text) {
    const toks = new Set(tokens(text));
    const low = String(text || '').toLowerCase();
    const ranked = [];
    Object.keys(model.P).forEach((id) => {
      const p = model.P[id];
      let s = 0;
      toks.forEach((t) => { const c = p.counts.get(t); if (c) s += Math.log(1 + model.n / model.df.get(t)) * Math.log(1 + c); });
      p.keywords.forEach((k) => { if (low.indexOf(k) >= 0) s += 4; });
      if (s > 0) ranked.push({ id: id, score: s });
    });
    ranked.sort((a, b) => b.score - a.score);
    const best = ranked[0], second = ranked[1];
    const confident = !!best && best.score >= 2 && (!second || best.score >= 1.35 * second.score);
    return { ranked: ranked, confident: confident, best: best ? best.id : null };
  }
  function findProjectByHint(state, hint) {
    if (!hint) return null;
    const h = hint.toLowerCase();
    const ps = state.projects.filter((p) => !p.deleted);
    return ps.find((p) => p.id === hint) || ps.find((p) => p.name.toLowerCase() === h) || ps.find((p) => p.name.toLowerCase().indexOf(h) >= 0) ||
      ps.find((p) => (p.keywords || []).some((k) => k.toLowerCase() === h)) || null;
  }
  function simOf(A, B) { if (!A.size || !B.size) return 0; let n = 0; A.forEach((t) => { if (B.has(t)) n++; }); return n / Math.sqrt(A.size * B.size); }
  /** 按以往相似事项的实际用时（没有则用当时的估计）给出估时 */
  function suggestEst(state, title) {
    const A = new Set(tokens(title)); if (!A.size) return null;
    const c = [];
    state.items.forEach((o) => { if (o.deleted) return; const v = o.actual || o.est; if (!v) return; const sim = simOf(A, new Set(tokens(o.title))); if (sim >= 0.5) c.push({ sim: sim, v: v }); });
    if (!c.length) return null;
    const top = c.sort((a, b) => b.sim - a.sim).slice(0, 3).map((x) => x.v).sort((a, b) => a - b);
    return Math.max(5, Math.round(top[Math.floor(top.length / 2)] / 5) * 5);
  }
  function matchRule(state, title) {
    const low = String(title || '').toLowerCase(); let best = null, len = 0;
    (state.rules || []).forEach((r) => { if (r.deleted) return; (r.match || []).forEach((k) => { k = String(k).toLowerCase(); if (k && low.indexOf(k) >= 0 && k.length > len) { best = r; len = k.length; } }); });
    return best;
  }
  const REPEAT_NAME = { day: '每天', weekday: '工作日', week: '每周', '2week': '每两周', month: '每月', nday: '每几天', nweek: '每几周', nmonth: '每几个月', year: '每年' };
  function repeatLabel(it) {
    const r = it.repeat, ds = it.repeatDays || [], n = it.repeatN || 2, cn = (k) => k === 2 ? '两' : String(k);
    if (r === 'week' && ds.length) return ds.join() === '5,6' ? '每周末' : ds.join() === '0,1,2,3,4' ? '工作日' : '每周' + ds.map((d) => '一二三四五六日'[d]).join('');
    if (r === 'week' && it.due) return '每' + weekdayName(it.due);
    if (r === '2week') return '每两周' + (ds.length ? '的周' + '一二三四五六日'[ds[0]] : '');
    if (r === 'nday') return '每' + cn(n) + '天';
    if (r === 'nweek') return '每' + n + '周';
    if (r === 'nmonth') return n === 3 ? '每季度' : n === 6 ? '每半年' : '每' + cn(n) + '个月';
    if (r === 'month') { const d = ds.length ? ds[0] : it.due ? +it.due.slice(8) : null; return d === -1 ? '每月最后一天' : d ? '每月 ' + d + ' 号' : '每月'; }
    if (r === 'year' && it.due) { const x = parseYmd(it.due); return '每年 ' + (x.getMonth() + 1) + '月' + x.getDate() + '日'; }
    return REPEAT_NAME[r] || '重复';
  }
  function nextDue(due, rep, today, days, n) {
    let d = due || today; n = Math.max(1, +n || 1);
    const monthStep = (k) => {
      const x = parseYmd(d), anchor = days && days.length ? days[0] : x.getDate();
      const first = new Date(x.getFullYear(), x.getMonth() + k, 1), last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      d = ymd(new Date(first.getFullYear(), first.getMonth(), anchor === -1 ? last : Math.min(anchor, last)));
    };
    const step = () => {
      if (rep === 'week' && days && days.length) { do { d = addDays(d, 1); } while (days.indexOf((parseYmd(d).getDay() + 6) % 7) < 0); return; }
      if (rep === 'weekday') { do { d = addDays(d, 1); } while ([0, 6].indexOf(parseYmd(d).getDay()) >= 0); return; }
      if (rep === 'week') d = addDays(d, 7);
      else if (rep === '2week') d = addDays(d, 14);
      else if (rep === 'nweek') d = addDays(d, 7 * n);
      else if (rep === 'nday') d = addDays(d, n);
      else if (rep === 'month') monthStep(1);
      else if (rep === 'nmonth') monthStep(n);
      else if (rep === 'year') { const x = parseYmd(d), y = x.getFullYear() + 1, last = new Date(y, x.getMonth() + 1, 0).getDate(); d = ymd(new Date(y, x.getMonth(), Math.min(x.getDate(), last))); }
      else d = addDays(d, 1);
    };
    step(); let g = 0; while (d <= today && g++ < 2000) step();
    return d;
  }
  /* 重复规则 ⇄ 一个短代码（界面的选项用）：'' day weekday week:5 week:0,2,4 2week nday:2 nweek:3 month:15 month:-1 nmonth:3 year */
  function repeatCode(it) {
    if (!it || !it.repeat) return '';
    const ds = (it.repeatDays || []).join(',');
    if (it.repeat === 'week') return ds ? 'week:' + ds : 'week:' + (it.due ? wdIdx(it.due) : 0);
    if (it.repeat === 'month') return 'month:' + (ds || (it.due ? +it.due.slice(8) : 1));
    if (/^n/.test(it.repeat)) return it.repeat + ':' + (it.repeatN || 2);
    return it.repeat;
  }
  function applyRepeat(it, code, now) {
    const today = ymd(now || new Date()), m = String(code || '').split(':'), k = m[0], arg = m[1];
    if (!k) { it.repeat = null; it.repeatN = null; it.repeatDays = null; return it; }
    it.repeat = k; it.repeatN = null; it.repeatDays = null;
    if (k === 'week' && arg) it.repeatDays = arg.split(',').map(Number).filter((x) => x >= 0 && x <= 6).sort();
    else if (k === 'month' && arg) it.repeatDays = [+arg];
    else if (/^n/.test(k)) it.repeatN = Math.max(2, Math.min(365, +arg || 2));
    // 日子要落在规则上：从原来的日子（或今天）起找第一次
    const base = it.due && it.due >= today ? it.due : today;
    const fits = (d) => k === 'weekday' ? wdIdx(d) < 5 : k === 'week' && it.repeatDays ? it.repeatDays.indexOf(wdIdx(d)) >= 0 : k === 'month' && it.repeatDays ? (it.repeatDays[0] === -1 ? addDays(d, 1).slice(8) === '01' : +d.slice(8) === it.repeatDays[0]) : true;
    if (k === 'month' && it.repeatDays) {   // 当月的那一天还没过就用当月，否则下个月
      const x = parseYmd(base), a = it.repeatDays[0], last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
      const d = ymd(new Date(x.getFullYear(), x.getMonth(), a === -1 ? last : Math.min(a, last)));
      it.due = d >= base ? d : nextDue(d, 'month', base, it.repeatDays);
    } else it.due = fits(base) ? base : nextDue(base, k, base, it.repeatDays, it.repeatN);
    it.when = null; it.until = null;
    return it;
  }
  function repeatChoices(it, today) {
    const base = (it && it.due) || today, w = wdIdx(base), dm = +base.slice(8), x = parseYmd(base);
    const out = [['', '不重复'], ['day', '每天'], ['nday:2', '每两天'], ['weekday', '工作日'], ['week:' + w, '每' + weekdayName(base)], ['week:5,6', '每周末'], ['2week', '每两周'], ['month:' + dm, '每月 ' + dm + ' 号'], ['month:-1', '每月最后一天'], ['nmonth:3', '每季度'], ['year', '每年 ' + (x.getMonth() + 1) + '月' + x.getDate() + '日']];
    const cur = repeatCode(it);
    if (cur && !out.some((o) => o[0] === cur)) out.splice(1, 0, [cur, repeatLabel(it)]);
    if (!out.some((o) => /^nday:/.test(o[0]) && o[0] !== 'nday:2')) out.push(['nday:3', '每隔几天（自己定）']);
    return out.map((o) => ({ v: o[0], label: o[1] }));
  }
  function related(state, item, max) {
    const A = new Set(tokens(item.title));
    if (!A.size) return [];
    const out = [];
    state.items.forEach((o) => {
      if (o.deleted || o.id === item.id || o.id === item.parentId || o.parentId === item.id) return;
      const B = new Set(tokens(o.title)); if (!B.size) return;
      let n = 0; A.forEach((t) => { if (B.has(t)) n++; });
      const sim = n / Math.sqrt(A.size * B.size);
      if (sim >= 0.3) out.push({ item: o, sim: sim });
    });
    out.sort((a, b) => b.sim - a.sim);
    return out.slice(0, max || 4);
  }

  /* ---------- 状态与事项关系 ---------- */
  function newState() {
    return {
      v: 1,
      projects: [], items: [], rules: [], fixes: [], phrases: [], habits: {},
      routine: { targets: { wake: '07:00', breakfast: '07:30', lunch: '12:30', dinner: '18:30', sleep: '23:30' }, log: {}, custom: [] }, hcal: [],
      settings: { workStart: '08:30', windDown: 45, tol: 30, notify: false },
      meta: { deviceId: uid(), demo: false }
    };
  }
  const ROUTINE_KEYS = ['wake', 'breakfast', 'lunch', 'dinner', 'sleep'];
  const ROUTINE_NAME = { wake: '起床', breakfast: '早饭', lunch: '午饭', dinner: '晚饭', sleep: '睡觉' };
  const MEAL_DUR = { breakfast: 30, lunch: 40, dinner: 40 };
  /* 自定义作息（上班、下班、健身……）：{id, name, time, dur 分钟（0 = 只是一个时间点）, days 0–6 表示周一到周日（空 = 每天）}；打卡记在 'c:'+id 下 */
  const wdIdx = (date) => (parseYmd(date).getDay() + 6) % 7;
  const customRoutines = (state) => ((state.routine && state.routine.custom) || []).filter((c) => c && !c.deleted && c.name && /^\d\d:\d\d$/.test(c.time || ''));
  const customOf = (state, key) => (key && key.indexOf('c:') === 0) ? customRoutines(state).find((c) => 'c:' + c.id === key) || null : null;
  const activeOn = (c, date) => (!c.days || !c.days.length || c.days.indexOf(wdIdx(date)) >= 0) && (!c.createdAt || ymd(new Date(c.createdAt)) <= date);
  function routineList(state, date) {
    const T = state.routine.targets, wake = toMin(T.wake);
    const out = ROUTINE_KEYS.map((k) => ({ key: k, name: ROUTINE_NAME[k], time: T[k], dur: MEAL_DUR[k] || 0, builtin: true }));
    customRoutines(state).filter((c) => !date || activeOn(c, date)).forEach((c) => out.push({ key: 'c:' + c.id, name: c.name, time: c.time, dur: Math.max(0, c.dur || 0), days: c.days || [], custom: c }));
    const pos = (r) => { const m = toMin(r.time); return (r.key === 'sleep' || m < wake - 60) && m < 12 * 60 ? m + 1440 : m; };
    return out.sort((a, b) => pos(a) - pos(b) || (a.builtin ? -1 : 1));
  }
  const routineName = (state, key) => ROUTINE_NAME[key] || ((customOf(state, key) || {}).name) || '作息';
  const routineTarget = (state, key) => state.routine.targets[key] || ((customOf(state, key) || {}).time) || null;
  const DAYS_CN = ['一', '二', '三', '四', '五', '六', '日'];
  function daysText(days) {
    const d = (days || []).slice().sort();
    if (!d.length || d.length === 7) return '每天';
    if (d.join() === '0,1,2,3,4') return '工作日';
    if (d.join() === '5,6') return '周末';
    return '每周' + d.map((x) => DAYS_CN[x]).join('、');
  }
  const byId = (state, id) => state.items.find((i) => i.id === id && !i.deleted);
  const childrenOf = (state, id) => state.items.filter((i) => !i.deleted && i.parentId === id);
  const isContainer = (state, it) => state.items.some((i) => !i.deleted && i.parentId === it.id);
  function blockers(state, it) {
    return (it.dependsOn || []).map((id) => byId(state, id)).filter((d) => d && d.status !== 'done');
  }
  function leavesUnder(state, filter) {
    const pool = state.items.filter((i) => !i.deleted && filter(i));
    return pool.filter((i) => !isContainer(state, i));
  }
  function progressOfProject(state, pid) {
    const l = leavesUnder(state, (i) => i.projectId === pid);
    return { done: l.filter((i) => i.status === 'done').length, total: l.length };
  }
  function progressOfItem(state, id) {
    const all = [];
    (function walk(pid) { childrenOf(state, pid).forEach((c) => { if (isContainer(state, c)) walk(c.id); else all.push(c); }); })(id);
    return { done: all.filter((i) => i.status === 'done').length, total: all.length };
  }
  function makeItem(o) {
    const t = Date.now();
    return Object.assign({
      id: uid(), title: '', note: '', projectId: null, parentId: null, status: 'todo', due: null, time: null, est: null,
      priority: 1, dependsOn: [], followOf: null, slot: null, kind: 'task', result: null, planDate: null, repeat: null, repeatN: null, repeatDays: null, by: false, when: null, until: null, where: null, people: [],
      createdAt: t, updatedAt: t, doneAt: null, deleted: false
    }, o);
  }
  /** 一句话 → 事项（含自动归类）。返回 {item, guess} */
  function capture(state, text, now, skip) {
    skip = skip || {};
    const p = parseCapture(text, now, skip, { phrases: state.phrases, habits: state.habits });
    const model = buildModel(state);
    const hinted = findProjectByHint(state, p.projectHint);
    const g = classify(model, p.title);
    const rule = matchRule(state, p.title);
    const ruleProj = rule && rule.project ? state.projects.find((x) => x.id === rule.project && !x.deleted && !x.archived) : null;
    let est = p.est, estFrom = null;
    if (est == null && !skip.est) { if (rule && rule.est) { est = rule.est; estFrom = 'rule'; } else { est = suggestEst(state, p.title); if (est) estFrom = 'learned'; } }
    const item = makeItem({
      title: p.title, due: p.due, time: p.time, est: est, slot: p.slot || (rule && rule.slot) || null, repeat: p.repeat, repeatN: p.repeatN || null, repeatDays: p.repeatDays, by: !!(p.by && p.due && !p.time), when: p.due ? null : p.when, until: p.until, where: p.where, raw: String(text).trim().slice(0, 200),
      priority: p.priority > 1 ? p.priority : ((rule && rule.priority) || 1),
      projectId: hinted ? hinted.id : ruleProj ? ruleProj.id : (g.confident ? g.best : null),
      kind: p.follow ? 'follow' : 'task'
    });
    // 还拿不准的地方 → 选择题。同一个问题你选过两次同样的答案后就不再问
    const Hb = state.habits || {};
    const asks = p.asks.filter((a) => !(Hb[a.key] && Hb[a.key].n >= 2));
    if (item.time && !item.est && !item.until) asks.push({ field: 'est', q: '大概多久', cur: null, opts: [30, 60, 90, 120].map((m) => ({ v: String(m), label: fmtDurX(m) })) });
    if (!item.projectId && g.ranked.length) asks.push({ field: 'project', q: '归到', cur: '', opts: g.ranked.slice(0, 2).map((x) => { const pj = state.projects.find((y) => y.id === x.id); return { v: x.id, label: pj ? pj.name : '' }; }).filter((o) => o.label).concat([{ v: '', label: '先放收件箱' }]) });
    const extra = asks.filter((a) => a.field);
    return { item: item, parsed: p, guess: g, auto: !hinted && (!!ruleProj || g.confident), estFrom: estFrom, rule: rule, asks: asks, asksAll: p.asks.concat(extra) };
  }
  /** 你说“不对”时给出的通用选择题：日期、钟点、时长各一行。都不对再手填 */
  function alternatives(item, now, have) {
    now = now || new Date(); have = have || {};
    const today = ymd(now), rows = [], uniq = (xs) => xs.filter((o, i) => xs.findIndex((y) => y.v === o.v) === i);
    if (!have.repeat && (item.repeat || /每|隔|都|天天|周末|工作日|daily|weekly|monthly/i.test(item.raw || ''))) {
      const ch = repeatChoices(item, today).filter((o) => o.v !== 'nday:3' || /隔|几天|\d\s*天|[三四五六七八九十]天/.test(item.raw || ''));
      rows.push({ field: 'repeat', q: '重复', cur: repeatCode(item), opts: ch.slice(0, 8) });
    }
    if (!have.due && !item.until) rows.push({ field: 'due', q: '哪天', cur: item.due || '', opts: uniq([{ v: today, label: '今天' }, { v: addDays(today, 1), label: '明天' }].concat(item.due ? [{ v: item.due, label: fmtDate(item.due, today) }] : []).concat([{ v: '', label: '不定日子' }])) });
    if (item.time && !have.time) { const m = toMin(item.time); rows.push({ field: 'time', q: '几点', cur: item.time, opts: [{ v: item.time, label: item.time }, { v: toHM(m + 720), label: toHM(m + 720) }, { v: '', label: '不定钟点' }] }); }
    if (!have.est && !item.until) rows.push({ field: 'est', q: '大概多久', cur: item.est ? String(item.est) : null, opts: uniq([30, 60, 90, 120].concat(item.est ? [item.est] : []).sort((a, b) => a - b).map((m) => ({ v: String(m), label: fmtDurX(m) }))) });
    return rows;
  }
  /** 你手动改了日期、钟点或时长：反推是哪种理解才对，把那个理解记成新的习惯（习惯会变，以最近一次为准） */
  function learnFromCorrection(state, it) {
    if (!it || !it.raw) return [];
    const created = new Date(it.createdAt), sk = {}; (it.rawSkip || []).forEach((k) => { sk[k] = true; });
    const parse = (hab) => parseCapture(it.raw, created, sk, { phrases: state.phrases, habits: hab });
    const dt = (p) => (p.due || null) === (it.due || null) && (p.time || null) === (it.time || null), es = (p) => (p.est || null) === (it.est || null);
    const base = parse(state.habits || {}), out = [];
    base.asks.forEach((a) => {
      const isDur = /^dur:/.test(a.key);
      if (isDur ? es(base) : dt(base)) return;
      a.opts.forEach((o) => {
        if (String(o.v) === String(a.cur) || out.indexOf(a.key) >= 0) return;
        const h = Object.assign({}, state.habits || {}); h[a.key] = { v: o.v, n: 1 };
        const p2 = parse(h);
        if (isDur ? es(p2) : dt(p2)) { state.habits = state.habits || {}; state.habits[a.key] = { v: o.v, n: 1, updatedAt: Date.now() }; out.push(a.key); }
      });
    });
    return out;
  }
  function setDone(state, it, done, now) {
    now = now || new Date();
    it.status = done ? 'done' : 'todo'; it.doneAt = done ? now.getTime() : null; it.updatedAt = Date.now();
    if (done && it.startedAt) { const m = Math.round((now.getTime() - it.startedAt) / 60000); if (m >= 3 && m <= 600) it.actual = m; }
    // 重复事项：完成后自动生成下一次
    if (done && it.repeat && !(it.nextId && byId(state, it.nextId))) {
      const nx = makeItem({ title: it.title, note: it.note, projectId: it.projectId, parentId: it.parentId, time: it.time, est: it.est, priority: it.priority, slot: it.slot, repeat: it.repeat, repeatN: it.repeatN || null, repeatDays: it.repeatDays, where: it.where, due: nextDue(it.due, it.repeat, ymd(now), it.repeatDays, it.repeatN) });
      state.items.push(nx); it.nextId = nx.id;
    }
    // 小事都做完时，大事自动完成
    if (done && it.parentId) {
      const par = byId(state, it.parentId);
      if (par && par.status !== 'done' && childrenOf(state, par.id).every((c) => c.status === 'done')) setDone(state, par, true, now);
    }
  }
  function followUp(state, it, days, title, now) {
    const f = makeItem({
      title: title || ('跟进：' + it.title.replace(/^(跟进|复盘并重做)：/, '')), projectId: it.projectId, parentId: it.parentId,
      due: addDays(ymd(now || new Date()), days), followOf: it.id, kind: 'follow', est: 15
    });
    state.items.push(f); return f;
  }
  function chainOf(state, it) {
    let head = it; const seen = new Set();
    while (head.followOf && byId(state, head.followOf) && !seen.has(head.id)) { seen.add(head.id); head = byId(state, head.followOf); }
    const out = [head];
    for (let i = 0; i < out.length && i < 50; i++) state.items.forEach((x) => { if (!x.deleted && x.followOf === out[i].id && out.indexOf(x) < 0) out.push(x); });
    return out.length > 1 ? out : [];
  }

  /* ---------- 每日排程 ---------- */
  function planDay(state, date, now) {
    now = now || new Date();
    const today = ymd(now), isToday = date === today;
    const T = state.routine.targets, S = state.settings;
    let sleepMin = toMin(T.sleep); if (sleepMin < 12 * 60) sleepMin += 1440;
    const dayEnd = Math.min(1440, sleepMin - (S.windDown || 45));
    const dayStart = toMin(S.workStart || '08:30');
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const cursor = isToday ? Math.max(dayStart, Math.ceil(nowMin / 5) * 5) : dayStart;
    const blocks = [];
    const log = (state.routine.log[date] || {});
    const meals = [['breakfast', 30], ['lunch', 40], ['dinner', 40]];
    blocks.push({ s: toMin(T.wake), e: toMin(T.wake), type: 'routine', key: 'wake', label: '起床', actual: log.wake || null });
    const busy = [];
    meals.forEach((m) => { const s = toMin(T[m[0]]); busy.push([s, s + m[1]]); blocks.push({ s: s, e: s + m[1], type: 'routine', key: m[0], label: ROUTINE_NAME[m[0]], actual: log[m[0]] || null }); });
    blocks.push({ s: Math.min(sleepMin, 1439), e: Math.min(sleepMin, 1439), type: 'routine', key: 'sleep', label: '睡觉', actual: log.sleep || null, target: T.sleep });
    customRoutines(state).filter((c) => activeOn(c, date)).forEach((c) => {
      const s = toMin(c.time), d = Math.max(0, Math.min(1440 - s, c.dur || 0)), k = 'c:' + c.id;
      if (d) busy.push([s, s + d]);
      blocks.push({ s: s, e: s + d, type: 'routine', key: k, label: c.name, actual: log[k] || null, custom: true });
    });

    const openAll = state.items.filter((i) => !i.deleted && i.status !== 'done' && !isContainer(state, i));
    const spans = openAll.filter((i) => i.until && i.due <= date && i.until >= date);   // 跨多天的事（出差、会议）：当天只作提示，不占排程
    const open = openAll.filter((i) => !i.until);
    const future = date > today;
    // 往后看的日子：重复的事按规律投影出来（点开的是同一件事）
    const projected = future ? open.filter((i) => i.repeat && i.due && i.due < date && nextDue(i.due, i.repeat, addDays(date, -1), i.repeatDays, i.repeatN) === date) : [];
    const projIds = new Set(projected.map((i) => i.id));
    const fixed = open.filter((i) => i.time && i.due === date).concat(projected.filter((i) => i.time));
    fixed.forEach((i) => { const s = toMin(i.time), e = Math.min(1440, s + (i.est || 30)); busy.push([s, e]); blocks.push({ s: s, e: e, type: 'fixed', itemId: i.id, label: i.title, proj: projIds.has(i.id) || undefined }); });
    // 过去和今天：已完成的事按完成时间画出来（有固定钟点的画在原来的钟点）
    // 有开始时间（点过“开始”）或固定钟点的按实际画；其余的从完成时刻往前排，几件一起勾掉的会依次往前错开，不叠在一起
    let doneN = 0; const loose = [];
    const minOf = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
    if (!future) state.items.forEach((i) => {
      if (i.deleted || i.status !== 'done' || !i.doneAt || isContainer(state, i)) return;
      if (ymd(new Date(i.doneAt)) !== date) return;
      doneN++;
      const e0 = minOf(i.doneAt);
      if (i.time && i.due === date) { const s = toMin(i.time); blocks.push({ s: s, e: Math.min(1440, s + (i.est || 30)), type: 'done', itemId: i.id, label: i.title }); }
      else if (i.startedAt && ymd(new Date(i.startedAt)) === date && i.startedAt < i.doneAt) blocks.push({ s: minOf(i.startedAt), e: Math.max(e0, minOf(i.startedAt) + 5), type: 'done', itemId: i.id, label: i.title });
      else loose.push({ i: i, e: e0, d: Math.max(10, Math.min(240, i.actual || i.est || 30)) });
    });
    loose.sort((x, y) => y.e - x.e || (y.i.doneAt - x.i.doneAt));
    let floor = 1440;
    loose.forEach((x) => { const e = Math.min(x.e, floor), s = Math.max(0, e - x.d); floor = s; blocks.push({ s: s, e: Math.max(s + 5, e), type: 'done', itemId: x.i.id, label: x.i.title }); });

    // 空闲时段
    busy.sort((a, b) => a[0] - b[0]);
    let free = []; let c = cursor;
    busy.forEach((b) => { if (b[1] <= c) return; if (b[0] > c) free.push([c, Math.min(b[0], dayEnd)]); c = Math.max(c, b[1]); });
    if (c < dayEnd) free.push([c, dayEnd]);
    free = free.filter((f) => f[1] - f[0] >= 10);
    const capacity = free.reduce((a, f) => a + f[1] - f[0], 0);

    const cand = open.filter((i) => !i.time && i.status !== 'waiting' && !blockers(state, i).length);   // 有固定钟点的事只出现在它自己那天
    const score = (i) => (i.priority || 1) * 10 + (i.due ? Math.min(15, Math.max(0, diffDays(date, i.due)) * 3) + (i.due <= date ? 8 : 0) : 0) + (i.status === 'doing' ? 5 : 0) + (i.planDate === date ? 6 : 0);
    // 截止型的大事提前开工：每 2 小时工作量提前一天
    const lead = (i) => (i.by && (i.est || 0) >= 90) ? Math.ceil(i.est / 120) : 0;
    const age = (i) => Math.min(6, Math.floor((parseYmd(date).getTime() - (i.createdAt || 0)) / 864e5 / 2));
    // 今天：到期的、逾期的、正在做的、提前开工的大事；以后的某天：只看当天到期、定在那天做、或该提前开工的，再加按规律重复到那天的
    const must = (future
      ? cand.filter((i) => i.due === date || i.planDate === date || projIds.has(i.id) || (lead(i) && i.due > date && diffDays(i.due, date) <= lead(i)))
      : cand.filter((i) => (i.due && (i.due <= date || (lead(i) && diffDays(i.due, date) <= lead(i)))) || i.planDate === date || i.status === 'doing')).sort((a, b) => score(b) - score(a));
    const mustIds = new Set(must.map((i) => i.id));
    // 有空时顺手做的：三天内到期的，以及没定日子、但不是“以后再说”的（越重要、放得越久越靠前）
    const soft = (i) => score(i) + (i.due ? 4 : 0) + (i.when === 'soon' ? 6 : 0) + (i.due ? 0 : Math.max(0, age(i)));
    const maybe = cand.filter((i) => !mustIds.has(i.id) && ((i.due && diffDays(i.due, date) <= (i.by ? 6 : 3)) || (!i.due && i.when !== 'someday')))
      .sort((a, b) => soft(b) - soft(a) || (a.due || '9').localeCompare(b.due || '9') || (a.createdAt || 0) - (b.createdAt || 0)).slice(0, 3);

    const overflow = []; let planned = 0;
    const place = (it, suggested) => {
      let need = it.est || 30; const total = need; const parts = [];
      const minStart = it.slot === 'evening' ? 17 * 60 : (it.slot === 'afternoon' || it.slot === 'noon') ? 12 * 60 : 0;
      const snapshot = free.map((f) => f.slice());
      for (let k = 0; k < free.length && need > 0; k++) {
        const f = free[k];
        const st = Math.max(f[0], minStart); const len = f[1] - st;
        if (len < Math.min(25, need)) continue;
        if (suggested && len < need) continue;
        const chunk = Math.min(need, len);
        parts.push([st, st + chunk]); need -= chunk;
        if (st > f[0] + 10) { free.splice(k, 1, [f[0], st], [st + chunk + 5, f[1]]); k++; } else f[0] = st + chunk + 5;
      }
      if (suggested && need > 0) { free = snapshot; return; }
      parts.forEach((p, idx) => blocks.push({ s: p[0], e: p[1], type: 'task', itemId: it.id, label: it.title, suggested: !!suggested, part: parts.length > 1 ? idx + 1 : 0, proj: projIds.has(it.id) || undefined }));
      if (!suggested) planned += total;
      if (need > 0) overflow.push({ itemId: it.id, left: need, none: parts.length === 0 });
    };
    if (date >= today) {
      must.forEach((i) => place(i, false));
      const fixedMin = fixed.reduce((a, i) => a + (i.est || 30), 0);
      let budget = Math.max(0, capacity * 0.7 - planned);
      if (isToday) maybe.forEach((i) => { const e = i.est || 30; if (e <= budget) { place(i, true); budget -= e; } });   // “有空顺手做”的建议只给今天
      planned += fixedMin;
    }
    blocks.sort((a, b) => a.s - b.s || (a.type === 'routine' ? -1 : 1));
    return { date: date, blocks: blocks, overflow: overflow, capacity: capacity, planned: planned, count: must.length + fixed.length, done: doneN, dayEnd: dayEnd, spans: spans, past: date < today, future: future };
  }

  /* ---------- 日历上的小圆点：每天有几件事（未完成的按日期，已完成的按完成那天，重复的按规律往后推） ---------- */
  function calendarMarks(state, from, to, now) {
    const today = ymd(now || new Date()), out = {};
    const add = (d, k) => { if (d < from || d > to) return; const o = out[d] || (out[d] = { n: 0, done: 0 }); o[k]++; };
    state.items.forEach((i) => {
      if (i.deleted || isContainer(state, i)) return;
      if (i.status === 'done') { if (i.doneAt) add(ymd(new Date(i.doneAt)), 'done'); return; }
      if (!i.due) return;
      if (i.until) { let d = i.due < from ? from : i.due, g = 0; while (d <= i.until && d <= to && g++ < 400) { add(d, 'n'); d = addDays(d, 1); } return; }
      add(i.due, 'n');
      if (i.repeat) { let d = i.due, g = 0; while (g++ < 400) { d = nextDue(d, i.repeat, d < today ? today : d, i.repeatDays, i.repeatN); if (d > to) break; add(d, 'n'); } }
    });
    return out;
  }

  /* ---------- 节假日：各国法定假日（数据按需下载，见 tools/holidays_gen.py） ---------- */
  // 代码:日历上的简称:中文名,别名…
  const COUNTRY_SRC = 'CN:中:中国,中国大陆,大陆,国内|SA:沙:沙特阿拉伯,沙特|US:美:美国|DE:德:德国|GB:英:英国|JP:日:日本|KR:韩:韩国,南韩|FR:法:法国|IT:意:意大利|ES:西:西班牙|NL:荷:荷兰|CH:瑞士:瑞士|SE:瑞典:瑞典|NO:挪:挪威|DK:丹:丹麦|FI:芬:芬兰|BE:比:比利时|AT:奥:奥地利|PT:葡:葡萄牙|IE:爱:爱尔兰|PL:波:波兰|CZ:捷:捷克|HU:匈:匈牙利|GR:希:希腊|RU:俄:俄罗斯|UA:乌:乌克兰|TR:土:土耳其|IL:以:以色列|AE:阿联酋:阿联酋,阿拉伯联合酋长国,迪拜|QA:卡:卡塔尔|KW:科:科威特|BH:巴林:巴林|OM:阿曼:阿曼|JO:约:约旦|EG:埃:埃及|MA:摩:摩洛哥|IN:印:印度|PK:巴基:巴基斯坦|BD:孟:孟加拉,孟加拉国|SG:新:新加坡|MY:马:马来西亚|TH:泰:泰国|VN:越:越南|ID:印尼:印度尼西亚,印尼|PH:菲:菲律宾|HK:港:香港|MO:澳门:澳门|TW:台:台湾|AU:澳:澳大利亚,澳洲|NZ:新西:新西兰|CA:加:加拿大|MX:墨:墨西哥|BR:巴西:巴西|AR:阿根:阿根廷|CL:智:智利|CO:哥伦:哥伦比亚|PE:秘:秘鲁|ZA:南非:南非|NG:尼日:尼日利亚|KE:肯:肯尼亚|IR:伊朗:伊朗|IQ:伊拉克:伊拉克|KZ:哈:哈萨克斯坦|UZ:乌兹:乌兹别克斯坦|MN:蒙:蒙古|LU:卢:卢森堡|IS:冰:冰岛|EE:爱沙:爱沙尼亚|LV:拉:拉脱维亚|LT:立:立陶宛|SK:斯洛伐:斯洛伐克|SI:斯洛文:斯洛文尼亚|HR:克:克罗地亚|RS:塞:塞尔维亚|RO:罗:罗马尼亚|BG:保:保加利亚|CY:塞浦:塞浦路斯|MT:马耳他:马耳他|LK:斯里:斯里兰卡|NP:尼泊:尼泊尔';
  const COUNTRIES = {}, CNAME = [];
  COUNTRY_SRC.split('|').forEach((x) => { const p = x.split(':'), ns = p[2].split(','); COUNTRIES[p[0]] = { name: ns[0], short: p[1] }; ns.forEach((n) => CNAME.push([n, p[0]])); });
  CNAME.sort((a, b) => b[0].length - a[0].length);
  const countryName = (c, en) => (COUNTRIES[c] && COUNTRIES[c].name) || en || c;
  const countryShort = (c) => (COUNTRIES[c] && COUNTRIES[c].short) || c;
  function findCountry(text, enList) {
    for (let i = 0; i < CNAME.length; i++) if (text.indexOf(CNAME[i][0]) >= 0) return { code: CNAME[i][1], hit: CNAME[i][0] };
    if (enList) { const t = text.toLowerCase(), l = enList.slice().sort((a, b) => b[1].length - a[1].length); for (let i = 0; i < l.length; i++) if (l[i][1].length > 3 && t.indexOf(l[i][1].toLowerCase()) >= 0) return { code: l[i][0], hit: l[i][1] }; }
    return null;
  }
  const HOL_WORDS = '法定节假日|法定假日|节假日|公共假期|公众假期|法定节日|放假安排|假期安排|休假安排|放假时间|假日|假期|放假|public holidays?|bank holidays?|holidays?';
  /** “查一下沙特阿拉伯的法定节假日”“德国合作者的假期”“我的假期”这类：是查询，不是要记下的事 */
  function holidayQuery(text, enList) {
    const t = String(text || '').trim(); if (!t || t.length > 40) return null;
    const hk = t.match(new RegExp(HOL_WORDS, 'i')); if (!hk) return null;
    const ct = findCountry(t, enList), mine = /我的|我们的|自己的/.test(t), collab = /合作者|合作方|合作伙伴|collaborator/i.test(t);
    let rest = t.replace(hk[0], ' '); if (ct) rest = rest.replace(ct.hit, ' ');
    rest = rest.replace(/请|帮我|帮忙|我想|我要|我需要|需要|想|查一?下|查查|查询|查|看一?下|看看|看|显示|列出|告诉我|一下|有哪些|是哪几天|是什么时候|什么时候|几号|哪几天|哪些|所有|全部|的|呢|吗|吧|啊|了|今年|明年|后年|和|及|与|还有|我的|我们的|自己的|合作者|合作方|合作伙伴|那边|那里|国家|地区|官方|安排|元旦|春节|清明|劳动节|五一|端午|中秋|国庆|十一|圣诞|开斋节|宰牲节|[?？。！!，,、\s]|\d{4}年?/g, '');
    if (rest.length > 2) return null;
    if (!ct && !mine && !collab && !/查|看|显示|列出|有哪些|哪几天|什么时候/.test(t)) return null;
    return { code: ct ? ct.code : null, mine: mine, collab: collab };
  }
  const HN = [[/Labou?r Thanksgiving/i, '勤劳感谢日'], [/Eid al-Fitr|Ramadan Feast|Hari Raya Puasa|Ramazan Bayram/i, '开斋节'], [/Eid al-Adha|Sacrifice|Kurban|Hari Raya Haji/i, '宰牲节'], [/Arafa/i, '阿拉法特日'],
    [/Founding Day/i, '建国日'], [/Islamic New Year|Hijri New Year|Muharram/i, '伊斯兰新年'], [/Prophet|Mawlid|Mouloud|Maulid|Milad/i, '先知诞辰'], [/Ashura/i, '阿舒拉节'], [/Isra/i, '登霄节'],
    [/German Unity/i, '德国统一日'], [/Juneteenth/i, '六月节'], [/National Day|Bastille|National Holiday/i, '国庆日'], [/Independence/i, '独立日'], [/New Year's Eve/i, '新年前夜'], [/Chinese New Year|Lunar New Year|Spring Festival|Seollal/i, '春节'], [/New Year/i, '元旦'],
    [/Christmas Eve/i, '平安夜'], [/Second Day of Christmas|Boxing Day|St\.? Stephen/i, '节礼日'], [/Christmas/i, '圣诞节'], [/Good Friday/i, '耶稣受难日'], [/Holy Saturday/i, '圣周六'], [/Maundy Thursday|Holy Thursday/i, '濯足节'],
    [/Easter Monday/i, '复活节星期一'], [/Easter/i, '复活节'], [/Whit Monday|Pentecost Monday/i, '圣灵降临节星期一'], [/Whit|Pentecost/i, '圣灵降临节'], [/Ascension/i, '耶稣升天节'], [/Corpus Christi/i, '基督圣体节'],
    [/Assumption/i, '圣母升天节'], [/All Saints/i, '诸圣节'], [/All Souls/i, '万灵节'], [/Immaculate Conception/i, '圣母无原罪瞻礼'], [/Epiphany|Three Kings/i, '主显节'], [/Reformation/i, '宗教改革日'],
    [/Labou?r Day|May Day|Workers/i, '劳动节'], [/Martin Luther King/i, '马丁·路德·金纪念日'], [/Washington|Presidents/i, '总统日'], [/Memorial Day/i, '阵亡将士纪念日'], [/Juneteenth/i, '六月节'], [/Columbus/i, '哥伦布日'],
    [/Veterans/i, '退伍军人节'], [/Thanksgiving/i, '感恩节'], [/Bank Holiday/i, '银行假日'], [/Victoria Day/i, '维多利亚日'], [/Canada Day/i, '加拿大日'], [/Australia Day/i, '澳大利亚日'], [/Anzac/i, '澳新军团日'],
    [/King's Birthday|Queen's Birthday/i, '国王诞辰'], [/Remembrance/i, '阵亡将士纪念日'], [/Armistice/i, '停战纪念日'], [/Liberation/i, '解放日'], [/Republic Day/i, '共和国日'], [/Constitution/i, '宪法纪念日'],
    [/Children/i, '儿童节'], [/Coming of Age/i, '成人节'], [/Foundation Day/i, '建国纪念日'], [/Emperor/i, '天皇诞辰'], [/Vernal Equinox/i, '春分'], [/Autumnal Equinox/i, '秋分'], [/Showa/i, '昭和日'],
    [/Greenery/i, '绿之日'], [/Marine Day/i, '海之日'], [/Mountain Day/i, '山之日'], [/Respect for the Aged/i, '敬老节'], [/Sports Day|Health and Sports/i, '体育日'], [/Culture Day/i, '文化日'],
    [/Mid-Autumn|Chuseok/i, '中秋节'], [/Dragon Boat|Tuen Ng/i, '端午节'], [/Ching Ming|Qingming|Tomb/i, '清明节'], [/Buddha|Vesak/i, '佛诞'], [/Diwali|Deepavali/i, '排灯节'], [/Hanukkah/i, '光明节'],
    [/Yom Kippur/i, '赎罪日'], [/Rosh Hashanah/i, '犹太新年'], [/Passover|Pesach/i, '逾越节'], [/Sukkot/i, '住棚节'], [/Carnival/i, '狂欢节'], [/Women/i, '妇女节'], [/Youth/i, '青年节'], [/Teachers/i, '教师节'],
    [/Hangul/i, '韩文日'], [/National Foundation/i, '开天节'], [/Saint Patrick|St\.? Patrick/i, '圣帕特里克节'], [/Midsummer/i, '仲夏节'], [/King's Day/i, '国王节']];
  function holidayName(raw) {
    const s = String(raw || '').split(/;\s*/)[0];
    if (/^休息日|调休|day off|substitut/i.test(s)) return '调休';
    const base = s.replace(/（补假）|（补休）|\s*\((observed|estimated)\)/gi, '').trim();
    const hit = HN.find((x) => x[0].test(base));
    return hit ? hit[1] : base.replace(/\s+Holiday$/i, '');
  }
  /** 把逐日的假日连成一段段的假期（中间只隔周末的算一段），并算出连周末一共休几天 */
  function holidayPeriods(data, from, to) {
    if (!data || !data.h) return [];
    const wk = data.w || [5, 6], work = new Set(data.x || []), map = {};
    data.h.forEach((r) => { map[r[0]] = r; });
    const off = (d) => wk.indexOf(wdIdx(d)) >= 0 && !work.has(d);
    const ps = []; let cur = null;
    Object.keys(map).sort().forEach((d) => {
      if (cur) { let g = addDays(cur.e, 1), ok = diffDays(d, cur.e) <= 4; while (ok && g < d) { if (!off(g)) ok = false; g = addDays(g, 1); } if (ok) { cur.e = d; cur.days.push(d); return; } ps.push(cur); }
      cur = { s: d, e: d, days: [d] };
    });
    if (cur) ps.push(cur);
    return ps.map((p) => {
      let rs = p.s, re = p.e, g = 0;
      while (off(addDays(rs, -1)) && g++ < 2) rs = addDays(rs, -1); g = 0;
      while (off(addDays(re, 1)) && g++ < 2) re = addDays(re, 1);
      const names = []; p.days.forEach((d) => { const n = holidayName(map[d][1]); if (names.indexOf(n) < 0) names.push(n); });
      const nm = names.filter((n) => n !== '调休'); 
      return { s: p.s, e: p.e, rs: rs, re: re, n: diffDays(re, rs) + 1, k: diffDays(p.e, p.s) + 1, name: (nm.length ? nm : names).join('、'), lunar: p.days.some((d) => map[d][2] === 'i'), tentative: (data.t || []).indexOf(+p.s.slice(0, 4)) >= 0 };
    }).filter((p) => p.re >= from && p.rs <= to);
  }
  /** 日历用：from–to 每天有哪些假日。subs 是要显示的日历，cache 里是各国数据 */
  function holidayMarks(subs, cache, from, to) {
    const out = {};
    (subs || []).forEach((sb) => {
      if (!sb || sb.deleted || sb.show === false) return; const data = cache && cache[sb.c] && cache[sb.c].data; if (!data) return;
      holidayPeriods(data, addDays(from, -10), addDays(to, 10)).forEach((p) => {
        for (let d = p.s, g = 0; d <= p.e && g < 40; d = addDays(d, 1), g++) {
          if (d < from || d > to) continue;
          (out[d] = out[d] || []).push({ c: sb.c, who: sb.who || '', mine: !!sb.mine, name: p.name, lunar: p.lunar });
        }
      });
      if (sb.mine) (data.x || []).forEach((w) => { if (w >= from && w <= to) (out[w] = out[w] || []).push({ c: sb.c, mine: true, work: true, name: '调休上班' }); });
    });
    return out;
  }

  /* ---------- 每天开工前的自动整理 ----------
     “哪天做”的事没做完，自动顺延到今天并计一次改期；有截止日或固定钟点的事不动，过期了才算逾期；跨多天的事结束后自动完成 */
  function rollover(state, now) {
    now = now || new Date(); const today = ymd(now); let n = 0;
    state.items.forEach((i) => {
      if (i.deleted || i.status === 'done') return;
      if (i.until) { if (i.until < today) { setDone(state, i, true, now); n++; } return; }
      if (i.repeat && i.time && i.due && i.due < today) { i.due = nextDue(i.due, i.repeat, addDays(today, -1), i.repeatDays, i.repeatN); i.missed = (i.missed || 0) + 1; i.updatedAt = Date.now(); n++; return; }   // 错过的定点重复事项：直接排到下一次
      if (i.due && i.due < today && !i.by && !i.time && !isContainer(state, i)) { i.due = today; i.deferred = (i.deferred || 0) + 1; i.updatedAt = Date.now(); n++; }
    });
    return n;
  }

  /* ---------- 作息 ---------- */
  function routineDateFor(key, now) {
    const d = ymd(now);
    return (key === 'sleep' && now.getHours() < 6) ? addDays(d, -1) : d;
  }
  function routineJudge(key, target, actual, tol) {
    let dev = toMin(actual) - toMin(target);
    if (dev < -720) dev += 1440; if (dev > 720) dev -= 1440;
    return { dev: dev, ok: dev <= tol };
  }
  function routineStats(state, endDate, days, today) {
    const T = state.routine.targets, tol = state.settings.tol || 30, out = {};
    const all = ROUTINE_KEYS.map((k) => ({ key: k, time: T[k] })).concat(customRoutines(state).map((c) => ({ key: 'c:' + c.id, time: c.time, c: c })));
    all.forEach((r) => {
      const k = r.key;
      const rec = { ok: 0, late: 0, miss: 0, pending: 0, off: 0, devSum: 0, n: 0, days: [] };
      for (let i = days - 1; i >= 0; i--) {
        const d = addDays(endDate, -i); const a = (state.routine.log[d] || {})[k];
        if (a) { const j = routineJudge(k, r.time, a, tol); rec[j.ok ? 'ok' : 'late']++; rec.devSum += j.dev; rec.n++; rec.days.push({ date: d, actual: a, ok: j.ok, dev: j.dev }); }
        else if (r.c && !activeOn(r.c, d)) { rec.off++; rec.days.push({ date: d, off: true }); }   // 这天没有这项作息（比如周末不上班）
        else if (d >= today) { rec.pending++; rec.days.push({ date: d, pending: true }); }
        else { rec.miss++; rec.days.push({ date: d, miss: true }); }
      }
      rec.avgDev = rec.n ? Math.round(rec.devSum / rec.n) : null;
      out[k] = rec;
    });
    return out;
  }

  /* ---------- 管家提示：基于规则，不依赖 AI ---------- */
  function insights(state, now) {
    now = now || new Date();
    const today = ymd(now), out = [];
    const open = state.items.filter((i) => !i.deleted && i.status !== 'done' && !isContainer(state, i));
    const plan = planDay(state, today, now);
    const over = open.filter((i) => i.due && i.due < today && !i.until);
    if (plan.overflow.length) {
      const left = plan.overflow.reduce((a, o) => a + o.left, 0);
      out.push({ level: 'crit', text: '今天排不下：还差 ' + fmtDur(left) + '。建议把 ' + plan.overflow.length + ' 件事改到明天，保住今晚 ' + state.routine.targets.sleep + ' 睡觉。', action: 'defer-overflow', label: '改到明天' });
    }
    if (over.length) out.push({ level: 'warn', text: over.length + ' 件事已逾期，最久的是「' + over.sort((a, b) => a.due.localeCompare(b.due))[0].title + '」。', action: 'filter-overdue', label: '查看' });
    const drift = open.filter((i) => (i.deferred || 0) >= 3).sort((a, b) => b.deferred - a.deferred)[0];
    if (drift) out.push({ level: 'warn', text: '「' + drift.title + '」已经改期 ' + drift.deferred + ' 次。拆成更小的一步，或者决定不做。', action: 'open:' + drift.id, label: '打开' });
    const stale = open.filter((i) => !i.due && i.when !== 'someday' && i.status !== 'waiting' && now.getTime() - (i.createdAt || 0) > 10 * 864e5);
    if (stale.length) out.push({ level: 'info', text: stale.length + ' 件没定日子的事已经放了 10 天以上，例如「' + stale.sort((a, b) => a.createdAt - b.createdAt)[0].title + '」。定个日子，或者改成“以后再说”。', action: 'filter-open', label: '去处理' });
    const inbox = open.filter((i) => !i.projectId);
    if (inbox.length >= 3) out.push({ level: 'info', text: '收件箱里有 ' + inbox.length + ' 件事还没归到项目。', action: 'filter-inbox', label: '去归类' });
    const waiting = open.filter((i) => i.status === 'waiting' && (now.getTime() - i.updatedAt) > 5 * 864e5);
    if (waiting.length) out.push({ level: 'warn', text: '「' + waiting[0].title + '」已等待 ' + Math.floor((now.getTime() - waiting[0].updatedAt) / 864e5) + ' 天，该催一下了。', action: 'open:' + waiting[0].id, label: '打开' });
    state.projects.filter((p) => !p.deleted && !p.archived).forEach((p) => {
      const its = state.items.filter((i) => !i.deleted && i.projectId === p.id);
      const act = its.filter((i) => i.status !== 'done' && !isContainer(state, i));
      if (its.length && !act.length) out.push({ level: 'info', text: '项目「' + p.name + '」没有下一步了。完成了就归档，没完成就记下一步。', action: 'project:' + p.id, label: '打开项目' });
      else if (act.length && act.every((i) => i.status === 'waiting' || blockers(state, i).length)) out.push({ level: 'warn', text: '项目「' + p.name + '」卡住了：剩下的事都在等待或被前置事项挡住。', action: 'project:' + p.id, label: '打开项目' });
      if (p.deadline && diffDays(p.deadline, today) <= 14 && diffDays(p.deadline, today) >= 0 && act.length) {
        const need = act.reduce((a, i) => a + (i.est || 30), 0);
        out.push({ level: 'warn', text: '「' + p.name + '」还有 ' + diffDays(p.deadline, today) + ' 天截止，剩 ' + act.length + ' 件事，约 ' + fmtDur(need) + '。', action: 'project:' + p.id, label: '打开项目' });
      }
    });
    const st = routineStats(state, addDays(today, -1), 7, today);
    if (st.sleep.n >= 3 && st.sleep.late / st.sleep.n >= 0.5) out.push({ level: 'warn', text: '过去 7 天有 ' + st.sleep.late + ' 天晚睡，平均晚 ' + Math.max(0, st.sleep.avgDev) + ' 分钟。今天 ' + toHM(plan.dayEnd) + ' 之后不再排工作。' });
    const mealMiss = ['breakfast', 'lunch', 'dinner'].reduce((a, k) => a + st[k].miss + st[k].late, 0);
    const mealN = ['breakfast', 'lunch', 'dinner'].reduce((a, k) => a + st[k].n, 0);
    if (mealN >= 6 && mealMiss >= 8) out.push({ level: 'info', text: '过去 7 天有 ' + mealMiss + ' 餐没按时吃或没打卡。吃饭时间已固定排进今天的时间轴。' });
    const order = { crit: 0, warn: 1, info: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }

  /* ---------- 每周回顾 ---------- */
  function weeklyReview(state, anyDate, now) {
    now = now || new Date();
    const today = ymd(now), mon = mondayOf(anyDate), sun = addDays(mon, 6);
    const t0 = parseYmd(mon).getTime(), t1 = parseYmd(addDays(sun, 1)).getTime();
    const live = state.items.filter((i) => !i.deleted);
    const done = live.filter((i) => i.status === 'done' && i.doneAt >= t0 && i.doneAt < t1 && !isContainer(state, i));
    const added = live.filter((i) => i.createdAt >= t0 && i.createdAt < t1);
    const ref = sun < today ? sun : today;
    const slipped = live.filter((i) => i.status !== 'done' && i.due && i.due >= mon && i.due <= ref && i.due < today && !isContainer(state, i));
    const next = live.filter((i) => i.status !== 'done' && i.due && i.due > sun && i.due <= addDays(sun, 7) && !isContainer(state, i)).sort((a, b) => a.due.localeCompare(b.due));
    const perProject = {};
    done.forEach((i) => { const k = i.projectId || '_'; (perProject[k] = perProject[k] || { done: [], min: 0 }); perProject[k].done.push(i); perProject[k].min += (i.est || 30); });
    const failed = live.filter((i) => i.result === 'fail' && i.doneAt >= t0 && i.doneAt < t1);
    return { mon: mon, sun: sun, done: done, added: added, slipped: slipped, next: next, perProject: perProject, failed: failed, routine: routineStats(state, sun, 7, today) };
  }
  function reviewText(state, rv) {
    const pn = (id) => { const p = state.projects.find((x) => x.id === id); return p ? p.name : '未归类'; };
    const L = ['每周回顾 ' + rv.mon + ' 至 ' + rv.sun, '', '完成 ' + rv.done.length + ' 件，新增 ' + rv.added.length + ' 件，拖延 ' + rv.slipped.length + ' 件'];
    Object.keys(rv.perProject).forEach((k) => { L.push('', '【' + pn(k === '_' ? null : k) + '】约 ' + fmtDur(rv.perProject[k].min)); rv.perProject[k].done.forEach((i) => L.push('  ✓ ' + i.title)); });
    if (rv.slipped.length) { L.push('', '【拖延】'); rv.slipped.forEach((i) => L.push('  · ' + i.title + '（原定 ' + i.due + '）')); }
    if (rv.failed.length) { L.push('', '【失败与复盘】'); rv.failed.forEach((i) => L.push('  · ' + i.title + (i.note ? '：' + i.note : ''))); }
    L.push('', '【作息】');
    routineList(state).forEach((x) => { const r = rv.routine[x.key]; if (r) L.push('  ' + x.name + '：准时 ' + r.ok + ' 天，偏晚 ' + r.late + ' 天，未打卡 ' + r.miss + ' 天'); });
    if (rv.next.length) { L.push('', '【下周到期】'); rv.next.forEach((i) => L.push('  · ' + i.due.slice(5) + ' ' + i.title)); }
    return L.join('\n');
  }

  /* ---------- 日历导出（.ics，浮动本地时间，换时区后仍按当地钟点提醒） ---------- */
  function makeICS(state, now) {
    now = now || new Date();
    const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const dt = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
    const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Youxu//Planner//ZH', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:有序'];
    const ev = (uidv, lines, alarm, desc) => { L.push('BEGIN:VEVENT', 'UID:' + uidv + '@youxu', 'DTSTAMP:' + stamp); lines.forEach((x) => L.push(x)); L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(desc), 'TRIGGER:' + alarm, 'END:VALARM', 'END:VEVENT'); };
    const today = ymd(now);
    state.items.filter((i) => !i.deleted && i.status !== 'done' && i.due && (i.until || i.due) >= today && !isContainer(state, i)).forEach((i) => {
      const loc = i.where ? ['LOCATION:' + esc(i.where)] : [];
      if (i.until) { ev(i.id, ['DTSTART;VALUE=DATE:' + i.due.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(i.until, 1).replace(/-/g, ''), 'SUMMARY:' + esc(i.title)].concat(loc), '-PT15H', i.title); return; }
      if (i.time) {
        const end = toMin(i.time) + (i.est || 30);
        ev(i.id, ['DTSTART:' + dt(i.due, i.time), 'DTEND:' + dt(end >= 1440 ? addDays(i.due, 1) : i.due, toHM(end)), 'SUMMARY:' + esc(i.title)].concat(loc), '-PT10M', i.title);
      } else {
        ev(i.id, ['DTSTART;VALUE=DATE:' + i.due.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(i.due, 1).replace(/-/g, ''), 'SUMMARY:' + esc((i.kind === 'follow' ? '跟进 · ' : '到期 · ') + i.title.replace(/^跟进：/, ''))], 'PT9H', i.title);
      }
    });
    const T = state.routine.targets;
    [['breakfast', 30, '该吃早饭了'], ['lunch', 40, '该吃午饭了'], ['dinner', 40, '该吃晚饭了']].forEach((m) => {
      ev('routine-' + m[0], ['DTSTART:' + dt(today, T[m[0]]), 'DTEND:' + dt(today, toHM(toMin(T[m[0]]) + m[1])), 'RRULE:FREQ=DAILY', 'SUMMARY:' + ROUTINE_NAME[m[0]]], 'PT0M', m[2]);
    });
    const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
    customRoutines(state).forEach((c) => {
      const some = c.days && c.days.length && c.days.length < 7;
      let start = today, g = 0; while (some && c.days.indexOf(wdIdx(start)) < 0 && g++ < 7) start = addDays(start, 1);
      const end = toMin(c.time) + Math.max(0, c.dur || 0);
      ev('routine-' + c.id, ['DTSTART:' + dt(start, c.time), 'DTEND:' + dt(end >= 1440 ? addDays(start, 1) : start, toHM(end)), 'RRULE:' + (some ? 'FREQ=WEEKLY;BYDAY=' + c.days.slice().sort().map((w) => BYDAY[w]).join(',') : 'FREQ=DAILY'), 'SUMMARY:' + esc(c.name)], 'PT0M', c.name);
    });
    const wind = toMin(T.sleep) - (state.settings.windDown || 45);
    const windDate = wind < 0 ? addDays(today, -1) : today;
    ev('routine-sleep', ['DTSTART:' + dt(windDate, toHM(wind)), 'DTEND:' + dt(toMin(T.sleep) > ((wind % 1440) + 1440) % 1440 ? windDate : addDays(windDate, 1), T.sleep), 'RRULE:FREQ=DAILY', 'SUMMARY:收尾，准备睡觉'], 'PT0M', '停下工作，准备睡觉');
    L.push('END:VCALENDAR');
    return L.join('\r\n');
  }

  /* ---------- 与 Claude 的往来：导出简报、导入建议 ---------- */
  function briefing(state, now) {
    now = now || new Date();
    const today = ymd(now);
    const live = state.items.filter((i) => !i.deleted);
    const ps = state.projects.filter((p) => !p.deleted && !p.archived);
    const L = [];
    L.push('你是我的计划管家顾问。下面是我的计划应用「有序」导出的当前状态（今天 ' + today + ' ' + weekdayName(today) + '）。');
    L.push('请你：1) 把收件箱里的事归到合适的项目；2) 把过大的事拆成 15–120 分钟能做完的小事，并标出先后依赖；3) 指出本周安排的风险（超载、逾期、卡住的项目、作息）；4) 给每个项目补充有助于自动归类的关键词；5) 根据下面的“归类纠正记录”“估时偏差”“反复改期的事”，总结出 rule 规则，让应用以后不依赖你也能自己判断；6) 根据“识别纠正记录”（我随手写的原话，以及应用认错后我改成了什么），总结出 phrase：我常用的口语说法对应的时间含义，让应用下次自己认对。');
    L.push('先用中文简要说明你的判断，然后在回复最后给出一个 ```json 代码块，我会粘贴回应用导入。格式：');
    L.push('{"ops":[{"op":"add","ref":"a1","title":"…","project":"项目名或id","parent":"已有事项id或前面的ref","due":"YYYY-MM-DD","time":"HH:MM","est":分钟数,"priority":1到3,"dependsOn":["id或ref"],"note":"…"},{"op":"update","id":"已有事项id","set":{"project":"…","due":"…","est":60,"priority":2,"status":"todo|doing|waiting|done","title":"…","dependsOn":["id"]}},{"op":"project","name":"新项目名","area":"事业|生活","keywords":["…"],"deadline":"YYYY-MM-DD"},{"op":"keywords","project":"项目名","add":["…"]},{"op":"rule","match":["标题里出现的词"],"project":"项目名","est":分钟数,"priority":1到3,"slot":"morning|afternoon|evening"}]}');
    L.push('phrase 的格式：{"op":"phrase","text":"原话里的那个说法","day":相对今天的天数,"time":"HH:MM","slot":"morning|afternoon|evening","est":分钟数,"when":"soon|someday","repeat":"day|weekday|week|2week|month|year|nday|nweek|nmonth","repeatN":间隔数,"repeatDays":[周几 0=周一…6=周日，或每月几号，-1=月底]}，只写有依据的字段。例如 {"op":"phrase","text":"组会后","day":0,"slot":"afternoon"}、{"op":"phrase","text":"逢单周","repeat":"2week"}。text 要是固定说法，不要含具体事情。');
    L.push('rule 的含义：以后标题里出现 match 中任一个词时，自动套用其中的项目、默认用时、优先级、时段。match 要用具体、不易误伤的词；只写有依据的字段。');
    L.push('只用上面列出的字段；不确定的字段省略；不要删除任何事项。');
    L.push('', '## 项目');
    ps.forEach((p) => { const pr = progressOfProject(state, p.id); L.push('- [' + p.id + '] ' + p.name + '（' + p.area + '）进度 ' + pr.done + '/' + pr.total + (p.deadline ? '，截止 ' + p.deadline : '') + (p.keywords && p.keywords.length ? '，关键词：' + p.keywords.join('、') : '')); });
    const line = (i) => '- [' + i.id + '] ' + i.title + (i.due ? ' | ' + (i.by ? '截止 ' : '日期 ') + i.due + (i.until ? '~' + i.until : '') + (i.time ? ' ' + i.time : '') : (i.when === 'someday' ? ' | 以后再说' : ' | 没定日子')) + (i.est ? ' | ' + i.est + '分钟' : '') + (i.priority > 1 ? ' | 优先级' + i.priority : '') + (i.status !== 'todo' ? ' | ' + i.status : '') + (i.parentId ? ' | 上级 ' + i.parentId : '') + ((i.dependsOn || []).length ? ' | 依赖 ' + i.dependsOn.join(',') : '') + ((i.people || []).length ? ' | 相关人 ' + i.people.join('、') : '');
    const openI = live.filter((i) => i.status !== 'done' && !i.private);
    L.push('', '## 收件箱（未归类）');
    openI.filter((i) => !i.projectId).forEach((i) => L.push(line(i)));
    ps.forEach((p) => { const its = openI.filter((i) => i.projectId === p.id); if (!its.length) return; L.push('', '## ' + p.name + ' · 未完成'); its.forEach((i) => L.push(line(i))); });
    const wk = live.filter((i) => i.status === 'done' && i.doneAt > now.getTime() - 7 * 864e5 && !i.private);
    if (wk.length) { L.push('', '## 近 7 天已完成'); wk.forEach((i) => L.push('- ' + i.title + (i.result === 'fail' ? '（失败' + (i.note ? '：' + i.note : '') + '）' : ''))); }
    const st = routineStats(state, addDays(today, -1), 7, today);
    L.push('', '## 作息（近 7 天，目标 / 准时 / 偏晚 / 未打卡）');
    routineList(state).forEach((x) => { const r = st[x.key]; if (r) L.push('- ' + x.name + ' ' + x.time + (x.custom ? '（' + daysText(x.days) + (x.dur ? '，' + fmtDur(x.dur) : '') + '）' : '') + ' / ' + r.ok + ' / ' + r.late + ' / ' + r.miss + (r.avgDev != null ? '，平均偏差 ' + r.avgDev + ' 分钟' : '')); });
    const pn = (id) => { const p = state.projects.find((x) => x.id === id); return p ? p.name : '收件箱'; };
    const px = (state.fixes || []).filter((f) => f.kind === 'parse').sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
    if (px.length) { L.push('', '## 识别纠正记录（原话 → 应用认成 → 我改成）'); px.forEach((f) => L.push('- 「' + f.raw + '」 ' + f.field + '：' + (f.from || '没认出') + ' → ' + (f.to || '不是这个意思'))); }
    const ph = (state.phrases || []).filter((x) => !x.deleted);
    if (ph.length) { L.push('', '## 现有口语说法（不要重复）'); ph.forEach((x) => L.push('- ' + phraseText(x))); }
    const fx = (state.fixes || []).filter((f) => f.kind !== 'parse').sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
    if (fx.length) { L.push('', '## 归类纠正记录（我手动改过的归类）'); fx.forEach((f) => L.push('- 「' + f.title + '」 自动判断：' + (f.guess || '无法判断') + ' → 我改为：' + (f.to || '收件箱'))); }
    const off = live.filter((i) => !i.private && i.status === 'done' && i.est && i.actual && Math.abs(i.actual - i.est) / i.est > 0.3 && i.doneAt > now.getTime() - 30 * 864e5).slice(-20);
    if (off.length) { L.push('', '## 估时偏差（近 30 天，估计 → 实际，分钟）'); off.forEach((i) => L.push('- ' + i.title + '（' + pn(i.projectId) + '）：' + i.est + ' → ' + i.actual)); }
    const df = openI.filter((i) => (i.deferred || 0) >= 2);
    if (df.length) { L.push('', '## 反复改期的事'); df.forEach((i) => L.push('- [' + i.id + '] ' + i.title + '：已改期 ' + i.deferred + ' 次')); }
    const rl = (state.rules || []).filter((r) => !r.deleted);
    if (rl.length) { L.push('', '## 现有规则（不要重复）'); rl.forEach((r) => L.push('- ' + ruleText(state, r))); }
    return L.join('\n');
  }
  function phraseText(x) {
    const st = x.set || {}, a = [];
    if (st.day != null) a.push(st.day === 0 ? '今天' : st.day === 1 ? '明天' : st.day + ' 天后'); if (st.time) a.push(st.time); if (st.slot) a.push(({ morning: '上午', noon: '中午', afternoon: '下午', evening: '晚上' })[st.slot]);
    if (st.est) a.push('约 ' + fmtDur(st.est)); if (st.when) a.push(st.when === 'someday' ? '以后再说' : '近期做');
    return '「' + x.text + '」= ' + (a.join('，') || '（无含义）');
  }
  function ruleText(state, r) {
    const p = r.project ? state.projects.find((x) => x.id === r.project) : null, a = [];
    if (p) a.push('归到「' + p.name + '」'); if (r.est) a.push('默认 ' + fmtDur(r.est)); if (r.priority > 1) a.push(r.priority === 3 ? '紧急' : '重要'); if (r.slot) a.push(({ morning: '排上午', noon: '排中午', afternoon: '排下午', evening: '排晚上' })[r.slot]);
    return '标题含「' + (r.match || []).join('」或「') + '」→ ' + (a.join('，') || '（无动作）');
  }
  function extractOps(text) {
    let t = String(text || '');
    const m = t.match(/```(?:json)?\s*([\s\S]*?)```/g);
    if (m) t = m[m.length - 1].replace(/```(?:json)?/, '').replace(/```$/, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < 0) throw new Error('没有找到 JSON 内容。请粘贴 Claude 回复末尾的 json 代码块。');
    let o; try { o = JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new Error('JSON 格式有误：' + e.message); }
    if (!o || !Array.isArray(o.ops)) throw new Error('JSON 里缺少 ops 列表。');
    return o.ops;
  }
  /** 应用建议，返回逐条说明。会直接修改 state，预览时请传入副本。 */
  function applyOps(state, ops, opt) {
    opt = opt || {};
    const log = [], refs = {}, per = [];
    let cur = 0;
    const nid = () => opt.idPrefix ? opt.idPrefix + '-' + (opt.idx ? opt.idx[cur] : cur) : uid();
    const proj = (x) => x ? findProjectByHint(state, String(x)) : null;
    const res = (x) => refs[x] || (byId(state, x) ? x : null);
    const okDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
    const okTime = (t) => typeof t === 'string' && /^\d{1,2}:\d{2}$/.test(t) ? toHM(toMin(t)) : null;
    const num = (n, lo, hi) => (typeof n === 'number' && n >= lo && n <= hi) ? Math.round(n) : null;
    ops.slice(0, 200).forEach((op, k) => {
      cur = k; const before = log.length;
      try { one(op); } catch (e) { log.push('有一条建议格式不对，已跳过'); }
      per.push(log.slice(before).join('；') || null);
    });
    function one(op) {
      if (!op || typeof op !== 'object') return;
      if (op.op === 'project' && op.name) {
        if (proj(op.name)) { log.push('项目已存在，跳过：' + op.name); return; }
        state.projects.push({ id: nid(), name: String(op.name).slice(0, 40), area: op.area === '生活' ? '生活' : '事业', color: state.projects.length % 6, keywords: (op.keywords || []).map(String).slice(0, 20), deadline: okDate(op.deadline), updatedAt: Date.now() });
        log.push('新建项目：' + op.name);
      } else if (op.op === 'keywords') {
        const p = proj(op.project); if (!p) { log.push('找不到项目，跳过：' + op.project); return; }
        const add = (op.add || []).map(String).filter((k) => k && (p.keywords || []).indexOf(k) < 0);
        p.keywords = (p.keywords || []).concat(add).slice(0, 40); p.updatedAt = Date.now();
        if (add.length) log.push('「' + p.name + '」新增关键词：' + add.join('、'));
      } else if (op.op === 'phrase') {
        const text = String(op.text || '').trim(), st = {};
        if (typeof op.day === 'number' && op.day >= 0 && op.day <= 60) st.day = Math.round(op.day);
        if (okTime(op.time)) st.time = okTime(op.time);
        if (['morning', 'noon', 'afternoon', 'evening'].indexOf(op.slot) >= 0) st.slot = op.slot;
        if (num(op.est, 1, 1440)) st.est = num(op.est, 1, 1440);
        if (op.when === 'soon' || op.when === 'someday') st.when = op.when;
        if (['day', 'weekday', 'week', '2week', 'month', 'year', 'nday', 'nweek', 'nmonth'].indexOf(op.repeat) >= 0) {
          st.repeat = op.repeat;
          if (/^n/.test(op.repeat) && num(op.repeatN, 2, 365)) st.repeatN = Math.round(num(op.repeatN, 2, 365));
          if (Array.isArray(op.repeatDays)) { const ds = op.repeatDays.map(Number).filter((x) => x === -1 || (x >= 0 && x <= 31)); if (ds.length) st.repeatDays = ds.slice(0, 7); }
        }
        if (text.length < 2 || text.length > 12 || !Object.keys(st).length) { log.push('口语说法不完整，跳过'); return; }
        state.phrases = state.phrases || [];
        if (state.phrases.some((x) => !x.deleted && x.text === text)) { log.push('已有这个说法，跳过：' + text); return; }
        const t = Date.now(), x = { id: nid(), text: text, set: st, createdAt: t, updatedAt: t, deleted: false };
        state.phrases.push(x); log.push('学会一个说法：' + phraseText(x));
      } else if (op.op === 'rule') {
        const match = (Array.isArray(op.match) ? op.match : [op.match]).map((k) => String(k || '').trim()).filter((k) => k.length >= 2).slice(0, 8);
        const p = proj(op.project), est = num(op.est, 1, 1440), pri = num(op.priority, 1, 3), slot = ['morning', 'noon', 'afternoon', 'evening'].indexOf(op.slot) >= 0 ? op.slot : null;
        if (!match.length || !(p || est || pri || slot)) { log.push('规则不完整，跳过'); return; }
        state.rules = state.rules || [];
        const t = Date.now(), r = { id: nid(), match: match, project: p ? p.id : null, est: est, priority: pri, slot: slot, createdAt: t, updatedAt: t, deleted: false };
        state.rules.push(r); log.push('新规则：' + ruleText(state, r));
      } else if (op.op === 'add' && op.title) {
        const par = op.parent ? res(op.parent) : null, parIt = par ? byId(state, par) : null;
        const p = proj(op.project) || (parIt ? { id: parIt.projectId } : null);
        const it = makeItem({ id: nid(), title: String(op.title).slice(0, 200), note: op.note ? String(op.note).slice(0, 2000) : '', projectId: p ? p.id : null, parentId: par, due: okDate(op.due), time: okTime(op.time), est: num(op.est, 1, 1440), priority: num(op.priority, 1, 3) || 1, dependsOn: (op.dependsOn || []).map(res).filter(Boolean), people: Array.isArray(op.people) ? op.people.map(String).slice(0, 5) : [] });
        state.items.push(it); if (op.ref) refs[op.ref] = it.id;
        log.push('新增：' + it.title + (parIt ? '（拆自「' + parIt.title + '」）' : '') + (it.due ? '，' + it.due : ''));
      } else if (op.op === 'update' && op.id) {
        const it = byId(state, op.id); if (!it) { log.push('找不到事项，跳过：' + op.id); return; }
        const s = op.set || {}, ch = [];
        if (s.title) { it.title = String(s.title).slice(0, 200); ch.push('改名'); }
        if (s.project) { const p = proj(s.project); if (p) { it.projectId = p.id; ch.push('归到「' + p.name + '」'); } }
        if ('due' in s) { it.due = okDate(s.due); ch.push(it.due ? '到期 ' + it.due : '清除日期'); }
        if (okTime(s.time)) { it.time = okTime(s.time); ch.push(it.time); }
        if (num(s.est, 1, 1440)) { it.est = num(s.est, 1, 1440); ch.push(fmtDur(it.est)); }
        if (num(s.priority, 1, 3)) { it.priority = num(s.priority, 1, 3); ch.push('标为' + ['', '普通', '重要', '紧急'][it.priority]); }
        if (['todo', 'doing', 'waiting'].indexOf(s.status) >= 0) { it.status = s.status; it.doneAt = null; ch.push('状态 ' + s.status); }
        if (s.status === 'done') { setDone(state, it, true); ch.push('完成'); }
        if (Array.isArray(s.dependsOn)) { it.dependsOn = s.dependsOn.map(res).filter((x) => x && x !== it.id); ch.push('依赖 ' + it.dependsOn.length + ' 项'); }
        if (s.parent && res(s.parent) && res(s.parent) !== it.id) { it.parentId = res(s.parent); ch.push('调整上级'); }
        if (s.note) { it.note = String(s.note).slice(0, 2000); ch.push('备注'); }
        it.updatedAt = Date.now();
        if (ch.length) log.push('更新「' + it.title + '」：' + ch.join('，'));
      }
    }
    log.per = per;
    return log;
  }

  /** 自动顾问的建议里，哪些可以不问就采纳：只影响“以后怎么判断”的（关键词、规则）和给收件箱里的事归类 */
  function isSafeOp(state, op) {
    if (!op || typeof op !== 'object') return false;
    if (op.op === 'keywords' || op.op === 'rule' || op.op === 'phrase') return true;
    if (op.op === 'update' && op.set && Object.keys(op.set).length === 1 && op.set.project) { const it = byId(state, op.id); return !!it && !it.projectId; }
    return false;
  }
  const Core = {
    pad, ymd, parseYmd, addDays, diffDays, toMin, toHM, nowHM, uid, weekdayName, mondayOf, fmtDate, fmtDur, fmtDurX, cnNum,
    parseCapture, tokens, buildModel, classify, findProjectByHint, related, suggestEst, matchRule, nextDue, REPEAT_NAME, repeatLabel, repeatCode, applyRepeat, repeatChoices, ruleText, phraseText, rollover, PHRASES,
    newState, ROUTINE_KEYS, ROUTINE_NAME, MEAL_DUR, routineList, routineName, routineTarget, customRoutines, daysText, wdIdx, calendarMarks, holidayQuery, holidayPeriods, holidayMarks, holidayName, countryName, countryShort, findCountry, COUNTRIES, byId, childrenOf, isContainer, blockers, progressOfProject, progressOfItem,
    makeItem, capture, setDone, followUp, chainOf, planDay, routineDateFor, routineJudge, routineStats, insights,
    weeklyReview, reviewText, makeICS, briefing, extractOps, applyOps, isSafeOp, alternatives, learnFromCorrection
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core; else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);

