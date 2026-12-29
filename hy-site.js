/* hy-site.js — keeps the site observation pages with the trip, so they go to Daniel
   in the one End of trip email. */
(function () {
  'use strict';
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('haulyeah-receipts', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('r'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function asData(blob) {
    return new Promise(function (res, rej) {
      var f = new FileReader();
      f.onload = function () { res(f.result); };
      f.onerror = function () { rej(f.error); };
      f.readAsDataURL(blob);
    });
  }
  window.hyKeepSite = function () {
    var btn = document.getElementById('emailBtn');
    btn.disabled = true;
    autoSave();
    var trip = {};
    try { trip = JSON.parse(localStorage.getItem('nickeyDispatchFormState') || '{}') || {}; } catch (e) {}
    var key = trip.pki || trip.td || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    renderChecklistJpeg().then(function (pages) {
      return Promise.all(pages.concat(photos.map(function (p) { return p.blob; })).map(asData));
    }).then(function (datas) {
      return db().then(function (d) {
        return new Promise(function (res, rej) {
          var t = d.transaction('r', 'readwrite'), ids = datas.map(function (_, i) { return 'SITE-' + key + '-' + i; });
          datas.forEach(function (x, i) { t.objectStore('r').put(x, ids[i]); });
          t.oncomplete = function () { res(ids); };
          t.onerror = t.onabort = function () { rej(t.error); };
        });
      });
    }).then(function (ids) {
      var all = {};
      try { all = JSON.parse(localStorage.getItem('hySite') || '{}') || {}; } catch (e) {}
      all[key] = ids;
      localStorage.setItem('hySite', JSON.stringify(all));
      alert('Added. It goes to Daniel when you send from End of trip.');
    }).catch(function () {
      alert('Could not add the checklist. Use Print / Save as PDF, or try again.');
    }).then(function () { btn.disabled = false; });
  };
}());
