"""日历正确性检查 · 第二步：用 Python 标准日期库和 RFC 5545（苹果日历遵循的国际标准）独立核对 calcheck.js 取出的数据。

A. 月视图：2026–2035 每个月的每一格（日期、号数、是否本月、所在列的星期几、标题）
B. 周视图和日期条：每隔 3 天取一个日子，七天是否为周一到周日、包含该日、标签正确
C. 重复的事：App 每一次出现 = 按约定含义独立算出的日子 = 苹果日历按 .ics 展开的日子
D. 日历文件本身：能被标准解析器读取、结束晚于开始、有提醒、每行不超过 75 字节
E. 中文识别：同一句话在不同日子说出来，识别出的日期和钟点是否对
F. 放假和调休：App 日历上标的「休」「班」和节日名称，与国务院办公厅通知整理出的原始数据
   （holiday-cn，每条都注明来源通知的 gov.cn 网址）逐日一致；手机上只保留约一年的标记
默认按北京时间核对（这个 App 只在中国用）。
"""
import calendar
import datetime as dt
import glob
import json
import os
import sys

from dateutil.rrule import rrulestr
import icalendar
import urllib.request

D = os.environ.get("CAL_OUT", "/tmp/calcheck")
WD = "一二三四五六日"
P = lambda s: dt.date.fromisoformat(s)
fails, counts = [], {}


def bad(tz, part, msg):
    if len([f for f in fails if f[1] == part]) < 400:
        fails.append((tz, part, msg))


def ok(part, n=1):
    counts[part] = counts.get(part, 0) + n


def monday(d):
    return d - dt.timedelta(days=d.weekday())


# ---------- 重复规则的约定含义（和 App 的说明一致；独立实现） ----------
def last_day(y, m):
    return calendar.monthrange(y, m)[1]


