/* Read a week and its preceding sleep data in bounded batches of journal rows. */
function readJournalDays_(cid, sub, dates, before) {
  var entries = {}, prevSleep = null;
  if (!dates.length) return { days: [], prevSleep: prevSleep };
  var sh = sheet_("entries"), requested = new Set(dates), earlierDates = [];
  var prefix = cid + "|" + sub + "|";
  var rows = batchKeyRows_(sh, prefix, mealPhotoWidth_(sh), function (keys) {
    earlierDates = keys.filter(function (key) { return key.rest < before; })
      .map(function (key) { return key.rest; }).sort().reverse().slice(0, 14);
    var earlier = new Set(earlierDates);
    return keys.filter(function (key) { return requested.has(key.rest) || earlier.has(key.rest); });
  });
  rows.forEach(function (hit) {
    var row = hit.values, date = String(row[0]).slice(prefix.length), entry = parse_(row[4]);
    entries[date] = { date: date, entry: entry, mealPhotos: mealPhotoIds_(entry, row[7]) };
  });
  for (var i = 0; i < earlierDates.length; i++) {
    var previous = entries[earlierDates[i]], entry = previous && previous.entry;
    if (entry && entry.sleep && (entry.sleep.bed || entry.sleep.wake)) { prevSleep = entry.sleep; break; }
  }
  return {
    days: dates.map(function (date) { return entries[date] || { date: date, entry: null, mealPhotos: {} }; }),
    prevSleep: prevSleep
  };
}
