/* Apps Script helpers for meal photos. Entries columns A:G keep their existing layout. */
var FLJ_MEAL_KEYS = ["breakfast", "am_snack", "lunch", "pm_snack", "dinner", "night"];
var FLJ_MEAL_PHOTO_COL = 8;
var FLJ_MEAL_PHOTO_HEADERS = ["餐照索引", "早餐縮圖", "早點縮圖", "午餐縮圖", "午點縮圖", "晚餐縮圖", "晚點縮圖"];
var FLJ_MEAL_FULL_MAX = 333332;
var FLJ_MEAL_THUMB_MAX = 26664;

function mealPhotoIds_(entry, metadata) {
  var meals = (entry && entry.meals) || {}, photos = parse_(metadata) || {}, ids = {};
  FLJ_MEAL_KEYS.forEach(function (key) {
    if (meals[key] && meals[key].food && photos[key] && photos[key].id) ids[key] = photos[key].id;
  });
  return ids;
}

function mealPhotoDay_(req, who) {
  var c = myCohort_(req.cohortId, who), date = String(req.date || "");
  if (!FLJ.journalDateAllowed(c, date, today_())) fail_("bad_date", "這一天不能記錄");
  var j = FLJ.journalFor(FLJ_JOURNALS.journals, FLJ.weekOf(FLJ.dayIndex(c.week0, date)), c.schedule);
  if (!j) fail_("bad_date", "這一天沒有日誌");
  return { c: c, date: date, key: c.id + "|" + who.sub + "|" + date, meals: j.meals };
}

function mealPhotoSlot_(day, meal) {
  var index = FLJ_MEAL_KEYS.indexOf(meal);
  if (index < 0 || !day.meals.some(function (m) { return m.k === meal; })) fail_("bad_input", "不認得的餐別");
  return index + 1;
}

function mealPhotoWidth_(sh) {
  return sh.getLastColumn() >= FLJ_MEAL_PHOTO_COL ? FLJ_MEAL_PHOTO_COL : 5;
}

function mealPhotoFind_(day) {
  var sh = sheet_("entries");
  var hit = sh.getRange("A:A").createTextFinder(day.key).matchEntireCell(true).matchCase(true).findNext();
  if (!hit) return null;
  var row = hit.getRow(), values = sh.getRange(row, 1, 1, mealPhotoWidth_(sh)).getValues()[0];
  if (String(values[0]) !== day.key) fail_("busy", "日誌正在更新，請再試一次");
  return { sh: sh, row: row, entry: parse_(values[4]), meta: parse_(values[7]) || {} };
}

function mealPhotoColumns_(sh) {
  if (sh.getLastColumn() >= FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1) return;
  var required = FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1, max = sh.getMaxColumns();
  if (max < required) sh.insertColumnsAfter(max, required - max);
  sh.getRange(1, FLJ_MEAL_PHOTO_COL, 1, FLJ_MEAL_PHOTO_HEADERS.length).setValues([FLJ_MEAL_PHOTO_HEADERS]);
  sh.hideColumns(FLJ_MEAL_PHOTO_COL, FLJ_MEAL_PHOTO_HEADERS.length);
}

function mealPhotoRow_(sh, row) {
  return sh.getRange(row, FLJ_MEAL_PHOTO_COL, 1, FLJ_MEAL_PHOTO_HEADERS.length);
}

function mealPhotoUuid_(s) {
  return typeof s === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(s);
}

