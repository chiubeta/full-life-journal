/* Apply the optimized large-photo lookup to the existing Apps Script main source. */
function integrateMealLookup(source, helpers) {
  var updated = source.replace(/\r\n/g, "\n");
  function replace(from, to) {
    if (updated.split(from).length !== 2) throw new Error("Expected one Apps Script hook: " + from);
    updated = updated.replace(from, function () { return to; });
  }
  var handler = "function getMealPhoto_(req, who) {\n  var photo = mealLookup_(req, who), file = DriveApp.getFileById(photo.fileId);\n  return { photoId: photo.photoId, data: Utilities.base64Encode(file.getBlob().getBytes()) };\n}";
  if (updated.includes("function mealLookup_(")) {
    if (updated.includes(handler)) return updated;
    replace("function getMealPhoto_(req, who) {\n  var file = DriveApp.getFileById(mealLookup_(req, who));\n  return { data: Utilities.base64Encode(file.getBlob().getBytes()) };\n}", handler);
    replace("  return photo.file;", "  return { fileId: photo.file, photoId: photo.id };");
    return updated;
  }
  replace('function sheet_(k) {\n  var sh = ss_().getSheetByName(SHEET[k].name);',
    'function sheet_(k, book) {\n  var sh = (book || ss_()).getSheetByName(SHEET[k].name);');
  replace('function mealPhotoDay_(req, who) {\n  var c = myCohort_(req.cohortId, who), date = String(req.date || "");',
    'function mealPhotoDay_(req, who, cohort) {\n  var c = cohort || myCohort_(req.cohortId, who), date = String(req.date || "");');
  var begin = updated.indexOf('function getMealPhoto_(req, who) {');
  var end = updated.indexOf('\n}\n', begin);
  if (begin < 0 || end <= begin) throw new Error('Missing large-photo handler');
  var prior = updated.slice(begin, end + 2);
  if (!prior.includes('mealPhotoFind_(day)') || !prior.includes('DriveApp.getFileById(photo.file)')) throw new Error('Unexpected large-photo handler');
  replace(prior, handler);
  return updated.trimEnd() + "\n\n" + helpers.trim() + "\n";
}

if (typeof module !== "undefined") module.exports = integrateMealLookup;

if (typeof require !== "undefined" && require.main === module) {
  // node apps-script/integrate-meal-lookup.js <existing-Code.gs> > <updated-Code.gs>
  const fs = require("node:fs");
  const path = require("node:path");
  const input = process.argv[2];
  if (!input) throw new Error("Provide the existing Apps Script main source file");
  const helpers = fs.readFileSync(path.join(__dirname, "MealPhotoLookup.gs"), "utf8");
  process.stdout.write(integrateMealLookup(fs.readFileSync(input, "utf8"), helpers));
}
