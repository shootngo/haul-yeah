/* hy-store.js — loaded first on every Haul Yeah page.
   Haul Yeah keeps its own copy of everything (names start with "haulyeah:"), so the
   older Nickey Dispatch app's saved data is read but never changed. */
(function () {
  'use strict';
  var P = 'haulyeah:';
  var proto = window.Storage && window.Storage.prototype;
  var ls;
  try { ls = window.localStorage; } catch (e) { return; }
  if (!proto || !ls) return;
  var rawGet = proto.getItem, rawSet = proto.setItem, rawRemove = proto.removeItem;
  proto.getItem = function (k) { return rawGet.call(this, this === ls ? P + k : k); };
  proto.setItem = function (k, v) { return rawSet.call(this, this === ls ? P + k : k, v); };
  proto.removeItem = function (k) { return rawRemove.call(this, this === ls ? P + k : k); };

  /* Read-only look at what the older app saved on this phone. */
  window.hyOldGet = function (k) { try { return rawGet.call(ls, k); } catch (e) { return null; } };

  /* First run: bring over settings from the older app. The Google sign-in, the drop box
     and the bot key are left behind, so nothing is sent anywhere until the driver signs in here. */
  try {
    if (!ls.getItem('hyStarted')) {
      var names = [];
      for (var i = 0; i < ls.length; i++) names.push(ls.key(i));
      names.forEach(function (k) {
        if (!k || k.indexOf(P) === 0) return;
        if (!/^(nickey|nd|currentDriver$|fuelStations$|geminiApiKey$|weeklyDeductions$|exportFormat$)/.test(k)) return;
        if (/^(ndsync_(?!ts_)|nickeyDropBox|nickeyBotApi)/.test(k)) return;
        var v = rawGet.call(ls, k);
        if (v !== null && ls.getItem(k) === null) ls.setItem(k, v);
      });
      ls.setItem('hyStarted', new Date().toISOString());
    }
  } catch (e) {}

  /* Settings that are private to a driver (from their setup link). */
  window.hyPrivate = function () {
    try { return JSON.parse(ls.getItem('hyPrivate') || '{}') || {}; } catch (e) { return {}; }
  };
  window.hySavePrivate = function (more) {
    var cur = window.hyPrivate();
    Object.keys(more || {}).forEach(function (k) { if (more[k] !== undefined) cur[k] = more[k]; });
    ls.setItem('hyPrivate', JSON.stringify(cur));
    return cur;
  };
})();
