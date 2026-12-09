/* 全新生活日誌：純計算邏輯（瀏覽器與 node 測試共用，不碰畫面也不碰網路） */
(function (root) {
  "use strict";

  var pad = function (n) { return (n < 10 ? "0" : "") + n; };

  /** 本機時區的今天，格式 YYYY-MM-DD（不用 toISOString，避免跨日錯誤） */
  function todayStr(now) {
    var d = now || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function isDateStr(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
  }

  /** 日期字串 → 從 1970 起算的天數（用 UTC 算，不受夏令時間影響） */
  function dayNum(s) {
    var p = s.split("-").map(Number);
    return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
  }

  function addDays(s, n) {
    var d = new Date((dayNum(s) + n) * 86400000);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  /** 第 0 週第一天是第 0 天 */
  function dayIndex(week0, date) { return dayNum(date) - dayNum(week0); }

  function weekOf(idx) { return Math.floor(idx / 7); }

  var WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
  function weekdayOf(s) { return WEEKDAY[((dayNum(s) % 7) + 7 + 4) % 7]; } // 1970-01-01 是星期四

  function prettyDate(s) {
    var p = s.split("-").map(Number);
    return p[1] + " 月 " + p[2] + " 日 星期" + weekdayOf(s);
  }
  function shortDate(s) {
    var p = s.split("-").map(Number);
    return p[1] + "/" + p[2] + "（" + weekdayOf(s) + "）";
  }

  var LAST_WEEK = 12;

  /** 這一週用哪一種日誌。schedule 可由梯次覆寫：{ "detox":[0], "burn":[1,2], ... } */
  function journalFor(journals, week, schedule) {
    for (var i = 0; i < journals.length; i++) {
      var j = journals[i];
      var weeks = (schedule && schedule[j.id]) || j.weeks;
      if (weeks.indexOf(week) >= 0) return j;
    }
    return null;
  }

  function range(a, b) { return a === b ? String(a) : a + "–" + b; }

  /** 一餐的建議文字：「好脂肪 1・蛋白質 1・蔬菜 2–4」 */
  function mealTip(meal) {
    return meal.items.map(function (it) { return it.label + " " + range(it.min, it.max); }).join("・");
  }

  /** 一天的建議總份數。可不吃的餐、二選一的項目，下限算 0 */
  function dailyTotals(journal, tallyCats) {
    var t = {};
    journal.meals.forEach(function (m) {
      m.items.forEach(function (it) {
        var x = t[it.k] || (t[it.k] = { min: 0, max: 0 });
        x.min += (m.opt || it.group === "either") ? 0 : it.min;
        x.max += it.max;
      });
    });
    return tallyCats.filter(function (c) { return t[c.k]; }).map(function (c) {
      return { k: c.k, label: c.label, min: t[c.k].min, max: t[c.k].max, example: c.example || "", text: range(t[c.k].min, t[c.k].max) };
    });
  }

  function emptyEntry() {
    return { sleep: { bed: "", wake: "" }, water: 0, lemon: false, meals: {}, tally: {}, exercise: [], supplement: "", mood: { pick: "", note: "" } };
  }

  function mealsDone(entry, journal) {
    return journal.meals.filter(function (m) { var x = entry.meals[m.k]; return x && x.food; }).length;
  }

  /** 睡眠小時數（跨午夜也算得出來），算不出來回 null */
  function sleepHours(bed, wake) {
    if (!isTime(bed) || !isTime(wake)) return null;
    var b = toMin(bed), w = toMin(wake);
    var d = w - b; if (d <= 0) d += 1440;
    return Math.round(d / 6) / 10;
  }
  function isTime(s) { return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function toMin(s) { var p = s.split(":").map(Number); return p[0] * 60 + p[1]; }

  var MOODS = ["很有精神", "還不錯", "普通", "有點累", "很疲憊"];
  var EX_TYPES = { cardio: "心肺", strength: "肌力" };
  var LIMITS = { food: 200, note: 300, supplement: 200, item: 40, exercise: 6, water: 12, tally: 30, minutes: 600 };

  function str(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : ""; }
  function int(v, lo, hi) { var n = Math.round(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; }
  function time(v) { return isTime(v) ? v : ""; }

  /** 把任何輸入整理成合法的日誌資料（多的欄位丟掉、超過範圍的夾回來） */
  function cleanEntry(raw, journal, tallyCats) {
    var e = emptyEntry(); raw = raw && typeof raw === "object" ? raw : {};
    var s = raw.sleep || {};
    e.sleep = { bed: time(s.bed), wake: time(s.wake) };
    e.water = int(raw.water, 0, LIMITS.water);
    e.lemon = raw.lemon === true && (journal.extras || []).some(function (x) { return x.k === "lemon"; });
    var meals = raw.meals || {};
    journal.meals.forEach(function (m) {
      var x = meals[m.k];
      if (x && typeof x === "object") {
        var food = str(x.food, LIMITS.food);
        if (food) e.meals[m.k] = { food: food, time: time(x.time) };
      }
    });
    var tally = raw.tally || {};
    var allowed = {};
    journal.meals.forEach(function (m) { m.items.forEach(function (it) { allowed[it.k] = true; }); });
    tallyCats.forEach(function (c) {
      if (!allowed[c.k]) return;
      var n = int(tally[c.k], 0, LIMITS.tally);
      if (n) e.tally[c.k] = n;
    });
    (Array.isArray(raw.exercise) ? raw.exercise : []).slice(0, LIMITS.exercise).forEach(function (x) {
      if (!x || !EX_TYPES[x.type]) return;
      var item = str(x.item, LIMITS.item), min = int(x.min, 0, LIMITS.minutes);
      if (item || min) e.exercise.push({ type: x.type, item: item, min: min, time: time(x.time) });
    });
    e.supplement = str(raw.supplement, LIMITS.supplement);
    var mood = raw.mood || {};
    e.mood = { pick: MOODS.indexOf(mood.pick) >= 0 ? mood.pick : "", note: str(mood.note, LIMITS.note) };
    return e;
  }

  /** 學員可以記的日期：第 0 週第一天～今天，而且不超過第 12 週最後一天 */
  function dateAllowed(week0, date, today) {
    if (!isDateStr(date)) return false;
    var i = dayIndex(week0, date);
    return i >= 0 && i <= (LAST_WEEK + 1) * 7 - 1 && dayNum(date) <= dayNum(today);
  }

  function courseEnd(cohort) {
    var last = addDays(cohort.week0, (LAST_WEEK + 1) * 7 - 1);
    var end = cohort.schedule && cohort.schedule.endDate;
    return isDateStr(end) && end >= cohort.week0 && end <= last ? end : last;
  }

  function courseLastWeek(cohort) {
    return weekOf(dayIndex(cohort.week0, courseEnd(cohort)));
  }

  function journalDateAllowed(cohort, date, today) {
    return dateAllowed(cohort.week0, date, today) && date <= courseEnd(cohort);
  }

  function bodyStart(cohort) {
    var start = cohort.schedule && cohort.schedule.bodyStart;
    return isDateStr(start) && start < cohort.week0 ? start : cohort.week0;
  }

  function bodyWeekNow(cohort, today) {
    return today < bodyStart(cohort) ? -1 : Math.max(0, cohortWeekNow(cohort, today));
  }

  function bodyDateAllowed(cohort, week, date, today) {
    return journalDateAllowed(cohort, date, today) ||
      (week === 0 && isDateStr(date) && date >= bodyStart(cohort) && date < cohort.week0 && date <= today);
  }

  /* ---------- 量身 ----------
   * good：數字往哪個方向是好的（-1 越小越好、1 越大越好、0 不判斷），只用來上顏色 */
  var MEASURES = [
    { k: "weight", label: "體重", unit: "公斤", dp: 1, min: 20, max: 300, good: -1 },
    { k: "fat", label: "體脂率", unit: "%", dp: 1, min: 1, max: 75, good: -1 },
    { k: "muscle", label: "骨骼肌", unit: "%", dp: 1, min: 5, max: 75, good: 1 },
    { k: "visceral", label: "內臟脂肪", unit: "", dp: 1, min: 0.5, max: 60, good: -1 },
    { k: "bodyAge", label: "身體年齡", unit: "歲", dp: 0, min: 10, max: 120, good: -1 },
    { k: "chest", label: "胸圍", unit: "公分", dp: 1, min: 40, max: 200, good: 0 },
    { k: "waist", label: "腰圍", unit: "公分", dp: 1, min: 40, max: 200, good: -1 },
    { k: "hip", label: "臀圍", unit: "公分", dp: 1, min: 40, max: 200, good: -1 },
    { k: "thigh", label: "大腿圍", unit: "公分", dp: 1, min: 20, max: 120, good: -1 }
  ];

  function round(n, dp) { var f = Math.pow(10, dp); return Math.round(n * f) / f; }

  /** 一個量身數字：合法就回傳四捨五入後的數字，空白或超出範圍回 null */
  function measureVal(m, v) {
    if (v === "" || v == null) return null;
    var n = Number(v);
    if (!isFinite(n)) return null;
    n = round(n, m.dp);
    return n >= m.min && n <= m.max ? n : null;
  }

  /** 整理一筆量身：{ date, v: { weight: 62.3, ... } }，沒填的項目不放 */
  function cleanMeasure(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    var v = raw.v && typeof raw.v === "object" ? raw.v : {}, out = {};
    MEASURES.forEach(function (m) { var n = measureVal(m, v[m.k]); if (n != null) out[m.k] = n; });
    return { date: isDateStr(raw.date) ? raw.date : "", v: out };
  }

  /** 差距與百分比：d 是差多少（小數位跟項目一樣），p 是百分比（小數 1 位） */
  function diff(cur, base, dp) {
    if (cur == null || base == null) return null;
    return { d: round(cur - base, dp), p: base ? round((cur - base) / base * 100, 1) : null };
  }

  /**
   * 某一週每個項目跟「上一次」和「第一次」比。
   * list：[{ week, date, v }]（不必排序）；每個項目各自找：上一次＝這週之前最近一次有填這項的，第一次＝最早有填這項的。
   * 回傳 { weight: { cur, prev: { week, val, d, p } | null, first: { ... } | null }, ... }
   */
  function compareMeasures(list, week) {
    var sorted = list.slice().sort(function (a, b) { return a.week - b.week; });
    var cur = sorted.filter(function (x) { return x.week === week; })[0];
    var out = {};
    MEASURES.forEach(function (m) {
      var val = cur && cur.v[m.k] != null ? cur.v[m.k] : null, prev = null, first = null;
      sorted.forEach(function (x) {
        if (x.week >= week || x.v[m.k] == null) return;
        if (!first) first = x;
        prev = x;
      });
      function pack(x) { if (!x) return null; var r = diff(val, x.v[m.k], m.dp) || {}; return { week: x.week, val: x.v[m.k], d: r.d, p: r.p }; }
      out[m.k] = { cur: val, prev: pack(prev), first: pack(first) };
    });
    return out;
  }

  /* ---------- 回顧：一天、一週的統計，連續記錄，固定規則的小提醒（不用 AI） ---------- */

  /** 這天有沒有記（任何一格有填就算） */
  function isRecorded(e) {
    if (!e) return false;
    return !!(Object.keys(e.meals || {}).length || e.water || Object.keys(e.tally || {}).length || (e.exercise || []).length ||
      (e.mood && (e.mood.pick || e.mood.note)) || e.supplement || e.lemon || (e.sleep && (e.sleep.bed || e.sleep.wake)));
  }

  /** 一週統計。days：[{ date, entry }]，只放已經過了的日子；cups：一天要喝幾杯 */
  function weekStats(days, journal, tallyCats, cups) {
    var veg = dailyTotals(journal, tallyCats).filter(function (t) { return t.k === "veg"; })[0];
    var vegMin = veg ? veg.min : 0, need = journal.meals.filter(function (m) { return !m.opt; }).length;
    var s = { days: days.length, rec: 0, waterOk: 0, vegOk: 0, water: 0, veg: 0, sleepSum: 0, sleepN: 0, exMin: 0, exDays: 0, meals: 0, mealsNeed: 0, moods: {}, vegMin: vegMin };
    days.forEach(function (d) {
      var e = d.entry;
      if (!isRecorded(e)) return;
      s.rec++;
      s.water += e.water; if (e.water >= cups) s.waterOk++;
      var v = e.tally.veg || 0; s.veg += v; if (vegMin && v >= vegMin) s.vegOk++;
      var h = sleepHours(e.sleep.bed, e.sleep.wake); if (h != null) { s.sleepSum += h; s.sleepN++; }
      var mins = e.exercise.reduce(function (a, x) { return a + (Number(x.min) || 0); }, 0);
      s.exMin += mins; if (e.exercise.length) s.exDays++;
      s.meals += Math.min(need, journal.meals.filter(function (m) { return !m.opt && e.meals[m.k] && e.meals[m.k].food; }).length); s.mealsNeed += need;
      if (e.mood.pick) s.moods[e.mood.pick] = (s.moods[e.mood.pick] || 0) + 1;
    });
    s.avgWater = s.rec ? round(s.water / s.rec, 1) : null;
    s.avgVeg = s.rec ? round(s.veg / s.rec, 1) : null;
    s.avgSleep = s.sleepN ? round(s.sleepSum / s.sleepN, 1) : null;
    s.mealsRate = s.mealsNeed ? Math.round(s.meals / s.mealsNeed * 100) : null;
    return s;
  }

  /** 連續記錄：cur＝到今天（今天還沒記就算到昨天）連續幾天，best＝最長連續幾天 */
  function streaks(recDates, today) {
    var set = {}; recDates.forEach(function (d) { set[d] = true; });
    var best = 0, run = 0, prev = null;
    recDates.slice().sort().forEach(function (d) {
      run = prev && addDays(prev, 1) === d ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    var todayDone = !!set[today], d = todayDone ? today : addDays(today, -1), cur = 0;
    while (set[d]) { cur++; d = addDays(d, -1); }
    return { cur: cur, best: best, todayDone: todayDone };
  }

  /** 這週的小提醒：全部是固定規則，cur／prev 是 weekStats 的結果（prev 可以是 null） */
  function reviewTips(cur, prev, st, cups) {
    var tips = [];
    if (st.cur >= 2 && st.todayDone) tips.push({ icon: "🔥", text: "已經連續記錄 " + st.cur + " 天" + (st.best > st.cur ? "，最長是 " + st.best + " 天" : "，是目前最長的紀錄") });
    else if (st.cur >= 1 && !st.todayDone) tips.push({ icon: "📝", text: "今天還沒記，記一下就連續 " + (st.cur + 1) + " 天了" });
    else if (st.cur === 0 && st.best > 0) tips.push({ icon: "🌱", text: "昨天沒記到沒關係，今天重新開始" });
    if (!cur.rec) { tips.push({ icon: "📒", text: "這週還沒有紀錄，從今天開始吧" }); return tips; }
    if (cur.vegMin) {
      if (cur.avgVeg < cur.vegMin) tips.push({ icon: "🥬", text: "這週蔬菜平均每天 " + cur.avgVeg + " 份，建議至少 " + cur.vegMin + " 份，每天再多 " + round(cur.vegMin - cur.avgVeg, 1) + " 份就達標" });
      else tips.push({ icon: "🥬", text: "這週蔬菜平均每天 " + cur.avgVeg + " 份，有達到建議的 " + cur.vegMin + " 份" });
    }
    var w = "這週平均每天喝 " + cur.avgWater + " 杯" + (cur.avgWater >= cups ? "，有達到 " + cups + " 杯" : "，離 " + cups + " 杯還差 " + round(cups - cur.avgWater, 1) + " 杯");
    if (prev && prev.rec) {
      var dw = round(cur.avgWater - prev.avgWater, 1);
      if (dw > 0) w += "，比上週多 " + dw + " 杯"; else if (dw < 0) w += "，比上週少 " + (-dw) + " 杯";
    }
    tips.push({ icon: "💧", text: w });
    if (cur.exMin || (prev && prev.exMin)) tips.push({ icon: "🏃", text: "這週到目前運動 " + cur.exMin + " 分鐘" + (prev && prev.rec ? "（上週 " + prev.exMin + " 分鐘）" : "") });
    if (cur.avgSleep != null) {
      if (cur.avgSleep > 10) tips.push({ icon: "😴", text: "這週平均睡 " + cur.avgSleep + " 小時，有點長，看看睡覺、起床時間有沒有填錯" });
      else if (cur.avgSleep < 6.5) tips.push({ icon: "😴", text: "這週平均睡 " + cur.avgSleep + " 小時，試著早點休息" });
      else if (cur.avgSleep >= 7) tips.push({ icon: "😴", text: "這週平均睡 " + cur.avgSleep + " 小時，睡得不錯" });
    }
    if (cur.mealsRate != null && cur.mealsRate < 70) tips.push({ icon: "🍽", text: "有記的日子裡，餐點記了 " + cur.mealsRate + "%，吃完順手記一下會更完整" });
    return tips;
  }

  /* ---------- 教練總覽：一位學員的重點（前後端共用，示範模式也用同一套算法） ----------
   * o：{ cohort, today, entries: { 日期: 紀錄 }, measures: [{ week, date, v }], photoCount, journals, tallyCats, cups } */
  function cohortWeekNow(cohort, today) {
    var last = courseEnd(cohort), t = today < last ? today : last;
    var i = dayIndex(cohort.week0, t);
    return i < 0 ? -1 : weekOf(i);
  }
  function statsForWeek(o, w) {
    var first = addDays(o.cohort.week0, w * 7), days = [];
    for (var d = 0; d < 7; d++) { var ds = addDays(first, d); if (journalDateAllowed(o.cohort, ds, o.today)) days.push({ date: ds, entry: o.entries[ds] || null }); }
    return weekStats(days, journalFor(o.journals, w, o.cohort.schedule), o.tallyCats, o.cups);
  }
  function studentSummary(o) {
    var cw = cohortWeekNow(o.cohort, o.today), rec = [];
    Object.keys(o.entries).forEach(function (d) { if (journalDateAllowed(o.cohort, d, o.today) && isRecorded(o.entries[d])) rec.push(d); });
    rec.sort();
    var st = streaks(rec, o.today);
    function pick(s) { return s && { rec: s.rec, days: s.days, waterOk: s.waterOk, vegOk: s.vegOk, avgWater: s.avgWater, avgVeg: s.avgVeg, avgSleep: s.avgSleep, exMin: s.exMin, mealsRate: s.mealsRate }; }
    var ms = o.measures.slice().sort(function (a, b) { return a.week - b.week; }), mm = {};
    MEASURES.forEach(function (m) {
      var pts = ms.filter(function (x) { return x.v[m.k] != null; });
      if (!pts.length) return;
      var a = pts[0], z = pts[pts.length - 1], r = pts.length > 1 ? diff(z.v[m.k], a.v[m.k], m.dp) : null;
      mm[m.k] = { first: a.v[m.k], firstWeek: a.week, last: z.v[m.k], lastWeek: z.week, d: r ? r.d : null, p: r ? r.p : null };
    });
    return {
      recDays: rec.length, lastDate: rec.length ? rec[rec.length - 1] : "", streak: st.cur, best: st.best, todayDone: st.todayDone,
      week: cw, cur: cw >= 0 ? pick(statsForWeek(o, cw)) : null, prev: cw > 0 ? pick(statsForWeek(o, cw - 1)) : null,
      m: mm, measuredWeeks: ms.map(function (x) { return x.week; }), photoCount: o.photoCount || 0
    };
  }
  /** 開新梯次的代碼：英文、數字、-、_，最多 40 字 */
  function isCohortId(s) { return typeof s === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(s); }

  /* ---------- 身形照片 ---------- */
  var POSES = [{ k: "front", label: "正面" }, { k: "side", label: "側面" }, { k: "back", label: "背面" }];
  /** 建議拍照的週次：梯次課表可以加 "photos":[0,4,8,12] 覆寫；只是提醒，哪一週都可以拍 */
  function photoWeeks(schedule, lastWeek) {
    var last = lastWeek == null ? LAST_WEEK : lastWeek;
    var w = schedule && Array.isArray(schedule.photos) ? schedule.photos.filter(function (x) { return x === Math.floor(x) && x >= 0 && x <= last; }) : null;
    return w && w.length ? w : [0, 4, 8, last].filter(function (x, i, all) { return x <= last && all.indexOf(x) === i; });
  }
  function poseOf(k) { return POSES.filter(function (p) { return p.k === k; })[0] || null; }

  /* API 數值先轉型、限範圍，照片只接受 JPEG data URL。 */
  function safePhoto(src) {
    return typeof src === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src) ? src : "";
  }
  function cleanResponse(value, key) {
    var ranges = { week: [-1,12], firstWeek: [0,12], lastWeek: [0,12], water: [0,100], students: [0,100000], height: [50,250], photoCount: [0,1000], recDays: [0,91], streak: [0,91], best: [0,91], rec: [0,91], days: [0,91], waterOk: [0,91], vegOk: [0,91], avgWater: [0,100], avgVeg: [0,100], avgSleep: [0,24], exMin: [0,100000], mealsRate: [0,100], min: [0,600], first: [0,1000], last: [0,1000], d: [-1000,1000], p: [-100000,100000], version: [1,9007199254740991] };
    if (value == null) return value;
    if (ranges[key] && typeof value !== "object") {
      var n = Number(value), r = ranges[key];
      return value !== "" && isFinite(n) && n >= r[0] && n <= r[1] ? n : 0;
    }
    if (Array.isArray(value)) return value.map(function (v) { return cleanResponse(v, key === "photoWeeks" || key === "measuredWeeks" ? "week" : ""); });
    if (typeof value === "object") {
      var out = {};
      Object.keys(value).forEach(function (k) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") return;
        if (key === "v") {
          var m = MEASURES.filter(function (x) { return x.k === k; })[0], n = m ? measureVal(m, value[k]) : null;
          if (n != null) out[k] = n;
        } else if (key === "tally") {
          var t = Number(value[k]); out[k] = isFinite(t) && t >= 0 && t <= LIMITS.tally ? t : 0;
        } else out[k] = cleanResponse(value[k], k);
      });
      return out;
    }
    return value;
  }

  var api = {
    safePhoto: safePhoto, cleanResponse: cleanResponse,
    MEASURES: MEASURES, measureVal: measureVal, cleanMeasure: cleanMeasure, diff: diff, compareMeasures: compareMeasures,
    POSES: POSES, photoWeeks: photoWeeks, poseOf: poseOf,
    isRecorded: isRecorded, weekStats: weekStats, streaks: streaks, reviewTips: reviewTips,
    cohortWeekNow: cohortWeekNow, studentSummary: studentSummary, isCohortId: isCohortId,
    todayStr: todayStr, isDateStr: isDateStr, addDays: addDays, dayIndex: dayIndex, weekOf: weekOf,
    prettyDate: prettyDate, shortDate: shortDate, journalFor: journalFor, mealTip: mealTip,
    dailyTotals: dailyTotals, emptyEntry: emptyEntry, mealsDone: mealsDone, sleepHours: sleepHours,
    isTime: isTime, cleanEntry: cleanEntry, dateAllowed: dateAllowed, range: range,
    courseEnd: courseEnd, courseLastWeek: courseLastWeek, journalDateAllowed: journalDateAllowed,
    bodyStart: bodyStart, bodyWeekNow: bodyWeekNow, bodyDateAllowed: bodyDateAllowed,
    MOODS: MOODS, EX_TYPES: EX_TYPES, LIMITS: LIMITS, LAST_WEEK: LAST_WEEK
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FLJ = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
