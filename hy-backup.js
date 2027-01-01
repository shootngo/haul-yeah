/* hy-backup.js — copies Haul Yeah's pictures somewhere safe and brings them back onto a phone
   that lost them: through the drop box when it is connected (no sign-in), otherwise to the
   driver's own Google Drive with the trip sync's sign-in. It never asks for a sign-in by itself. */
(function () {
  'use strict';
  var API = 'https://www.googleapis.com/drive/v3/files';
  var UP = 'https://www.googleapis.com/upload/drive/v3/files';
  var FOLDER = 'Haul Yeah Pictures', LIST = 'haul-yeah-backup.json', FOLDER_TYPE = 'application/vnd.google-apps.folder';
  var running = null, dirty = true, wasIn = false, problem = '', asked = false;
  var $ = function (id) { return document.getElementById(id); };

  function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function put(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function union(a, b) { return a.concat(b.filter(function (x) { return a.indexOf(x) === -1; })); }
  function viaDrop() { return !!(window.hyDrop && window.hyDrop.on()); }
  function signedIn() { return viaDrop() || !!(window.NDSync && window.NDSync.tokenUsable()); }
  function doneKey() { return viaDrop() ? 'hyDropPicsDone' : 'hyBackupDone'; }
  /* Another driver's pay sheets sit on the drop box owner's Drive only after they say yes. */
  function payAllowed() { return !viaDrop() || window.hyDrop.owner() || localStorage.getItem('hyPayOk') === 'yes'; }
  function mayCopy(id) { return payAllowed() || id.indexOf('PAY-') !== 0; }

  /* ── Pictures on this phone ──────────────────────────────────────────── */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('haulyeah-receipts', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('r'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  /* Everything but the trip copies waiting for the drop box, which are made again from these. */
  function ids() {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var q = d.transaction('r').objectStore('r').getAllKeys();
        q.onsuccess = function () { res(q.result.map(String).filter(function (k) { return k.indexOf('Q-') !== 0; })); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }
  function read(id) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var q = d.transaction('r').objectStore('r').get(id);
        q.onsuccess = function () { res(q.result || ''); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }
  function write(id, data) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('r', 'readwrite');
        t.objectStore('r').put(data, id);
        t.oncomplete = function () { res(); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }

  /* ── Google Drive ────────────────────────────────────────────────────── */
  function call(url, opts) {
    opts = opts || {};
    opts.headers = opts.headers || {};
    opts.headers.Authorization = 'Bearer ' + window.NDSync.getAccessToken();
    return fetch(url, opts).then(function (r) {
      if (!r.ok) { var e = new Error('Drive ' + r.status); e.status = r.status; throw e; }
      return r;
    });
  }
  function find(q) {
    return call(API + '?q=' + encodeURIComponent(q + ' and trashed=false') + '&fields=files(id)')
      .then(function (r) { return r.json(); }).then(function (d) { return d.files && d.files[0] ? d.files[0].id : ''; });
  }
  function folder() {
    return find("name='" + FOLDER + "' and mimeType='" + FOLDER_TYPE + "'").then(function (id) {
      if (id) return id;
      return call(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_TYPE }) })
        .then(function (r) { return r.json(); }).then(function (f) { return f.id; });
    });
  }
  /* Writes one file: over the old one when there is one, else a new one in the folder. */
  function send(fileId, parent, name, mime, body) {
    var meta = fileId ? { name: name } : { name: name, parents: [parent] }, edge = 'haulyeah' + Date.now();
    var all = new Blob(['--' + edge + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
      '\r\n--' + edge + '\r\nContent-Type: ' + mime + '\r\n\r\n', body, '\r\n--' + edge + '--']);
    return call(UP + (fileId ? '/' + fileId : '') + '?uploadType=multipart&fields=id',
      { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + edge }, body: all })
      .then(function (r) { return r.json(); }, function (e) {
        if (fileId && e.status === 404) return send('', parent, name, mime, body).then(function (id) { return { id: id }; });
        throw e;
      }).then(function (f) { return f.id; });
  }
  function bytes(dataUrl) {
    var bin = atob(dataUrl.split(',')[1]), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function asData(blob) {
    return new Promise(function (res, rej) {
      var f = new FileReader();
      f.onload = function () { res(f.result); };
      f.onerror = function () { rej(f.error); };
      f.readAsDataURL(blob);
    });
  }

  /* ── The lists that say which picture belongs where ──────────────────── */
  function byId(mine, theirs, gone) {
    var have = {}; mine.forEach(function (x) { have[x.id] = 1; });
    return theirs.filter(function (x) { return !have[x.id] && gone.indexOf(x.id) === -1; }).concat(mine);
  }
  /* A damage photo can be filed or sent on one device: the latest change wins. */
  function newest(mine, theirs, gone) {
    var latest = {}; theirs.forEach(function (x) { latest[x.id] = x; });
    return byId(mine, theirs, gone).map(function (x) {
      var y = latest[x.id];
      return y && (y.upd || 0) > (x.upd || 0) ? y : x;
    });
  }
  function mergeLists(far, gone) {
    var out = {};
    function keep(k, v) { if (v !== undefined && v !== null) { out[k] = v; } }
    ['hyBills', 'hyDamage', 'hyPaySheets'].forEach(function (k) {
      var v = (k === 'hyDamage' ? newest : byId)(get(k, []), far[k] || [], gone);
      if (v.length || localStorage.getItem(k) !== null) { put(k, v); keep(k, v); }
    });
    var sent = union(get('hySent', []), far.hySent || []);
    if (sent.length) { put('hySent', sent); keep('hySent', sent); }
    ['hySite', 'hyPapers', 'hyPrivate'].forEach(function (k) {
      var v = Object.assign({}, far[k] || {}, get(k, {}));
      if (Object.keys(v).length) { put(k, v); keep(k, v); }
    });
    if (localStorage.getItem('hyShops') === null && far.hyShops) put('hyShops', far.hyShops);
    keep('hyShops', get('hyShops', null));
    ['hyPaidWith', 'hyPayOk'].forEach(function (k) {
      if (localStorage.getItem(k) === null && far[k]) localStorage.setItem(k, far[k]);
      keep(k, localStorage.getItem(k));
    });
    return out;
  }

  /* ── Where the copies go ─────────────────────────────────────────────── */
  function driveStore() {
    var home, listId;
    return {
      load: function () {
        return folder().then(function (id) {
          home = id;
          return find("name='" + LIST + "' and '" + home + "' in parents");
        }).then(function (id) {
          listId = id;
          return id ? call(API + '/' + id + '?alt=media').then(function (r) { return r.json(); }) : {};
        });
      },
      get: function (f) {
        return call(API + '/' + f.file + '?alt=media').then(function (r) { return r.blob(); })
          .then(function (b) { return asData(new Blob([b], { type: f.mime })); })
          .catch(function (e) { if (e.status !== 404) throw e; return ''; });
      },
      put: function (old, id, mime, data) {
        var name = id + (mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg');
        return send(old ? old.file : '', home, name, mime, bytes(data));
      },
      save: function (list) { return send(listId, home, LIST, 'application/json', JSON.stringify(list)).then(function (id) { listId = id; }); }
    };
  }
  function dropStore() {
    var rev = 0, ask = window.hyDrop.ask;
    return {
      load: function () { return ask('docGet', { name: 'pictures' }).then(function (r) { rev = r.rev; return r.doc || {}; }); },
      get: function (f) {
        return ask('picGet', { file: f.file }).then(function (r) { return r.ok ? 'data:' + f.mime + ';base64,' + r.data : ''; });
      },
      put: function (old, id, mime, data) {
        return ask('picPut', { id: id, mime: mime, file: old ? old.file : '', data: data.slice(data.indexOf(',') + 1) })
          .then(function (r) { return r.file; });
      },
      save: function (list) {
        return ask('docPut', { name: 'pictures', rev: rev, doc: list }).then(function (r) {
          if (r.conflict) throw new Error('Changed on another device');
          rev = r.rev;
        });
      }
    };
  }

  /* ── One pass: bring back what is missing here, send what is not copied yet ── */
  function pass() {
    var store = viaDrop() ? dropStore() : driveStore(), key = doneKey();
    var list, gone, here, done = get(key, {}), back = 0, missed = 0, count = 0;
    return store.load().then(function (far) {
      list = { version: 1, pictures: far.pictures || {} };
      gone = union(get('hyGone', []), far.gone || []);
      if (gone.length) put('hyGone', gone);
      list.lists = mergeLists(far.lists || {}, gone);
      if (!payAllowed()) delete list.lists.hyPaySheets;
      list.gone = gone;
      return ids();
    }).then(function (found) {
      here = found;
      var missing = Object.keys(list.pictures).filter(function (id) { return here.indexOf(id) === -1 && gone.indexOf(id) === -1; });
      return missing.reduce(function (p, id) {
        return p.then(function () {
          return store.get(list.pictures[id]).then(function (d) {
            if (!d) { missed++; return; }
            done[id] = d.length; back++; return write(id, d);
          });
        });
      }, Promise.resolve());
    }).then(function () {
      return here.filter(function (id) { return gone.indexOf(id) === -1 && mayCopy(id); }).reduce(function (p, id) {
        return p.then(function () {
          return read(id).then(function (d) {
            var m = /^data:([^;,]+)[;,]/.exec(typeof d === 'string' ? d : '');
            if (!m) return;
            var old = list.pictures[id];
            if (old && old.len === d.length) { done[id] = d.length; return; }
            return store.put(old, id, m[1], d).then(function (file) {
              list.pictures[id] = { file: file, len: d.length, mime: m[1] };
              done[id] = d.length; put(key, done); paint();
              /* save the list now and then, so a lost signal does not lose the work */
              if (++count % 5 === 0) return save();
            });
          });
        });
      }, Promise.resolve());
    }).then(save).then(function () {
      put(key, done);
      localStorage.setItem('hyBackupAt', String(Date.now()));
      if (back && window.hyRefresh) {
        window.hyRefresh();
        if (window.hyToast) window.hyToast(back + (back === 1 ? ' picture' : ' pictures') + ' brought back.');
      }
      if (missed) problem = missed + ' could not be found.';
    });
    function save() {
      list.savedAt = new Date().toISOString();
      return store.save(list);
    }
  }
  function run() {
    if (running || !signedIn() || !navigator.onLine || !window.indexedDB) return running || Promise.resolve();
    dirty = false; problem = '';
    running = pass().catch(function (e) {
      dirty = true;
      problem = 'The last try did not finish. It will try again.';
      console.error('[backup]', e);
    }).then(function () { running = null; paint(); });
    paint();
    return running;
  }

  /* ── The Picture backup page ─────────────────────────────────────────── */
  function paint() {
    if (!$('hyBkTotal')) return;
    ids().then(function (all) {
      var done = get(doneKey(), {}), sent = all.filter(function (id) { return done[id]; }).length;
      var drop = viaDrop();
      if ($('hyBkWhere')) $('hyBkWhere').textContent = drop ? 'Your pictures are copied through your drop box. No sign-in needed.'
        : 'Your pictures are copied to a folder called Haul Yeah Pictures in your Google Drive, with the same Google sign-in as trip sync.';
      if ($('hyBkBack')) $('hyBkBack').textContent = drop ? 'Browser data erased? Connect your drop box again and your pictures come back.'
        : 'Browser data erased? Open this page and sign in with the same Google account. Your pictures come back.';
      var at = +localStorage.getItem('hyBackupAt');
      $('hyBkTotal').textContent = all.length;
      $('hyBkDone').textContent = sent;
      $('hyBkAt').textContent = at ? new Date(at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';
      $('hyBkState').textContent = running ? 'Working…' : !signedIn() ? 'Not signed in to Google right now. Pictures wait on this phone until you are.' : problem;
      $('hyBkBtn').textContent = signedIn() ? '☁️ Back up now' : '🔑 Sign in to Google';
      $('hyBkBtn').disabled = !!running;
    }).catch(function () {});
  }
  window.hyBackupPaint = paint;
  window.hyBackupSoon = function () { dirty = true; };
  /* Straight from the button, because Google only opens its sign-in on a tap. */
  window.hyBackupNow = function () {
    if (signedIn()) { run(); return; }
    asked = true;
    if (window.NDSync && !window.NDSync.renewOnTap()) window.NDSync.openModal();
  };
  window.hyBackupRun = run;

  function tick() {
    var now = signedIn();
    if (now && (dirty || !wasIn || asked)) { asked = false; run(); }
    else if (now !== wasIn) paint();
    wasIn = now;
  }
  setTimeout(tick, 4000);
  setInterval(tick, 10000);
  document.addEventListener('ndsync:pulled', function () { dirty = true; });
  window.addEventListener('online', function () { dirty = true; });
}());
