/* 全新生活日誌：畫面與操作（M1：加入梯次、基本資料、今天的日誌、補記；M2：量身、身形照片；M3：回顧） */
(function () {
  "use strict";
  var API = window.FLJ_API, J = window.FLJ_JOURNALS, app = document.getElementById("app");
  var loadingMarkup = app.innerHTML;
  var TALLY = J.common.tally;
  var S = { screen: "loading" };
  var mealPhotos, mealDrafts = new Map(), mealObserver, mealPhotoInput, mealPhotoPick;
  var saveTimer = null, retryTimer = null, noticeTimer = null, queue = Promise.resolve(), dirty = false;
  var pending = {}, records = {}, owner = "", draining = false, storageWarn = "";
  var STORE = "flj-draft-v2|", RETAIN = 14 * 86400000;
  function recordKey(cid, kind, date) { return STORE + encodeURIComponent(owner) + "|" + encodeURIComponent(cid) + "|" + kind + "|" + date; }
  function writeRecord(key, value) {
    value.touched = Date.now(); records[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { storageWarn = "手機儲存空間不足，請保持頁面開啟並重新傳送"; }
  }
  function restoreRecords() {
    try {
      Object.keys(localStorage).forEach(function (key) {
        if (key.indexOf(STORE) !== 0) return;
        var r;
        try { r = JSON.parse(localStorage.getItem(key)); } catch (e) {}
        if (!r || !r.touched || Date.now() - r.touched > RETAIN) { localStorage.removeItem(key); return; }
        if (key.indexOf(STORE + encodeURIComponent(owner) + "|") !== 0) return;
        records[key] = r;
        if (r.pending) pending[key] = r;
      });
    } catch (e) { storageWarn = "手機無法保存草稿，請保持頁面開啟直到同步完成"; }
  }
  function dayRecord() {
    var key = recordKey(S.cohort.id, "day", S.date);
    return records[key] || { cid: S.cohort.id, date: S.date, forms: { meals: {} } };
  }
  function persistDay(send) {
    if (!owner || !S.cohort || !S.date || !S.entry) return;
    var key = recordKey(S.cohort.id, "day", S.date), r = dayRecord();
    if (send || r.pending) r.entry = clone(S.entry); else delete r.entry;
    r.forms = S.forms || { meals: {} };
    if (send) {
      if (!r.pending && S.dayBase) r.base = clone(S.dayBase);
      r.version = Math.max(Date.now(), (r.version || 0) + 1); r.pending = true; pending[key] = r;
    }
    writeRecord(key, r); setStatus();
  }
  window.FLJ_PERSIST = function () { if (dirty) persistDay(true); else persistDay(false); readDraft(); };
  var MOOD_EMOJI = { "很有精神": "😄", "還不錯": "🙂", "普通": "😐", "有點累": "😪", "很疲憊": "😫" };

  // 教練後台（?coach=1）用自己的畫面，這裡的操作都不掛上去
  if (new URLSearchParams(location.search).get("coach") === "1" && window.FLJ_COACH) { window.FLJ_COACH.start(API); return; }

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
  var STARTUP_CACHE = "flj-journal-cache-v1|", startupCache, startupRequest, startupWanted;
  function cacheKey(id) { return STARTUP_CACHE + (API.demo ? "demo|" : "line|") + encodeURIComponent(id); }

  function routeCohort(b, wanted) {
    var joined = b.enrollments || [], target = b.cohort || null;
    if (target) return joined.find(function (c) { return c.id === target.id; }) || null;
    return joined.find(function (c) { return c.id === wanted; }) ||
      joined.slice().sort(function (a, z) { return a.week0 < z.week0 ? 1 : -1; })[0] || null;
  }

  function setOwner(id) {
    if (id === owner) return;
    owner = id || ""; records = {}; pending = {}; mealPhotos = null;
    mealPhotoPick = null; mealDrafts.clear();
    if (owner) restoreRecords();
  }

  function saveStartupCache() {
    if (startupCache && owner === startupCache.sub) lsSet(cacheKey(owner), JSON.stringify(startupCache));
  }

  function rememberStartup(b, wanted) {
    var c = routeCohort(b, wanted);
    if (!b.sub || !b.profile || !c || !b.week || b.week.cohortId !== c.id) {
      startupCache = null;
      try { if (owner) localStorage.removeItem(cacheKey(owner)); } catch (e) {}
      return;
    }
    startupCache = {
      sub: b.sub, profile: true, today: b.today, cohort: c, enrollments: [c],
      mealPhotos: b.mealPhotos === true, isCoach: b.isCoach === true, week: clone(b.week), updated: Date.now()
    };
    saveStartupCache();
  }

  function itemInStartup(cid, date) {
    return startupCache && startupCache.week.cohortId === cid && startupCache.week.days.find(function (x) { return x.date === date; });
  }

  function loadStartupCache(id, wanted) {
    if (!id) return null;
    try {
      var b = JSON.parse(lsGet(cacheKey(id)));
      if (!b || b.sub !== id || Date.now() - b.updated > RETAIN || !b.cohort || !b.week ||
          b.week.cohortId !== b.cohort.id || (wanted && b.cohort.id !== wanted)) return null;
      var today = API.demo ? FLJ.todayStr() : new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format();
      var end = FLJ.courseEnd(b.cohort), date = today < end ? today : end;
      if (!b.week.days.some(function (x) { return x.date === date; })) {
        var prior = b.week.days.filter(function (x) { return x.date < date; }).map(function (x) { return x.date; }).sort().pop();
        if (!prior) return null;
        b.cachedDate = prior;
      }
      b.today = today;
      return b;
    } catch (e) { return null; }
  }

  function start() {
    API.init().then(function () {
      var qs = new URLSearchParams(location.search);
      startupWanted = qs.get("c") || lsGet("flj-cohort") || (API.demo ? "demo" : "");
      var id = API.cacheOwner(), cached = loadStartupCache(id, startupWanted);
      if (cached) {
        setOwner(id);
        startupCache = clone(cached);
        S.cachedStartup = true;
        route(cached, startupWanted);
      }
      refreshStartup();
    }).catch(showError);
  }

  function refreshStartup() {
    if (startupRequest) return;
    S.startupError = ""; setStatus();
    startupRequest = API.call("bootstrap", { cohortId: startupWanted }).then(function (b) {
      var current = S.cohort, c = routeCohort(b, startupWanted);
      var wasCached = S.cachedStartup && b.sub === owner;
      setOwner(b.sub || (API.demo ? "Udemo-me" : ""));
      rememberStartup(b, startupWanted);
      S.cachedStartup = false;
      if (wasCached && current && c && c.id === current.id && b.profile && b.week &&
          current.week0 === c.week0 && JSON.stringify(current.schedule) === JSON.stringify(c.schedule) && S.today === b.today) {
        var canReadPhotos = S.boot.mealPhotos === true, previewDate = S.boot.cachedDate;
        S.boot = b; S.cohort = c;
        if (canReadPhotos !== (b.mealPhotos === true)) ensureMealPhotos();
        if (b.week.cohortId === c.id && !S.freshWeeks[b.week.week]) absorbWeek(b.week, true);
        if (S.screen === "day" && S.date && S.loaded[wkOf(S.date)]) {
          var active = document.activeElement;
          if (previewDate === S.date && S.date !== S.maxDate && S.loaded[wkOf(S.maxDate)] &&
              !S.editing && !S.exForm && !pending[recordKey(c.id, "day", S.date)] &&
              !(app.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) && !document.querySelector("dialog[open]")) {
            showDay(S.maxDate);
          } else {
            setDayEntry(S.date);
            paintRefreshedDay();
          }
        } else if (S.screen === "week" || S.screen === "review") render();
        drain(); setStatus();
        return;
      }
      if (current) { S.date = null; S.entry = null; dirty = false; }
      route(b, startupWanted);
      drain(); setStatus();
    }).catch(function (error) {
      if (S.cachedStartup && error && error.code === "network") {
        S.startupError = "已顯示本機日誌，重新連線後可更新"; setStatus(); return;
      }
      if (S.cachedStartup) {
        S.cachedStartup = false;
        try { localStorage.removeItem(cacheKey(owner)); } catch (e) {}
        startupCache = null; S.date = null; S.entry = null; dirty = false;
      }
      showError(error);
    }).finally(function () { startupRequest = null; });
  }

  function route(b, wanted) {
    S.boot = b; S.today = b.today;
    setOwner(b.sub || (API.demo ? "Udemo-me" : ""));
    var joined = b.enrollments || [];
    var target = b.cohort || null;
    if (target && !joined.some(function (x) { return x.id === target.id; })) {
      S.pendingJoin = target;
      return go(b.profile ? "join" : "profile");
    }
    if (!b.profile) return go("profile");
    var c = routeCohort(b, wanted);
    if (!c) return go(wanted && !target ? "badlink" : "nocohort");
    openCohort(c);
  }

  function ensureMealPhotos() {
    if (!API.demo && S.boot.mealPhotos !== true) { mealPhotos = null; return; }
    if (!mealPhotos && owner) {
      mealPhotos = FLJ_MEAL_PHOTOS.create(API, owner, function (cid, date) {
        return !!pending[recordKey(cid, "day", date)];
      }, refreshMealPhotos);
      mealPhotos.init().then(function () { refreshMealPhotos(); mealPhotos.sync(); }).catch(function () {});
    }
  }

  function openCohort(c) {
    S.cohort = c; lsSet("flj-cohort", c.id);
    ensureMealPhotos();
    S.cache = {}; S.loaded = {}; S.freshWeeks = {}; S.prevBefore = {};
    S.mDraft = null;
    S.allLoaded = false; S.body = {}; S.full = {}; S.extraWeeks = []; S.viewer = null; S.uploading = {};
    var last = FLJ.courseEnd(c);
    S.maxDate = S.today < last ? S.today : last;
    if (S.today < c.week0) return go("before");
    // 啟動時後端已經順便帶回這一週，不用再問一次
    if (S.boot.week && S.boot.week.cohortId === c.id) { absorbWeek(S.boot.week); S.boot.week = null; }
    loadDay((S.cachedStartup && S.boot.cachedDate) || S.maxDate);
    drain();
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

  // Compare the saved draft with its starting value before applying changes onto server data.
  function rebaseEntry(base, draft, remote) {
    if (JSON.stringify(base) === JSON.stringify(draft)) return remote;
    if (!base || !draft || typeof base !== "object" || typeof draft !== "object" ||
        Array.isArray(base) || Array.isArray(draft)) return draft;
    var result = {}, newer = remote && typeof remote === "object" && !Array.isArray(remote) ? remote : {};
    new Set(Object.keys(base).concat(Object.keys(draft), Object.keys(newer))).forEach(function (k) {
      var value = rebaseEntry(base[k], draft[k], newer[k]);
      if (value !== undefined) result[k] = value;
    });
    return result;
  }

  function absorbWeek(r, rebase) {
    (r.days || []).forEach(function (x) {
      var key = recordKey(S.cohort.id, "day", x.date), local = records[key];
      var journal = FLJ.journalFor(J.journals, wkOf(x.date), S.cohort.schedule);
      if (rebase && local && local.pending && local.base && journal) {
        var fresh = FLJ.cleanEntry(x.entry || FLJ.emptyEntry(), journal, TALLY);
        local.entry = FLJ.cleanEntry(rebaseEntry(local.base, local.entry, fresh), journal, TALLY);
        local.base = fresh;
        writeRecord(key, local);
      }
      S.cache[x.date] = local && local.entry ? clone(local.entry) : x.entry;
      if (mealPhotos && journal) mealPhotos.absorb(S.cohort.id, x.date, journal.meals, x.mealPhotos);
    });
    S.loaded[r.week] = true;
    if (!S.cachedStartup || rebase) S.freshWeeks[r.week] = true;
    S.prevBefore[r.week] = r.prevSleep || null;
  }

  function fetchWeek(w) {
    var cid = S.cohort.id;
    return API.call("getWeek", { cohortId: cid, week: w }).then(function (r) {
      if (!S.cohort || S.cohort.id !== cid) return false;
      absorbWeek(r); S.freshWeeks[w] = true; return true;
    });
  }

  function loadDay(date) {
    flush(); // 在背景存前一天，不用等
    if (S.loaded[wkOf(date)]) return showDay(date);
    S.screen = "loading"; render();
    fetchWeek(wkOf(date)).then(function (ok) { if (ok) showDay(date); }).catch(showError);
  }

  function setDayEntry(date) {
    var saved = S.cache[date];
    S.journal = FLJ.journalFor(J.journals, wkOf(date), S.cohort.schedule);
    var local = records[recordKey(S.cohort.id, "day", date)];
    S.entry = FLJ.cleanEntry(local && local.entry ? clone(local.entry) : saved || FLJ.emptyEntry(), S.journal, TALLY);
    if (local && local.entry) S.cache[date] = clone(S.entry);
    var prev = saved || (local && local.entry) ? null : prevSleepFor(date);
    if (prev) S.entry.sleep = { bed: prev.bed, wake: prev.wake };
    S.dayBase = local && local.pending ? local.base || null : clone(S.entry);
  }

  function paintRefreshedDay(focusSelector) {
    var focus = document.activeElement;
    S.repaintDay = !!(S.clockPicker && S.clockPicker.open) || (app.contains(focus) && /^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName));
    if (!S.repaintDay) render(focusSelector);
  }

  function showDay(date) {
    S.date = date; S.repaintDay = false;
    setDayEntry(date);
    var local = records[recordKey(S.cohort.id, "day", date)];
    S.forms = local && local.forms ? local.forms : { meals: {} };
    S.forms.meals = S.forms.meals || {};
    S.editing = Object.keys(S.forms.meals)[0] || null; S.exForm = S.forms.ex || null;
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
    dirty = true;
    S.cache[S.date] = clone(S.entry);
    persistDay(true);
    if (S.screen === "day") updateDayChecklist();
    clearTimeout(saveTimer); saveTimer = setTimeout(flush, 1500);
  }
  function flush() {
    clearTimeout(saveTimer);
    if (dirty) { persistDay(true); dirty = false; }
    return drain();
  }
  function drain() {
    if (draining || !owner || S.cachedStartup || navigator.onLine === false) return queue;
    var keys = Object.keys(pending);
    if (!keys.length) { if (mealPhotos) mealPhotos.sync(); return queue; }
    clearTimeout(retryTimer);
    draining = true;
    S.syncError = "";
    var retryNetwork = false;
    queue = keys.reduce(function (chain, key) {
      return chain.then(function () {
        var r = pending[key]; if (!r) return;
        var version = r.version, entry = clone(r.entry);
        return API.call("saveDay", { cohortId: r.cid, date: r.date, entry: entry, version: version }).then(function (result) {
          var current = pending[key];
          if (current && current.version === version) {
            if (result.stale && result.entry && result.version > version) {
              var based = current.base && rebaseEntry(current.base, entry, result.entry);
              if (!based) {
                S.syncError = "雲端有較新的日誌，本機修改已保留，請重新開啟後確認";
                setStatus(); return;
              }
              if (JSON.stringify(based) !== JSON.stringify(result.entry)) {
                current.entry = based; current.base = clone(result.entry); current.version = result.version + 1;
                writeRecord(key, current);
                if (S.cohort && S.cohort.id === r.cid) {
                  S.cache[r.date] = clone(based);
                  if (S.screen === "day" && S.date === r.date && !dirty) { setDayEntry(S.date); paintRefreshedDay(); }
                }
                return;
              }
            }
            delete pending[key]; current.pending = false; delete current.entry; delete current.base;
            writeRecord(key, current);
            var cached = itemInStartup(r.cid, r.date), serverEntry = result.entry || entry;
            if (cached) { cached.entry = clone(serverEntry); saveStartupCache(); }
            if (S.cohort && S.cohort.id === r.cid && S.date === r.date) S.dayBase = clone(serverEntry);
            if (result.stale && S.cohort && S.cohort.id === r.cid) {
              S.cache[r.date] = result.entry;
              if (S.screen === "day" && S.date === r.date && !dirty) {
                S.entry = FLJ.cleanEntry(result.entry, S.journal, TALLY); paintRefreshedDay();
              }
              S.syncNotice = "已載入較新的紀錄";
              clearTimeout(noticeTimer);
              noticeTimer = setTimeout(function () { S.syncNotice = ""; setStatus(); }, 4000);
            }
          }
          setStatus();
        }, function (e) {
          if (e && e.code === "network") retryNetwork = true;
          else S.syncError = (e && e.message) || "同步失敗，請重試";
          setStatus();
        });
      });
    }, Promise.resolve()).then(function () {
      draining = false; setStatus();
      if (mealPhotos) mealPhotos.sync();
      // 儲存期間若又有修改，優先送最新版；暫時斷線時，等網路恢復或稍後再試。
      if (Object.keys(pending).some(function (key) { return keys.indexOf(key) < 0 || pending[key].version > started[key]; })) return drain();
      if (retryNetwork && navigator.onLine !== false) retryTimer = setTimeout(retry, 10000);
    });
    var started = {}; keys.forEach(function (key) { started[key] = pending[key].version; });
    return queue;
  }
  function retry() {
    if (S.cachedStartup && !startupRequest) refreshStartup();
    flush();
  }
  function retryMealPhotos() {
    if (mealPhotos) mealPhotos.sync(true);
    setStatus();
  }
  function setStatus() {
    var hasPending = Object.keys(pending).length > 0;
    var photoSync = mealPhotos && mealPhotos.syncState(), photoPending = photoSync && photoSync.pending;
    var bar = document.getElementById("syncBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "syncBar";
      bar.className = "sync-bar";
      bar.hidden = true;
      bar.innerHTML = '<span role="status"></span><span class="sync-fox-track" aria-hidden="true" hidden>' +
        '<span class="sync-fox-line"></span>' + fox("run") + '</span>' +
        '<button type="button" class="btn ghost" hidden>重試</button>';
      bar.lastChild.addEventListener("click", function () { retry(); retryMealPhotos(); });
      document.body.appendChild(bar);
    }
    var syncError = (hasPending && S.syncError) || (photoSync && photoSync.failed && "餐照尚未同步，請重試");
    var working = hasPending || photoPending;
    var startup = S.cachedStartup && (S.startupError || "已顯示本機日誌，背景更新中");
    bar.hidden = !working && !startup && !storageWarn && !S.syncNotice;
    var progress = navigator.onLine === false ? "等待網路，可繼續填寫" : "同步中";
    var text = storageWarn || syncError || (S.cachedStartup && S.startupError) || (working ? progress : startup || S.syncNotice || "");
    if (bar.firstChild.textContent !== text) bar.firstChild.textContent = text;
    bar.children[1].hidden = text !== "同步中";
    bar.lastChild.hidden = !syncError && !(S.cachedStartup && S.startupError);
    document.body.classList.toggle("has-pending", !bar.hidden);
  }

  /* ---------- 畫面 ---------- */
  function render(focusSelector) {
    var v = { loading: vLoading, error: vError, profile: vProfile, join: vJoin, nocohort: vNoCohort, badlink: vBadLink, before: vBefore, day: vDay, week: vWeek, review: vReview, measure: vMeasure, photos: vPhotos, compare: vCompare }[S.screen];
    var tab = S.screen === "before" && FLJ.bodyWeekNow(S.cohort, S.today) >= 0 ? "log" : TAB_OF[S.screen], html = v();
    var isCoach = S.boot && S.boot.isCoach === true && S.screen !== "loading";
    if (tab || isCoach) html += tabs(tab, isCoach);
    if (S.viewer && (S.screen === "photos" || S.screen === "compare")) html += vViewer();
    app.className = tab || isCoach ? "has-tabs" : "";
    app.innerHTML = html;
    watchMealPhotos();
    if (S.screen === "day") updateDayChecklist();
    if (S.screen === "compare" || S.viewer) loadVisibleFull();
    setStatus();
    var f = focusSelector && app.querySelector(focusSelector); if (f) f.focus();
  }

  function vLoading() { return loadingMarkup; }

  function vError() {
    return '<div class="center"><div class="card msg"><h2>暫時打不開</h2><p>' + esc(S.error) +
      '</p><button class="btn" data-act="reload">重新整理</button></div></div>';
  }

  function fox(pose) {
    return '<span class="fox fox-' + esc(pose) + '" aria-hidden="true">' +
      (pose === "sleep" ? '<span class="fox-dream"><i>z</i><i>z</i><i>z</i></span>' : "") + '</span>';
  }

  function heroTitle(title, sub, pose) {
    var text = '<div class="small">' + esc(sub || "") + '</div><h1>' + esc(title) + '</h1>';
    return pose ? '<div class="fox-heading"><div>' + text + '</div>' + fox(pose) + '</div>' : text;
  }

  function hero(title, sub, pose) {
    return '<header class="hero">' + heroTitle(title, sub, pose) + '</header>';
  }

  function vProfile() {
    var p = S.boot.profile || {}, name = p.name || S.boot.lineName || "";
    var sex = p.sex || "";
    function sx(v, label) { return '<label class="seg"><input type="radio" name="sex" value="' + v + '"' + (sex === v ? " checked" : "") + '><span>' + label + '</span></label>'; }
    return hero("歡迎加入", "全新生活日誌", "welcome") +
      '<main class="wrap"><form class="card form" data-form="profile">' +
      '<h2>基本資料</h2>' +
      '<label class="field"><span>姓名</span><input name="name" maxlength="30" required value="' + esc(name) + '" autocomplete="name"></label>' +
      '<label class="field"><span>生日</span><input name="birthday" type="date" value="' + esc(p.birthday || "") + '"></label>' +
      '<label class="field"><span>身高（公分）</span><input name="height" type="number" inputmode="decimal" min="50" max="250" step="0.1" value="' + esc(p.height || "") + '"></label>' +
      '<fieldset class="field"><legend>性別</legend><div class="segs">' + sx("女", "女") + sx("男", "男") + sx("", "不填") + '</div></fieldset>' +
      '<p class="err" id="formErr" role="alert"></p>' +
      '<button class="btn big" type="submit">' + (S.pendingJoin ? "下一步" : "儲存") + '</button></form></main>';
  }

  function vJoin() {
    var c = S.pendingJoin, bodyStart = FLJ.bodyStart(c);
    return hero("加入梯次", "全新生活日誌", "join") +
      '<main class="wrap"><div class="card msg"><h2>' + esc(c.name) + '</h2>' +
      (bodyStart < c.week0 ? '<p>量身與拍照從 <b>' + esc(FLJ.shortDate(bodyStart)) + '</b> 開放。</p>' : "") +
      '<p>第 0 週日誌從 <b>' + esc(FLJ.shortDate(c.week0)) + '</b> 開始，最後一天是 <b>' + esc(FLJ.shortDate(FLJ.courseEnd(c))) + '</b>。</p>' +
      '<button class="btn big" data-act="join">加入這一梯</button></div></main>';
  }

  function vNoCohort() {
    return hero("全新生活日誌", "") + '<main class="wrap"><div class="card msg"><h2>還沒加入梯次</h2><p>請從教練在群組分享的「加入連結」打開。</p></div></main>';
  }
  function vBadLink() {
    return hero("全新生活日誌", "") + '<main class="wrap"><div class="card msg"><h2>找不到這個梯次</h2><p>加入連結可能打錯了，請跟教練確認。</p></div></main>';
  }
  function vBefore() {
    var bodyStart = FLJ.bodyStart(S.cohort), journalStart = esc(FLJ.shortDate(S.cohort.week0));
    if (bodyStart < S.cohort.week0) {
      var isOpen = S.today >= bodyStart;
      return hero(S.cohort.name, "全新生活日誌") + '<main class="wrap"><section class="card msg"><h2>日誌 ' + journalStart + ' 開放</h2>' +
        (isOpen ? '<p>量身與照片會記在第 0 週。</p><div class="actions">' +
          '<button class="btn wide" data-act="tab" data-tab="measure">量身紀錄</button><button class="btn wide ghost" data-act="tab" data-tab="photos">身形照片</button></div>' :
          '<p>量身與拍照從 <b>' + esc(FLJ.shortDate(bodyStart)) + '</b> 開放。</p>') + '</section></main>';
    }
    var n = -FLJ.dayIndex(S.cohort.week0, S.today);
    return hero(S.cohort.name, "全新生活日誌") + '<main class="wrap"><div class="card msg"><h2>還有 ' + n + ' 天開始</h2><p>第 0 週從 <b>' +
      journalStart + '</b> 開始。</p></div></main>';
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
    h += '<main class="wrap">' + cDayChecklist();
    h += cSleep(e) + (j.extras || []).map(function (x) { return cExtra(x, e); }).join("") + cWater(e) + cMeals(j, e, isToday) + cTally(j, e) + cExercise(e) + cSupplement(e) + cMood(e);
    return h + '<p class="foot">' + esc(S.cohort.name) + (API.demo ? '・示範模式（資料只存在這支手機）' : "") + '</p></main>';
  }

  function daySections() {
    var e = S.entry, j = S.journal;
    function section(key, label, filled, optional) {
      return { key: key, label: label, state: filled ? "done" : optional ? "optional" : "pending" };
    }
    return [
      section("sleep", "作息", FLJ.sleepHours(e.sleep.bed, e.sleep.wake) != null),
      section("water", "喝水", e.water > 0),
      section("meals", "餐點", FLJ.mealsDone(e, j) > 0),
      section("tally", "總份數", visibleTally(j).some(function (t) { return e.tally[t.k] > 0; })),
      section("exercise", "運動", e.exercise.length > 0, true),
      section("mood", "心情", e.mood.pick || e.mood.note.trim(), true)
    ];
  }

  var DAY_STATE_TEXT = { pending: "待填", done: "已填", optional: "選填" };

  function cDayChecklist() {
    return '<nav class="card day-checklist" aria-labelledby="day-checklist-title"><h2 id="day-checklist-title">填寫清單</h2><div class="day-checklist-grid">' +
      daySections().map(function (s) {
        return '<button type="button" data-act="daySection" data-k="' + esc(s.key) + '" aria-controls="day-' + esc(s.key) + '" data-fill-state="' + s.state + '">' +
          '<b>' + esc(s.label) + '</b><span>' + DAY_STATE_TEXT[s.state] + '</span></button>';
      }).join("") + '</div></nav>';
  }

  function updateDayChecklist() {
    daySections().forEach(function (s) {
      var button = app.querySelector('[data-act="daySection"][data-k="' + s.key + '"]');
      if (button && button.getAttribute("data-fill-state") !== s.state) {
        button.setAttribute("data-fill-state", s.state);
        button.lastElementChild.textContent = DAY_STATE_TEXT[s.state];
      }
    });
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
    fetchWeek(w).then(function (ok) { if (ok) { go("week"); window.scrollTo(0, 0); } }).catch(showError);
  }

  function vWeek() {
    var w = S.week, c = S.cohort, j = FLJ.journalFor(J.journals, w, c.schedule);
    var first = FLJ.addDays(c.week0, w * 7), last = FLJ.addDays(first, 6), cw = curWeek();
    var end = FLJ.courseEnd(c);
    if (last > end) last = end;
    var h = '<header class="hero"><div class="small">' + esc(FLJ.shortDate(first)) + ' – ' + esc(FLJ.shortDate(last)) + '・' + esc(j.name) + '</div>' +
      '<h1>第 ' + w + ' 週總覽</h1>' +
      '<nav class="daynav" aria-label="換週">' +
      '<button data-act="week" data-w="' + (w - 1) + '"' + (w > 0 ? "" : " disabled") + '>‹ 上一週</button>' +
      '<button data-act="today">回到今天</button>' +
      '<button data-act="week" data-w="' + (w + 1) + '"' + (w < cw ? "" : " disabled") + '>下一週 ›</button></nav></header>';
    var rows = "";
    for (var d = 0; d < 7; d++) {
      var ds = FLJ.addDays(first, d), name = "週" + wdOf(ds);
      if (ds > last) break;
      if (ds > S.maxDate) { rows += '<div class="dayrow future"><span class="dname">' + name + '</span><span class="hint">還沒到</span></div>'; continue; }
      var e = S.cache[ds], chips;
      if (!e) chips = '<span class="hint">補記</span>';
      else {
        var mins = e.exercise.reduce(function (s, x) { return s + (Number(x.min) || 0); }, 0);
        chips = '<span class="chip">🍽 ' + FLJ.mealsDone(e, j) + '/' + j.meals.length + '</span>' +
          '<span class="chip">💧 ' + e.water + '/' + J.common.water.cups + '</span>' +
          '<span class="chip">🥬 ' + (e.tally.veg || 0) + '</span>' +
          (mins || e.exercise.length ? '<span class="chip">🏃 ' + (mins ? mins + " 分" : e.exercise.length + " 筆") + '</span>' : "") +
          (e.mood.pick ? '<span class="emo" aria-label="' + esc(e.mood.pick) + '">' + (MOOD_EMOJI[e.mood.pick] || "") + '</span>' : "");
      }
      rows += '<button class="dayrow' + (ds === S.today ? " today" : "") + '" data-act="openDay" data-d="' + ds + '" aria-label="打開' + name + '的日誌">' +
        '<span class="dname">' + name + '</span>' + chips + mealPhotoCount(ds, j, e) + '</button>';
    }
    return h + '<main class="wrap"><div class="days">' + rows + '</div></main>';
  }

  /* ---------- 下方分頁：日誌／量身／照片 ---------- */
  var TAB_OF = { day: "log", week: "log", review: "review", measure: "measure", photos: "photos", compare: "photos" };
  var TAB_ICONS = {
    log: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 17h14M9 8h6m-6 4h6"/>',
    review: '<path d="M4 4v16h16M8 16v-3m4 3V9m4 7V6"/>',
    measure: '<path d="m3 16 13-13 5 5-13 13zM7 12l2 2m1-5 2 2m1-5 2 2"/>',
    photos: '<path d="M4 7h4l2-3h4l2 3h4v12H4z"/><circle cx="12" cy="13" r="3"/>',
    coach: '<path d="M9 5H6v15h12V5h-3m-6-1h6v4H9zM9 12h6m-6 4h6"/>'
  };
  function tabs(on, isCoach) {
    function tabIcon(k) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true">' + TAB_ICONS[k] + '</svg>';
    }
    function t(k, label) {
      return '<button class="tab' + (on === k ? " on" : "") + '" data-act="tab" data-tab="' + k + '"' +
        (on === k ? ' aria-current="page"' : "") + '>' + tabIcon(k) + '<span>' + label + '</span></button>';
    }
    var journalTabs = on ? t("log", "日誌") +
      (S.today >= S.cohort.week0 ? t("review", "回顧") : "") + t("measure", "量身") + t("photos", "照片") : "";
    var coachTab = isCoach ? '<a class="tab" data-act="coach" href="' + esc(API.roleUrl(true)) + '">' +
      tabIcon("coach") + '<span>教練後台</span></a>' : "";
    return '<nav class="tabs" aria-label="切換頁面">' + journalTabs + coachTab + '</nav>';
  }

  function openTab(k) {
    if (S.today < S.cohort.week0) {
      if (k === "log") { go("before"); window.scrollTo(0, 0); return; }
      if (k === "review" || FLJ.bodyWeekNow(S.cohort, S.today) < 0) return;
    }
    if (k === "log") return loadDay(S.date || S.maxDate);
    flush();
    if (k === "review") return openReview();
    var measure = k === "measure", screen = measure ? "measure" : "photos";
    var part = measure ? "measures" : "photos";
    if (S.body[part]) { go(screen); window.scrollTo(0, 0); return; }
    go("loading");
    API.call(measure ? "getMeasures" : "getPhotos", { cohortId: S.cohort.id }).then(function (b) {
      S.body[part] = b[part];
      if (measure) { S.mWeek = FLJ.bodyWeekNow(S.cohort, S.today); S.mDraft = null; }
      else S.body.photoWeeks = b.photoWeeks;
      go(screen); window.scrollTo(0, 0);
    }).catch(showError);
  }
  function weekLast(w) { var d = FLJ.addDays(S.cohort.week0, w * 7 + 6); return d < S.maxDate ? d : S.maxDate; }

  /* ---------- 回顧（M3） ----------
   * 一次抓這一梯到今天的每一天；已經抓過的週保留手機上的（可能有還沒送到的修改） */
  function openReview() {
    if (S.allLoaded) { go("review"); window.scrollTo(0, 0); return; }
    go("loading");
    API.call("getAll", { cohortId: S.cohort.id }).then(function (r) {
      var got = {}; (r.days || []).forEach(function (x) { got[x.date] = x.entry; });
      for (var w = 0; w <= curWeek(); w++) {
        if (S.loaded[w]) continue;
        for (var d = 0; d < 7; d++) { var ds = FLJ.addDays(S.cohort.week0, w * 7 + d); if (ds <= S.maxDate) S.cache[ds] = got[ds] || null; }
        S.loaded[w] = true;
      }
      S.allLoaded = true; go("review"); window.scrollTo(0, 0);
    }).catch(showError);
  }
  function statsOf(w) {
    var first = FLJ.addDays(S.cohort.week0, w * 7), days = [];
    for (var d = 0; d < 7; d++) { var ds = FLJ.addDays(first, d); if (ds <= S.maxDate) days.push({ date: ds, entry: S.cache[ds] }); }
    return FLJ.weekStats(days, FLJ.journalFor(J.journals, w, S.cohort.schedule), TALLY, J.common.water.cups);
  }

  function vReview() {
    var cw = curWeek(), cups = J.common.water.cups, rec = [];
    Object.keys(S.cache).forEach(function (d) { if (FLJ.isRecorded(S.cache[d])) rec.push(d); });
    var st = FLJ.streaks(rec, S.today), stats = [];
    for (var w = 0; w <= cw; w++) stats.push(statsOf(w));
    var tips = FLJ.reviewTips(stats[cw], cw > 0 ? stats[cw - 1] : null, st, cups);
    var h = '<header class="hero"><div class="small">' + esc(S.cohort.name) + '・第 ' + cw + ' 週</div><h1>回顧</h1>' +
      '<div class="streak"><div><b>' + st.cur + '</b><span>連續記錄（天）</span></div><div><b>' + st.best + '</b><span>最長連續（天）</span></div><div><b>' + rec.length + '</b><span>總共記了（天）</span></div></div></header><main class="wrap">';
    h += '<section class="card"><h2>這週小提醒</h2><ul class="tips">' + tips.map(function (t) {
      return '<li><span aria-hidden="true">' + t.icon + '</span><span>' + esc(t.text) + '</span></li>';
    }).join("") + '</ul></section>';

    // 記錄日曆：一週一列、一天一格，點一列打開那週總覽
    var cal = "";
    for (var i = cw; i >= 0; i--) {
      var cells = "";
      for (var d = 0; d < 7; d++) {
        var ds = FLJ.addDays(S.cohort.week0, i * 7 + d);
        var cls = ds > S.maxDate ? "fut" : FLJ.isRecorded(S.cache[ds]) ? "on" : "off";
        cells += '<i class="' + cls + (ds === S.today ? " now" : "") + '"></i>';
      }
      cal += '<button class="calrow" data-act="week" data-w="' + i + '" aria-label="第 ' + i + ' 週記了 ' + stats[i].rec + ' 天，打開總覽"><span class="cw">第 ' + i + ' 週</span><span class="cells">' + cells + '</span><span class="cn">' + stats[i].rec + '/' + stats[i].days + '</span></button>';
    }
    h += '<section class="card"><div class="fox-heading"><h2>記錄日曆</h2>' + fox("calendar") + '</div><div class="cal">' + cal + '</div></section>';

    // 每週達成
    var rows = "";
    for (var k = cw; k >= 0; k--) {
      var s = stats[k];
      rows += '<tr><th scope="row">' + k + '</th><td>' + s.rec + '/' + s.days + '</td><td>' + s.waterOk + '</td><td>' + s.vegOk + '</td><td>' + (s.avgSleep != null ? s.avgSleep : "－") + '</td><td>' + s.exMin + '</td></tr>';
    }
    h += '<section class="card"><h2>每週達成</h2>' +
      '<div class="tscroll"><table class="rtable"><thead><tr><th scope="col">週</th><th scope="col">記錄</th><th scope="col">喝水達標（日）</th><th scope="col">蔬菜達標（日）</th><th scope="col">平均睡</th><th scope="col">運動分</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
    return h + '</main>';
  }

  /* ---------- 量身 ---------- */
  function recOf(w) { return S.body.measures.filter(function (x) { return x.week === w; })[0] || null; }
  function fmtN(m, n) { return Number(n).toFixed(m.dp); }

  function draftFor(w) {
    var r = recOf(w), d = { date: r ? r.date : weekLast(w), v: {} };
    FLJ.MEASURES.forEach(function (m) { d.v[m.k] = r && r.v[m.k] != null ? fmtN(m, r.v[m.k]) : ""; });
    return d;
  }
  function readDraft() {
    var f = app.querySelector("[data-form=measure]"); if (!f) return;
    S.mDraft.date = f.querySelector("[name=date]").value;
    FLJ.MEASURES.forEach(function (m) { S.mDraft.v[m.k] = f.querySelector('[data-m="' + m.k + '"]').value; });
    writeRecord(recordKey(S.cohort.id, "measure", S.mWeek), { draft: clone(S.mDraft) });
  }
  // 把正在填的這週放進紀錄裡一起比（還沒存也看得到差距）
  function cmpNow() {
    var v = {};
    FLJ.MEASURES.forEach(function (m) { var n = FLJ.measureVal(m, S.mDraft.v[m.k]); if (n != null) v[m.k] = n; });
    var list = S.body.measures.filter(function (x) { return x.week !== S.mWeek; }).concat([{ week: S.mWeek, date: S.mDraft.date, v: v }]);
    return FLJ.compareMeasures(list, S.mWeek);
  }
  function delta(m, x) {
    if (x.d == null) return "";
    var cls = x.d === 0 || !m.good ? "flat" : (x.d * m.good > 0 ? "good" : "bad");
    var arrow = x.d > 0 ? "▲" : x.d < 0 ? "▼" : "－";
    // 體脂、骨骼肌本身是 %，差距不再加 %，免得跟後面的百分比搞混
    return '<b class="' + cls + '">' + arrow + " " + fmtN(m, Math.abs(x.d)) + (m.unit && m.unit !== "%" ? " " + m.unit : "") +
      (x.p != null ? "（" + (x.p > 0 ? "+" : "") + x.p.toFixed(1) + "%）" : "") + '</b>';
  }
  function cmpHtml(m, r) {
    var out = [];
    if (r.prev) {
      var lab = r.prev.week === S.mWeek - 1 ? "比上週" : "比第 " + r.prev.week + " 週";
      out.push('<span>' + (r.cur == null ? lab.slice(1) + "是 " + fmtN(m, r.prev.val) + (m.unit ? " " + m.unit : "") : lab + " " + delta(m, r.prev)) + '</span>');
    }
    if (r.first && r.cur != null) out.push('<span>比第一次（第 ' + r.first.week + ' 週）' + delta(m, r.first) + '</span>');
    return out.join("");
  }
  function updateCmp() {
    var c = cmpNow();
    FLJ.MEASURES.forEach(function (m) { var el = document.getElementById("cmp-" + m.k); if (el) el.innerHTML = cmpHtml(m, c[m.k]); });
    var st = document.getElementById("mMsg"); if (st) st.textContent = "";
    var celebration = app.querySelector(".fox-saved");
    if (celebration) celebration.className = "fox fox-measure";
  }

  function vMeasure() {
    var cw = FLJ.bodyWeekNow(S.cohort, S.today), w = S.mWeek, rec = recOf(w);
    var minDate = w === 0 ? FLJ.bodyStart(S.cohort) : S.cohort.week0;
    if (!S.mDraft) { var stored = records[recordKey(S.cohort.id, "measure", w)]; S.mDraft = stored ? clone(stored.draft) : draftFor(w); }
    var chips = "";
    for (var i = 0; i <= cw; i++) {
      chips += '<button class="wk' + (i === w ? " on" : "") + (recOf(i) ? " has" : "") + '" data-act="mWeek" data-w="' + i + '"' + (i === w ? ' aria-current="true"' : "") + '>第 ' + i + ' 週</button>';
    }
    var c = cmpNow();
    var rows = FLJ.MEASURES.map(function (m) {
      return '<div class="mrow"><label class="mlab" for="m-' + m.k + '">' + esc(m.label) + (m.unit ? '<small>' + esc(m.unit) + '</small>' : "") + '</label>' +
        '<input id="m-' + m.k + '" type="number" inputmode="decimal" step="' + (m.dp ? "0.1" : "1") + '" min="' + m.min + '" max="' + m.max + '" data-m="' + m.k + '" value="' + esc(S.mDraft.v[m.k]) + '">' +
        '<div class="cmp" id="cmp-' + m.k + '">' + cmpHtml(m, c[m.k]) + '</div></div>';
    }).join("");
    var pose = S.mMsg && !S.mConfirm && rec ? "saved" : "measure";
    var h = '<header class="hero">' + heroTitle("量身紀錄", S.cohort.name + "・只有你和教練看得到", pose) +
      '<div class="wks" role="group" aria-label="選週次">' + chips + '</div></header><main class="wrap">';
    h += '<form class="card" data-form="measure" novalidate><div class="row-head"><h2>第 ' + w + ' 週</h2>' +
      '<span class="hint">' + (rec ? "已量" : "還沒量") + '</span></div>' +
      '<div class="mrows"><div class="mrow"><label class="mlab" for="m-date">量測日期</label><input id="m-date" name="date" type="date" min="' + esc(minDate) + '" max="' + esc(S.maxDate) + '" value="' + esc(S.mDraft.date) + '"></div>' + rows + '</div>' +
      '<p class="err" id="mErr" role="alert">' + esc(S.mErr || "") + '</p>' +
      '<div class="actions">' + (rec ? '<button type="button" class="btn ghost" data-act="mClear">' + (S.mConfirm ? "確定清除這週？" : "清除這週") + '</button>' : "") +
      '<button type="submit" class="btn"' + (S.mBusy ? " disabled" : "") + '>' + (S.mBusy ? "儲存中…" : "儲存") + '</button></div>' +
      '<p class="status" id="mMsg" aria-live="polite">' + esc(S.mMsg || "") + '</p></form>';
    h += cTrend();
    return h + '</main>';
  }

  // 變化總覽：每一項的第一次 → 最新，加一條小折線
  function cTrend() {
    var list = S.body.measures;
    var rows = FLJ.MEASURES.map(function (m) {
      var pts = list.filter(function (x) { return x.v[m.k] != null; });
      if (!pts.length) return "";
      var a = pts[0], z = pts[pts.length - 1];
      var d = pts.length > 1 ? FLJ.diff(z.v[m.k], a.v[m.k], m.dp) : null;
      return '<div class="trow"><div class="tname">' + esc(m.label) + '</div>' + spark(m, pts) +
        '<div class="tval"><span>' + fmtN(m, z.v[m.k]) + (m.unit ? " " + esc(m.unit) : "") + '</span>' +
        (d ? '<small>比第一次 ' + delta(m, d) + '</small>' : '<small>第 ' + a.week + ' 週</small>') + '</div></div>';
    }).join("");
    if (!rows) return '<section class="card"><h2>變化總覽</h2><p>還沒有量身紀錄</p></section>';
    var last = FLJ.courseLastWeek(S.cohort);
    return '<section class="card"><h2>第 ' + (last ? "0～" + last : "0") + ' 週變化</h2>' + rows + '</section>';
  }
  function spark(m, pts) {
    var W = 96, H = 30, vals = pts.map(function (x) { return x.v[m.k]; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), span = hi - lo || 1;
    var last = Math.max(1, FLJ.courseLastWeek(S.cohort));
    var xy = pts.map(function (x) { return [3 + x.week / last * (W - 6), H - 4 - (x.v[m.k] - lo) / span * (H - 8)]; });
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline points="' + xy.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>' +
      xy.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.5"/>'; }).join("") + '</svg>';
  }

  function saveMeasure(clear) {
    if (!clear) readDraft();
    var d = S.mDraft, v = {}, bad = [];
    if (!clear) FLJ.MEASURES.forEach(function (m) {
      var raw = String(d.v[m.k] || "").trim();
      if (!raw) return;
      var n = FLJ.measureVal(m, raw);
      if (n == null) bad.push(m.label + "要在 " + m.min + "～" + m.max + (m.unit ? " " + m.unit : "") + " 之間");
      else v[m.k] = n;
    });
    S.mErr = bad.join("、");
    if (!clear && !bad.length && !Object.keys(v).length) S.mErr = "至少填一項";
    if (!clear && !S.mErr && !FLJ.isDateStr(d.date)) S.mErr = "請選量測日期";
    if (!clear && !S.mErr && !FLJ.bodyDateAllowed(S.cohort, S.mWeek, d.date, S.today)) S.mErr = "量測日期須在開放日期和本梯次最後一天之間，且不得晚於今天";
    if (S.mErr) { S.mMsg = ""; render(); return; }
    S.mBusy = true; S.mMsg = ""; render();
    var w = S.mWeek;
    API.call("saveMeasure", { cohortId: S.cohort.id, week: w, measure: { date: d.date, v: clear ? {} : v } }).then(function (list) {
      var key = recordKey(S.cohort.id, "measure", w), stored = records[key];
      if (!stored || JSON.stringify(stored.draft) === JSON.stringify(d)) { delete records[key]; try { localStorage.removeItem(key); } catch (e) {} }
      S.body.measures = list; S.mBusy = false; S.mConfirm = false;
      if (S.mWeek === w) { S.mDraft = draftFor(w); S.mMsg = clear ? "已清除" : "已儲存 " + nowHM(); }
      render();
    }, function (e) {
      S.mBusy = false; S.mErr = (e && e.message) || "沒存到，請再按一次"; render();
    });
  }

  /* ---------- 身形照片 ---------- */
  function photoOf(w, pose) { return S.body.photos.filter(function (x) { return x.week === w && x.pose === pose; })[0] || null; }
  function photoWeeksHad() {
    var ws = []; S.body.photos.forEach(function (x) { if (ws.indexOf(x.week) < 0) ws.push(x.week); });
    return ws.sort(function (a, b) { return a - b; });
  }
  function firstPhotoWeek() { var ws = photoWeeksHad(); return ws.length ? ws[0] : null; }
  function thumbSrc(p) { return FLJ.safePhoto("data:image/jpeg;base64," + p.thumb); }
  function fullKey(w, pose) { return w + "|" + pose; }

  function vPhotos() {
    var cw = FLJ.bodyWeekNow(S.cohort, S.today), sug = S.body.photoWeeks, had = photoWeeksHad(), first = firstPhotoWeek();
    var weeks = [];
    var last = FLJ.courseLastWeek(S.cohort);
    sug.concat(had, S.extraWeeks).forEach(function (w) { if (w <= last && weeks.indexOf(w) < 0) weeks.push(w); });
    weeks.sort(function (a, b) { return a - b; });
    var h = hero("身形照片", S.cohort.name + "・只有你和教練看得到", "photo") + '<main class="wrap">';
    if (S.pMsg) h += '<p class="err" role="alert">' + esc(S.pMsg) + '</p>';
    weeks.forEach(function (w) {
      var isSug = sug.indexOf(w) >= 0;
      if (w > cw) {
        h += '<div class="pset future"><b>第 ' + w + ' 週</b><span class="hint">' + (isSug ? "建議拍照・" : "") + '還沒到</span></div>';
        return;
      }
      var any = FLJ.POSES.map(function (p) { return photoOf(w, p.k); }).filter(Boolean);
      var date = any.length ? any[0].date : "";
      h += '<section class="card pset"><div class="row-head"><h2>第 ' + w + ' 週' + (isSug ? ' <span class="tag">建議拍照</span>' : "") + '</h2>' +
        '<span class="hint">' + (date ? esc(FLJ.shortDate(date)) : "") + '</span></div><div class="slots">' +
        FLJ.POSES.map(function (p) { return slot(w, p); }).join("") + '</div>' +
        (any.length && first != null && w !== first ? '<button class="btn wide ghost" data-act="compare" data-w="' + w + '">跟第 ' + first + ' 週並排比對 ›</button>' : "") +
        '</section>';
    });
    var rest = [];
    for (var i = 0; i <= cw; i++) if (weeks.indexOf(i) < 0) rest.push(i);
    if (rest.length) {
      h += '<label class="card field other"><span>其他週次拍照</span><select id="extraWeek"><option value="">選一週…</option>' +
        rest.map(function (w) { return '<option value="' + w + '">第 ' + w + ' 週</option>'; }).join("") + '</select></label>';
    }
    return h + '</main>';
  }

  function slot(w, p) {
    var key = fullKey(w, p.k), ph = photoOf(w, p.k);
    if (S.uploading[key]) return '<div class="slot busy"><div class="spin sm"></div><span>上傳中…</span></div>';
    if (ph) return '<button class="slot" data-act="viewPhoto" data-w="' + w + '" data-p="' + p.k + '" aria-label="看第 ' + w + ' 週' + p.label + '照片"><img src="' + thumbSrc(ph) + '" alt=""><span>' + p.label + '</span></button>';
    return '<label class="slot empty"><input type="file" accept="image/*" data-up="' + key + '" class="vh"><i aria-hidden="true">' + PLUS + '</i><span>' + p.label + '</span></label>';
  }

  function vCompare() {
    var first = firstPhotoWeek(), others = photoWeeksHad().filter(function (w) { return w !== first; });
    if (first == null || !others.length) { S.screen = "photos"; return vPhotos(); }
    if (others.indexOf(S.cmpWeek) < 0) S.cmpWeek = others[others.length - 1];
    var w = S.cmpWeek;
    var h = '<header class="hero"><button class="back" data-act="backPhotos">‹ 回照片</button><h1>照片比對</h1>' +
      '<div class="wks" role="group" aria-label="選要比對的週次">' + others.map(function (x) {
        return '<button class="wk' + (x === w ? " on" : "") + '" data-act="compare" data-w="' + x + '">第 ' + x + ' 週</button>';
      }).join("") + '</div></header><main class="wrap">';
    FLJ.POSES.forEach(function (p) {
      h += '<section class="card"><h2>' + p.label + '</h2><div class="pair">' + fig(first, p) + fig(w, p) + '</div></section>';
    });
    return h + '</main>';
  }
  function fig(w, p) {
    var ph = photoOf(w, p.k);
    if (!ph) return '<figure class="nofig"><div>沒有拍</div><figcaption>第 ' + w + ' 週</figcaption></figure>';
    var key = fullKey(w, p.k);
    return '<figure><button data-act="viewPhoto" data-w="' + w + '" data-p="' + p.k + '" aria-label="放大第 ' + w + ' 週' + p.label + '"><img data-full="' + key + '" src="' + FLJ.safePhoto(S.full[key] || thumbSrc(ph)) + '" alt=""></button>' +
      '<figcaption>第 ' + w + ' 週・' + esc(FLJ.shortDate(ph.date)) + '</figcaption></figure>';
  }

  function vViewer() {
    var v = S.viewer, ph = photoOf(v.w, v.pose), p = FLJ.poseOf(v.pose);
    if (!ph) { S.viewer = null; return ""; }
    var key = fullKey(v.w, v.pose);
    return '<div class="viewer" role="dialog" aria-modal="true" aria-label="第 ' + v.w + ' 週' + p.label + '">' +
      '<div class="vbar"><b>第 ' + v.w + ' 週・' + p.label + '　<small>' + esc(FLJ.shortDate(ph.date)) + '</small></b><button class="link light" data-act="closeViewer">關閉</button></div>' +
      '<div class="vimg"><img data-full="' + key + '" src="' + FLJ.safePhoto(S.full[key] || thumbSrc(ph)) + '" alt="第 ' + v.w + ' 週' + p.label + '照片"></div>' +
      '<div class="vbar"><label class="btn ghost">重拍<input type="file" accept="image/*" data-up="' + key + '" class="vh"></label>' +
      '<button class="btn danger" data-act="delPhoto">' + (v.confirm ? "確定刪除？" : "刪除") + '</button></div></div>';
  }

  // 畫面上用到的大圖：沒抓過就去抓，抓到直接換掉縮圖（不重畫整頁）
  function loadVisibleFull() {
    S.fetching = S.fetching || {};
    Array.prototype.forEach.call(app.querySelectorAll("img[data-full]"), function (img) {
      var key = img.getAttribute("data-full");
      if (S.full[key] || S.fetching[key]) return;
      S.fetching[key] = true;
      var p = key.split("|");
      API.call("getPhoto", { cohortId: S.cohort.id, week: Number(p[0]), pose: p[1] }).then(function (r) {
        S.full[key] = FLJ.safePhoto("data:image/jpeg;base64," + r.data);
        if (!S.full[key]) throw new Error("照片格式不正確");
        Array.prototype.forEach.call(app.querySelectorAll('img[data-full="' + key + '"]'), function (el) { el.src = S.full[key]; });
      }).catch(function () {
        S.pMsg = "大照片暫時下載不了，請關閉照片後再打開試一次";
        var notice = document.getElementById("photoNotice");
        if (!notice) { notice = document.createElement("p"); notice.id = "photoNotice"; notice.className = "photo-notice"; notice.setAttribute("role", "alert"); app.appendChild(notice); }
        notice.textContent = S.pMsg;
      }).then(function () { delete S.fetching[key]; });
    });
  }

  // 縮成長邊 1280 像素的 JPEG（大圖）和 360 像素（縮圖），上傳快、試算表放得下
  function shrink(img, max, q) {
    var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q).split(",")[1];
  }
  function readImage(file, meal) {
    return new Promise(function (ok, no) {
      var url, img, timer;
      function photoError(message) { var e = new Error(message); e.photoMessage = true; return e; }
      function finish(e, value) { clearTimeout(timer); if (url) URL.revokeObjectURL(url); if (img) { img.onload = null; img.onerror = null; } if (e) no(e.photoMessage ? e : new Error("照片處理不了，請換一張照片再試一次")); else ok(value); }
      try {
        if (file.size > 25 * 1024 * 1024) throw photoError("照片超過 25MB，請換一張較小的照片");
        url = URL.createObjectURL(file); img = new Image();
        timer = setTimeout(function () { finish(photoError("照片處理等太久，請換一張照片")); }, 20000);
        img.onload = function () {
          try {
            if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 40000000) throw photoError("照片超過 4000 萬像素，請換一張較小的照片");
            function compress(max, limit, quality) {
              var data;
              for (var i = 0; i < 5; i++) {
                data = shrink(img, Math.round(max * Math.pow(0.8, i)), quality - i * 0.1);
                if (data.length <= limit && FLJ.safePhoto("data:image/jpeg;base64," + data)) return data;
              }
              throw photoError("照片還是太大，請換一張照片");
            }
            finish(null, meal ? { data: compress(1200, 333332, 0.78), thumb: compress(240, 26664, 0.68) } :
              { data: compress(1280, 1200000, 0.82), thumb: compress(360, 44000, 0.7) });
          } catch (e) { finish(e); }
        };
        img.onerror = function () { finish(photoError("這個檔案打不開，請選一張照片")); };
        img.src = url;
      } catch (e) { finish(e); }
    });
  }

  function uploadPhoto(key, file) {
    var p = key.split("|"), w = Number(p[0]), pose = p[1];
    S.uploading[key] = true; S.pMsg = ""; S.viewer = null; render();
    readImage(file).then(function (img) {
      return API.call("uploadPhoto", { cohortId: S.cohort.id, week: w, pose: pose, date: S.today, data: img.data, thumb: img.thumb }).then(function (r) {
        S.body.photos = S.body.photos.filter(function (x) { return !(x.week === w && x.pose === pose); }).concat([r]);
        S.full[key] = "data:image/jpeg;base64," + img.data;
      });
    }).catch(function (e) {
      S.pMsg = FLJ.poseOf(pose).label + "照片沒上傳成功" + (e && e.message ? "（" + e.message + "）" : "") + "，請再試一次";
    }).then(function () { delete S.uploading[key]; if (S.screen === "photos" || S.screen === "compare") render(); });
  }

  function deletePhoto() {
    var v = S.viewer, key = fullKey(v.w, v.pose);
    S.viewer = null;
    API.call("deletePhoto", { cohortId: S.cohort.id, week: v.w, pose: v.pose }).then(function () {
      S.body.photos = S.body.photos.filter(function (x) { return !(x.week === v.w && x.pose === v.pose); });
      delete S.full[key]; render();
    }, function (e) { S.pMsg = "沒刪掉（" + ((e && e.message) || "請再試一次") + "）"; render(); });
  }

  function daySectionOpen(key, classes) {
    return '<section class="day-section ' + classes + '" id="day-' + esc(key) + '" tabindex="-1" aria-labelledby="day-title-' + esc(key) + '">';
  }

  function dayHeading(key, title) {
    return '<h2 id="day-title-' + esc(key) + '">' + esc(title) + '</h2>';
  }

  var CLOCK_LABELS = { bed: "昨晚睡覺", wake: "今早起床", meal: "餐點時間" };

  function clockField(field, value) {
    var label = CLOCK_LABELS[field], text = value || "選時間";
    return '<div class="field"><span>' + label + '</span>' +
      '<button type="button" class="clock-field" data-act="clock" data-clock="' + field + '" aria-haspopup="dialog"' +
      ' aria-label="' + esc(label + '，' + text) + '" value="' + esc(value) + '">' + esc(text) + '</button>' +
      (field === "meal" ? '<input type="hidden" name="time" value="' + esc(value) + '">' : "") + '</div>';
  }

  function clockPart(value) { return ("0" + value).slice(-2); }

  function clockFiveMinutes(time) {
    return time.slice(0, 3) + clockPart(Math.floor(Number(time.slice(3)) / 5) * 5);
  }

  function clockOptions(count, step, selected) {
    var html = "";
    for (var i = 0; i < count; i += step) {
      var part = clockPart(i);
      html += '<option value="' + part + '"' + (part === selected ? ' selected' : '') + '>' + part + '</option>';
    }
    return html;
  }

  function updateClock(button, field, value) {
    button.value = value;
    button.textContent = value || "選時間";
    button.setAttribute("aria-label", CLOCK_LABELS[field] + "，" + button.textContent);
    if (field === "meal") {
      button.form.elements.namedItem("time").value = value;
      formInput({ target: button });
      return;
    }
    var sleep = S.entry.sleep;
    if (sleep[field] === value) return;
    sleep[field] = value;
    var hrs = FLJ.sleepHours(sleep.bed, sleep.wake), hint = document.getElementById("sleepHours");
    if (hint) { hint.hidden = hrs == null; hint.firstElementChild.textContent = hrs == null ? "" : hrs; }
    changed();
  }

  function openClock(button) {
    if (S.clockPicker) return;
    var field = button.getAttribute("data-clock"), time = FLJ.isTime(button.value) ? button.value : nowHM();
    time = clockFiveMinutes(time);
    var dialog = document.createElement("dialog");
    dialog.className = "clock-dialog";
    dialog.setAttribute("aria-labelledby", "clock-title");
    dialog.innerHTML = '<form><h2 id="clock-title">' + CLOCK_LABELS[field] + '（24 小時制）</h2><div class="two">' +
      '<label class="field"><span>小時</span><select name="hour">' + clockOptions(24, 1, time.slice(0, 2)) + '</select></label>' +
      '<label class="field"><span>分鐘</span><select name="minute">' + clockOptions(60, 5, time.slice(3)) + '</select></label></div>' +
      '<div class="actions"><button type="button" class="link" data-clock-clear>清除</button>' +
      '<button type="button" class="btn ghost" data-clock-cancel>取消</button><button class="btn" type="submit">確定</button></div></form>';
    function finish(value) {
      if (app.contains(button)) updateClock(button, field, value);
      dialog.close();
    }
    dialog.querySelector("[data-clock-clear]").addEventListener("click", function () { finish(""); });
    dialog.querySelector("[data-clock-cancel]").addEventListener("click", function () { dialog.close(); });
    dialog.querySelector("form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var values = ev.target.elements;
      finish(values.hour.value + ":" + values.minute.value);
    });
    dialog.addEventListener("close", function () {
      S.clockPicker = null;
      dialog.remove();
      if (S.screen === "day" && S.repaintDay) paintRefreshedDay('[data-act="clock"][data-clock="' + field + '"]');
    });
    S.clockPicker = dialog;
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function cSleep(e) {
    var hrs = FLJ.sleepHours(e.sleep.bed, e.sleep.wake);
    return daySectionOpen("sleep", "card") + '<div class="fox-heading"><div>' + dayHeading("sleep", "作息") +
      '<div class="hint" id="sleepHours"' + (hrs == null ? ' hidden' : '') + '>睡了 <b>' + (hrs == null ? "" : hrs) + '</b> 小時</div></div>' + fox("sleep") + '</div>' +
      '<div class="two">' + clockField("bed", e.sleep.bed) + clockField("wake", e.sleep.wake) + '</div></section>';
  }

  function cExtra(x, e) {
    return daySectionOpen(x.k, "card row-card") + dayHeading(x.k, x.label) +
      '<button class="check' + (e.lemon ? " on" : "") + '" data-act="lemon" aria-pressed="' + e.lemon + '" aria-label="' + esc(x.label) + '">' +
      (e.lemon ? "✓" : "") + '</button></section>';
  }

  function cWater(e) {
    var n = J.common.water.cups, cups = "";
    for (var i = 1; i <= n; i++) {
      cups += '<button class="cup' + (i <= e.water ? " full" : "") + '" data-act="water" data-n="' + i + '" aria-label="喝了 ' + i + ' 杯">' + cup(i <= e.water) + '</button>';
    }
    return daySectionOpen("water", "card") + '<div class="row-head">' + dayHeading("water", "喝水") + '<span class="accent">' + e.water + ' / ' + n + ' 杯</span></div>' +
      '<div class="cups">' + cups + '</div><div class="hint">每杯 ' + J.common.water.ml + ' 毫升</div></section>';
  }

  function mealDraftKey(meal) { return JSON.stringify([S.cohort.id, S.date, meal]); }

  function mealPhotoStatus(meal) { return mealPhotos.status(S.cohort.id, S.date, meal); }

  function mealPhotoCount(date, journal, e) {
    if (!mealPhotos || !e) return "";
    var count = journal.meals.filter(function (m) {
      return e.meals[m.k] && mealPhotos.status(S.cohort.id, date, m.k).photo;
    }).length;
    return count ? '<span class="chip">📷 ' + count + ' 張</span>' : "";
  }

  function photoStatusLine(state, meal) {
    if (state.failed) return '<button type="button" class="link" data-act="retryMealPhoto" data-k="' + meal + '">照片尚未同步・重試</button>';
    return state.unsynced ? '<small role="status">照片待同步</small>' : "";
  }

  function mealPhotoButton(m) {
    return '<button type="button" class="meal-thumb" data-act="viewMealPhoto" data-k="' + m.k +
      '" data-meal-thumb="' + m.k + '" aria-label="放大' + esc(m.name) + '照片">照片</button>';
  }

  function mealPhotoEditor(m) {
    if (!mealPhotos) return "";
    var draft = mealDrafts.get(mealDraftKey(m.k)), state = mealPhotoStatus(m.k);
    var showPhoto = draft && !draft.loading && Object.prototype.hasOwnProperty.call(draft, "image") ? !!draft.image : state.photo;
    var preview = showPhoto ? '<img class="meal-photo-preview" alt="' + esc(m.name) + '照片預覽"' +
      (draft && draft.image ? ' src="' + FLJ.safePhoto("data:image/jpeg;base64," + draft.image.thumb) + '"' :
      ' data-meal-thumb="' + m.k + '"') + '>' : "";
    var control = showPhoto
      ? '<button type="button" class="meal-photo-remove" data-act="removeMealPhoto" data-k="' + m.k + '" aria-label="移除' + esc(m.name) + '照片">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/></svg></button>'
      : (draft && draft.loading ? "" : '<button type="button" class="btn ghost" data-act="pickMealPhoto" data-k="' + m.k +
        '" data-camera>拍照</button><button type="button" class="btn ghost" data-act="pickMealPhoto" data-k="' + m.k + '">選照片</button>');
    return '<div class="meal-photo-field" data-meal-photo-field="' + m.k + '"><b>照片（選填）</b><div>' + preview + control +
      '</div>' + (draft && draft.error ? '<small role="alert">' + esc(draft.error) + '</small>' : "") +
      (draft && draft.loading ? '<small role="status">正在處理照片…</small>' : "") +
      photoStatusLine(state, m.k) + '</div>';
  }

  function refreshMealPhotos(cid, date) {
    var cached = itemInStartup(cid, date);
    if (cached && mealPhotos && S.cohort && S.cohort.id === cid) {
      var j = FLJ.journalFor(J.journals, wkOf(date), S.cohort.schedule), ids = {};
      if (j && !API.demo) {
        j.meals.forEach(function (m) { var id = mealPhotos.status(cid, date, m.k).savedId; if (id) ids[m.k] = id; });
        if (JSON.stringify(cached.mealPhotos || {}) !== JSON.stringify(ids)) { cached.mealPhotos = ids; saveStartupCache(); }
      }
    }
    setStatus();
    if (!S.cohort || (cid && cid !== S.cohort.id)) return;
    if (S.screen === "week") { render(); return; }
    if (S.screen !== "day" || (date && date !== S.date)) return;
    var form = app.querySelector("[data-form=meal]");
    if (form) {
      var m = S.journal.meals.find(function (meal) { return meal.k === S.editing; });
      var field = form.querySelector("[data-meal-photo-field]");
      if (field && m) field.outerHTML = mealPhotoEditor(m);
      watchMealPhotos();
    } else paintRefreshedDay();
  }

  function watchMealPhotos() {
    if (mealObserver) { mealObserver.disconnect(); mealObserver = null; }
    if (!mealPhotos || S.screen !== "day") return;
    var cid = S.cohort.id, date = S.date, targets = Array.from(app.querySelectorAll("[data-meal-thumb]"));
    if (!targets.length) return;
    function loadTargets(nodes) {
      var meals = nodes.map(function (node) { return node.dataset.mealThumb; });
      mealPhotos.thumbnails(cid, date, meals, function (images) {
        nodes.forEach(function (node) {
          var src = images[node.dataset.mealThumb];
          if (!src || !node.isConnected) return;
          var img = node.tagName === "IMG" ? node : document.createElement("img");
          img.alt = node.tagName === "IMG" ? node.alt : "";
          img.src = src;
          img.decoding = "async";
          if (img !== node) node.replaceChildren(img); else node.hidden = false;
        });
      }).catch(function () {});
    }
    if (!("IntersectionObserver" in window)) return loadTargets(targets);
    mealObserver = new IntersectionObserver(function (entries, observer) {
      var visible = entries.filter(function (entry) { return entry.isIntersecting; }).map(function (entry) { return entry.target; });
      visible.forEach(function (node) { observer.unobserve(node); });
      if (visible.length) loadTargets(visible);
    }, { rootMargin: "120px" });
    targets.forEach(function (node) { mealObserver.observe(node); });
  }

  var photoProcessing = Promise.resolve();
  function openMealPhotoPicker(meal, camera) {
    if (!mealPhotos || S.editing !== meal) return;
    if (!mealPhotoInput) {
      // 系統相機可能在日誌重繪後才交回照片，因此選檔欄位放在日誌容器外。
      mealPhotoInput = document.createElement("input");
      mealPhotoInput.type = "file"; mealPhotoInput.accept = "image/*";
      mealPhotoInput.className = "meal-photo-input"; mealPhotoInput.tabIndex = -1;
      mealPhotoInput.setAttribute("aria-hidden", "true");
      mealPhotoInput.addEventListener("change", function () {
        var pick = mealPhotoPick, file = mealPhotoInput.files[0];
        mealPhotoPick = null;
        if (pick && file && mealPhotos) chooseMealPhoto(pick.meal, pick.key, file);
      });
      mealPhotoInput.addEventListener("cancel", function () { mealPhotoPick = null; });
      document.body.appendChild(mealPhotoInput);
    }
    mealPhotoPick = { meal: meal, key: mealDraftKey(meal) };
    mealPhotoInput.value = "";
    if (camera) mealPhotoInput.setAttribute("capture", "environment");
    else mealPhotoInput.removeAttribute("capture");
    mealPhotoInput.click();
  }

  function chooseMealPhoto(meal, key, file) {
    var draft = { loading: true };
    mealDrafts.set(key, draft);
    function refreshDraft() {
      if (S.cohort && S.editing === meal && mealDraftKey(meal) === key) refreshMealPhotos();
    }
    refreshDraft();
    photoProcessing = photoProcessing.then(function () { return readImage(file, true); }).then(function (image) {
      if (mealDrafts.get(key) === draft) mealDrafts.set(key, { image: image });
    }, function (error) {
      if (mealDrafts.get(key) === draft) mealDrafts.set(key, { error: error.message });
    }).then(refreshDraft);
  }

  function commitMeal(meal, food, time, clear) {
    var cid = S.cohort.id, date = S.date, key = mealDraftKey(meal), draft = mealDrafts.get(key);
    var state = mealPhotos && mealPhotoStatus(meal);
    var form = app.querySelector("[data-form=meal]"), field = form && form.querySelector("[name=food]");
    if (!clear && draft && draft.loading) return;
    if (!food && !clear && draft && draft.image && field) {
      field.setCustomValidity("請先填寫吃了什麼");
      field.reportValidity();
      field.setCustomValidity("");
      return;
    }
    var editPhoto = mealPhotos && (food ? draft && Object.prototype.hasOwnProperty.call(draft, "image") : state.photo || state.unsynced);
    if (food) S.entry.meals[meal] = { food: food.slice(0, FLJ.LIMITS.food), time: time };
    else delete S.entry.meals[meal];
    delete S.forms.meals[meal];
    if (mealPhotoPick && mealPhotoPick.key === key) mealPhotoPick = null;
    mealDrafts.delete(key);
    S.editing = null;
    S.entry = FLJ.cleanEntry(S.entry, S.journal, TALLY);
    var photoChange = editPhoto && mealPhotos.change(cid, date, meal, food ? draft.image : null);
    changed();
    render();
    if (!photoChange) return;
    photoChange.then(function () {
      refreshMealPhotos(cid, date);
      mealPhotos.sync();
    }).catch(function () {
      setStatus();
      if (S.cohort.id !== cid || S.date !== date) return;
      S.syncNotice = "餐點文字已保存，照片無法儲存在手機，請重新選一張";
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(function () { S.syncNotice = ""; setStatus(); }, 6000);
      setStatus();
    });
  }

  function showMealPhoto(meal) {
    var m = S.journal.meals.find(function (x) { return x.k === meal; });
    var dialog = document.createElement("dialog");
    dialog.className = "meal-photo-dialog";
    dialog.setAttribute("aria-label", m.name + "照片");
    dialog.innerHTML = '<header><b>' + esc(m.name) + '照片</b><button type="button" class="btn ghost">關閉</button></header><p role="status">載入中…</p>';
    dialog.querySelector("button").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("close", function () { dialog.remove(); });
    document.body.appendChild(dialog);
    dialog.showModal();
    mealPhotos.full(S.cohort.id, S.date, meal).then(function (src) {
      var img = document.createElement("img");
      img.alt = m.name + "照片";
      img.src = src;
      dialog.querySelector("p").replaceWith(img);
    }).catch(function () { dialog.querySelector("p").textContent = "照片暫時打不開，請關閉後再試"; });
  }

  function cMeals(j, e, isToday) {
    return daySectionOpen("meals", "meals") +
      '<div class="fox-heading meal-heading" id="meal-heading">' + dayHeading("meals", "餐點記錄") + fox("write") + '</div>' + j.meals.map(function (m) {
      var x = S.forms.meals[m.k] || e.meals[m.k], done = !!(x && x.food);
      var advice = m.items.length ? '<div class="meal-advice"><span class="meal-advice-label">建議</span>' +
        FLJ.mealTip(m).split("・").map(function (item) { return '<span class="meal-advice-item">' + esc(item) + '</span>'; }).join("") + '</div>' : "";
      var when = m.opt ? '<span class="meal-detail">可吃可不吃</span>' : "";
      var name = '<h2>' + esc(m.name) + '</h2>';
      if (S.editing === m.k) {
        var t = x ? (x.time || "") : (isToday ? clockFiveMinutes(nowHM()) : "");
        return '<form class="meal editing" data-form="meal" data-k="' + m.k + '">' +
          '<div class="meal-meta">' + name + when + '</div>' +
          '<label class="field"><span>吃了什麼</span><textarea name="food" rows="2" maxlength="' + FLJ.LIMITS.food + '">' + esc(x ? x.food : "") + '</textarea></label>' +
          clockField("meal", t) +
          advice + mealPhotoEditor(m) +
          '<div class="actions meal-actions">' + (done ? '<button type="button" class="link meal-clear" data-act="clearMeal" data-k="' + m.k + '">清除</button>' : "") +
          '<button type="button" class="btn ghost" data-act="cancel">取消</button><button type="submit" class="btn">儲存</button></div></form>';
      }
      var photo = mealPhotos && mealPhotoStatus(m.k);
      var detail = done && x.time ? '<time class="meal-detail" datetime="' + esc(x.time) + '">' + esc(x.time) + '</time>' : (done ? "" : when);
      var edit = done
        ? '<button type="button" class="link" data-act="edit" data-k="' + m.k + '" aria-label="修改' + esc(m.name) + '">修改</button>'
        : '<button type="button" class="round meal-add" data-act="edit" data-k="' + m.k + '" aria-label="寫下' + esc(m.name) + '吃了什麼">' + PLUS + '</button>';
      var content = done ? '<div class="meal-content">' + (photo && photo.photo ? mealPhotoButton(m) : "") +
        '<p class="food">' + esc(x.food) + '</p></div>' : "";
      return '<div class="meal' + (done ? " done" : "") + '">' +
        '<div class="meal-header"><div class="meal-meta">' + name + detail + '</div>' + edit + '</div>' +
        content + advice + (photo && (photo.unsynced || photo.failed) ? '<div class="meal-photo-status">' + photoStatusLine(photo, m.k) + '</div>' : "") + '</div>';
    }).join("") + '</section>';
  }

  function visibleTally(j) {
    return FLJ.dailyTotals(j, TALLY).filter(function (t) {
      return t.k !== "shake" && t.k !== "psnack";
    });
  }

  function cTally(j, e) {
    var rows = visibleTally(j).map(function (t) {
      var v = e.tally[t.k] || 0, top = Math.max(t.min, 1);
      var pct = Math.min(100, Math.round(v / top * 100));
      return '<div class="tally"><div class="grow"><div class="tl"><span>' + esc(t.label) + '</span><span class="hint">建議 ' + esc(t.text) + '</span></div>' +
        '<progress class="bar" max="100" value="' + pct + '" aria-label="' + esc(t.label) + '達成比例"></progress></div>' +
        '<button class="round" data-act="dec" data-k="' + t.k + '" aria-label="' + esc(t.label) + '減一份"' + (v ? "" : " disabled") + '>' + MINUS + '</button>' +
        '<b class="num">' + v + '</b>' +
        '<button class="round on" data-act="inc" data-k="' + t.k + '" aria-label="' + esc(t.label) + '加一份">' + PLUS + '</button></div>';
    }).join("");
    return daySectionOpen("tally", "card") + dayHeading("tally", "今天總共吃了幾份") + rows + '</section>';
  }

  function cExercise(e) {
    var list = e.exercise.map(function (x, i) {
      return '<li><span class="grow">' + esc(x.item || FLJ.EX_TYPES[x.type] || "（沒寫項目）") +
        (x.min ? "・" + x.min + " 分鐘" : "") +
        '</span><button class="link" data-act="delEx" data-i="' + i + '" aria-label="刪除這筆運動">刪除</button></li>';
    }).join("");
    var form = "";
    if (S.exForm) {
      var f = S.exForm;
      form = '<form class="exform" data-form="ex"><div class="two">' +
        '<label class="field"><span>項目</span><input name="item" maxlength="' + FLJ.LIMITS.item + '" value="' + esc(f.item || "") + '" required></label>' +
        '<label class="field"><span>分鐘</span><input name="min" type="number" inputmode="numeric" min="1" max="' + FLJ.LIMITS.minutes + '" value="' + esc(f.min || "") + '" required></label></div>' +
        '<div class="actions"><button type="button" class="btn ghost" data-act="exCancel">取消</button><button type="submit" class="btn">加入</button></div></form>';
    }
    return daySectionOpen("exercise", "card") + '<div class="fox-heading">' + dayHeading("exercise", "運動") + fox("run") + '</div>' +
      (list ? '<ul class="exlist">' + list + '</ul>' : "") + form +
      (S.exForm || e.exercise.length >= FLJ.LIMITS.exercise ? "" : '<button class="btn wide" data-act="exAdd">記錄運動</button>') + '</section>';
  }

  function cSupplement(e) {
    return daySectionOpen("supplement", "card") + dayHeading("supplement", "其他健康管理營養素") +
      '<textarea rows="2" maxlength="' + FLJ.LIMITS.supplement + '" data-field="supplement" placeholder="自由填寫（選填）" aria-label="其他健康管理營養素">' + esc(e.supplement) + '</textarea></section>';
  }

  function cMood(e) {
    return daySectionOpen("mood", "card") + dayHeading("mood", "身心對話") + '<div class="moods" role="group" aria-label="今天的心情">' +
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
      case "coach": window.FLJ_PERSIST(); return;
      case "reload": location.reload(); return;
      case "join": return doJoin();
      case "prev": return loadDay(FLJ.addDays(S.date, -1));
      case "next": return loadDay(FLJ.addDays(S.date, 1));
      case "today": return loadDay(S.maxDate);
      case "week": return openWeek(Number(b.getAttribute("data-w")));
      case "openDay": return loadDay(b.getAttribute("data-d"));
      case "daySection":
        var section = document.getElementById("day-" + k);
        if (section) { section.focus({ preventScroll: true }); section.scrollIntoView({ block: "start" }); }
        return;
      case "tab": return openTab(b.getAttribute("data-tab"));
      case "mWeek": readDraft(); S.mWeek = Number(b.getAttribute("data-w")); S.mDraft = null; S.mMsg = ""; S.mErr = ""; S.mConfirm = false; render(); return;
      case "mClear": if (!S.mConfirm) { S.mConfirm = true; render(); return; } return saveMeasure(true);
      case "viewPhoto": S.viewer = { w: Number(b.getAttribute("data-w")), pose: b.getAttribute("data-p"), confirm: false }; render("[data-act=closeViewer]"); return;
      case "closeViewer": S.viewer = null; render(); return;
      case "delPhoto": if (!S.viewer.confirm) { S.viewer.confirm = true; render(); return; } return deletePhoto();
      case "compare": S.cmpWeek = Number(b.getAttribute("data-w")); go("compare"); window.scrollTo(0, 0); return;
      case "backPhotos": go("photos"); return;
      case "lemon": e.lemon = !e.lemon; break;
      case "water": var n = Number(b.getAttribute("data-n")); e.water = e.water === n ? n - 1 : n; break;
      case "clock": return openClock(b);
      case "edit": S.editing = k; S.exForm = null; render("[data-form=meal] [name=food]"); return;
      case "cancel":
        var draftKey = mealDraftKey(S.editing);
        if (mealPhotoPick && mealPhotoPick.key === draftKey) mealPhotoPick = null;
        mealDrafts.delete(draftKey); S.editing = null; render(); return;
      case "pickMealPhoto": return openMealPhotoPicker(k, b.hasAttribute("data-camera"));
      case "removeMealPhoto":
        mealDrafts.set(mealDraftKey(k), { image: null }); refreshMealPhotos();
        var picker = app.querySelector("[data-act=pickMealPhoto]"); if (picker) picker.focus();
        return;
      case "viewMealPhoto": return showMealPhoto(k);
      case "retryMealPhoto": return retryMealPhotos();
      case "clearMeal": return commitMeal(k, "", "", true);
      case "inc": e.tally[k] = Math.min(FLJ.LIMITS.tally, (e.tally[k] || 0) + 1); break;
      case "dec": e.tally[k] = Math.max(0, (e.tally[k] || 0) - 1); if (!e.tally[k]) delete e.tally[k]; break;
      case "mood": var v = b.getAttribute("data-v"); e.mood.pick = e.mood.pick === v ? "" : v; break;
      case "exAdd": S.exForm = S.forms.ex || {}; S.editing = null; render("[data-form=ex] [name=item]"); return;
      case "exCancel": S.exForm = null; render(); return;
      case "delEx": e.exercise.splice(Number(b.getAttribute("data-i")), 1); break;
      default: return;
    }
    render(); changed();
  });

  // 文字欄位：打字時只更新資料不重畫（才不會打斷輸入），停下來就自動存
  function formInput(ev) {
    var f = ev.target.closest("form[data-form]"), kind = f && f.getAttribute("data-form");
    if (kind === "measure") { readDraft(); return; }
    if (kind !== "meal" && kind !== "ex") return;
    var fd = new FormData(f), draft = {};
    if (kind === "meal") {
      draft = { food: String(fd.get("food") || ""), time: String(fd.get("time") || "") };
      S.forms.meals[f.getAttribute("data-k")] = draft;
    } else {
      f.querySelector("[name=item]").setCustomValidity("");
      draft = { item: String(fd.get("item") || ""), min: String(fd.get("min") || "") };
      S.forms.ex = draft; S.exForm = draft;
    }
    persistDay(false);
  }
  app.addEventListener("input", function (ev) {
    formInput(ev);
    var mk = ev.target.getAttribute("data-m");
    if (mk) { readDraft(); S.mMsg = ""; updateCmp(); return; }
    var f = ev.target.getAttribute("data-field");
    if (!f) return;
    var e = S.entry, v = ev.target.value;
    if (f === "supplement") e.supplement = v;
    else if (f === "mood.note") e.mood.note = v;
    changed();
  });
  app.addEventListener("change", function (ev) {
    formInput(ev);
    var up = ev.target.getAttribute("data-up");
    if (up && ev.target.files && ev.target.files[0]) return uploadPhoto(up, ev.target.files[0]);
    if (ev.target.id === "extraWeek" && ev.target.value !== "") { S.extraWeeks.push(Number(ev.target.value)); render(); return; }
  });

  app.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var form = ev.target, kind = form.getAttribute("data-form"), fd = new FormData(form);
    if (kind === "profile") return doProfile(fd, form);
    if (kind === "measure") return saveMeasure(false);
    if (kind === "meal") {
      var k = form.getAttribute("data-k"), food = String(fd.get("food") || "").trim();
      return commitMeal(k, food, String(fd.get("time") || ""));
    }
    if (kind === "ex") {
      var item = String(fd.get("item") || "").trim(), min = Number(fd.get("min") || 0);
      if (!item) {
        var exerciseItem = form.querySelector("[name=item]");
        exerciseItem.setCustomValidity("請填寫運動項目");
        exerciseItem.reportValidity();
        return;
      }
      // 後端仍以運動類型辨識有效資料，畫面只請學員填兩個欄位。
      S.entry.exercise.push({ type: "cardio", item: item, min: min });
      delete S.forms.ex; S.exForm = null;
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

  function paintAfterInteraction() {
    if (S.repaintDay) setTimeout(function () { if (S.screen === "day" && S.repaintDay) paintRefreshedDay(); }, 0);
  }
  app.addEventListener("focusout", paintAfterInteraction);

  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && S.viewer) { S.viewer = null; render(); } });

  // 離開前把還沒存的送出去
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });

  window.addEventListener("online", retry);
  window.addEventListener("online", retryMealPhotos);
  window.addEventListener("offline", setStatus);
  window.addEventListener("pagehide", window.FLJ_PERSIST);
  start();
})();
