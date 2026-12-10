/* 資料存取：真的（LIFF＋Apps Script）或示範（瀏覽器 localStorage），兩邊動作名稱與回傳格式一樣 */
(function () {
  "use strict";
  var cfg = window.FLJ_CONFIG || {};
  var qs = new URLSearchParams(location.search);
  var demo = !cfg.liffId || !cfg.apiUrl || qs.get("demo") === "1";

  function err(code, message) { var e = new Error(message); e.code = code; return e; }

  /* ---------- 真的：每次帶 LINE ID token，後端自己驗證是誰 ---------- */
  function real() {
    var KEY = "flj-relogin", firstCall = true;
    // 登入回來的網址會多 code、state 這些參數，再登入一次時拿掉，免得用到舊的
    function cleanUrl() {
      var u = new URL(location.href);
      ["code", "state", "liffClientId", "liffRedirectUri", "error", "error_description"].forEach(function (k) { u.searchParams.delete(k); });
      return u.toString();
    }
    // ID token 過期時重新登入：先登出再登入，LINE 才會發新的 token；連續兩次還不行就停下來，不要一直轉圈
    function relogin() {
      if (window.FLJ_PERSIST) window.FLJ_PERSIST();
      var n = 0; try { n = Number(sessionStorage.getItem(KEY) || 0); } catch (e) {}
      if (n >= 2) { try { sessionStorage.removeItem(KEY); } catch (e) {} return Promise.reject(err("auth", "登入一直沒有成功，請把這個頁面關掉，再重新打開一次")); }
      try { sessionStorage.setItem(KEY, String(n + 1)); } catch (e) {}
      if (liff.isInClient()) { location.reload(); return new Promise(function () {}); }
      try { if (liff.isLoggedIn()) liff.logout(); } catch (e) {}
      liff.login({ redirectUri: cleanUrl() });
      return new Promise(function () {});
    }
    function expired() {
      try { var d = liff.getDecodedIDToken(); return !d || !d.exp || d.exp * 1000 < Date.now() + 60000; } catch (e) { return true; }
    }
    return {
      demo: false,
      cacheOwner: function () {
        if (!liff.isLoggedIn() || expired()) return "";
        var decoded = liff.getDecodedIDToken();
        return typeof decoded.sub === "string" ? decoded.sub : "";
      },
      init: function () {
        return liff.init({ liffId: cfg.liffId }).then(function () {
          if (!liff.isLoggedIn()) { liff.login({ redirectUri: cleanUrl() }); return new Promise(function () {}); }
        });
      },
      call: function (action, payload) {
        var token = liff.getIDToken();
        if (!token || expired()) return relogin();
        var body = Object.assign({ action: action, idToken: token }, payload || {});
        var controller = new AbortController(), timeout = firstCall ? 45000 : 20000;
        firstCall = false;
        var timer = setTimeout(function () { controller.abort(); }, timeout);
        return fetch(cfg.apiUrl, { method: "POST", body: JSON.stringify(body), signal: controller.signal })
          .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(timer); return j; }, function (e) {
            clearTimeout(timer); throw err("network", e.name === "AbortError" ? "連線等太久，請重新傳送" : "連不上網路，請稍後再試");
          })
          .then(function (j) {
            if (j.error === "auth") return relogin();
            try { sessionStorage.removeItem(KEY); } catch (e) {}
            if (j.ok) return j.data;
            throw err(j.error, j.message);
          });
      }
    };
  }

  /* ---------- 示範：同樣的規則，資料放 localStorage ---------- */
  function fake() {
    var KEY = "flj-demo-v1";
    if (qs.get("reset") === "1") try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(KEY) === 0) localStorage.removeItem(k); }); // 連示範照片一起清
    } catch (e) {}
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
      for (var d = 0; d < 7; d++) { var ds = FLJ.addDays(first, d); if (FLJ.journalDateAllowed(cohort, ds, today)) days.push({ date: ds, entry: mem.entries[ds] || null }); }
      return { week: w, days: days, prevSleep: days.length ? prevSleep(first) : null };
    }
    function bodyWeek(w) {
      need(load().joined, "not_member", "你還沒加入這個梯次");
      w = Number(w);
      var current = FLJ.bodyWeekNow(cohort, today);
      need(current >= 0, "not_open", "還沒開放量身與拍照");
      need(w === Math.floor(w) && w >= 0 && w <= current, "bad_input", "不認得的週次");
      return w;
    }
    /* 教練示範：三位假學員（每次產生一樣的資料）＋你自己 */
    function fakeClass() {
      var people = [["王小美", "女", "1985-04-02", "158", 0.9, 66], ["陳大明", "男", "1979-09-15", "172", 0.6, 82], ["林佳慧", "女", "1990-01-20", "163", 0.3, 59]];
      var foods = ["燕麥、水煮蛋", "雞胸肉便當", "生菜沙拉、鮭魚", "味噌湯、豆腐", "蔬菜蛋餅"];
      return people.map(function (p, i) {
        var seed = i + 7, entries = {}, end = FLJ.dayIndex(cohort.week0, today);
        function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
        for (var d = 0; d <= end; d++) {
          var ds = FLJ.addDays(cohort.week0, d);
          if (d < end - 2 + i && rnd() > p[4]) continue;
          if (d >= end - 2 + i) continue; // 讓三個人「最後一次記」不一樣
          var j = FLJ.journalFor(J.journals, FLJ.weekOf(d), null);
          entries[ds] = FLJ.cleanEntry({
            sleep: { bed: "23:" + (10 + Math.floor(rnd() * 40)), wake: "06:30" }, water: 4 + Math.floor(rnd() * 5),
            meals: { breakfast: { food: foods[Math.floor(rnd() * 5)], time: "07:30" }, lunch: { food: foods[Math.floor(rnd() * 5)], time: "12:10" } },
            tally: { veg: 5 + Math.floor(rnd() * 8), protein: 2 }, exercise: rnd() < 0.5 ? [{ type: "cardio", item: "快走", min: 30 }] : [],
            mood: { pick: FLJ.MOODS[Math.floor(rnd() * 5)], note: "" }
          }, j, J.common.tally);
        }
        var measures = [{ week: 0, date: cohort.week0, v: { weight: p[5], fat: 31 + i, waist: 80 + i * 4 } }];
        if (end >= 7) measures.push({ week: 1, date: FLJ.addDays(cohort.week0, 7), v: { weight: p[5] - 1.2 + i * 0.5, fat: 30.4 + i, waist: 78.5 + i * 4 } });
        return { sub: "Udemo" + i, profile: { name: p[0], sex: p[1], birthday: p[2], height: p[3] }, joinedAt: cohort.week0, entries: entries, measures: measures, photos: [] };
      });
    }
    function classNow() {
      var list = fakeClass(), s = load();
      if (s.joined && s.profile) {
        var b = actions.getBody();
        list.unshift({ sub: "Udemo-me", profile: s.profile, joinedAt: cohort.week0, entries: s.entries, measures: b.measures, photos: b.photos });
      }
      return list;
    }
    function coachCohorts() { return [cohort].concat((load().cohorts || [])); }
    var actions = {
      bootstrap: function (p) {
        var s = load();
        var out = { sub: "Udemo-me", profile: s.profile, enrollments: s.joined ? [cohort] : [], today: today, lineName: "示範學員", cohort: p.cohortId === "demo" ? cohort : (p.cohortId ? null : undefined) };
        var w = FLJ.cohortWeekNow(cohort, today);
        if (s.profile && s.joined && w >= 0) { out.week = weekData(w); out.week.cohortId = "demo"; }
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
        need(FLJ.journalDateAllowed(cohort, p.date, today), "bad_date", "這一天不能記錄");
        return { entry: mem.entries[p.date] || null, prevSleep: prevSleep(p.date) };
      },
      getWeek: function (p) {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        var w = Number(p.week);
        need(w >= 0 && w <= FLJ.courseLastWeek(cohort) && w === Math.floor(w), "bad_input", "不認得的週次");
        return weekData(w);
      },
      coachInit: function () {
        var n = classNow().length;
        return { cohorts: coachCohorts().map(function (c) { var x = Object.assign({}, c); x.students = c.id === "demo" ? n : 0; return x; }), today: today };
      },
      createCohort: function (p) {
        var id = String(p.id || "").trim();
        need(FLJ.isCohortId(id), "bad_input", "代碼只能用英文、數字、- 和 _");
        need(FLJ.isDateStr(p.week0), "bad_input", "請選第 0 週開始日");
        var bodyStart = String(p.bodyStart || ""), endDate = String(p.endDate || "");
        need(!bodyStart || (FLJ.isDateStr(bodyStart) && bodyStart <= p.week0), "bad_input", "量身與拍照開放日不能晚於第 0 週日誌開始日");
        need(!endDate || (FLJ.isDateStr(endDate) && endDate >= p.week0 && endDate <= FLJ.courseEnd({ week0: p.week0 })), "bad_input", "最後一天須在第 0 週日誌開始日至第 12 週最後一天之間");
        need(!coachCohorts().some(function (c) { return c.id === id; }), "bad_input", "這個代碼已經用過了，換一個");
        var schedule = {};
        if (bodyStart && bodyStart < p.week0) schedule.bodyStart = bodyStart;
        if (endDate) schedule.endDate = endDate;
        var c = { id: id, name: String(p.name || "").trim().slice(0, 40) || id, week0: p.week0, schedule: Object.keys(schedule).length ? schedule : null };
        load().cohorts = (mem.cohorts || []).concat([c]); save();
        return Object.assign({ students: 0 }, c);
      },
      coachCohort: function (p) {
        var c = coachCohorts().filter(function (x) { return x.id === p.cohortId; })[0];
        need(c, "no_cohort", "找不到這個梯次");
        var studs = c.id === "demo" ? classNow() : [];
        return {
          cohort: c, today: today, week: FLJ.cohortWeekNow(c, today),
          students: studs.map(function (s) {
            var sum = FLJ.studentSummary({ cohort: c, today: today, entries: s.entries, measures: s.measures, photoCount: s.photos.length, journals: J.journals, tallyCats: J.common.tally, cups: J.common.water.cups });
            sum.sub = s.sub; sum.name = s.profile.name; sum.sex = s.profile.sex; sum.birthday = s.profile.birthday; sum.height = s.profile.height;
            sum.joinedAt = s.joinedAt; sum.measures = s.measures;
            return sum;
          })
        };
      },
      coachStudent: function (p) {
        var s = classNow().filter(function (x) { return x.sub === p.sub; })[0];
        need(s, "not_found", "找不到這位學員");
        return { profile: s.profile, days: Object.keys(s.entries).map(function (d) { return { date: d, entry: s.entries[d] }; }), measures: s.measures, photos: s.photos };
      },
      coachPhoto: function (p) { return actions.getPhoto(p); },
      getAll: function () {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        return { days: Object.keys(mem.entries).filter(function (d) { return FLJ.journalDateAllowed(cohort, d, today); }).map(function (d) { return { date: d, entry: mem.entries[d] }; }) };
      },
      getBody: function () {
        return Object.assign(actions.getMeasures(), actions.getPhotos());
      },
      getMeasures: function () {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        var ms = mem.measures || {};
        return { measures: Object.keys(ms).map(Number).sort(function (a, b) { return a - b; }).map(function (w) { return { week: w, date: ms[w].date, v: ms[w].v }; }) };
      },
      getPhotos: function () {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        var ps = mem.photos || {};
        return {
          photos: Object.keys(ps).map(function (k) { var x = ps[k]; return { week: x.week, pose: x.pose, date: x.date, thumb: x.thumb }; }),
          photoWeeks: FLJ.photoWeeks(cohort.schedule, FLJ.courseLastWeek(cohort))
        };
      },
      saveMeasure: function (p) {
        var w = bodyWeek(p.week), m = FLJ.cleanMeasure(p.measure);
        mem.measures = mem.measures || {};
        if (!Object.keys(m.v).length) delete mem.measures[w];
        else { need(FLJ.bodyDateAllowed(cohort, w, m.date, today), "bad_date", "量測日期須在開放日期和本梯次最後一天之間，且不得晚於今天"); mem.measures[w] = m; }
        save();
        return actions.getMeasures().measures;
      },
      uploadPhoto: function (p) {
        var w = bodyWeek(p.week); need(FLJ.poseOf(p.pose), "bad_input", "不認得的角度");
        need(/^\/9j\//.test(p.data || "") && /^\/9j\//.test(p.thumb || ""), "bad_input", "照片格式不對，請重新選一張");
        var key = w + "|" + p.pose, date = FLJ.bodyDateAllowed(cohort, w, p.date, today) ? p.date : today;
        try { localStorage.setItem(KEY + "-photo-" + key, p.data); }
        catch (e) { throw err("too_big", "示範模式的手機空間不夠，請先刪掉幾張照片"); }
        mem.photos = mem.photos || {};
        mem.photos[key] = { week: w, pose: p.pose, date: date, thumb: p.thumb };
        save();
        return mem.photos[key];
      },
      getPhoto: function (p) {
        var d = null; try { d = localStorage.getItem(KEY + "-photo-" + Number(p.week) + "|" + p.pose); } catch (e) {}
        need(d, "not_found", "找不到這張照片");
        return { data: d };
      },
      deletePhoto: function (p) {
        var key = Number(p.week) + "|" + p.pose;
        try { localStorage.removeItem(KEY + "-photo-" + key); } catch (e) {}
        if (load().photos) delete mem.photos[key];
        save(); return { ok: true };
      },
      saveDay: function (p) {
        need(load().joined, "not_member", "你還沒加入這個梯次");
        need(FLJ.journalDateAllowed(cohort, p.date, today), "bad_date", "這一天不能記錄");
        var j = FLJ.journalFor(J.journals, FLJ.weekOf(FLJ.dayIndex(cohort.week0, p.date)), null);
        var clean = FLJ.cleanEntry(p.entry, j, J.common.tally);
        mem.versions = mem.versions || {};
        if ((mem.versions[p.date] || 0) > p.version) return { stale: true, version: mem.versions[p.date], entry: mem.entries[p.date] };
        mem.versions[p.date] = p.version;
        mem.entries[p.date] = clean; save();
        return { entry: clean, version: p.version, savedAt: new Date().toTimeString().slice(0, 8) };
      }
    };
    return {
      demo: true,
      cacheOwner: function () { return "Udemo-me"; },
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
  window.FLJ_API.roleUrl = function (coach) {
    var url = new URL(location.href);
    var next = new URLSearchParams();
    var cohort = url.searchParams.get("c");
    if (cohort) next.set("c", cohort);
    if (url.searchParams.get("demo") === "1") next.set("demo", "1");
    if (coach) next.set("coach", "1");
    url.search = next.toString();
    url.hash = "";
    return url.href;
  };
  var call = window.FLJ_API.call;
  window.FLJ_API.call = function (action, payload) {
    return call(action, payload).then(function (r) { return FLJ.cleanResponse(r, ""); });
  };
})();
