/* Apply to the Apps Script main file after the meal-photo integration is installed. */
function integrateJournalReads(source, helpers) {
  var updated = source.replace(/\r\n/g, "\n");
  if (updated.includes("function readJournalDays_(")) return updated;
  function replace(from, to) {
    if (updated.split(from).length !== 2) throw new Error("Expected one Apps Script hook: " + from);
    updated = updated.replace(from, function () { return to; });
  }
  function removeSection(first, next) {
    var start = updated.indexOf(first), end = updated.indexOf(next, start);
    if (start < 0 || end <= start) throw new Error("Expected Apps Script section: " + first);
    updated = updated.slice(0, start) + updated.slice(end);
  }
  removeSection('/* 只讀「索引」欄（梯次|使用者|日期）', 'function keyRows_(');
  replace('function batchKeyRows_(sh, pre, width) {', 'function batchKeyRows_(sh, pre, width, select) {');
  replace('    var keys = keyRows_(sh, pre).rows, rows = [];',
    '    var keys = keyRows_(sh, pre).rows, rows = [];\n    if (select) keys = select(keys);');
  removeSection('/* 某天之前最近一次有填的作息 */', 'function getDay_(');
  replace('  var mine = myRows_(c.id, who.sub), hit = mine.rows.filter(function (x) { return x.date === date; })[0];\n' +
    '  var cells = hit ? mine.sh.getRange(hit.row, 5, 1, mealPhotoWidth_(mine.sh) - 4).getValues()[0] : [];\n' +
    '  var entry = parse_(cells[0]);\n' +
    '  return { entry: entry, mealPhotos: mealPhotoIds_(entry, cells[3]), prevSleep: prevSleep_(mine, date) };',
    '  var result = readJournalDays_(c.id, who.sub, [date], date), row = result.days[0];\n' +
    '  return { entry: row.entry, mealPhotos: row.mealPhotos, prevSleep: result.prevSleep };');
  replace('  var first = FLJ.addDays(c.week0, w * 7), dates = [], t = today_(), map = {};',
    '  var first = FLJ.addDays(c.week0, w * 7), dates = [], t = today_();');
  replace('  var mine = myRows_(c.id, sub);\n' +
    '  var width = mealPhotoWidth_(mine.sh) - 4;\n' +
    '  mine.rows.forEach(function (x) {\n' +
    '    if (dates.indexOf(x.date) < 0) return;\n' +
    '    var cells = mine.sh.getRange(x.row, 5, 1, width).getValues()[0], entry = parse_(cells[0]);\n' +
    '    map[x.date] = { date: x.date, entry: entry, mealPhotos: mealPhotoIds_(entry, cells[3]) };\n' +
    '  });\n' +
    '  return { week: w, days: dates.map(function (ds) { return map[ds] || { date: ds, entry: null, mealPhotos: {} }; }), prevSleep: dates.length ? prevSleep_(mine, first) : null };',
    '  var result = readJournalDays_(c.id, sub, dates, first);\n' +
    '  return { week: w, days: result.days, prevSleep: result.prevSleep };');
  if (!updated.includes('return { thumbs: thumbs, photoIds: photoIds };')) {
    replace('  var hit = mealPhotoFind_(day), thumbs = {};\n' +
      '  if (!hit || !Object.keys(hit.meta).length) return { thumbs: thumbs };',
      '  var hit = mealPhotoFind_(day), thumbs = {}, photoIds = {};\n' +
      '  if (!hit || !Object.keys(hit.meta).length) return { thumbs: thumbs, photoIds: photoIds };');
    replace('    if (photos[meal] && photos[meal].id && meals[meal] && meals[meal].food && cells[slots[i]]) thumbs[meal] = cells[slots[i]];\n' +
      '  });\n  return { thumbs: thumbs };',
      '    if (!photos[meal] || !photos[meal].id || !meals[meal] || !meals[meal].food || !cells[slots[i]]) return;\n' +
      '    thumbs[meal] = cells[slots[i]];\n' +
      '    photoIds[meal] = photos[meal].id;\n' +
      '  });\n  return { thumbs: thumbs, photoIds: photoIds };');
  }
  return updated.trimEnd() + "\n\n" + helpers.trim() + "\n";
}

if (typeof module !== "undefined") module.exports = integrateJournalReads;

if (typeof require !== "undefined" && require.main === module) {
  // node apps-script/integrate-journal-reads.js <existing-Code.gs> > <updated-Code.gs>
  const fs = require("node:fs");
  const path = require("node:path");
  const input = process.argv[2];
  if (!input) throw new Error("Provide the Apps Script main file that includes the meal-photo routes");
  const helpers = fs.readFileSync(path.join(__dirname, "JournalReads.gs"), "utf8");
  process.stdout.write(integrateJournalReads(fs.readFileSync(input, "utf8"), helpers));
}
