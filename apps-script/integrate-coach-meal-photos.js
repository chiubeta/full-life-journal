/* Install the coach-only meal-photo routes after the student meal-photo integration. */
function integrateCoachMealPhotos(source) {
  var updated = source.replace(/\r\n/g, "\n");
  if (updated.includes('case "coachMealPhotoThumbs":')) return updated;
  function replace(from, to) {
    if (updated.split(from).length !== 2) throw new Error("Expected one Apps Script hook: " + from);
    updated = updated.replace(from, function () { return to; });
  }
  replace('    case "coachPhoto": return coachPhoto_(req, who);',
    '    case "coachPhoto": return coachPhoto_(req, who);\n' +
    '    case "coachMealPhotoThumbs":\n' +
    '      coach_(who);\n' +
    '      return getMealPhotoThumbs_(req, { sub: String(req.sub || "") });\n' +
    '    case "coachMealPhoto":\n' +
    '      coach_(who);\n' +
    '      return getMealPhoto_(req, { sub: String(req.sub || "") });');
  replace('  var t = today_(), pre = c.id + "|" + sub + "|", days = [];\n' +
    '  eachRow_(sheet_("entries"), 5, function (r) {\n' +
    '    var k = String(r[0]); if (k.indexOf(pre) !== 0) return;\n' +
    '    var date = k.slice(pre.length);\n' +
    '    if (FLJ.journalDateAllowed(c, date, t)) days.push({ date: date, entry: parse_(r[4]) });\n' +
    '  });\n' +
    '  return { profile: profile_(sub), days: days, measures: myMeasures_(c.id, sub).list, photos: myPhotos_(c.id, sub).list };',
    '  var t = today_(), pre = c.id + "|" + sub + "|", sh = sheet_("entries");\n' +
    '  var days = batchKeyRows_(sh, pre, mealPhotoWidth_(sh), function (keys) {\n' +
    '    return keys.filter(function (key) { return FLJ.journalDateAllowed(c, key.rest, t); });\n' +
    '  }).map(function (hit) {\n' +
    '    var row = hit.values, entry = parse_(row[4]);\n' +
    '    return { date: String(row[0]).slice(pre.length), entry: entry, mealPhotos: mealPhotoIds_(entry, row[7]) };\n' +
    '  });\n' +
    '  return { profile: profile_(sub), days: days, measures: myMeasures_(c.id, sub).list, photos: myPhotos_(c.id, sub).list };');
  if (!updated.includes("  var cells = hit.sh.getRange(hit.row, 1, 1, FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1).getValues()[0];\n  if (String(cells[0]) !== day.key) fail_(\"busy\", \"照片正在更新，請再試一次\");\n  var photos = parse_(cells[FLJ_MEAL_PHOTO_COL - 1]) || {}, entry = parse_(cells[4]), meals = (entry && entry.meals) || {};")) {
    replace("  var cells = mealPhotoRow_(hit.sh, hit.row).getValues()[0];\n  var photos = parse_(cells[0]) || {}, meals = (hit.entry && hit.entry.meals) || {};",
      "  var cells = hit.sh.getRange(hit.row, 1, 1, FLJ_MEAL_PHOTO_COL + FLJ_MEAL_PHOTO_HEADERS.length - 1).getValues()[0];\n  if (String(cells[0]) !== day.key) fail_(\"busy\", \"照片正在更新，請再試一次\");\n  var photos = parse_(cells[FLJ_MEAL_PHOTO_COL - 1]) || {}, entry = parse_(cells[4]), meals = (entry && entry.meals) || {};");
    replace("    if (!photos[meal] || !photos[meal].id || !meals[meal] || !meals[meal].food || !cells[slots[i]]) return;\n    thumbs[meal] = cells[slots[i]];",
      "    var thumb = cells[FLJ_MEAL_PHOTO_COL - 1 + slots[i]];\n    if (!photos[meal] || !photos[meal].id || !meals[meal] || !meals[meal].food || !thumb) return;\n    thumbs[meal] = thumb;");
  }
  return updated;
}

if (typeof module !== "undefined") module.exports = integrateCoachMealPhotos;

if (typeof require !== "undefined" && require.main === module) {
  // node apps-script/integrate-coach-meal-photos.js <existing-Code.gs> > <updated-Code.gs>
  const fs = require("node:fs");
  const input = process.argv[2];
  if (!input) throw new Error("Provide the existing Apps Script main source file");
  process.stdout.write(integrateCoachMealPhotos(fs.readFileSync(input, "utf8")));
}
