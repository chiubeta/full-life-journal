/* 全新生活日誌：畫面與操作（M1：加入梯次、基本資料、今天的日誌、補記） */
(function () {
  "use strict";
  var API = window.FLJ_API, J = window.FLJ_JOURNALS, app = document.getElementById("app");
  var TALLY = J.common.tally;
  var S = { screen: "loading" };
  var saveTimer = null, queue = Promise.resolve(), dirty = false, lastSaved = {};
  var MOOD_EMOJI = { "很有精神": "😄", "還不錯": "🙂", "普通": "😐", "有點累": "😪", "很疲憊": "😫" };

  /* ---------- 小工具 ---------- */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function nowHM() { var d = new Date(); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var MINUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>';

  function cup(full) {
    return '<svg viewBox="0 0 30 36" aria-hidden="true">' +
      (full ? '<path class="water" d="M4.2 11 H25.8 L23.5 33 H6.5 Z"/>' : "") +
      '<path class="glass" d="M3 3 H27 L23.5 33 H6.5 Z"/></svg>';
  }

  /* ---------- 啟動 ---------- */
  function start() {
    API.init().then(function () {
      var qs = new URLSearchParams(location.search);
      var c = qs.get("c") || lsGet("flj-cohort") || (API.demo ? "demo" : "");
      return API.call("bootstrap", { cohortId: c }).then(function (b) { route(b, c); });
    }).catch(showError);
  }

  function route(b, wanted) {
    S.boot = b; S.today = b.today;
    var joined = b.enrollments || [];
    var target = b.cohort || null;
    if (target && !joined.some(function (x) { return x.id === target.id; })) {
      S.pendingJoin = target;
      return go(b.profile ? "join" : "profile");
    }
    if (!b.profile) return go("profile");
    var c = target || joined.filter(function (x) { return x.id === wanted; })[0] ||
      joined.slice().sort(function (a, z) { return a.week0 < z.week0 ? 1 : -1; })[0];
    if (!c) return go(wanted && !target ? "badlink" : "nocohort");
    openCohort(c);
  }

  function openCohort(c) {
    S.cohort = c; lsSet("flj-cohort", c.id);
    S.cache = {}; S.loaded = {}; S.prevBefore = {}; lastSaved = {};
    var last = FLJ.addDays(c.week0, (FLJ.LAST_WEEK + 1) * 7 - 1);
    if (FLJ.dayIndex(c.week0, S.today) < 0) return go("before");
    S.maxDate = S.today < last ? S.today : last;
    // 啟動時後端已經順便帶回這一週，不用再問一次
    if (S.boot.week && S.boot.week.cohortId === c.id) { absorbWeek(S.boot.week); S.boot.week = null; }
    loadDay(S.maxDate);
  }

  function go(screen) { S.screen = screen; render(); }

  function showError(e) {
    S.error = (e && e.message) || "發生錯誤，請稍後再試";
    go("error");
  }

  /* ---------- 讀／存一天 ----------
   * 一次抓一整週放在 S.cache（日期 → 紀錄或 null），同一週換天直接顯示，不用等後端。 */
  function wkOf(date) { return FLJ.weekOf(FLJ.dayIndex(S.cohort.week0, date)); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function absorbWeek(r) {
    (r.days || []).forEach(function (x) { S.cache[x.date] = x.entry; });
    S.loaded[r.week] = true;
    S.prevBefore[r.week] = r.prevSleep || null;
  }

  function fetchWeek(w) {
    return API.call("getWeek", { cohortId: S.cohort.id, week: w }).then(absorbWeek);
  }

  function loadDay(date) {
    flush(); // 在背景存前一天，不用等
    if (S.loaded[wkOf(date)]) return showDay(date);
    S.screen = "loading"; render();
    fetchWeek(wkOf(date)).then(function () { showDay(date); }).catch(showError);
  }

  function showDay(date) {
    var saved = S.cache[date];
    S.date = date;
    S.journal = FLJ.journalFor(J.journals, wkOf(date), S.cohort.schedule);
    S.entry = saved ? clone(saved) : FLJ.emptyEntry();
    lastSaved[date] = JSON.stringify(S.entry);
    S.prefilled = false;
    var prev = saved ? null : prevSleepFor(date);
    if (prev) { S.entry.sleep = { bed: prev.bed, wake: prev.wake }; S.prefilled = true; }
    S.editing = null; S.exForm = null;
    if (!S.saveFail) S.saveMsg = "";
    go("day");
    window.scrollTo(0, 0);
  }

  // 往前找最近一次有填的作息（先看已經抓到的日子，抓不到的週用後端給的「這週之前最後一次」）
  function prevSleepFor(date) {
    var d = date;
    for (;;) {
      d = FLJ.addDays(d, -1);
      if (d < S.cohort.week0) return null;
      var w = wkOf(d);
      if (!S.loaded[w]) return null;
      var e = S.cache[d];
      if (e && e.sleep && (e.sleep.bed || e.sleep.wake)) return e.sleep;
      if (d === FLJ.addDays(S.cohort.week0, w * 7) && !(w > 0 && S.loaded[w - 1])) return S.prevBefore[w] || null;
    }
  }

  function changed() {
    dirty = true; if (!S.saveFail) { S.saveMsg = "儲存中…"; setStatus(); }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 1500); // 停手 1.5 秒才送一次，連點喝水、加減份數只會存一次
  }

  // 存檔排隊送：當下就把「哪一天、什麼內容」拍下來，之後換天也不會存錯日子
  function flush() {
    clearTimeout(saveTimer);
    if (!dirty || !S.cohort || !S.date) return queue;
    dirty = false;
    var date = S.date, entry = clone(S.entry), text = JSON.stringify(entry), cid = S.cohort.id;
    S.cache[date] = entry;
    if (text === lastSaved[date]) { if (!S.saveFail) { S.saveMsg = "已儲存 " + nowHM(); setStatus(); } return queue; } // 改回原樣就不送
    lastSaved[date] = text;
    queue = queue.then(function () { return send(cid, date, entry); });
    return queue;
  }

  function send(cid, date, entry) {
    return API.call("saveDay", { cohortId: cid, date: date, entry: entry }).then(function () {
      if (S.failed && S.failed.date === date) S.failed = null;
      if (!S.failed) { S.saveFail = false; if (S.date === date && !dirty) S.saveMsg = "已儲存 " + nowHM(); setStatus(); }
    }, function (e) {
      delete lastSaved[date];
      S.failed = { cid: cid, date: date, entry: entry };
      S.saveMsg = FLJ.shortDate(date) + " 沒存到" + (e && e.message ? "（" + e.message + "）" : "") + "，點這裡重試";
      S.saveFail = true; setStatus();
    });
  }

  function retry() {
    var f = S.failed; if (!f) return;
    S.failed = null; S.saveFail = false; S.saveMsg = "儲存中…"; setStatus();
    lastSaved[f.date] = JSON.stringify(f.entry);
    queue = queue.then(function () { return send(f.cid, f.date, f.entry); });
  }

  function setStatus() {
    var el = document.getElementById("status");
    if (!el) return;
    el.textContent = S.saveMsg || "";
    el.className = "status" + (S.saveFail ? " fail" : "");
  }

  /* ---------- 畫面 ---------- */
  function render() {
    var v = { loading: vLoading, error: vError, profile: vProfile, join: vJoin, nocohort: vNoCohort, badlink: vBadLink, before: vBefore, day: vDay, week: vWeek }[S.screen];
    app.innerHTML = v();
    setStatus();
    var f = app.querySelector("[data-focus]"); if (f) f.focus();
  }

  function vLoading() { return '<div class="center"><div class="spin" aria-label="載入中"></div></div>'; }

  function vError() {
    return '<div class="center"><div class="card msg"><h2>暫時打不開</h2><p>' + esc(S.error) +
      '</p><button class="btn" data-act="reload">重新整理</button></div></div>';
  }

  function hero(title, sub) {
    return '<header class="hero"><div class="small">' + esc(sub || "") + '</div><h1>' + esc(title) + '</h1></header>';
  }

  function vProfile() {
    var p = S.boot.profile || {}, name = p.name || S.boot.lineName || "";
    var sex = p.sex || "";
    function sx(v, label) { return '<label class="seg"><input type="radio" name="sex" value="' + v + '"' + (sex === v ? " checked" : "") + '><span>' + label + '</span></label>'; }
    return hero("歡迎加入", "全新生活日誌") +
      '<main class="wrap"><form class="card form" data-form="profile">' +
      '<p class="lead">第一次使用，先填基本資料（跟紙本量身表的表頭一樣）。之後每一梯都會沿用，不用再填。</p>' +
      '<label class="field"><span>姓名</span><input name="name" maxlength="30" required value="' + esc(name) + '" autocomplete="name"></label>' +
      '<label class="field"><span>生日</span><input name="birthday" type="date" value="' + esc(p.birthday || "") + '"></label>' +
      '<label class="field"><span>身高（公分）</span><input name="height" type="number" inputmode="decimal" min="50" max="250" step="0.1" value="' + esc(p.height || "") + '"></label>' +
      '<fieldset class="field"><legend>性別</legend><div class="segs">' + sx("女", "女") + sx("男", "男") + sx("", "不填") + '</div></fieldset>' +
      '<p class="err" id="formErr" role="alert"></p>' +
      '<button class="btn big" type="submit">' + (S.pendingJoin ? "下一步" : "儲存") + '</button></form></main>';
  }

  function vJoin() {
    var c = S.pendingJoin;
    return hero("加入梯次", "全新生活日誌") +
      '<main class="wrap"><div class="card msg"><div class="small">你收到的加入連結是</div><h2>' + esc(c.name) + '</h2>' +
      '<p>第 0 週從 <b>' + esc(FLJ.shortDate(c.week0)) + '</b> 開始，共 13 週。</p>' +
      '<button class="btn big" data-act="join">加入這一梯</button></div></main>';
  }

  function vNoCohort() {
    return hero("全新生活日誌", "") + '<main class="wrap"><div class="card msg"><h2>還沒加入梯次</h2><p>請從教練在群組分享的「加入連結」打開。</p></div></main>';
  }
  function vBadLink() {
    return hero("全新生活日誌", "") + '<main class="wrap"><div class="card msg"><h2>找不到這個梯次</h2><p>加入連結可能打錯了，請跟教練確認。</p></div></main>';
  }
  function vBefore() {
    var n = -FLJ.dayIndex(S.cohort.week0, S.today);
    return hero(S.cohort.name, "全新生活日誌") + '<main class="wrap"><div class="card msg"><h2>還有 ' + n + ' 天開始</h2><p>第 0 週從 <b>' +
      esc(FLJ.shortDate(S.cohort.week0)) + '</b> 開始，到時候打開就能記錄。</p></div></main>';
  }

  function vDay() {
    var j = S.journal, e = S.entry, idx = FLJ.dayIndex(S.cohort.week0, S.date), wk = FLJ.weekOf(idx);
    var isToday = S.date === S.today;
    var canPrev = S.date > S.cohort.week0, canNext = S.date < S.maxDate;
    var h = '<header class="hero">' +
      '<div class="small">' + esc(FLJ.prettyDate(S.date)) + '・第 ' + (idx + 1) + ' 天</div>' +
      '<h1>' + (isToday ? "今天的日誌" : "補記 " + esc(FLJ.shortDate(S.date))) + '</h1>' +
      '<div class="hero-row"><span class="pill">第 ' + wk + ' 週・' + esc(j.name) + '</span>' +
      '<span class="count">已記 <b>' + FLJ.mealsDone(e, j) + '</b> / ' + j.meals.length + ' 餐</span></div>' +
      '<nav class="daynav" aria-label="換日期">' +
      '<button data-act="prev"' + (canPrev ? "" : " disabled") + '>‹ 前一天</button>' +
      (isToday ? "" : '<button data-act="today">回到今天</button>') +
      '<button data-act="next"' + (canNext ? "" : " disabled") + '>後一天 ›</button></nav>' +
      '<button class="weekbtn" data-act="week" data-w="' + wk + '">看第 ' + wk + ' 週總覽 ›</button></header>';
    h += '<main class="wrap">' + '<p id="status" class="status" aria-live="polite"></p>';
    h += cSleep(e) + (j.extras || []).map(function (x) { return cExtra(x, e); }).join("") + cWater(e) + cMeals(j, e, isToday) + cTally(j, e) + cExercise(e) + cSupplement(e) + cMood(e);
    return h + '<p class="foot">' + esc(S.cohort.name) + (API.demo ? '・示範模式（資料只存在這支手機）' : "") + '</p></main>';
  }

  /* ---------- 一週總覽 ---------- */
  var WD = ["日", "一", "二", "三", "四", "五", "六"];
  function wdOf(d) { return WD[new Date(d + "T00:00:00").getDay()]; }
  function curWeek() { return FLJ.weekOf(FLJ.dayIndex(S.cohort.week0, S.maxDate)); }

  function openWeek(w) {
    flush();
    S.week = w;
    if (S.loaded[w]) { go("week"); window.scrollTo(0, 0); return; }
    S.screen = "loading"; render();
    fetchWeek(w).then(function () { go("week"); window.scrollTo(0, 0); }).catch(showError);
  }

  function vWeek() {
    var w = S.week, c = S.cohort, j = FLJ.journalFor(J.journals, w, c.schedule);
    var first = FLJ.addDays(c.week0, w * 7), last = FLJ.addDays(first, 6), cw = curWeek();
    var h = '<header class="hero"><div class="small">' + esc(FLJ.shortDate(first)) + ' – ' + esc(FLJ.shortDate(last)) + '・' + esc(j.name) + '</div>' +
      '<h1>第 ' + w + ' 週總覽</h1>' +
      '<nav class="daynav" aria-label="換週">' +
      '<button data-act="week" data-w="' + (w - 1) + '"' + (w > 0 ? "" : " disabled") + '>‹ 上一週</button>' +
      '<button data-act="today">回到今天</button>' +
      '<button data-act="week" data-w="' + (w + 1) + '"' + (w < cw ? "" : " disabled") + '>下一週 ›</button></nav></header>';
    var rows = "";
    for (var d = 0; d < 7; d++) {
      var ds = FLJ.addDays(first, d), name = "週" + wdOf(ds);
      if (ds > S.maxDate) { rows += '<div class="dayrow future"><span class="dname">' + name + '</span><span class="hint">還沒到</span></div>'; continue; }
      var e = S.cache[ds], chips;
      if (!e) chips = '<span class="hint">沒有記錄，點這裡補記</span>';
      else {
        var mins = e.exercise.reduce(function (s, x) { return s + (Number(x.min) || 0); }, 0);
        chips = '<span class="chip">🍽 ' + FLJ.mealsDone(e, j) + '/' + j.meals.length + '</span>' +
          '<span class="chip">💧 ' + e.water + '/' + J.common.water.cups + '</span>' +
          '<span class="chip">🥬 ' + (e.tally.veg || 0) + '</span>' +
          (mins || e.exercise.length ? '<span class="chip">🏃 ' + (mins ? mins + " 分" : e.exercise.length + " 筆") + '</span>' : "") +
          (e.mood.pick ? '<span class="emo" aria-label="' + esc(e.mood.pick) + '">' + (MOOD_EMOJI[e.mood.pick] || "") + '</span>' : "");
      }
      rows += '<button class="dayrow' + (ds === S.today ? " today" : "") + '" data-act="openDay" data-d="' + ds + '" aria-label="打開' + name + '的日誌">' +
        '<span class="dname">' + name + '</span>' + chips + '</button>';
    }
    return h + '<main class="wrap"><div class="days">' + rows + '</div>' +
      '<p class="hint" style="text-align:center">🍽 記了幾餐　💧 喝水杯數　🥬 蔬菜份數　🏃 運動</p></main>';
  }

  function cSleep(e) {
    var hrs = FLJ.sleepHours(e.sleep.bed, e.sleep.wake);
    return '<section class="card"><div class="row-head"><h2>作息</h2><span class="hint">' +
      (hrs != null ? "睡了 <b>" + hrs + "</b> 小時" : "") + '</span></div>' +
      '<div class="two"><label class="field"><span>昨晚睡覺</span><input type="time" data-field="sleep.bed" value="' + esc(e.sleep.bed) + '"></label>' +
      '<label class="field"><span>今早起床</span><input type="time" data-field="sleep.wake" value="' + esc(e.sleep.wake) + '"></label></div>' +
      (S.prefilled ? '<p class="hint">先帶入上次的時間，不一樣再改</p>' : "") + '</section>';
  }

  function cExtra(x, e) {
    return '<section class="card row-card"><h2 class="grow">' + esc(x.label) + '</h2>' +
      '<button class="check' + (e.lemon ? " on" : "") + '" data-act="lemon" aria-pressed="' + e.lemon + '" aria-label="' + esc(x.label) + '">' +
      (e.lemon ? "✓" : "") + '</button></section>';
  }

  function cWater(e) {
    var n = J.common.water.cups, cups = "";
    for (var i = 1; i <= n; i++) {
      cups += '<button class="cup' + (i <= e.water ? " full" : "") + '" data-act="water" data-n="' + i + '" aria-label="喝了 ' + i + ' 杯">' + cup(i <= e.water) + '</button>';
    }
    return '<section class="card"><div class="row-head"><h2>喝水</h2><span class="accent">' + e.water + ' / ' + n + ' 杯</span></div>' +
      '<div class="cups">' + cups + '</div><p class="hint">一杯 ' + J.common.water.ml + ' 毫升，點杯子記錄；點最後一杯可以取消</p></section>';
  }

  function cMeals(j, e, isToday) {
    return '<div class="meals">' + j.meals.map(function (m) {
      var x = e.meals[m.k], done = !!(x && x.food), tip = FLJ.mealTip(m);
      var when = m.opt ? "可吃可不吃" : "";
      if (S.editing === m.k) {
        var t = x && x.time ? x.time : (isToday ? nowHM() : "");
        return '<form class="meal editing" data-form="meal" data-k="' + m.k + '">' +
          '<div class="row-head"><h2>' + esc(m.name) + '</h2><span class="hint">' + when + '</span></div>' +
          '<label class="field"><span>吃了什麼</span><textarea name="food" rows="2" maxlength="' + FLJ.LIMITS.food + '" placeholder="例：生菜、雞胸肉、味噌湯" data-focus>' + esc(x ? x.food : "") + '</textarea></label>' +
          '<label class="field inline"><span>時間</span><input name="time" type="time" value="' + esc(t) + '"></label>' +
          '<div class="tip">建議　' + esc(tip) + '</div>' +
          '<div class="actions">' + (done ? '<button type="button" class="btn ghost" data-act="clearMeal" data-k="' + m.k + '">清除</button>' : "") +
          '<button type="button" class="btn ghost" data-act="cancel">取消</button><button type="submit" class="btn">儲存</button></div></form>';
      }
      return '<div class="meal' + (done ? " done" : "") + '"><div class="grow">' +
        '<div class="row-head"><h2>' + esc(m.name) + '</h2><span class="hint">' + esc(done ? x.time : when) + '</span></div>' +
        (done ? '<div class="food">' + esc(x.food) + '</div>' : "") +
        '<div class="tip">建議　' + esc(tip) + '</div></div>' +
        (done ? '<button class="link" data-act="edit" data-k="' + m.k + '" aria-label="修改' + esc(m.name) + '">修改</button>'
          : '<button class="round on" data-act="edit" data-k="' + m.k + '" aria-label="寫下' + esc(m.name) + '吃了什麼">' + PLUS + '</button>') +
        '</div>';
    }).join("") + '</div>';
  }

  function cTally(j, e) {
    var rows = FLJ.dailyTotals(j, TALLY).map(function (t) {
      var v = e.tally[t.k] || 0, top = Math.max(t.min, 1);
      var pct = Math.min(100, Math.round(v / top * 100));
      return '<div class="tally"><div class="grow"><div class="tl"><span>' + esc(t.label) + '</span><span class="hint">建議 ' + esc(t.text) + '</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div></div>' +
        '<button class="round" data-act="dec" data-k="' + t.k + '" aria-label="' + esc(t.label) + '減一份"' + (v ? "" : " disabled") + '>' + MINUS + '</button>' +
        '<b class="num">' + v + '</b>' +
        '<button class="round on" data-act="inc" data-k="' + t.k + '" aria-label="' + esc(t.label) + '加一份">' + PLUS + '</button></div>';
    }).join("");
    return '<section class="card"><h2>今天總共吃了幾份</h2><p class="hint">一天結束前，整天加起來填一次就好</p>' + rows + '</section>';
  }

  function cExercise(e) {
    var ex = J.common.exercise;
    var list = e.exercise.map(function (x, i) {
      return '<li><span class="tag">' + esc(FLJ.EX_TYPES[x.type]) + '</span><span class="grow">' + esc(x.item || "（沒寫項目）") +
        (x.min ? "・" + x.min + " 分鐘" : "") + (x.time ? '　<span class="hint">' + esc(x.time) + "</span>" : "") +
        '</span><button class="link" data-act="delEx" data-i="' + i + '" aria-label="刪除這筆運動">刪除</button></li>';
    }).join("");
    var form = "";
    if (S.exForm) {
      var f = S.exForm;
      form = '<form class="exform" data-form="ex"><div class="segs">' +
        Object.keys(FLJ.EX_TYPES).map(function (k) {
          return '<label class="seg"><input type="radio" name="type" value="' + k + '"' + (f.type === k ? " checked" : "") + '><span>' + FLJ.EX_TYPES[k] + '</span></label>';
        }).join("") + '</div>' +
        '<label class="field"><span>項目</span><input name="item" maxlength="' + FLJ.LIMITS.item + '" placeholder="例：快走、深蹲" data-focus></label>' +
        '<div class="two"><label class="field"><span>分鐘</span><input name="min" type="number" inputmode="numeric" min="0" max="600"></label>' +
        '<label class="field"><span>時間</span><input name="time" type="time" value="' + esc(S.date === S.today ? nowHM() : "") + '"></label></div>' +
        '<div class="actions"><button type="button" class="btn ghost" data-act="exCancel">取消</button><button type="submit" class="btn">加入</button></div></form>';
    }
    return '<section class="card"><h2>運動</h2><p class="hint">' + esc(ex.after) + '</p>' +
      (list ? '<ul class="exlist">' + list + '</ul>' : "") + form +
      (S.exForm || e.exercise.length >= FLJ.LIMITS.exercise ? "" : '<button class="btn wide" data-act="exAdd">記錄運動</button>') + '</section>';
  }

  function cSupplement(e) {
    return '<section class="card"><h2>其他健康管理營養素</h2>' +
      '<textarea rows="2" maxlength="' + FLJ.LIMITS.supplement + '" data-field="supplement" placeholder="自由填寫（選填）" aria-label="其他健康管理營養素">' + esc(e.supplement) + '</textarea></section>';
  }

  function cMood(e) {
    return '<section class="card"><h2>身心對話</h2><p class="hint">今天我覺得…</p><div class="moods">' +
      FLJ.MOODS.map(function (m) {
        var on = e.mood.pick === m;
        return '<button class="mood' + (on ? " on" : "") + '" data-act="mood" data-v="' + esc(m) + '" aria-pressed="' + on + '"><span class="emo" aria-hidden="true">' + (MOOD_EMOJI[m] || "") + '</span>' + esc(m) + '</button>';
      }).join("") + '</div>' +
      '<textarea rows="2" maxlength="' + FLJ.LIMITS.note + '" data-field="mood.note" placeholder="寫一句給自己（選填）" aria-label="身心對話">' + esc(e.mood.note) + '</textarea></section>';
  }

  /* ---------- 操作 ---------- */
  app.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]");
    if (!b || b.disabled) return;
    var a = b.getAttribute("data-act"), k = b.getAttribute("data-k"), e = S.entry;
    switch (a) {
      case "reload": location.reload(); return;
      case "join": return doJoin();
      case "prev": return loadDay(FLJ.addDays(S.date, -1));
      case "next": return loadDay(FLJ.addDays(S.date, 1));
      case "today": return loadDay(S.maxDate);
      case "week": return openWeek(Number(b.getAttribute("data-w")));
      case "openDay": return loadDay(b.getAttribute("data-d"));
      case "lemon": e.lemon = !e.lemon; break;
      case "water": var n = Number(b.getAttribute("data-n")); e.water = e.water === n ? n - 1 : n; break;
      case "edit": S.editing = k; S.exForm = null; render(); return;
      case "cancel": S.editing = null; render(); return;
      case "clearMeal": delete e.meals[k]; S.editing = null; break;
      case "inc": e.tally[k] = Math.min(FLJ.LIMITS.tally, (e.tally[k] || 0) + 1); break;
      case "dec": e.tally[k] = Math.max(0, (e.tally[k] || 0) - 1); if (!e.tally[k]) delete e.tally[k]; break;
      case "mood": var v = b.getAttribute("data-v"); e.mood.pick = e.mood.pick === v ? "" : v; break;
      case "exAdd": S.exForm = { type: "cardio" }; S.editing = null; render(); return;
      case "exCancel": S.exForm = null; render(); return;
      case "delEx": e.exercise.splice(Number(b.getAttribute("data-i")), 1); break;
      default: return;
    }
    S.prefilled = false;
    render(); changed();
  });

  app.addEventListener("click", function (ev) {
    if (ev.target.id === "status" && S.saveFail) retry();
  });

  // 文字欄位：打字時只更新資料不重畫（才不會打斷輸入），停下來就自動存
  app.addEventListener("input", function (ev) {
    var f = ev.target.getAttribute("data-field");
    if (!f) return;
    var e = S.entry, v = ev.target.value;
    if (f === "sleep.bed" || f === "sleep.wake") { e.sleep[f.slice(6)] = v; S.prefilled = false; }
    else if (f === "supplement") e.supplement = v;
    else if (f === "mood.note") e.mood.note = v;
    changed();
  });
  app.addEventListener("change", function (ev) {
    var f = ev.target.getAttribute("data-field");
    if (f === "sleep.bed" || f === "sleep.wake") render(); // 更新「睡了幾小時」
  });

  app.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var form = ev.target, kind = form.getAttribute("data-form"), fd = new FormData(form);
    if (kind === "profile") return doProfile(fd, form);
    if (kind === "meal") {
      var k = form.getAttribute("data-k"), food = String(fd.get("food") || "").trim();
      if (food) S.entry.meals[k] = { food: food.slice(0, FLJ.LIMITS.food), time: String(fd.get("time") || "") };
      else delete S.entry.meals[k];
      S.editing = null;
    }
    if (kind === "ex") {
      var item = String(fd.get("item") || "").trim(), min = Number(fd.get("min") || 0);
      if (item || min) S.entry.exercise.push({ type: String(fd.get("type") || "cardio"), item: item, min: min, time: String(fd.get("time") || "") });
      S.exForm = null;
    }
    S.entry = FLJ.cleanEntry(S.entry, S.journal, TALLY);
    render(); changed();
  });

  function doProfile(fd, form) {
    var btn = form.querySelector("[type=submit]"); btn.disabled = true;
    var p = { name: String(fd.get("name") || ""), birthday: String(fd.get("birthday") || ""), height: String(fd.get("height") || ""), sex: String(fd.get("sex") || "") };
    API.call("saveProfile", { profile: p }).then(function (saved) {
      S.boot.profile = saved;
      if (S.pendingJoin) return doJoin();
      route(S.boot, S.cohort ? S.cohort.id : "");
    }).catch(function (e) {
      btn.disabled = false;
      var el = document.getElementById("formErr"); if (el) el.textContent = e.message || "儲存失敗，請再試一次";
    });
  }

  function doJoin() {
    var c = S.pendingJoin;
    go("loading");
    return API.call("join", { cohortId: c.id }).then(function (cohort) {
      S.pendingJoin = null;
      S.boot.enrollments = (S.boot.enrollments || []).concat([cohort]);
      openCohort(cohort);
    }).catch(showError);
  }

  // 離開前把還沒存的送出去
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });

  start();
})();