function saveMealPhoto_(req, who) {
  var day = mealPhotoDay_(req, who), slot = mealPhotoSlot_(day, req.meal);
  var version = Number(req.version), remove = req.photoId === null;
  if (!Number.isSafeInteger(version) || version <= 0 || version > Date.now() + 300000 ||
      !mealPhotoUuid_(req.opId) || (!remove && !mealPhotoUuid_(req.photoId))) fail_("bad_input", "餐照版本不正確");
  if (!remove && (typeof req.data !== "string" || req.data.length > FLJ_MEAL_FULL_MAX || !isJpeg_(req.data, MAX_PHOTO) ||
      typeof req.thumb !== "string" || req.thumb.length > FLJ_MEAL_THUMB_MAX || !isJpeg_(req.thumb, MAX_THUMB))) {
    fail_("bad_input", "照片格式或大小不符，請重新選一張");
  }

  return withLock_(function () {
    var hit = mealPhotoFind_(day);
    if (!hit) {
      if (remove) return { photoId: null };
      fail_("not_found", "請先儲存餐點文字");
    }
    var old = hit.meta[req.meal];
    if (old && (old.op === req.opId || old.version > version || (old.version === version && old.op > req.opId))) {
      return { photoId: old.id || null };
    }
    var meal = hit.entry && hit.entry.meals && hit.entry.meals[req.meal];
    if (!remove && !(meal && meal.food)) fail_("not_found", "請先儲存餐點文字");
    mealPhotoColumns_(hit.sh);
    var range = mealPhotoRow_(hit.sh, hit.row), cells = range.getValues()[0], fileId = "";
    try {
      if (!remove) {
        var blob = Utilities.newBlob(Utilities.base64Decode(req.data), "image/jpeg", req.photoId + ".jpg");
        var file = photoFolder_(day.c.id).createFile(blob);
        fileId = file.getId();
        file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      }
      hit.meta[req.meal] = { id: req.photoId, version: version, op: req.opId, file: fileId };
      cells[0] = JSON.stringify(hit.meta);
      cells[slot] = remove ? "" : req.thumb;
      range.setValues([cells]);
    } catch (error) {
      if (fileId) trash_(fileId);
      throw error;
    }
    if (old && old.file) trash_(old.file);
    return { photoId: req.photoId };
  });
}

function getMealPhotoThumbs_(req, who) {
  var day = mealPhotoDay_(req, who);
  if (!Array.isArray(req.meals) || req.meals.length < 1 || req.meals.length > FLJ_MEAL_KEYS.length) {
    fail_("bad_input", "請選擇要看的餐別");
  }
  var slots = req.meals.map(function (meal) { return mealPhotoSlot_(day, meal); });
  var hit = mealPhotoFind_(day), thumbs = {}, photoIds = {};
  if (!hit || !Object.keys(hit.meta).length) return { thumbs: thumbs, photoIds: photoIds };
  var cells = hit.sh.getRange(hit.row, 1, 1, FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1).getValues()[0];
  if (String(cells[0]) !== day.key) fail_("busy", "照片正在更新，請再試一次");
  var photos = parse_(cells[FLJ_MEAL_PHOTO_COL - 1]) || {}, entry = parse_(cells[4]), meals = (entry && entry.meals) || {};
  req.meals.forEach(function (meal, i) {
    var thumb = cells[FLJ_MEAL_PHOTO_COL - 1 + slots[i]];
    if (!photos[meal] || !photos[meal].id || !meals[meal] || !meals[meal].food || !thumb) return;
    thumbs[meal] = thumb;
    photoIds[meal] = photos[meal].id;
  });
  return { thumbs: thumbs, photoIds: photoIds };
}

function getMealPhoto_(req, who) {
  var day = mealPhotoDay_(req, who);
  mealPhotoSlot_(day, req.meal);
  var hit = mealPhotoFind_(day), photo = hit && hit.meta[req.meal];
  var meal = hit && hit.entry && hit.entry.meals && hit.entry.meals[req.meal];
  if (!(photo && photo.id && photo.file && meal && meal.food)) fail_("not_found", "找不到這張照片");
  var file = DriveApp.getFileById(photo.file);
  return { data: Utilities.base64Encode(file.getBlob().getBytes()) };
}

/* Called inside the existing day-save lock. A cleared meal drops its thumbnail and file reference together. */
function writeDayWithMealPhotos_(sh, hit, row, entry, version) {
  if (!hit) { addRow_(sh, row); return; }
  var index = hit.getRow(), removed = [];
  if (sh.getLastColumn() >= FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1) {
    var cells = mealPhotoRow_(sh, index).getValues()[0], photos = parse_(cells[0]) || {};
    FLJ_MEAL_KEYS.forEach(function (key, i) {
      var photo = photos[key];
      if (photo && photo.id && !(entry.meals[key] && entry.meals[key].food)) {
        removed.push(photo.file);
        photos[key] = { id: null, version: Math.max(photo.version, version), op: photo.op, file: "" };
        cells[i + 1] = "";
      }
    });
    if (removed.length) {
      cells[0] = JSON.stringify(photos);
      row = row.concat(cells);
    }
  }
  sh.getRange(index, 1, 1, row.length).setValues([row]);
  removed.forEach(trash_);
}
