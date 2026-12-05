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
      return { k: c.k, label: c.label, min: t[c.k].min, max: t[c.k].max, text: range(t[c.k].min, t[c.k].max) };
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

  var api = {
    todayStr: todayStr, isDateStr: isDateStr, addDays: addDays, dayIndex: dayIndex, weekOf: weekOf,
    prettyDate: prettyDate, shortDate: shortDate, journalFor: journalFor, mealTip: mealTip,
    dailyTotals: dailyTotals, emptyEntry: emptyEntry, mealsDone: mealsDone, sleepHours: sleepHours,
    isTime: isTime, cleanEntry: cleanEntry, dateAllowed: dateAllowed, range: range,
    MOODS: MOODS, EX_TYPES: EX_TYPES, LIMITS: LIMITS, LAST_WEEK: LAST_WEEK
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FLJ = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
