/* hy-fleet.js — trailer damage every driver can see.
   A damage photo goes to the drop box with its trailer number. When a load puts that trailer on
   anyone's screen, the button under Scan bill turns red, and stays red until a driver checks the repair
   or marks it as known damage that is not getting fixed. Known damage stays on file.
   Quiet with no drop box, or with a drop box script that does not know these requests. */
(function () {
  'use strict';
  var LIST = 'hyFleet', QUEUE = 'hyFleetQ';
  var OLD = false, running = null, lastRun = 0, lastKey = null;
  var $ = function (id) { return document.getElementById(id); };
  function read(k, d) { try { return JSON.parse(localStorage.getItem(k) || '') || d; } catch (e) { return d; } }
  function write(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  function key(t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function trailer() { var e = $('tki'); return e ? e.value : ''; }
  function on() { return !OLD && !!(window.hyDrop && window.hyDrop.on() && window.hyDamageApi); }
  function queue() { var q = read(QUEUE, {}); return { fix: q.fix || [], known: q.known || [], remove: q.remove || [] }; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  /* Other drivers' pictures are kept apart from this driver's own, so they are never backed up as theirs. */
  function db() {
    return new Promise(function (res, rej) {
      var o = indexedDB.open('haulyeah-fleet', 1);
      o.onupgradeneeded = function () { o.result.createObjectStore('p'); };
      o.onsuccess = function () { res(o.result); };
      o.onerror = function () { rej(o.error); };
    });
  }
  function kept(id, data) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('p', data ? 'readwrite' : 'readonly'), s = t.objectStore('p'), q = data ? s.put(data, id) : s.get(id);
        t.oncomplete = function () { d.close(); res(q.result || ''); };
        t.onerror = function () { d.close(); rej(t.error); };
      });
    }).catch(function () { return ''; });
  }
  function photo(id) {
    return kept(id).then(function (d) {
      if (d) return d;
      return window.hyDamageApi.photo(id).then(function (own) {
        if (own) return own;
        if (!on()) return '';
        return window.hyDrop.ask('dmgGet', { id: id }).then(function (r) {
          if (!r.ok) return '';
          var data = 'data:' + r.mime + ';base64,' + r.data;
          kept(id, data);
          return data;
        }).catch(function () { return ''; });
      });
    });
  }

  /* Damage that is on file and is not getting fixed. It no longer turns the button red. */
  function isKnown(r, q) { return !!r.known || q.known.indexOf(r.id) !== -1; }
  function onFile(t) {
    var k = key(t), q = queue();
    if (!k) return [];
    return read(LIST, []).filter(function (r) {
      return key(r.trailer) === k && !r.fixed && isKnown(r, q) && q.fix.indexOf(r.id) === -1 && q.remove.indexOf(r.id) === -1;
    }).sort(function (a, b) { return b.at - a.at; });
  }

  /* Open reports for this trailer, leaving out pictures this driver took on the load now on the screen. */
  function open(t) {
    var k = key(t), q = queue(), api = window.hyDamageApi;
    if (!k || !api) return [];
    var mine = {}; api.list().forEach(function (x) { if (api.onTrip(x)) mine[x.id] = 1; });
    return read(LIST, []).filter(function (r) {
      return key(r.trailer) === k && !r.fixed && !isKnown(r, q) && !mine[r.id] && q.fix.indexOf(r.id) === -1 && q.remove.indexOf(r.id) === -1;
    }).sort(function (a, b) { return b.at - a.at; });
  }

  /* ── Sending and fetching ────────────────────────────────────────────── */
  function flush() {
    var q = queue(), ask = window.hyDrop.ask;
    var step = q.fix.length ? ask('dmgFix', { ids: q.fix }).then(function () {
      /* marked on the phone's copy too, so it never turns red again while the new list is on its way */
      write(LIST, read(LIST, []).map(function (r) { if (q.fix.indexOf(r.id) !== -1) r.fixed = r.fixed || { at: Date.now() }; return r; }));
      var now = queue(); now.fix = now.fix.filter(function (id) { return q.fix.indexOf(id) === -1; }); write(QUEUE, now);
    }) : Promise.resolve();
    if (q.known.length) step = step.then(function () {
      return ask('dmgFix', { ids: q.known, mark: 'known' }).then(function () {
        write(LIST, read(LIST, []).map(function (r) { if (q.known.indexOf(r.id) !== -1) r.known = r.known || { at: Date.now() }; return r; }));
        var now = queue(); now.known = now.known.filter(function (id) { return q.known.indexOf(id) === -1; }); write(QUEUE, now);
      });
    });
    return q.remove.reduce(function (p, id) {
      return p.then(function () { return ask('dmgRemove', { id: id }); }).then(function () {
        var now = queue(); now.remove = now.remove.filter(function (x) { return x !== id; }); write(QUEUE, now);
      });
    }, step);
  }
  function upload() {
    var api = window.hyDamageApi;
    return api.list().filter(function (x) { return !x.shared && x.trailer; }).reduce(function (p, x) {
      return p.then(function () {
        return api.photo(x.id).then(function (d) {
          var m = /^data:([^;,]+);base64,/.exec(d || '');
          if (!m) return;
          return window.hyDrop.ask('dmgPut', { report: { id: x.id, trailer: x.trailer, at: x.at, clock: !!x.clock, note: x.note || '', what: x.what || '' },
            mime: m[1], data: d.slice(m[0].length) }).then(function () { api.shared(x.id); });
        });
      });
    }, Promise.resolve());
  }
  function pull() {
    return window.hyDrop.ask('dmgList').then(function (r) {
      write(LIST, r.reports || []);
      localStorage.setItem('hyFleetAt', String(Date.now()));
      /* keep the open ones on the phone, so they show on a lot with no signal */
      return (r.reports || []).filter(function (x) { return !x.fixed; }).reduce(function (p, x) {
        return p.then(function () { return photo(x.id).then(function (d) { if (d) return kept(x.id, d); }); });
      }, Promise.resolve());
    });
  }
  function sync() {
    if (running) return running;
    if (!on() || !navigator.onLine) return Promise.resolve();
    lastRun = Date.now();
    running = pull().then(flush).then(upload).then(pull).catch(function (e) {
      if (/Unknown request/.test(e.message)) { OLD = true; localStorage.removeItem(LIST); return; }
      console.log('[fleet]', e.message);
    }).then(function () { running = null; show(); });
    return running;
  }

  /* ── What the driver sees ────────────────────────────────────────────── */
  function when(r) {
    var d = new Date(r.at).toLocaleString('en-US', { timeZone: r.clock ? 'UTC' : 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return r.note ? r.note.toLowerCase() + ' ' + d : d;
  }
  function checked() {
    var at = +localStorage.getItem('hyFleetAt');
    if (!at) return '';
    return new Date(at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  /* The button under Scan bill. Red means somebody reported damage on this trailer and nobody has checked the repair. */
  function button() {
    var b = $('hyFleetBtn'); if (!b) return;
    var t = trailer();
    b.hidden = OLD || !t || !(window.hyDrop && window.hyDrop.on());
    if (b.hidden) return;
    var list = open(t), file = onFile(t), head = b.firstElementChild, sub = b.lastElementChild;
    var count = function (n) { return n + (n === 1 ? ' picture' : ' pictures'); };
    b.classList.toggle('on', !!list.length);
    var h = list.length ? '⚠ Damage on ' + t : file.length ? 'Known damage on ' + t : 'Trailer damage check';
    var s = list.length ? count(list.length) + '. Tap before you pull it'
      : file.length ? count(file.length) + ' on file, not getting fixed. Tap to see'
      : checked() ? 'None reported on ' + t + ' as of ' + checked() : 'Not checked yet. It needs a signal';
    if (head.textContent !== h) head.textContent = h;
    if (sub.textContent !== s) sub.textContent = s;
  }
  /* The page behind the button. */
  var painted = '';
  function paint(force) {
    var box = $('hyFleetList'); if (!box) return;
    var t = trailer(), list = open(t), file = onFile(t);
    var sig = t + '|' + list.map(function (r) { return r.id; }).join(',') + '|' + file.map(function (r) { return r.id; }).join(',') + '|' + checked();
    if (!force && sig === painted) return;
    painted = sig;
    $('hyFleetHead').textContent = t ? 'Damage on ' + t : 'Trailer damage';
    box.textContent = '';
    if (!list.length && !file.length) {
      box.appendChild(el('p', 'hy-hint', !t ? 'Pick a trailer on the home screen first.' : checked() ? 'No open damage reported on ' + t + ' as of ' + checked() + '.' : 'Not checked yet. It needs a signal.'));
      return;
    }
    function done() { paint(); button(); lastRun = 0; sync(); }
    function mark(ids, as) { var q = queue(); ids.forEach(function (id) { q[as].push(id); }); write(QUEUE, q); done(); }
    function card(r, known) {
      var c = el('div', 'hy-dmg'); c.dataset.id = r.id;
      var img = el('img'); img.alt = 'Damage on trailer ' + r.trailer;
      var wait = el('p', 'hy-hint', 'Getting the picture…');
      photo(r.id).then(function (d) { if (d) { img.src = d; wait.remove(); } else wait.textContent = 'The picture needs a signal.'; });
      var ok = el('button', 'hy-save', known ? '✓ It is fixed now' : '✓ I checked it: fixed right'); ok.type = 'button';
      ok.onclick = function () {
        if (confirm('Did you look at this on the trailer, and is it fixed right? Your name goes on it.')) mark([r.id], 'fix');
      };
      c.append(img, wait, el('p', '', (r.what ? r.what + '. ' : '') + 'Reported by ' + r.by + ', ' + when(r) + '.'));
      if (known && r.known && r.known.by) c.appendChild(el('p', 'hy-hint', 'Kept on file by ' + r.known.by + '.'));
      c.appendChild(ok);
      if (!known) {
        var keep = el('button', 'hy-ghost', 'Known damage, not getting fixed'); keep.type = 'button';
        keep.onclick = function () {
          if (confirm('Keep this on file as known damage? It stays here with your name, and stops turning the button red.')) mark([r.id], 'known');
        };
        c.appendChild(keep);
      }
      return c;
    }
    if (list.length) {
      var last = list.filter(function (r) { return r.what; })[0];
      box.appendChild(el('div', 'hy-warn', last ? 'Last write-up: ' + last.what + ' (' + last.by + ', ' + when(last) + ')' : 'Nobody wrote anything. Look at the pictures.'));
      list.forEach(function (r) { box.appendChild(card(r, false)); });
      if (list.length > 1) {
        var ids = list.map(function (r) { return r.id; });
        var all = el('button', 'hy-big', '✓ All ' + list.length + ' are fixed right'); all.type = 'button';
        all.onclick = function () {
          if (confirm('Did you look at all of it on the trailer, and is it fixed right? Your name goes on it.')) mark(ids, 'fix');
        };
        var allKnown = el('button', 'hy-ghost', 'All ' + list.length + ' are known damage, not getting fixed'); allKnown.type = 'button';
        allKnown.onclick = function () {
          if (confirm('Keep all of it on file as known damage? It stays here with your name, and stops turning the button red.')) mark(ids, 'known');
        };
        box.append(all, allKnown);
      }
      var bad = el('button', 'hy-big hy-red', '📷 Still damaged: take a picture'); bad.type = 'button';
      bad.onclick = function () {
        window.hyGo('damage');
        setTimeout(function () {
          var pick = $('hyDmgTrailer'); if (!pick) return;
          Array.prototype.some.call(pick.options, function (x) { if (key(x.value) === key(t)) { pick.value = x.value; return true; } return false; });
        }, 150);
      };
      box.appendChild(bad);
    }
    if (file.length) {
      box.appendChild(el('h3', '', 'Known damage, on file and not getting fixed'));
      file.forEach(function (r) { box.appendChild(card(r, true)); });
    }
  }
  function show() {
    button();
    if (location.hash === '#fleet') paint();
  }
  function tick() {
    if (!window.hyDrop || !window.hyDrop.on()) { button(); return; }
    var k = key(trailer());
    if (k !== lastKey) { lastKey = k; lastRun = 0; }
    var waiting = window.hyDamageApi && window.hyDamageApi.list().some(function (x) { return !x.shared && x.trailer; });
    if (Date.now() - lastRun > 300000 || (waiting && Date.now() - lastRun > 15000)) sync();
    show();
  }
  window.hyFleet = {
    paint: function () { paint(true); lastRun = 0; sync(); },
    sync: function () { lastRun = 0; return sync(); },
    removed: function (id) { var q = queue(); q.remove.push(id); write(QUEUE, q); }
  };
  setTimeout(tick, 2500);
  setInterval(tick, 2000);
  window.addEventListener('online', function () { lastRun = 0; });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') lastRun = 0; });
}());
