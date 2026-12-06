/* 資料存取：真的（LIFF＋Apps Script）或示範（瀏覽器 localStorage），兩邊動作名稱與回傳格式一樣 */
(function () {
  "use strict";
  var cfg = window.FLJ_CONFIG || {};
  var qs = new URLSearchParams(location.search);
  var demo = !cfg.liffId || !cfg.apiUrl || qs.get("demo") === "1";

  function err(code, message) { var e = new Error(message); e.code = code; return e; }

  /* ---------- 真的：每次帶 LINE ID token，後端自己驗證是誰 ---------- */
  function real() {
    return {
      demo: false,
      init: function () {
        return liff.init({ liffId: cfg.liffId }).then(function () {
          if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return new Promise(function () {}); }
        });
      },
      call: function (action, payload) {
        var token = liff.getIDToken();
        if (!token) { liff.login({ redirectUri: location.href }); return new Promise(function () {}); }
        var body = Object.assign({ action: action, idToken: token }, payload || {});
        return fetch(cfg.apiUrl, { method: "POST", body: JSON.stringify(body) })
          .then(function (r) { return r.json(); }, function () { throw err("network", "連不上網路，請稍後再試"); })
          .then(function (j) {
            if (j.ok) return j.data;
            if (j.error === "auth") { liff.login({ redirectUri: location.href }); return new Promise(function () {}); }
            throw err(j.error, j.message);
          });
      }
    };
  }

  /* ---------- 示範：同樣的規則，資料放 localStorage ---------- */
  function fake() {
    var KEY = "flj-demo-v1";
    if (qs.get("reset") === "1") try { localStorage.removeItem(KEY); } catch (e) {}
    var today = FLJ.todayStr();
    // 示範梯次：讓「今天」落在第 1 週第 2 天，和風格型錄同一個情境
    var cohort = { id: "demo", name: "示範梯次", week0: FLJ.addDays(today, -8), schedule: null };
    var mem = null;
    function load() {
      if (mem) return mem;
      try { mem = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { mem = null; }
      return (mem = mem || { profile: null, joined: false, entries: {} });
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} }
    function need(cond, code, msg) { if (!cond) throw err(code, msg); }
    var J = window.FLJ_JOURNALS;
    function prevSleep(before) {
      var prev = null, prevDate = "";
      Object.keys(mem.entries).forEach(function (d) {
        var e = mem.entries[d];
        if (d < before && d > prevDate && (e.sleep.bed || e.sleep.wake)) { prev = e.sleep; prevDate = d; }
      });
      return prev;
    }
    function weekData(w) {
      var first = FLJ.addDays(cohort.week0, w * 7), days = [];
      for (var d = 0; d < 7; d++) { var ds = FLJ.addDays(first, d); if (ds <= today) days.push({ date: ds, entry: mem.entries[ds] || null }); }
      return { week: w, days: days, prevSleep: days.length ? prevSleep(first) : null };
    }
    var actions = {
      bootstrap: function (p) {
        var s = load();
        var out = { profile: s.profile, enrollments: s.joined ? [cohort] : [], today: today, lineName: "示範學員", cohort: p.cohortId === "demo" ? cohort : (p.cohortId ? null : undefined) };
        if (s.profile && s.joined) { out.week = weekData(FLJ.weekOf(FLJ.dayIndex(cohort.week0, today))); out.week.cohortId = "demo"; }
        return out;
      },
      saveProfile: function (p) {
        var x = p.profile || {}, name = String(x.name || "").trim().slice(0, 30);
        need(name, "bad_input", "請填姓名");
        var h = Number(x.height);
        load().profile = { name: name, birthday: FLJ.isDateStr(x.birthday) ? x.birthday : "", height: h >= 50 && h <= 250 ? String(h) : "", sex: ["女", "男"].indexOf(x.sex) >= 0 ? x.sex : "" };
        save(); return mem.profile;
      },
      join: function (p) {
        need(p.cohortId === "demo", "no_cohort", "找不到這個梯次");
        need(load().profile, "no_profile", "請先填基本資料");
        mem.joined = true; save(); return cohort;
      },
      getDay: function (p) {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        need(FLJ.dateAllowed(cohort.week0, p.date, today), "bad_date", "這一天不能記錄");
        return { entry: mem.entries[p.date] || null, prevSleep: prevSleep(p.date) };
      },
      getWeek: function (p) {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        var w = Number(p.week);
        need(w >= 0 && w <= FLJ.LAST_WEEK && w === Math.floor(w), "bad_input", "不認得的週次");
        return weekData(w);
      },
      saveDay: function (p) {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        need(FLJ.dateAllowed(cohort.week0, p.date, today), "bad_date", "這一天不能記錄");
        var j = FLJ.journalFor(J.journals, FLJ.weekOf(FLJ.dayIndex(cohort.week0, p.date)), null);
        var clean = FLJ.cleanEntry(p.entry, j, J.common.tally);
        mem.entries[p.date] = clean; save();
        return { entry: clean, savedAt: new Date().toTimeString().slice(0, 8) };
      }
    };
    return {
      demo: true,
      init: function () { return Promise.resolve(); },
      call: function (action, payload) {
        return new Promise(function (ok, no) {
          setTimeout(function () {
            try { ok(JSON.parse(JSON.stringify(actions[action](payload || {})))); } catch (e) { no(e); }
          }, qs.get("slow") === "1" ? 2500 : 120);
        });
      }
    };
  }

  window.FLJ_API = demo ? fake() : real();
})();
