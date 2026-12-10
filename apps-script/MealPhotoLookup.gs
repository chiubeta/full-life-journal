/* Large-photo lookups share a workbook. The cache holds row coordinates only. */
function mealLookup_(req, who) {
  var cid = String(req.cohortId || ""), date = String(req.date || ""), sub = who.sub;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cid)) fail_("not_member", "你還沒加入這個梯次");
  if (!FLJ.isDateStr(date)) fail_("bad_date", "這一天不能記錄");

  var cacheKey = "meal-rows:" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify([cid, sub, date])
  ));
  var cache, hints;
  try {
    cache = CacheService.getScriptCache();
    hints = parse_(cache.get(cacheKey));
  } catch (error) {}
  if (!Array.isArray(hints)) hints = [];

  var book = ss_(), cohorts = sheet_("cohorts", book), enrolls = sheet_("enrolls", book);
  function validCohort(row) {
    return String(row[0] || "").trim() === cid && FLJ.isDateStr(day_(row[2]).trim());
  }
  function enrolled(row) { return row[1] === sub && String(row[0]) === cid; }
  var cohort = mealLookupRow_(cohorts, hints[0], 4, validCohort);
  var member = mealLookupRow_(enrolls, hints[1], 2, enrolled);
  if (!cohort || !member) fail_("not_member", "你還沒加入這個梯次");

  var row = cohort.values;
  var c = { id: cid, name: String(row[1] || cid), week0: day_(row[2]).trim(), schedule: parse_(row[3]) };
  var day = mealPhotoDay_(req, who, c);
  mealPhotoSlot_(day, req.meal);
  var entries = sheet_("entries", book);
  function rightEntry(values) { return String(values[0]) === day.key; }
  var record = mealLookupRow_(entries, hints[2], FLJ_MEAL_PHOTO_COL, rightEntry, day.key);
  var entry = record && parse_(record.values[4]), meta = record && parse_(record.values[7]);
  var photo = meta && meta[req.meal], meal = entry && entry.meals && entry.meals[req.meal];
  if (!(photo && photo.id && photo.file && meal && meal.food)) fail_("not_found", "找不到這張照片");

  var positions = [cohort.index, member.index, record.index];
  if (cache && positions.some(function (index, i) { return index !== hints[i]; })) {
    try { cache.put(cacheKey, JSON.stringify(positions), 600); } catch (error) {}
  }
  return { fileId: photo.file, photoId: photo.id };
}

function mealLookupRow_(sh, index, width, match, exactKey) {
  if (Number.isInteger(index) && index > 1) {
    var cachedRow = null;
    try { cachedRow = sh.getRange(index, 1, 1, width).getValues()[0]; } catch (error) {}
    if (cachedRow && match(cachedRow)) return { index: index, values: cachedRow };
  }

  if (exactKey) {
    var hit = sh.getRange("A:A").createTextFinder(exactKey).matchEntireCell(true).matchCase(true).findNext();
    if (!hit) return null;
    var rowIndex = hit.getRow(), values;
    try { values = sh.getRange(rowIndex, 1, 1, width).getValues()[0]; }
    catch (error) { if (sh.getMaxColumns() < width) return null; throw error; }
    if (!match(values)) fail_("busy", "日誌正在更新，請再試一次");
    return { index: rowIndex, values: values };
  }

  var rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i > 0; i--) {
    if (match(rows[i])) return { index: i + 1, values: rows[i] };
  }
  return null;
}
