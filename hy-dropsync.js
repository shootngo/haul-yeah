/* hy-dropsync.js — keeps one driver's phone and computer in step through the drop box,
   with no Google sign-in. Off until the drop box is connected, and quiet with an old
   drop box script, when everything works as it did before. */
(function () {
  'use strict';
  var FLAG = 'hyDropSync', OLD = false, running = null, lastSig = null, lastRun = 0;

  function get(k) { return localStorage.getItem(k) || ''; }
  function list(k) { try { var v = JSON.parse(get(k) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function on() { return !!(window.NickeyDropBox && window.NickeyDropBox.isOn()); }

  /* text/plain keeps the browser from asking permission first, which Apps Script cannot answer. */
  function post(action, more) {
    var body = Object.assign({ code: get('nickeyDropBoxCode'), driver: get('currentDriver'), action: action }, more || {});
    return fetch(get('nickeyDropBoxUrl'), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error('Drop box said ' + r.status); return r.json(); });
  }
  function ask(action, more) {
    return post(action, more).then(function (r) {
      if (r && (r.ok || r.conflict || r.missing)) return r;
      throw new Error((r && r.error) || 'Drop box did not accept it');
    });
  }
  window.hyDrop = {
    on: function () { return on() && get(FLAG) === '1'; },
    owner: function () { return get('hyDropIsOwner') === 'yes'; },
    ask: ask
  };

  function mine() {
    var p = window.NDSync.payload();
    delete p.keys.geminiApiKey;   /* a driver's own key stays on the phone */
    return p;
  }
  function sig(keys) { return JSON.stringify(Object.keys(keys).sort().map(function (k) { return [k, keys[k].value]; })); }
  function trips() { return window.NickeyPersist ? window.NickeyPersist.loadRecords().records.length : list('nickeySavedRecords').length; }
  function pill(state, text) {
    var p = document.getElementById('ndsyncPill'), t = document.getElementById('ndsyncPillText');
    if (p && t) { p.className = 'show ' + state; t.textContent = text; }
  }

  function step(tries) {
    return ask('docGet', { name: 'state' }).then(function (r) {
      var first = get(FLAG) !== '1';
      localStorage.setItem(FLAG, '1');
      localStorage.setItem('hyDropIsOwner', r.owner ? 'yes' : 'no');
      if (first && window.NickeyDropBox) window.NDSync.relabel();
      var far = (r.doc && r.doc.keys) || {}, acked = (r.doc && r.doc.acked) || [];
      if (r.doc) {
        /* a new, empty device takes the lists from the drop box instead of its starting ones */
        if (!get('hyDropSyncAt') && !trips()) Object.keys(far).forEach(function (k) { localStorage.removeItem('ndsync_ts_' + k); });
        if (window.NDSync.apply({ version: 1, keys: far })) window.NDSync.pulled();
      }
      var here = list('nickeyBotInboxAckedPickups');
      var allAcked = here.concat(acked.filter(function (x) { return here.indexOf(x) === -1; })).slice(-200);
      if (allAcked.length) localStorage.setItem('nickeyBotInboxAckedPickups', JSON.stringify(allAcked));
      return inbox(r.owner).then(function () {
        var now = mine(), out = { version: 1, keys: Object.assign({}, far, now.keys), acked: list('nickeyBotInboxAckedPickups') };
        delete out.keys.geminiApiKey;
        var seen = sig(now.keys);
        if (r.doc && sig(out.keys) === sig(far) && out.acked.length === acked.length) { lastSig = seen; return; }
        return ask('docPut', { name: 'state', rev: r.rev, doc: out }).then(function (w) {
          if (w.conflict) { if (tries < 3) return step(tries + 1); throw new Error('busy'); }
          lastSig = seen;
        });
      });
    });
  }

  /* Loads waiting in the owner's inbox file come through the drop box too. */
  function inbox(owner) {
    var bot = window.NickeyBotDrive, P = window.NickeyPersist;
    if (!owner || !bot || !P) return Promise.resolve();
    return ask('inbox').then(function (r) {
      var acked = list('nickeyBotInboxAckedPickups');
      var pu = function (t) { return bot.normalizePickup(t.pickup || t.pickupNumber); };
      var waiting = (r.trips || []).filter(function (t) { return bot.isPending(t) && pu(t) && acked.indexOf(pu(t)) === -1; });
      if (!waiting.length) return;
      var res = bot.applyInboxToRecords(P.loadRecords().records, waiting, get('currentDriver'));
      if (res.added || res.updated) {
        var w = P.writeRecords(res.records);
        if (!w.ok) return;
        window.NDSync.pulled();
        if (res.added && window.hyToast) window.hyToast(res.added + (res.added === 1 ? ' load' : ' loads') + ' added to Saved trips.');
      }
      localStorage.setItem('nickeyBotInboxAckedPickups', JSON.stringify(acked.concat(res.applied.map(pu)).slice(-200)));
    }).catch(function (e) { console.log('[dropsync] inbox', e.message); });
  }

  function run() {
    if (running) return running;
    if (OLD || !on() || !navigator.onLine || !window.NDSync || !window.NDSync.payload) return Promise.resolve();
    lastRun = Date.now();
    running = step(0).then(function () {
      localStorage.setItem('hyDropSyncAt', String(Date.now()));
      pill('signed-in', '✓ Synced');
    }, function (e) {
      /* the old script does not know these requests: leave everything as it was */
      if (/Unknown request/.test(e.message)) { OLD = true; localStorage.removeItem(FLAG); window.NDSync.relabel(); return; }
      console.log('[dropsync]', e.message);
      if (get(FLAG) === '1') pill('error', /code/i.test(e.message) ? 'Drop box: check name and code' : 'Not synced yet, will retry');
      lastSig = null;
    }).then(function () { running = null; });
    return running;
  }
  window.hyDropSyncNow = function () { OLD = false; pill('syncing', 'Syncing...'); return run(); };

  function changed() { return lastSig === null || sig(mine().keys) !== lastSig; }
  function tick() {
    if (!on() || OLD || !window.NDSync || !window.NDSync.payload) return;
    if (Date.now() - lastRun > 600000 || (Date.now() - lastRun > 7000 && changed())) run();
  }
  setTimeout(run, 1500);
  setInterval(tick, 4000);
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') run();
    else if (window.hyDrop.on() && changed()) run();
  });
}());
