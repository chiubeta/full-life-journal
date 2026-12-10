/* 單日日誌的餐照。索引只讀 key，大圖在點開時才讀。 */
(function () {
  "use strict";
  var db;
  function open() {
    if (!db) db = new Promise(function (resolve, reject) {
      var req = indexedDB.open("flj-meal-photos-v1", 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore("saved");
        req.result.createObjectStore("pending");
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    }).catch(function (error) { db = null; throw error; });
    return db;
  }

  function store(name, mode, operation, openDb) {
    return (openDb || open)().then(function (database) {
      return new Promise(function (resolve, reject) {
        var tx = database.transaction(name, mode);
        var req = operation(tx.objectStore(name));
        tx.oncomplete = function () { resolve(req && req.result); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  var imageCaches = {
    thumb: { name: "flj-meal-thumbnails-v1", store: "thumbs", limit: 96 },
    full: { name: "flj-meal-large-images-v1", store: "images", limit: 24 }
  };
  var IMAGE_MAX_AGE = 7 * 86400000;
  function openImageCache(config) {
    if (!config.db) config.db = new Promise(function (resolve, reject) {
      var req = indexedDB.open(config.name, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(config.store).createIndex("created", "created");
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    }).catch(function (error) { config.db = null; throw error; });
    return config.db;
  }

  function imageCacheStore(kind, mode, operation) {
    var config = imageCaches[kind];
    return store(config.store, mode, operation, function () { return openImageCache(config); });
  }

  function cacheImages(kind, entries) {
    if (!entries.length) return;
    return imageCacheStore(kind, "readwrite", function (s) {
      var created = Date.now();
      entries.forEach(function (item) {
        if (item.current()) s.put({ id: item.id, data: item.data, created: created }, item.key);
      });
      var count = s.count(), index = s.index("created");
      count.onsuccess = function () {
        var excess = count.result - imageCaches[kind].limit, scan = index.openKeyCursor();
        scan.onsuccess = function () {
          var cursor = scan.result;
          if (!cursor || (excess <= 0 && cursor.key >= created - IMAGE_MAX_AGE)) return;
          s.delete(cursor.primaryKey);
          excess--;
          cursor.continue();
        };
      };
    }).catch(function () {});
  }

  function readCachedImage(kind, k, id) {
    return imageCacheStore(kind, "readonly", function (s) { return s.get(k); }).then(function (item) {
      return item && item.id === id && item.created >= Date.now() - IMAGE_MAX_AGE ? photoUrl(item.data) : "";
    }).catch(function () { return ""; });
  }

  function removeCachedImages(k) {
    return Promise.all(Object.keys(imageCaches).map(function (kind) {
      return imageCacheStore(kind, "readwrite", function (s) { return s.delete(k); }).catch(function () {});
    }));
  }

  function photoUrl(data) {
    var url = FLJ.safePhoto("data:image/jpeg;base64," + data);
    if (!url) throw new Error("這張照片打不開");
    return url;
  }

  function create(api, owner, waitingForDay, notify) {
    var saved = new Map(), pending = new Map(), thumbs = new Map(), syncing = null, failed = new Set();
    var staging = 0, generations = new Map();
    var prefix = JSON.stringify([owner, api.demo ? "demo" : "live"]).slice(0, -1) + ",";
    function key(cid, date, meal) { return prefix + JSON.stringify([cid, date, meal]).slice(1); }
    function keys(name) {
      return store(name, "readonly", function (s) { return s.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff")); });
    }
    function init() {
      return keys(api.demo ? "saved" : "pending").then(function (list) {
        list.forEach(function (k) { (api.demo ? saved : pending).set(k, true); });
      });
    }

    function absorb(cid, date, meals, ids) {
      if (api.demo) return;
      meals.forEach(function (meal) {
        var k = key(cid, date, meal.k), id = ids && ids[meal.k];
        var previous = saved.get(k);
        if (id !== previous) {
          thumbs.delete(k);
          if (previous) removeCachedImages(k);
        }
        if (id) saved.set(k, id); else saved.delete(k);
      });
    }

    function status(cid, date, meal) {
      var k = key(cid, date, meal), item = pending.get(k);
      return {
        photo: item && item !== true ? !!item.id : saved.has(k),
        savedId: saved.get(k),
        unsynced: !!item,
        failed: failed.has(k)
      };
    }

    function syncState() {
      return { pending: staging > 0 || pending.size > 0, failed: !staging && pending.size > 0 && failed.size === pending.size };
    }

    async function change(cid, date, meal, image) {
      var k = key(cid, date, meal), name = api.demo ? "saved" : "pending";
      var item = { id: image ? crypto.randomUUID() : null, op: crypto.randomUUID(), version: Math.max(Date.now(), (pending.get(k) || {}).version + 1 || 0), image: image };
      if (!api.demo) {
        staging++;
        generations.set(k, (generations.get(k) || 0) + 1);
      }
      try {
        await store(name, "readwrite", function (s) {
          if (api.demo && !image) return s.delete(k);
          return s.put(item, k);
        });
        if (api.demo) {
          if (image) saved.set(k, item.id); else saved.delete(k);
        } else {
          pending.set(k, { id: item.id, op: item.op, version: item.version });
          await removeCachedImages(k);
        }
        thumbs.delete(k);
        failed.delete(k);
      } finally {
        if (!api.demo) staging--;
      }
    }

    function remoteParams(cid, date, meal) {
      return { cohortId: cid, date: date, meal: meal };
    }

    function sync(retry) {
      if (api.demo || navigator.onLine === false) return;
      if (retry) failed.clear();
      if (syncing) return syncing;
      var moreChanges = false;
      syncing = (async function () {
        for (var k of pending.keys()) {
          if (failed.has(k)) continue;
          var parts = JSON.parse(k), cid = parts[2], date = parts[3], meal = parts[4];
          if (waitingForDay(cid, date)) continue;
          var item = null;
          try {
            item = await store("pending", "readonly", function (s) { return s.get(k); });
            if (!item) { pending.delete(k); continue; }
            pending.set(k, { id: item.id, op: item.op, version: item.version });
            var r = await api.call("saveMealPhoto", Object.assign(remoteParams(cid, date, meal), {
              photoId: item.id, opId: item.op, version: item.version,
              data: item.image && item.image.data, thumb: item.image && item.image.thumb
            }));
            if (r.photoId) saved.set(k, r.photoId); else saved.delete(k);
            await store("pending", "readwrite", function (s) {
              var req = s.get(k);
              req.onsuccess = function () { if (req.result && req.result.op === item.op) s.delete(k); };
            });
            if (pending.has(k) && pending.get(k).op === item.op) pending.delete(k);
            thumbs.delete(k);
          } catch (error) {
            if (!item || (pending.get(k) || {}).op === item.op) failed.add(k);
          } finally {
            if (item && pending.has(k) && pending.get(k).op !== item.op) moreChanges = true;
            notify(cid, date);
          }
        }
      })().finally(function () {
        syncing = null;
        if (moreChanges) sync();
      });
      return syncing;
    }

    async function localImage(k, size) {
      var name = api.demo ? "saved" : (pending.has(k) ? "pending" : null);
      if (!name) return "";
      var item = await store(name, "readonly", function (s) { return s.get(k); });
      return item && item.image ? photoUrl(item.image[size]) : "";
    }

    async function thumbnails(cid, date, meals, show) {
      var ready = {}, missing = [], versions = new Map();
      await Promise.all(meals.map(async function (meal) {
        var k = key(cid, date, meal), id = saved.get(k), version = generations.get(k);
        versions.set(k, version);
        if (thumbs.has(k)) { ready[meal] = thumbs.get(k); return; }
        var local = await localImage(k, "thumb").catch(function () { return ""; });
        if (!local && id && !api.demo && !pending.has(k)) local = await readCachedImage("thumb", k, id);
        if (version !== generations.get(k)) return;
        if (local && id === saved.get(k)) {
          ready[meal] = local;
          remember(k, local);
        } else if (id && !api.demo && !pending.has(k)) missing.push(meal);
      }));
      if (Object.keys(ready).length) show(ready);
      if (!missing.length) return;

      var response = await api.call("getMealPhotoThumbs", { cohortId: cid, date: date, meals: missing });
      var fetched = {}, cacheable = [];
      missing.forEach(function (meal) {
        var k = key(cid, date, meal), id = response.photoIds && response.photoIds[meal];
        var data = response.thumbs && response.thumbs[meal];
        function current() { return versions.get(k) === generations.get(k) && !pending.has(k) && (!id || id === saved.get(k)); }
        if (!data || !current()) return;
        var url = photoUrl(data);
        fetched[meal] = url;
        if (id) {
          remember(k, url);
          cacheable.push({ key: k, id: id, data: data, current: current });
        }
      });
      show(fetched);
      await cacheImages("thumb", cacheable);
    }

    function remember(k, url) {
      thumbs.set(k, url);
      if (thumbs.size > 36) thumbs.delete(thumbs.keys().next().value);
    }

    async function full(cid, date, meal) {
      var k = key(cid, date, meal), id = saved.get(k), version = generations.get(k);
      var local = await localImage(k, "data").catch(function () { return ""; });
      if (local && version === generations.get(k)) return local;
      function current() {
        return version === generations.get(k) && saved.get(k) === id && !pending.has(k);
      }
      if (!id || api.demo || !current()) throw new Error("找不到這張照片");
      var cached = await readCachedImage("full", k, id);
      if (!current()) throw new Error("照片已更新");
      if (cached) return cached;
      var r = await api.call("getMealPhoto", remoteParams(cid, date, meal));
      if (!current()) throw new Error("照片已更新");
      var url = photoUrl(r.data);
      if (r.photoId === id) await cacheImages("full", [{ key: k, id: id, data: r.data, current: current }]);
      if (!current()) throw new Error("照片已更新");
      return url;
    }

    return { init: init, absorb: absorb, status: status, syncState: syncState, change: change, sync: sync, thumbnails: thumbnails, full: full };
  }

  window.FLJ_MEAL_PHOTOS = { create: create };
})();
