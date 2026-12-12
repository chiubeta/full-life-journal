/* 全新生活日誌：教練後台（M4）。網址加 ?coach=1 打開；只有指令碼屬性 COACH_IDS 裡的 LINE 帳號能用 */
(function () {
  "use strict";
  var API, J = window.FLJ_JOURNALS, app = document.getElementById("app");
  var loadingMarkup = app.innerHTML;
  var C = { screen: "loading" };
  var MOOD_EMOJI = { "很有精神": "😄", "還不錯": "🙂", "普通": "😐", "有點累": "😪", "很疲憊": "😫" };
  var CUPS = J.common.water.cups;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function go(s) { C.screen = s; render(); window.scrollTo(0, 0); }
  function fail(e) { C.error = (e && e.message) || "發生錯誤，請稍後再試"; go("error"); }
  function joinLink(id) {
    return location.origin + location.pathname + "?c=" + encodeURIComponent(id) + "&openExternalBrowser=1";
  }
  function fmt(m, n) { return n == null ? "－" : Number(n).toFixed(m.dp); }
  function mOf(k) { return FLJ.MEASURES.filter(function (m) { return m.k === k; })[0]; }
  function age(birthday, at) {
    if (!FLJ.isDateStr(birthday)) return "";
    var b = birthday.split("-").map(Number), a = at.split("-").map(Number);
    return a[0] - b[0] - ((a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])) ? 1 : 0);
  }
  function delta(m, d, p) {
    if (d == null) return "";
    var cls = d === 0 || !m.good ? "flat" : (d * m.good > 0 ? "good" : "bad");
    return '<b class="' + cls + '">' + (d > 0 ? "▲" : d < 0 ? "▼" : "－") + " " + fmt(m, Math.abs(d)) + (m.unit && m.unit !== "%" ? " " + m.unit : "") +
      (p != null ? "（" + (p > 0 ? "+" : "") + p.toFixed(1) + "%）" : "") + '</b>';
  }
  function daysAgo(date) { return date ? FLJ.dayIndex(date, C.today) : null; }

  /* ---------- 啟動 ---------- */
  function start(api) {
    API = api;
    document.title = "教練後台・全新生活日誌";
    API.init().then(home).catch(fail);
  }
  function home() {
    go("loading");
    return API.call("coachInit", {}).then(function (r) { C.cohorts = r.cohorts; C.today = r.today; go("home"); }).catch(fail);
  }
  function openCohort(id) {
    go("loading");
    API.call("coachCohort", { cohortId: id }).then(function (r) { C.ov = r; C.today = r.today; go("cohort"); }).catch(fail);
  }
  function openStudent(sub) {
    go("loading");
    API.call("coachStudent", { cohortId: C.ov.cohort.id, sub: sub }).then(function (r) {
      var entries = {}, mealIds = {};
      r.days.forEach(function (d) { entries[d.date] = d.entry; if (d.mealPhotos) mealIds[d.date] = d.mealPhotos; });
      C.st = { sub: sub, profile: r.profile || {}, entries: entries, measures: r.measures.slice().sort(function (a, b) { return a.week - b.week; }), photos: r.photos, full: {}, mealIds: mealIds, mealThumbs: {} };
      C.st.sum = C.ov.students.filter(function (s) { return s.sub === sub; })[0];
      C.st.week = Math.max(0, C.ov.week);
      go("student");
    }).catch(fail);
  }

  /* ---------- 畫面 ---------- */
  function render() {
    var v = { loading: vLoading, error: vError, home: vHome, cohort: vCohort, student: vStudent }[C.screen];
    app.className = "coach";
    var roleNav = C.screen === "loading" ? "" :
      '<nav class="role-nav" aria-label="切換身分"><a class="role-link" href="' + esc(API.roleUrl(false)) + '">回我的日誌</a></nav>';
    app.innerHTML = roleNav + v() + (C.viewer ? vViewer() : "");
    if (C.viewer) loadFull();
  }
  function vLoading() { return loadingMarkup; }
  function vError() {
    return '<header class="hero"><div class="small">全新生活日誌</div><h1>教練後台</h1></header><main class="wrap"><div class="card msg"><h2>打不開</h2><p class="pre">' + esc(C.error) +
      '</p><button class="btn" data-act="reload">重新整理</button></div></main>';
  }

  function cohortState(c) {
    var w = FLJ.cohortWeekNow(c, C.today);
    if (w < 0 && FLJ.bodyWeekNow(c, C.today) >= 0) return "量身與拍照已開放";
    if (w < 0) return "還有 " + -FLJ.dayIndex(c.week0, C.today) + " 天開始";
    if (C.today > FLJ.courseEnd(c)) return "已結業";
    return "第 " + w + " 週";
  }

  function vHome() {
    var h = '<header class="hero"><div class="small">全新生活日誌</div><h1>教練後台</h1></header><main class="wrap">';
    h += C.cohorts.map(function (c) {
      return '<button class="card ccard" data-act="cohort" data-id="' + esc(c.id) + '"><div class="row-head"><h2>' + esc(c.name) + '</h2><span class="pill dark">' + esc(cohortState(c)) + '</span></div>' +
        '<div class="hint">代碼 ' + esc(c.id) + '・第 0 週 ' + esc(FLJ.shortDate(c.week0)) + '・' + c.students + ' 位學員</div></button>';
    }).join("");
    var f = C.newForm || {};
    h += '<form class="card" data-form="cohort"><h2>開新梯次</h2>' +
      '<label class="field"><span>代碼（英文、數字，例：2027spring）</span><input name="id" maxlength="40" pattern="[A-Za-z0-9_\\-]+" required value="' + esc(f.id || "") + '" autocapitalize="off"></label>' +
      '<label class="field"><span>名稱</span><input name="name" maxlength="40" value="' + esc(f.name || "") + '"></label>' +
      '<label class="field"><span>第 0 週日誌開始日</span><input name="week0" type="date" required value="' + esc(f.week0 || "") + '"></label>' +
      '<label class="field"><span>量身與拍照開放日（選填）</span><input name="bodyStart" type="date" value="' + esc(f.bodyStart || "") + '"></label>' +
      '<label class="field"><span>日誌最後一天（選填）</span><input name="endDate" type="date" value="' + esc(f.endDate || "") + '"></label>' +
      '<p class="err" role="alert">' + esc(C.formErr || "") + '</p><button class="btn big" type="submit">建立梯次</button></form>';
    if (C.created) h += linkCard(C.created, "已建立「" + C.created.name + "」，把加入連結貼到這一梯的 LINE 群組");
    return h + '</main>';
  }

  function linkCard(c, title) {
    var link = joinLink(c.id);
    return '<section class="card"><h2>' + esc(title) + '</h2><div class="linkbox"><input readonly value="' + esc(link) + '" aria-label="加入連結" id="link-' + esc(c.id) + '">' +
      '<button class="btn" data-act="copy" data-link="' + esc(link) + '">複製</button></div></section>';
  }

  /* ---------- 一梯總覽 ---------- */
  var SORTS = { care: "久沒記的在前", name: "依姓名", weight: "體重降最多" };
  function sortStudents(list) {
    var s = list.slice(), by = C.sort || "care";
    if (by === "name") s.sort(function (a, b) { return a.name.localeCompare(b.name, "zh-Hant"); });
    else if (by === "weight") s.sort(function (a, b) { return (a.m.weight && a.m.weight.d != null ? a.m.weight.d : 99) - (b.m.weight && b.m.weight.d != null ? b.m.weight.d : 99); });
    else s.sort(function (a, b) { return (a.lastDate || "0") < (b.lastDate || "0") ? -1 : (a.lastDate || "0") > (b.lastDate || "0") ? 1 : 0; });
    return s;
  }
  function lastBadge(s) {
    var n = daysAgo(s.lastDate);
    if (n == null) return '<span class="badge warn">還沒記過</span>';
    if (n === 0) return '<span class="badge ok">今天有記</span>';
    if (n === 1) return '<span class="badge">昨天有記</span>';
    return '<span class="badge warn">' + n + ' 天沒記</span>';
  }

  function vCohort() {
    var o = C.ov, c = o.cohort, st = o.students, w = o.week;
    var today = st.filter(function (s) { return s.todayDone; }).length;
    var yday = st.filter(function (s) { return daysAgo(s.lastDate) === 1; }).length;
    var measured = st.filter(function (s) { return w >= 0 && s.measuredWeeks.indexOf(w) >= 0; }).length;
    var bodyStart = FLJ.bodyStart(c), end = FLJ.courseEnd(c);
    var dates = (bodyStart < c.week0 ? "量身與拍照 " + FLJ.shortDate(bodyStart) + " 開放・" : "") + "日誌至 " + FLJ.shortDate(end);
    var h = '<header class="hero"><button class="back" data-act="home">‹ 所有梯次</button><h1>' + esc(c.name) + '</h1>' +
      '<div class="small">' + esc(cohortState(c)) + '・' + st.length + ' 位學員・第 0 週 ' + esc(FLJ.shortDate(c.week0)) + '</div>' +
      '<div class="small">' + esc(dates) + '</div>' +
      '<div class="streak"><div><b>' + today + '</b><span>今天有記（人）</span></div><div><b>' + yday + '</b><span>昨天記、今天還沒</span></div><div><b>' + measured + '</b><span>本週量身（人）</span></div></div></header><main class="wrap">';
    h += '<section class="card"><h2>下載 CSV</h2>' +
      '<div class="actions start"><button class="btn ghost" data-act="exportPeople">學員資料表</button><button class="btn ghost" data-act="exportMeasures">量測總表</button></div></section>';
    h += '<div class="segs sorts" role="group" aria-label="排序">' + Object.keys(SORTS).map(function (k) {
      return '<button class="sortbtn' + ((C.sort || "care") === k ? " on" : "") + '" data-act="sort" data-k="' + k + '">' + SORTS[k] + '</button>';
    }).join("") + '</div>';
    if (!st.length) h += '<div class="card msg"><h2>還沒有學員</h2><p>把下面的加入連結貼到群組，學員加入後會出現在這裡。</p></div>';
    h += sortStudents(st).map(function (s) {
      var cur = s.cur, wt = s.m.weight, ws = s.m.waist, chips = "";
      if (cur) chips = '<span class="chip">本週記 ' + cur.rec + '/' + cur.days + ' 天</span><span class="chip">💧達標 ' + cur.waterOk + '</span><span class="chip">🥬達標 ' + cur.vegOk + '</span>' +
        (cur.exMin ? '<span class="chip">🏃 ' + cur.exMin + ' 分</span>' : "") + (s.streak >= 2 ? '<span class="chip">🔥 連續 ' + s.streak + ' 天</span>' : "");
      var body = "";
      if (wt) body += '<span>體重 <b>' + fmt(mOf("weight"), wt.last) + '</b> 公斤 ' + (wt.d != null ? delta(mOf("weight"), wt.d, wt.p) : "") + '</span>';
      if (ws) body += '<span>腰圍 <b>' + fmt(mOf("waist"), ws.last) + '</b> ' + (ws.d != null ? delta(mOf("waist"), ws.d, ws.p) : "") + '</span>';
      body += '<span>📷 ' + s.photoCount + ' 張</span>';
      return '<button class="card scard" data-act="student" data-sub="' + esc(s.sub) + '"><div class="row-head"><h2>' + esc(s.name) + '</h2>' + lastBadge(s) + '</div>' +
        '<div class="chips">' + chips + '</div><div class="sline">' + body + '</div></button>';
    }).join("");
    h += linkCard(c, "加入連結");
    return h + '</main>';
  }

  /* ---------- 一位學員 ---------- */
  function statsOf(w) {
    var c = C.ov.cohort, first = FLJ.addDays(c.week0, w * 7), days = [];
    for (var d = 0; d < 7; d++) { var ds = FLJ.addDays(first, d); if (FLJ.journalDateAllowed(c, ds, C.today)) days.push({ date: ds, entry: C.st.entries[ds] || null }); }
    return FLJ.weekStats(days, FLJ.journalFor(J.journals, w, c.schedule), J.common.tally, CUPS);
  }

  function vStudent() {
    var s = C.st, p = s.profile, sum = s.sum, c = C.ov.cohort, cw = Math.max(0, C.ov.week);
    var info = [p.sex, age(p.birthday, c.week0) !== "" ? age(p.birthday, c.week0) + " 歲" : "", p.height ? p.height + " 公分" : ""].filter(Boolean).join("・");
    var h = '<header class="hero"><button class="back" data-act="cohort" data-id="' + esc(c.id) + '">‹ ' + esc(c.name) + '</button><h1>' + esc(p.name || sum.name) + '</h1>' +
      '<div class="small">' + esc(info || "沒填基本資料") + '</div>' +
      '<div class="streak"><div><b>' + sum.streak + '</b><span>連續記錄（天）</span></div><div><b>' + sum.recDays + '</b><span>總共記了（天）</span></div><div><b>' + sum.photoCount + '</b><span>照片（張）</span></div></div></header><main class="wrap">';
    h += cDays(cw) + cWeeks(cw) + cMeasures() + cPhotos();
    return h + '</main>';
  }

  // 選一週，看每天記了什麼
  function cDays(cw) {
    var c = C.ov.cohort, w = C.st.week, j = FLJ.journalFor(J.journals, w, c.schedule), first = FLJ.addDays(c.week0, w * 7);
    var nav = '<div class="weeknav"><button class="round" data-act="sweek" data-w="' + (w - 1) + '"' + (w > 0 ? "" : " disabled") + ' aria-label="上一週">‹</button><b>第 ' + w + ' 週・' + esc(j.name) + '</b>' +
      '<button class="round" data-act="sweek" data-w="' + (w + 1) + '"' + (w < cw ? "" : " disabled") + ' aria-label="下一週">›</button></div>';
    var rows = "";
    for (var d = 0; d < 7; d++) {
      var ds = FLJ.addDays(first, d), e = C.st.entries[ds];
      if (!FLJ.journalDateAllowed(c, ds, C.today)) continue;
      if (!FLJ.isRecorded(e)) { rows += '<div class="dayrow empty"><span class="dname">' + esc(FLJ.shortDate(ds)) + '</span><span class="hint">沒有記錄</span></div>'; continue; }
      var mins = e.exercise.reduce(function (a, x) { return a + (Number(x.min) || 0); }, 0), hrs = FLJ.sleepHours(e.sleep.bed, e.sleep.wake);
      var meals = j.meals.filter(function (m) { return e.meals[m.k] && e.meals[m.k].food; }).map(function (m) {
        return '<li><b>' + esc(m.name) + '</b> ' + esc(e.meals[m.k].food) + '</li>';
      }).join("");
      var tally = FLJ.dailyTotals(j, J.common.tally).filter(function (t) { return e.tally[t.k]; }).map(function (t) { return t.label + " " + e.tally[t.k]; }).join("・");
      rows += '<div class="dayrow detail"><div class="drhead"><span class="dname">' + esc(FLJ.shortDate(ds)) + '</span>' +
        '<span class="chip">🍽 ' + FLJ.mealsDone(e, j) + '/' + j.meals.length + '</span><span class="chip">💧 ' + e.water + '/' + CUPS + '</span>' +
        '<span class="chip">🥬 ' + (e.tally.veg || 0) + '</span>' + (mins ? '<span class="chip">🏃 ' + mins + ' 分</span>' : "") +
        (hrs != null ? '<span class="chip">😴 ' + hrs + ' 時</span>' : "") + (e.mood.pick ? '<span class="emo" title="' + esc(e.mood.pick) + '">' + (MOOD_EMOJI[e.mood.pick] || "") + '</span>' : "") + '</div>' +
        (meals ? '<ul class="dmeals">' + meals + '</ul>' : "") + coachMealPhotos(ds, j) +
        (tally ? '<div class="hint">份數：' + esc(tally) + '</div>' : "") +
        (e.exercise.length ? '<div class="hint">運動：' + esc(e.exercise.map(function (x) { return (x.item || FLJ.EX_TYPES[x.type]) + (x.min ? " " + x.min + " 分" : ""); }).join("、")) + '</div>' : "") +
        (e.supplement ? '<div class="hint">營養素：' + esc(e.supplement) + '</div>' : "") +
        (e.mood.note ? '<div class="note">「' + esc(e.mood.note) + '」</div>' : "") + '</div>';
    }
    return '<section class="card"><h2>每天的紀錄</h2>' + nav + '<div class="days">' + rows + '</div></section>';
  }

  function coachMealPhotos(date, journal) {
    var ids = C.st.mealIds[date];
    if (!ids) return "";
    var meals = journal.meals.filter(function (m) { return !!ids[m.k]; });
    if (!meals.length) return "";
    var item = C.st.mealThumbs[date];
    var open = item && item.open;
    var h = '<div class="coach-meal-photos"><button type="button" class="link" data-act="mealPhotos" data-date="' + date +
      '" aria-expanded="' + !!open + '" aria-controls="coach-meal-photos-' + date + '">' + (open ? "收起餐照" : "餐照 " + meals.length + " 張") + '</button>';
    h += '<div id="coach-meal-photos-' + date + '"' + (open ? "" : " hidden") + '>';
    if (!open) return h + '</div></div>';
    if (item.loading) return h + '<p class="hint" role="status">餐照載入中…</p></div></div>';
    if (item.error) return h + '<button type="button" class="link" data-act="retryMealPhotos" data-date="' + date + '">餐照讀取失敗，點此重試</button></div></div>';
    var shown = meals.map(function (m) {
      var src = item.thumbs[m.k];
      if (!src) return "";
      return '<figure><button type="button" class="meal-thumb" data-act="viewMealPhoto" data-date="' + date + '" data-k="' + esc(m.k) +
        '" aria-label="放大' + esc(m.name) + '餐照"><img src="' + src + '" alt="" decoding="async"></button><figcaption>' + esc(m.name) + '</figcaption></figure>';
    }).join("");
    return h + (shown ? '<div class="coach-meal-thumbs">' + shown + '</div>' : '<p class="hint">這天的餐照已更新或移除</p>') + '</div></div>';
  }

  function showCoachMealThumbs(date, toggle) {
    var student = C.st, ids = student.mealIds[date];
    if (!ids) return;
    var item = student.mealThumbs[date] || (student.mealThumbs[date] = { open: false });
    if (toggle) item.open = !item.open;
    function paint() {
      if (C.screen === "student" && C.st === student) {
        var active = document.activeElement;
        var focused = active && active.getAttribute("data-date") === date;
        render();
        if (focused) {
          var button = app.querySelector('[data-act="mealPhotos"][data-date="' + date + '"]');
          if (button) button.focus({ preventScroll: true });
        }
      }
    }
    if (!item.open || item.loading || item.thumbs) { paint(); return; }
    item.loading = true; item.error = false;
    paint();
    API.call("coachMealPhotoThumbs", { cohortId: C.ov.cohort.id, sub: student.sub, date: date, meals: Object.keys(ids) }).then(function (r) {
      item.thumbs = {};
      Object.keys(ids).forEach(function (key) {
        var raw = r.thumbs && r.thumbs[key], version = r.photoIds && r.photoIds[key];
        if (raw && version === ids[key]) item.thumbs[key] = FLJ.safePhoto("data:image/jpeg;base64," + raw);
      });
    }).catch(function () { item.error = true; }).finally(function () { item.loading = false; paint(); });
  }

  function showCoachMealPhoto(date, key) {
    var student = C.st, item = student.mealThumbs[date], cohort = C.ov.cohort;
    if (!item || !item.thumbs || !item.thumbs[key]) return;
    var journal = FLJ.journalFor(J.journals, FLJ.weekOf(FLJ.dayIndex(cohort.week0, date)), cohort.schedule);
    var meal = journal && journal.meals.find(function (m) { return m.k === key; });
    if (!meal) return;
    var id = student.mealIds[date][key], dialog = document.createElement("dialog");
    dialog.className = "meal-photo-dialog";
    dialog.setAttribute("aria-label", meal.name + "餐照");
    dialog.innerHTML = '<header><b>' + esc(FLJ.shortDate(date) + " " + meal.name) + '</b><button type="button" class="btn ghost">關閉</button></header><p role="status">載入大圖中…</p>';
    dialog.querySelector("button").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("close", function () { dialog.remove(); });
    document.body.appendChild(dialog);
    dialog.showModal();
    API.call("coachMealPhoto", { cohortId: cohort.id, sub: student.sub, date: date, meal: key }).then(function (r) {
      if (!dialog.isConnected) return;
      var src = FLJ.safePhoto("data:image/jpeg;base64," + r.data);
      if (!src || r.photoId !== id) throw new Error("照片已更新或移除");
      var image = document.createElement("img");
      image.alt = meal.name + "餐照"; image.src = src;
      dialog.querySelector("p").replaceWith(image);
    }).catch(function () { if (dialog.isConnected) dialog.querySelector("p").textContent = "大圖暫時無法開啟，請重新開啟學生日誌後再試"; });
  }

  function cWeeks(cw) {
    var rows = "";
    for (var k = cw; k >= 0; k--) {
      var s = statsOf(k);
      rows += '<tr' + (k === C.st.week ? ' class="sel"' : "") + '><th scope="row"><button class="link" data-act="sweek" data-w="' + k + '">' + k + '</button></th><td>' + s.rec + '/' + s.days + '</td><td>' + s.waterOk + '</td><td>' + s.vegOk + '</td><td>' +
        (s.avgSleep != null ? s.avgSleep : "－") + '</td><td>' + s.exMin + '</td><td>' + (s.mealsRate != null ? s.mealsRate + "%" : "－") + '</td></tr>';
    }
    return '<section class="card"><h2>每週達成</h2><div class="tscroll"><table class="rtable"><thead><tr><th scope="col">週</th><th scope="col">記錄</th><th scope="col">💧達標</th><th scope="col">🥬達標</th><th scope="col">平均睡</th><th scope="col">運動分</th><th scope="col">餐點</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function cMeasures() {
    var ms = C.st.measures;
    if (!ms.length) return '<section class="card"><h2>量身紀錄</h2><p class="hint">還沒有量身紀錄</p></section>';
    var head = '<tr><th scope="col">週</th>' + FLJ.MEASURES.map(function (m) { return '<th scope="col">' + esc(m.label) + (m.unit ? '<small>' + esc(m.unit) + '</small>' : "") + '</th>'; }).join("") + '</tr>';
    var rows = ms.map(function (x) {
      return '<tr><th scope="row">' + x.week + '</th>' + FLJ.MEASURES.map(function (m) { return '<td>' + fmt(m, x.v[m.k]) + '</td>'; }).join("") + '</tr>';
    }).join("");
    var sum = C.st.sum.m;
    rows += '<tr class="total"><th scope="row">比第一次</th>' + FLJ.MEASURES.map(function (m) {
      var r = sum[m.k]; return '<td>' + (r && r.d != null ? delta(m, r.d, r.p) : "－") + '</td>';
    }).join("") + '</tr>';
    return '<section class="card"><h2>量身紀錄</h2><div class="tscroll"><table class="rtable mtable"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function cPhotos() {
    var ph = C.st.photos;
    if (!ph.length) return '<section class="card"><h2>身形照片</h2><p class="hint">還沒有照片</p></section>';
    var weeks = Array.from(new Set(ph.map(function (x) { return x.week; }))).sort(function (a, b) { return a - b; });
    var first = weeks[0], last = weeks[weeks.length - 1];
    function get(w, k) { return ph.filter(function (x) { return x.week === w && x.pose === k; })[0]; }
    function fig(w, p) {
      var x = get(w, p.k);
      if (!x) return '<figure class="nofig"><div>沒有拍</div><figcaption>第 ' + w + ' 週</figcaption></figure>';
      return '<figure><button data-act="view" data-w="' + w + '" data-p="' + p.k + '" aria-label="放大第 ' + w + ' 週' + p.label + '"><img src="' + FLJ.safePhoto("data:image/jpeg;base64," + x.thumb) + '" alt=""></button><figcaption>第 ' + w + ' 週・' + esc(FLJ.shortDate(x.date)) + '</figcaption></figure>';
    }
    var h = '<section class="card"><h2>身形照片</h2>';
    FLJ.POSES.forEach(function (p) {
      h += '<h3 class="ph3">' + p.label + '</h3><div class="pair">' + fig(first, p) + (weeks.length > 1 ? fig(last, p) : "") + '</div>';
    });
    return h + '</section>';
  }

  function vViewer() {
    var v = C.viewer, x = C.st.photos.filter(function (y) { return y.week === v.w && y.pose === v.p; })[0], key = v.w + "|" + v.p;
    if (!x) return "";
    return '<div class="viewer" role="dialog" aria-modal="true"><div class="vbar"><b>' + esc(C.st.profile.name || "") + '・第 ' + v.w + ' 週・' + FLJ.poseOf(v.p).label + '</b><button class="link light" data-act="closeView">關閉</button></div>' +
      '<div class="vimg"><img id="vimg" src="' + FLJ.safePhoto(C.st.full[key] || "data:image/jpeg;base64," + x.thumb) + '" alt=""></div></div>';
  }
  function loadFull() {
    var v = C.viewer, key = v.w + "|" + v.p;
    if (C.st.full[key]) return;
    API.call("coachPhoto", { cohortId: C.ov.cohort.id, sub: C.st.sub, week: v.w, pose: v.p }).then(function (r) {
      C.st.full[key] = FLJ.safePhoto("data:image/jpeg;base64," + r.data);
      if (!C.st.full[key]) throw new Error("照片格式不正確");
      var img = document.getElementById("vimg"); if (img && C.viewer && C.viewer.w === v.w && C.viewer.p === v.p) img.src = C.st.full[key];
    }).catch(function () {
      var notice = document.getElementById("photoNotice");
      if (!notice) { notice = document.createElement("p"); notice.id = "photoNotice"; notice.className = "photo-notice"; notice.setAttribute("role", "alert"); app.appendChild(notice); }
      notice.textContent = "大照片暫時下載不了，請關閉照片後再打開試一次";
    });
  }

  /* ---------- 匯出 CSV（Excel 打得開，有 BOM 中文才不會亂碼） ---------- */
  function csv(rows) {
    return "﻿" + rows.map(function (r) {
      return r.map(function (v) {
        v = v == null ? "" : String(v);
        if (/^[=+\-@]/.test(v) && !/^[+-]?\d+(\.\d+)?%?$/.test(v)) v = "'" + v; // 防公式注入，正負數照常
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(",");
    }).join("\r\n");
  }
  function download(name, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function sgn(n, pct) { return n == null ? "" : (n > 0 ? "+" : "") + (pct ? n.toFixed(1) + "%" : n); }
  function studentNo(s) {
    var text = C.ov.cohort.id + "|" + s.sub, hash = 2166136261;
    for (var i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return ("00000000" + (hash >>> 0).toString(16)).slice(-6);

  }
  function exportPeople() {
    var o = C.ov, c = o.cohort, KEYS = FLJ.MEASURES.map(function (m) { return m.k; });
    var head = ["梯次", "學員編號", "姓名", "性別", "生日", "開課時年齡", "身高（公分）", "加入日期", "記錄天數", "量身次數", "照片張數"];
    KEYS.forEach(function (k) { var m = mOf(k), u = m.unit ? "（" + m.unit + "）" : ""; head.push("第一次" + m.label + u, "最後" + m.label + u, m.label + "變化", m.label + "變化%"); });
    var rows = [head].concat(o.students.map(function (s) {
      var r = [c.name, studentNo(s), s.name, s.sex, s.birthday, age(s.birthday, c.week0), s.height, s.joinedAt, s.recDays, s.measuredWeeks.length, s.photoCount];
      KEYS.forEach(function (k) { var x = s.m[k]; r.push(x ? x.first : "", x ? x.last : "", x ? sgn(x.d) : "", x ? sgn(x.p, true) : ""); });
      return r;
    }));
    download(c.id + "_學員資料表_" + C.today + ".csv", csv(rows));
  }
  function exportMeasures() {
    var o = C.ov, c = o.cohort;
    var head = ["梯次", "學員編號", "姓名", "第幾週", "量測日期"].concat(FLJ.MEASURES.map(function (m) { return m.label + (m.unit ? "（" + m.unit + "）" : ""); }));
    var rows = [head];
    o.students.forEach(function (s) {
      for (var w = 0; w <= 12; w++) {
        var x = s.measures.filter(function (m) { return m.week === w; })[0];
        rows.push([c.name, studentNo(s), s.name, w, x ? x.date : ""].concat(FLJ.MEASURES.map(function (m) { return x && x.v[m.k] != null ? x.v[m.k] : ""; })));
      }
    });
    download(c.id + "_量測總表_" + C.today + ".csv", csv(rows));
  }

  /* ---------- 操作 ---------- */
  app.addEventListener("click", function (ev) {
    if (!window.FLJ_COACH.on) return;
    var b = ev.target.closest("[data-act]");
    if (!b || b.disabled) return;
    var a = b.getAttribute("data-act");
    switch (a) {
      case "reload": location.reload(); return;
      case "home": C.created = null; return home();
      case "cohort": return openCohort(b.getAttribute("data-id"));
      case "student": return openStudent(b.getAttribute("data-sub"));
      case "sort": C.sort = b.getAttribute("data-k"); render(); return;
      case "sweek": C.st.week = Number(b.getAttribute("data-w")); render(); return;
      case "mealPhotos": return showCoachMealThumbs(b.getAttribute("data-date"), true);
      case "retryMealPhotos": return showCoachMealThumbs(b.getAttribute("data-date"), false);
      case "viewMealPhoto": return showCoachMealPhoto(b.getAttribute("data-date"), b.getAttribute("data-k"));
      case "view": C.viewer = { w: Number(b.getAttribute("data-w")), p: b.getAttribute("data-p") }; render(); return;
      case "closeView": C.viewer = null; render(); return;
      case "exportPeople": return exportPeople();
      case "exportMeasures": return exportMeasures();
      case "copy":
        var link = b.getAttribute("data-link");
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { b.textContent = "已複製"; }, function () {
          var inp = b.previousElementSibling; inp.select(); b.textContent = "請長按複製";
        });
        return;
    }
  });
  app.addEventListener("submit", function (ev) {
    if (!window.FLJ_COACH.on) return;
    ev.preventDefault();
    var fd = new FormData(ev.target), btn = ev.target.querySelector("[type=submit]");
    var f = { id: String(fd.get("id") || "").trim(), name: String(fd.get("name") || "").trim(), week0: String(fd.get("week0") || ""), bodyStart: String(fd.get("bodyStart") || ""), endDate: String(fd.get("endDate") || "") };
    C.newForm = f; btn.disabled = true;
    API.call("createCohort", f).then(function (c) {
      C.newForm = null; C.formErr = ""; C.created = c; C.cohorts = [c].concat(C.cohorts); render();
    }, function (e) { C.formErr = (e && e.message) || "建立失敗"; render(); });
  });
  document.addEventListener("keydown", function (ev) { if (window.FLJ_COACH.on && ev.key === "Escape" && C.viewer) { C.viewer = null; render(); } });

  window.FLJ_COACH = { on: false, start: function (api) { this.on = true; start(api); } };
})();
