/* Add the meal-photo hooks to the existing Apps Script "程式碼.gs" file. */
function integrateMealPhotos(source) {
  if (source.includes('case "saveMealPhoto":')) return source;
  var updated = source.replace(/\r\n/g, "\n");
  function change(from, to) {
    var first = updated.indexOf(from);
    if (first < 0 || first !== updated.lastIndexOf(from)) throw new Error("Expected one Apps Script hook: " + from);
    updated = updated.replace(from, function () { return to; });
  }
  change(
    '    if (body.length > limit) fail_("too_big", "資料太大");',
    '    if (/^\\{\\s*"action"\\s*:\\s*"saveMealPhoto"/.test(body)) limit = FLJ_MEAL_FULL_MAX + FLJ_MEAL_THUMB_MAX + 5000;\n' +
    '    if (body.length > limit) fail_("too_big", "資料太大");'
  );
  change(
    '    case "deletePhoto": return deletePhoto_(req, who);',
    '    case "deletePhoto": return deletePhoto_(req, who);\n' +
    '    case "saveMealPhoto": return saveMealPhoto_(req, who);\n' +
    '    case "getMealPhotoThumbs": return getMealPhotoThumbs_(req, who);\n' +
    '    case "getMealPhoto": return getMealPhoto_(req, who);'
  );
  change(
    '  if (req.cohortId) out.cohort = cohorts[String(req.cohortId)] || null;',
    '  out.mealPhotos = true;\n  if (req.cohortId) out.cohort = cohorts[String(req.cohortId)] || null;'
  );
  change(
    '  return { entry: hit ? parse_(mine.sh.getRange(hit.row, 5).getValue()) : null, prevSleep: prevSleep_(mine, date) };',
    '  var cells = hit ? mine.sh.getRange(hit.row, 5, 1, mealPhotoWidth_(mine.sh) - 4).getValues()[0] : [];\n' +
    '  var entry = parse_(cells[0]);\n' +
    '  return { entry: entry, mealPhotos: mealPhotoIds_(entry, cells[3]), prevSleep: prevSleep_(mine, date) };'
  );
  change(
    '  mine.rows.forEach(function (x) {\n' +
    '    if (dates.indexOf(x.date) >= 0) map[x.date] = parse_(mine.sh.getRange(x.row, 5).getValue());\n' +
    '  });\n' +
    '  return { week: w, days: dates.map(function (ds) { return { date: ds, entry: map[ds] || null }; }), prevSleep: dates.length ? prevSleep_(mine, first) : null };',
    '  var width = mealPhotoWidth_(mine.sh) - 4;\n' +
    '  mine.rows.forEach(function (x) {\n' +
    '    if (dates.indexOf(x.date) < 0) return;\n' +
    '    var cells = mine.sh.getRange(x.row, 5, 1, width).getValues()[0], entry = parse_(cells[0]);\n' +
    '    map[x.date] = { date: x.date, entry: entry, mealPhotos: mealPhotoIds_(entry, cells[3]) };\n' +
    '  });\n' +
    '  return { week: w, days: dates.map(function (ds) { return map[ds] || { date: ds, entry: null, mealPhotos: {} }; }), prevSleep: dates.length ? prevSleep_(mine, first) : null };'
  );
  change(
    '    if (hit) sh.getRange(hit.getRow(), 1, 1, row.length).setValues([row]);\n    else addRow_(sh, row);\n    try { writeSummary_',
    '    writeDayWithMealPhotos_(sh, hit, row, clean, version);\n    try { writeSummary_'
  );
  return updated;
}

if (typeof module !== "undefined") module.exports = integrateMealPhotos;

if (typeof require !== "undefined" && require.main === module) {
  // node apps-script/integrate-meal-photos.js <existing-Code.gs> > <updated-Code.gs>
  const fs = require("node:fs");
  const path = require("node:path");
  const input = process.argv[2];
  if (!input) throw new Error("Provide the existing Apps Script main source file");
  const updated = integrateMealPhotos(fs.readFileSync(input, "utf8")).trimEnd();
  const helpers = fs.readFileSync(path.join(__dirname, "MealPhotos.gs"), "utf8");
  process.stdout.write(updated + (updated.includes("function saveMealPhoto_(") ? "\n" : "\n\n" + helpers));
}