def meaning(it, d):
    s, r = P(it["date"]), it["rep"]
    if d < s or (it.get("skip") or {}).get(d.isoformat()):
        return False
    days = r.get("days") or [s.weekday()]
    k = r["k"]
    if k == "day":
        return True
    if k == "weekday":
        return d.weekday() < 5
    if k == "week":
        return d.weekday() in days
    if k == "nweek":
        return ((monday(d) - monday(s)).days // 7) % (r.get("n") or 2) == 0 and d.weekday() in days
    if k == "nday":
        return (d - s).days % (r.get("n") or 2) == 0
    if k in ("month", "nmonth"):
        months = (d.year - s.year) * 12 + d.month - s.month
        if k == "nmonth" and months % (r.get("n") or 3):
            return False
        want = r.get("day") if k == "month" else None
        want = want or s.day
        ld = last_day(d.year, d.month)
        return d.day == (ld if want == -1 else min(want, ld))   # 没有那一天的月份：算那个月最后一天
    if k == "year":
        return d.month == s.month and d.day == min(s.day, last_day(d.year, d.month))
    raise ValueError(k)


def ics_dates(text, end):
    """按 RFC 5545 展开：DTSTART 本身算第一次，再加 RRULE，减去 EXDATE"""
    cal = icalendar.Calendar.from_ical(text)
    evs = [c for c in cal.walk() if c.name == "VEVENT"]
    assert len(evs) == 1, "VEVENT count"
    ev = evs[0]
    st = ev.decoded("DTSTART")
    en = ev.decoded("DTEND")
    timed = isinstance(st, dt.datetime)
    assert en > st, "DTEND not after DTSTART"
    if timed:
        assert any(c.name == "VALARM" for c in ev.walk()), "timed event without alarm"
    start = st if timed else dt.datetime.combine(st, dt.time())
    out = {start.date()}
    if ev.get("RRULE"):
        rule = ev["RRULE"].to_ical().decode()
        for x in rrulestr("RRULE:" + rule, dtstart=start).between(start, dt.datetime.combine(end, dt.time(23, 59)), inc=True):
            out.add(x.date())
    ex = ev.get("EXDATE")
    for e in (ex if isinstance(ex, list) else [ex] if ex else []):
        for v in e.dts:
            out.discard(v.dt.date() if isinstance(v.dt, dt.datetime) else v.dt)
    for line in text.split("\r\n"):
        assert len(line.encode()) <= 75, "line longer than 75 octets"
    return {d for d in out if d <= end}, ev


# ---------- 中文识别的约定含义 ----------
def nxt_wd(today, w):          # 最近的周 w（今天算）
    return today + dt.timedelta(days=(w - today.weekday()) % 7)


def nxt_mday(today, k):        # 最近的 k 号（今天算）；这个月没有就顺延到有的月份
    y, m = today.year, today.month
    for _ in range(14):
        if k <= last_day(y, m) and dt.date(y, m, k) >= today:
            return dt.date(y, m, k)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def add_months(d, n, k):
    y, m = d.year + (d.month - 1 + n) // 12, (d.month - 1 + n) % 12 + 1
    return dt.date(y, m, min(k, last_day(y, m)))


def expect(ph, now):
    t, hm = now.date(), now.strftime("%H:%M")
    def dated(time):                 # 只说了钟点：钟点已过就是明天
        return t if time > hm else t + dt.timedelta(days=1)
    E = {
        "明天 买菜": dict(due=t + dt.timedelta(1)), "后天 买菜": dict(due=t + dt.timedelta(2)), "大后天 买菜": dict(due=t + dt.timedelta(3)),
        "周一 交表": dict(due=nxt_wd(t, 0)), "周三 交表": dict(due=nxt_wd(t, 2)), "周六 去超市": dict(due=nxt_wd(t, 5)), "星期日 爬山": dict(due=nxt_wd(t, 6)),
        "下周一 复诊": dict(due=monday(t) + dt.timedelta(7)), "下周三 开会": dict(due=monday(t) + dt.timedelta(9)), "下周日 爬山": dict(due=monday(t) + dt.timedelta(13)),
        "下下周二 复查": dict(due=monday(t) + dt.timedelta(15)),
        "12月25日 聚餐": dict(due=dt.date(t.year if (12, 25) >= (t.month, t.day) else t.year + 1, 12, 25)),
        "1月3日 聚会": dict(due=dt.date(t.year if (1, 3) >= (t.month, t.day) else t.year + 1, 1, 3)),
        "3号 交费": dict(due=nxt_mday(t, 3)), "28号 交费": dict(due=nxt_mday(t, 28)), "31号 对账": dict(due=nxt_mday(t, 31)),
        "下个月5号 体检": dict(due=add_months(t, 1, 5)), "下个月31号 对账": dict(due=add_months(t, 1, 31)),
        "每月1号 交房租": dict(due=nxt_mday(t, 1), rep="month", days=[1]), "每月15号 还款": dict(due=nxt_mday(t, 15), rep="month", days=[15]),
        "每月最后一天 对账": dict(due=dt.date(t.year, t.month, last_day(t.year, t.month)), rep="month", days=[-1]),
        "每周六 去超市": dict(due=nxt_wd(t, 5), rep="week", days=[5]), "周六都要 去超市": dict(due=nxt_wd(t, 5), rep="week", days=[5], title="去超市"),
        "每周二四 钢琴课": dict(due=min(nxt_wd(t, 1), nxt_wd(t, 3)), rep="week", days=[1, 3]),
        "每天早上8点 吃药": dict(due=dated("08:00"), time="08:00", rep="day"),
        "工作日 7点 起床": dict(rep="weekday", time="07:00", title="起床"),
        "每两天 浇花": dict(due=t, rep="nday", n=2),
        "下午3点 看牙医": dict(due=dated("15:00"), time="15:00"), "晚上8点半 看电视": dict(due=dated("20:30"), time="20:30"),
        "早上7:30 跑步": dict(due=dated("07:30"), time="07:30"), "中午12点 吃饭": dict(due=dated("12:00"), time="12:00"),
        "上午10点 开会": dict(due=dated("10:00"), time="10:00"),
        "明天下午3点 看牙医 1小时": dict(due=t + dt.timedelta(1), time="15:00", est=60, title="看牙医"),
        "后天下午两点 接人": dict(due=t + dt.timedelta(2), time="14:00", title="接人"),
    }
    e = E[ph]
    if "title" not in e:
        e["title"] = ph.split(" ")[-1]
    return e


OFFICIAL = {}
for y in range(2026, 2036):
    try:
        with urllib.request.urlopen(f"https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/{y}.json", timeout=30) as r:
            j = json.load(r)
        OFFICIAL[y] = ({x["date"]: x["name"] for x in j["days"] if x["isOffDay"]}, {x["date"] for x in j["days"] if not x["isOffDay"]}, j.get("papers", []))
    except Exception:
        pass   # 还没公布的年份
print("国务院通知：", "; ".join(f"{y} 年 {' '.join(v[2])}" for y, v in OFFICIAL.items()))

for f in sorted(glob.glob(os.path.join(D, "*.json"))):
    J = json.load(open(f))
    tz = J["tz"]
    # F. 放假和调休
    H = J["hol"]
    kept = sorted(list(H["r"]) + list(H["w"]))
    t0 = dt.date.today()
    lo, hi = (t0.replace(day=1) - dt.timedelta(days=31)), t0 + dt.timedelta(days=366)
    if kept and (P(kept[0]) < lo or P(kept[-1]) > hi):
        bad(tz, "F 放假调休", f"手机上保留的范围超过一年: {kept[0]} … {kept[-1]}")
    for M in J["months"]:
        for c in M["cells"]:
            d = P(c[0])
            if c[2]:
                continue
            off, work, _ = OFFICIAL.get(d.year, ({}, set(), []))
            inside = lo <= d <= hi and d.year in OFFICIAL
            want = ("休" if c[0] in off else "班" if c[0] in work else "") if inside else ""
            if c[3] != want:
                bad(tz, "F 放假调休", f"{d} 显示「{c[3]}」应为「{want}」")
            if want == "休" and c[4] and c[4] != off[c[0]]:
                bad(tz, "F 放假调休", f"{d} 名称 {c[4]} ≠ {off[c[0]]}")
            if want == "休" and (d - dt.timedelta(1)).isoformat() not in off and lo <= d - dt.timedelta(1) and c[4] != off[c[0]]:
                bad(tz, "F 放假调休", f"{d} 假期第一天没写名称")
            ok("F 放假调休（天）")
    if J["errs"]:
        bad(tz, "page", J["errs"])
    # A. 月视图
    for M in J["months"]:
        y, m = M["y"], M["m"]
        first = dt.date(y, m, 1)
        start = monday(first)
        n = 28
        while start + dt.timedelta(days=n - 1) < dt.date(y, m, last_day(y, m)):
            n += 7
        want = [start + dt.timedelta(days=i) for i in range(n)]
        got = M["cells"]
        if [c[0] for c in got] != [d.isoformat() for d in want]:
            bad(tz, "A 月视图", f"{y}-{m:02d} 格子日期不对: {got[:3]}…")
            continue
        for i, (c, d) in enumerate(zip(got, want)):
            if int(c[1]) != d.day or c[2] != (d.month != m) or d.weekday() != i % 7:
                bad(tz, "A 月视图", f"{d} 号数/本月/星期不对: {c}")
        if M["head"] != list(WD):
            bad(tz, "A 月视图", f"表头 {M['head']}")
        if not M["h1"].startswith(f"{m}月") or str(y) not in M["h1"]:
            bad(tz, "A 月视图", f"标题 {M['h1']}")
        ok("A 月视图（格）", n)
    # B. 周视图 + 日期条
    real_today = dt.date.today()   # 页面里的“今天”标签只在本周出现，这里只核对日期和星期
    for W in J["weeks"]:
        d = P(W["d"])
        want = [monday(d) + dt.timedelta(days=i) for i in range(7)]
        cols = W["cols"]
        if [c[0] for c in cols] != [x.isoformat() for x in want] or d not in want:
            bad(tz, "B 周视图", f"{d} 这一周的七天不对: {[c[0] for c in cols]}")
            continue
        for i, (c, x) in enumerate(zip(cols, want)):
            if int(c[2]) != x.day or (c[1] != "今天" and c[1] != "周" + WD[i]):
                bad(tz, "B 周视图", f"{x} 标签 {c}")
        a, z = want[0], want[6]
        h = f"{a.month}月{a.day}–{z.day}日" if a.month == z.month else f"{a.month}月{a.day}日–{z.month}月{z.day}日"
        if W["h1"] != h:
            bad(tz, "B 周视图", f"{d} 标题 {W['h1']} ≠ {h}")
        st = W["strip"]
        if [s[0] for s in st] != [x.isoformat() for x in want] or [s[1] for s in st] != list(WD) or [int(s[2]) for s in st] != [x.day for x in want] or [s[3] for s in st] != [x == d for x in want]:
            bad(tz, "B 日期条", f"{d} {st}")
        if not W["dayh1"].startswith(f"{d.month}月{d.day}日") or not W["dayh1"].endswith("周" + WD[d.weekday()]):
            bad(tz, "B 日视图标题", f"{d} {W['dayh1']}")
        ok("B 周视图/日期条（天）", 7)
    # C/D. 重复的事
    for R in J["reps"]:
        it, end = R["item"], P(R["end"])
        app = {P(x) for x in R["occ"]}
        s = P(it["date"])
        if it.get("rep"):
            mean = {s + dt.timedelta(days=i) for i in range((end - s).days + 1) if meaning(it, s + dt.timedelta(days=i))}
        else:
            mean = {s}
        name = f"{it['date']} {json.dumps(it['rep'], ensure_ascii=False)}{' 删过一次' if it.get('skip') else ''}"
        if app != mean:
            bad(tz, "C 重复（App 显示）", f"{name}: 多 {sorted(app - mean)[:3]} 少 {sorted(mean - app)[:3]}")
        try:
            ics, ev = ics_dates(R["ics"], end)
        except Exception as e:
            bad(tz, "D 日历文件", f"{name}: {e}")
            continue
        if ics != mean:
            bad(tz, "C 重复（苹果日历）", f"{name}: 多 {sorted(ics - mean)[:3]} 少 {sorted(mean - ics)[:3]}")
        if it.get("time"):
            stt = ev.decoded("DTSTART")
            if stt.strftime("%H:%M") != it["time"] or (ev.decoded("DTEND") - stt) != dt.timedelta(minutes=it.get("dur") or 30):
                bad(tz, "D 日历文件", f"{name}: 时间 {stt} / {ev.decoded('DTEND')}")
        if str(ev.get("SUMMARY")) != it["title"] or (it.get("note") and str(ev.get("DESCRIPTION")) != it["note"]):
            bad(tz, "D 日历文件", f"{name}: 标题或备注被改动")
        ok("C 重复（每一天）", len(mean))
    # E. 中文识别
    for X in J["parses"]:
        now = dt.datetime.fromisoformat(X["now"])
        e = expect(X["ph"], now)
        got = dict(due=X["due"] and P(X["due"]), time=X["time"], rep=X["rep"], days=X["days"], n=X["n"], est=X["est"], title=X["title"])
        diffs = [k for k, v in e.items() if got.get(k) != v]
        if e.get("rep") is None and got["rep"]:
            diffs.append("rep")
        if "due" not in e and e.get("rep") == "weekday" and got["due"]:
            d = got["due"]
            if d.weekday() > 4 or d < now.date():
                diffs.append("due")
        if diffs:
            bad(tz, "E 中文识别", f"{X['now']} 周{WD[now.weekday()]}「{X['ph']}」: " + ", ".join(f"{k} 得到 {got.get(k)} 应为 {e.get(k)}" for k in diffs))
        ok("E 中文识别（句）")

print("核对数量：", ", ".join(f"{k} {v}" for k, v in counts.items()))
if fails:
    seen = {}
    for tz, part, msg in fails:
        seen.setdefault((part, msg), []).append(tz)
    print(f"\n发现 {len(fails)} 处不一致（相同的问题合并显示时区）：")
    for (part, msg), tzs in list(seen.items())[:int(os.environ.get("SHOW", "80"))]:
        print(f"✗ [{part}] {msg}   ({'/'.join(t.split('/')[-1] for t in tzs)})")
    sys.exit(1)
print("\n全部一致 ✓")
