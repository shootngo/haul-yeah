/* haul-yeah.js — the Haul Yeah screens and the new features.
   The trip math, saving, scanning and sync are the same code as the older app. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var val = function (id) { var e = $(id); return e ? e.value : ''; };
  var num = function (v) { return parseFloat(v) || 0; };
  var money = function (n) { return '$' + num(n).toFixed(2); };
  var APP_URL = location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '');

  function toast(m) {
    var t = $('hyToast');
    if (!t) { t = document.createElement('div'); t.id = 'hyToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 3500);
  }
  window.hyToast = toast;

  window.hyCloseMenu = function () {
    var o = $('menuOverlay');
    if (o && o.style.display === 'flex') window.toggleMenu();
  };

  /* Menu sections: each one opens on a tap, and they are all shut again the next time. */
  (function () {
    var o = $('menuOverlay');
    if (!o) return;
    var groups = o.querySelectorAll('details.hy-group');
    groups.forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (!d.open) return;
        groups.forEach(function (x) { if (x !== d) x.open = false; });
        d.scrollIntoView({ block: 'nearest' });
      });
    });
    new MutationObserver(function () {
      if (o.style.display !== 'flex') groups.forEach(function (d) { d.open = false; });
    }).observe(o, { attributes: true, attributeFilter: ['style'] });
  }());

  /* ── Screens ─────────────────────────────────────────────────────────── */
  function current() {
    var s = location.hash.slice(1);
    return s && document.querySelector('.screen[data-s="' + s + '"]') ? s : 'home';
  }
  function show() {
    var s = current();
    document.querySelectorAll('.screen').forEach(function (el) { el.classList.toggle('on', el.dataset.s === s); });
    $('hyMenuBtn').hidden = s !== 'home';
    $('hyHomeBtn').hidden = s === 'home';
    refresh();
    if (s === 'sheets') paintSheets();
    if (s === 'damage') paintDamage();
    if (s === 'papers') paintBook();
    if (s === 'fleet' && window.hyFleet) window.hyFleet.paint();
    if (s === 'backup' && window.hyBackupPaint) window.hyBackupPaint();
    window.scrollTo(0, 0);
  }
  window.hyGo = function (s) {
    if (current() === s) { show(); return; }
    if (s === 'home') { if (location.hash) location.hash = 'home'; else show(); return; }
    location.hash = s;
  };
  window.hyMenuGo = function (s) { window.hyCloseMenu(); window.hyGo(s); };

  function formState() {
    try { return JSON.parse(localStorage.getItem('nickeyDispatchFormState') || '{}') || {}; } catch (e) { return {}; }
  }
  function reimbRows() {
    return Array.prototype.slice.call(document.querySelectorAll('#reimbContainer .reimb-row'));
  }
  function owedItems() {
    return reimbRows().map(function (row) {
      return {
        desc: (row.querySelector('input[type="text"]') || {}).value || '',
        amt: num((row.querySelector('input[type="number"]') || {}).value),
        rcpt: row.dataset.rcpt || ''
      };
    }).filter(function (x) { return x.desc || x.amt > 0; });
  }
  function detention() {
    var a = val('arrivalDate'), at = val('arrivalTime'), d = val('departureDate'), dt = val('departureTime');
    if (!a || !at || !d || !dt) return 0;
    var h = (new Date(d + 'T' + dt) - new Date(a + 'T' + at)) / 3600000;
    return h > 2 ? (h - 2) * 75 : 0;
  }
  /* "Detention: 8 hours total, 6 payable" (two hours are free) */
  function detentionText() {
    var a = val('arrivalDate'), at = val('arrivalTime'), d = val('departureDate'), dt = val('departureTime');
    var all = Math.round((new Date(d + 'T' + dt) - new Date(a + 'T' + at)) / 60000);
    function long(m) { var h = Math.floor(m / 60), r = m % 60; return r ? h + ' hr ' + r + ' min' : h + (h === 1 ? ' hour' : ' hours'); }
    var pay = all - 120;
    return 'Detention: ' + long(all) + ' total, ' + (pay % 60 ? long(pay) : String(pay / 60)) + ' payable';
  }
  function nice(t) {
    if (!t) return '';
    var p = t.split(':').map(Number);
    return ((p[0] % 12) || 12) + ':' + String(p[1]).padStart(2, '0') + (p[0] < 12 ? ' AM' : ' PM');
  }
  function sentMark() { return val('pki') + '|' + val('td'); }

  function stage(id, done, subId, sub, mark) {
    var el = $(id); if (!el) return;
    el.classList.toggle('done', done);
    el.querySelector('i').textContent = done ? '✓' : mark;
    $(subId).textContent = sub;
  }

  function refresh() {
    if (!$('hyStageCustomer')) return;
    var arr = val('arrivalTime'), dep = val('departureTime');
    stage('hyStageCustomer', !!(arr && dep), 'hyStageCustomerSub',
      arr ? 'Arrived ' + nice(arr) + (dep ? ', left ' + nice(dep) : '') : 'Weight, tank levels, times', '1');
    var bill = billState();
    document.querySelectorAll('.hy-signed').forEach(function (el) {
      el.classList.toggle('done', bill.sent || bill.waiting > 0);
      el.querySelector('i').textContent = bill.sent || bill.waiting ? '✓' : '✍';
      el.querySelector('small').textContent = bill.sent ? 'Sent to Daniel' : bill.waiting ? bill.waiting + (bill.waiting === 1 ? ' page' : ' pages') + ' in. Goes with End of trip' : 'Scan it after the customer signs';
    });
    var sent = isSent();
    stage('hyStageEnd', sent, 'hyStageEndSub', sent ? 'Sent to your mail app' : 'Post-trip, then send it all to Daniel', '2');
    var owed = owedItems();
    var total = owed.reduce(function (s, x) { return s + x.amt; }, 0);
    stage('hyStagePocket', false, 'hyStagePocketSub', owed.length ? owed.length + ' logged, ' + money(total) : 'Gas, reefer fuel, lights', '$');
    var pre = !!inspFor('pre');
    stage('hyStagePre', pre, 'hyStagePreSub', pre ? 'Saved' : 'Tap to do it', '!');
    var post = !!inspFor('post');
    stage('hyStagePost', post, 'hyStagePostSub', post ? 'Saved' : 'Tap to do it', '!');

    var det = detention();
    var lines = owed.map(function (x) { return '<div class="hy-line"><span>' + esc(x.desc || 'Item') + '</span><b>' + money(x.amt) + '</b></div>'; });
    if (det > 0) lines.unshift('<div class="hy-line"><span>Detention</span><b>' + money(det) + '</b></div>');
    if (lines.length) lines.push('<div class="hy-line"><b>Total</b><b>' + money(total + det) + '</b></div>');
    $('hyOwed').innerHTML = lines.join('') || '<div class="hy-line"><span>Nothing logged yet</span></div>';

    /* The home screen button lands straight on this box, so it says which trip gets the money. */
    if ($('hyExpTrip')) $('hyExpTrip').textContent = !val('pki') ? 'No trip number yet. What you add waits here until the trip has one.'
      : 'Goes with trip ' + val('pki') + (isSent() ? ', which was already sent to Daniel. Send it again so he gets what you add.' : '.');
    $('hyCustLine').textContent = (val('customerSelect') || 'No customer picked') + ' · ' + (val('tki') || 'no tanker');
    var inv = $('hyInviteItem');
    if (inv) inv.hidden = localStorage.getItem('hyDropIsOwner') === 'no';
    var ask = $('hyAuthBlock');
    if (ask) {
      ask.hidden = authorized();
    }
    var p = window.hyPrivate();
    $('hyAccount').textContent = p.account || 'Not on this phone yet. Add it in Menu, Setup link.';
    thumbs();
    paintLoad();
    paintEms();
    if (current() === 'send') paintSend();
    if (current() === 'signed') paintBills();
    if (current() === 'responder') paintResponder();
    if (current() === 'damage') paintDamageTrailer();
    if (current() === 'setup' && !$('hySetupForm').firstChild) paintSetup();
  }
  window.hyRefresh = refresh;

  var refreshTimer = null;
  function later() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 80); }

  /* ── Trip date: a new or cleared trip is today; a half-filled one keeps its date ── */
  window.hyFreshDate = function () {
    if (!val('pki') && !val('customerSelect') && !val('tki')) window.setTdy();
  };
  function fire(id) {
    var e = $(id); if (!e) return;
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }
  window.hySetToday = function () { window.setTdy(); fire('td'); };
  window.hyNow = function (d, t) { window.setDateTimeNow(d, t); fire(d); fire(t); };

  /* ── At customer tabs ────────────────────────────────────────────────── */
  var tab = 'arrive';
  window.hyTab = function (t) {
    tab = t;
    document.querySelectorAll('.hy-tabs button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tab === t); });
    document.querySelectorAll('.hy-pane').forEach(function (p) { p.hidden = p.dataset.pane !== t; });
    $('tankWarnBox').hidden = t === 'leave';
    $('hyCustNext').textContent = t === 'arrive' ? 'Start pumping' : t === 'pump' ? 'Done pumping' : 'Done at customer';
  };
  window.hyCustomerNext = function () {
    if (tab === 'arrive') window.hyTab('pump');
    else if (tab === 'pump') window.hyTab('leave');
    else { window.saveFormState(); window.hyGo('home'); }
  };


  /* ── Receipt pictures (kept on this phone) ───────────────────────────── */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('haulyeah-receipts', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('r'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function rcptPut(id, data) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('r', 'readwrite');
        t.objectStore('r').put(data, id);
        t.oncomplete = function () { res(); if (window.hyBackupSoon) window.hyBackupSoon(); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  function rcptGet(id) {
    return db().then(function (d) {
      return new Promise(function (res) {
        var q = d.transaction('r').objectStore('r').get(id);
        q.onsuccess = function () { res(q.result || ''); };
        q.onerror = function () { res(''); };
      });
    }).catch(function () { return ''; });
  }

  var pending = '';
  function rcptDrop(id) {
    /* noted, so the backup does not bring a deleted picture back */
    if (id.indexOf('Q-') !== 0) {
      try { var g = JSON.parse(localStorage.getItem('hyGone') || '[]') || []; g.push(id); localStorage.setItem('hyGone', JSON.stringify(g)); } catch (e) {}
      if (window.hyBackupSoon) window.hyBackupSoon();
    }
    db().then(function (d) { d.transaction('r', 'readwrite').objectStore('r').delete(id); }).catch(function () {});
  }
  function shrink(file, edge, quality) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, (edge || 1400) / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', quality || 0.75));
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('bad picture')); };
      im.src = url;
    });
  }
  window.hyPickReceipt = function () { $('hyRcptInput').value = ''; $('hyRcptInput').click(); };
  function preview() {
    var i = $('hyRcptPreview');
    i.hidden = !pending;
    if (pending) i.src = pending; else i.removeAttribute('src');
    $('hyRcptBtn').textContent = pending ? '📷 Scan it again' : '📷 Scan the receipt';
  }

  function thumbs() {
    reimbRows().forEach(function (row) {
      var id = row.dataset.rcpt;
      if (!id || row.querySelector('.hy-mini')) return;
      var img = document.createElement('img');
      img.className = 'hy-mini'; img.alt = 'Receipt picture';
      row.insertBefore(img, row.firstChild);
      rcptGet(id).then(function (d) {
        if (d) img.src = d;
        else { img.replaceWith(Object.assign(document.createElement('small'), { className: 'hy-mini', textContent: 'Receipt is on the phone that took it' })); }
      });
    });
  }

  /* ── Out of pocket ───────────────────────────────────────────────────── */
  var WHAT = ['Reefer fuel', 'Gas', 'Light', 'Parts or straps', 'Wash', 'Motel', 'Other'];
  var what = WHAT[0];
  function paintWhat() {
    $('hyWhat').innerHTML = WHAT.map(function (w) { return '<button type="button" aria-pressed="' + (w === what) + '" data-what="' + w + '">' + w + '</button>'; }).join('');
    $('hyFuelBits').hidden = !/fuel|Gas/.test(what);
    if ($('hyPaid')) $('hyPaid').innerHTML = cardButtons(lastCard());
  }

  /* ── Diesel receipts: the driver's own cost, kept for taxes ──────────── */
  var CARDS = ['My card', 'Comdata'];
  function lastCard() { return localStorage.getItem('hyPaidWith') === 'Comdata' ? 'Comdata' : 'My card'; }
  function cardButtons(picked) {
    return '<span>Paid with</span>' + CARDS.map(function (c) { return '<button type="button" data-card="' + c + '" aria-pressed="' + (c === picked) + '">' + c + '</button>'; }).join('');
  }
  /* Daniel files fuel by state for IFTA: the 48 states and the Canadian provinces that are in it. */
  var STATES = ('AL AR AZ CA CO CT DE FL GA IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY ' +
    'AB BC MB NB NL NS ON PE QC SK').split(' ');
  function stateCode(v) { v = String(v || '').trim().toUpperCase(); return STATES.indexOf(v) === -1 ? '' : v; }
  function setState(entry, v) {
    if (v) entry.dataset.state = v; else delete entry.dataset.state;
    var sel = entry.querySelector('.hy-state'); if (sel) sel.value = v;
  }
  window.hyFuelExtra = function (entry) {
    var x = {};
    ['rcpt', 'paid', 'kind', 'state'].forEach(function (k) { if (entry.dataset[k]) x[k] = entry.dataset[k]; });
    return x;
  };
  window.hyFuelDecorate = function (entry, f) {
    var picked = f ? (f.paid || '') : lastCard();
    if (picked) entry.dataset.paid = picked;
    if (f && f.kind) {
      entry.dataset.kind = f.kind;
      var k = document.createElement('p'); k.className = 'hy-hint'; k.textContent = f.kind; entry.appendChild(k);
    }
    var st = document.createElement('div'); st.className = 'fld';
    st.innerHTML = '<label>State you fueled in</label><select class="hy-state" aria-label="State you fueled in"><option value="">Pick the state</option>' +
      STATES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>';
    entry.appendChild(st);
    st.querySelector('select').onchange = function () { setState(entry, this.value); window.saveFormState(); };
    setState(entry, f ? stateCode(f.state) : '');
    var row = document.createElement('div'); row.className = 'hy-paid'; row.innerHTML = cardButtons(picked);
    row.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      entry.dataset.paid = b.dataset.card;
      localStorage.setItem('hyPaidWith', b.dataset.card);
      row.innerHTML = cardButtons(b.dataset.card);
      window.saveFormState();
    };
    entry.appendChild(row);
    if (f && f.rcpt) window.hyFuelThumb(entry, f.rcpt);
  };
  window.hyFuelThumb = function (entry, id) {
    entry.dataset.rcpt = id;
    var old = entry.querySelector('.hy-fuel-pic'); if (old) old.remove();
    var img = document.createElement('img'); img.className = 'hy-thumb hy-fuel-pic'; img.alt = 'Fuel receipt';
    img.onclick = function () {
      window.hyPaperShowId(id, ['fuel', val('td'), val('pki'), entry.dataset.paid || ''].filter(Boolean).join(' '));
    };
    rcptGet(id).then(function (d) { if (d) img.src = d; else img.alt = 'Receipt picture is on the phone that took it'; });
    entry.appendChild(img);
  };
  /* A fuel line for a new receipt: the first untouched one, or one more. */
  function blankFuelEntry() {
    var spare = Array.prototype.filter.call(document.querySelectorAll('.fuel-entry'), function (e) {
      return !e.dataset.rcpt && !Array.prototype.some.call(e.querySelectorAll('input'), function (i) { return i.value; });
    })[0];
    if (spare) return spare;
    window.addFuelEntry();
    return $('fuelContainer').lastElementChild;
  }
  function readDiesel(data) {
    var key = localStorage.getItem('geminiApiKey');
    if (!key) return Promise.reject(new Error('no key'));
    var prompt = 'This is a fuel receipt photo. Extract: station name (brand/chain name like Pilot, Love\'s, Shell, etc.), total dollar amount paid, gallons pumped, and the two-letter state or province code from the station address printed on the receipt. Return ONLY valid JSON: {"station":"...","amount":0.00,"gallons":0.00,"state":""}. Use 0 for any number you cannot read clearly, and "" for the state if the address is not clearly printed. Never guess the state from the station name.';
    return fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + key, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: data.split(',')[1] } }] }], generationConfig: { responseMimeType: 'application/json' } })
    }).then(function (r) { return r.json(); }).then(function (d) {
      var p = JSON.parse(d.candidates[0].content.parts[0].text);
      if (!p.station && !p.amount) throw new Error('unreadable');
      return p;
    });
  }
  window.hyFuelPicture = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    var status = $('fuelScanStatus');
    function say(t) { status.style.display = 'block'; status.textContent = t; }
    shrink(f, 2400, 0.9).then(function (d) { return window.hyCrop(d, 'Diesel receipt', { receipt: true }); }).then(function (pic) {
      if (!pic) return;
      var id = 'FUEL-' + Date.now();
      return rcptPut(id, pic).then(function () {
        var entry = blankFuelEntry();
        window.hyFuelThumb(entry, id);
        saveTripQuietly();
        say('Picture kept. Reading it...');
        return readDiesel(pic).then(function (p) {
          var set = function (sel, v) { var i = entry.querySelector(sel); if (v && !i.value) i.value = v; };
          set('.fuel-station-input', p.station); set('.fuel-amount-input', p.amount); set('.fuel-gallons-input', p.gallons);
          if (!entry.dataset.state) setState(entry, stateCode(p.state));
          window.updateFuelGrandTotal(); saveTripQuietly();
          say(entry.dataset.state ? 'Picture kept and read. Check the numbers and the state (' + entry.dataset.state + ').' : 'Picture kept and read. Check the numbers and pick the state.');
        }, function () { say('Picture kept. Type in the station and amount, and pick the state.'); });
      }, function () { say('The picture could not be saved. Storage may be full.'); });
    }, function () { say('That picture would not open. Try again.'); });
  };

  /* Returns true if something typed in the boxes was added. */
  function addTyped() {
    var amt = num(val('hyAmt'));
    if (!(amt > 0)) return Promise.resolve(false);
    var bits = [what], fuel = /fuel|Gas/.test(what), card = fuel ? lastCard() : '';
    if (fuel) {
      if (val('hyStation').trim()) bits.push(val('hyStation').trim());
      if (num(val('hyGallons'))) bits.push(num(val('hyGallons')) + ' gal');
    }
    if (val('hyExpNote').trim()) bits.push(val('hyExpNote').trim());
    var pic = pending;
    var id = pic ? 'RCPT-' + Date.now() : '';
    var station = val('hyStation').trim(), gallons = num(val('hyGallons')), note = val('hyExpNote').trim();
    function clear() {
      ['hyAmt', 'hyStation', 'hyGallons', 'hyExpNote'].forEach(function (f) { $(f).value = ''; });
      pending = ''; preview(); refresh();
    }
    return (pic ? rcptPut(id, pic).catch(function () { id = ''; toast('The receipt picture could not be saved. The amount was.'); }) : Promise.resolve()).then(function () {
      if (card === 'Comdata') {
        var entry = blankFuelEntry();
        entry.querySelector('.fuel-station-input').value = station;
        entry.querySelector('.fuel-amount-input').value = amt.toFixed(2);
        if (gallons) entry.querySelector('.fuel-gallons-input').value = gallons;
        entry.dataset.paid = card; entry.dataset.kind = [what, note].filter(Boolean).join(' - ');
        entry.querySelector('.hy-paid').innerHTML = cardButtons(card);
        var tag = document.createElement('p'); tag.className = 'hy-hint'; tag.textContent = entry.dataset.kind; entry.appendChild(tag);
        if (id) window.hyFuelThumb(entry, id);
        window.updateFuelGrandTotal(); saveTripQuietly(); clear();
        return 'comdata';
      }
      if (card) bits.push('my card');
      window.addReimbRow();
      var row = $('reimbContainer').lastElementChild;
      row.querySelector('input[type="text"]').value = bits.join(' - ');
      row.querySelector('input[type="number"]').value = amt.toFixed(2);
      if (id) row.dataset.rcpt = id;
      window.updateReimbTotal();
      window.saveFormState();
      clear();
      return true;
    });
  }
  window.hyAddExpense = function () {
    addTyped().then(function (ok) {
      toast(ok === 'comdata' ? 'Comdata: kept with your fuel receipts, not counted as owed.' : ok ? 'Added. Put in the next one.' : 'Put in an amount first.');
    });
  };
  /* Saves the whole trip when it has a pickup number; otherwise it waits on the form. */
  function saveTripQuietly() {
    window.saveFormState();
    if (!val('pki')) return 'form';
    var r = window.persistTripFromCurrentForm({ source: 'manual', matchExisting: true });
    return r && r.ok ? 'saved' : 'failed';
  }
  window.hySaveExpenses = function () {
    addTyped().then(function () {
      if (!owedItems().length && !window.collectFuelEntries().length) { toast('Nothing to save yet.'); return; }
      var r = saveTripQuietly();
      toast(r === 'saved' ? 'Saved with the trip.' : r === 'form' ? 'Kept on this trip. Add the pickup number to file it.' : 'Could not save. Storage may be full.');
    });
  };

  /* ── Pictures and the one email to Daniel ────────────────────────────── */
  function sheet(title, height) {
    var c = document.createElement('canvas'), W = 1000;
    c.width = W; c.height = height;
    var x = c.getContext('2d');
    var api = {
      canvas: c, x: x, W: W,
      font: function (px, w) { x.font = (w || 600) + ' ' + px + 'px Barlow, Arial, sans-serif'; },
      text: function (t, px, py, col, max) { x.fillStyle = col || '#24201C'; x.fillText(String(t), px, py, max); },
      rect: function (px, py, w, h, col) { x.fillStyle = col; x.fillRect(px, py, w, h); },
      wrap: function (t, px, py, col) {
        var line = '', words = String(t).split(/\s+/);
        for (var i = 0; i < words.length; i++) {
          if (line && x.measureText(line + ' ' + words[i]).width > W - px - 40) { api.text(line, px, py, col, W - px - 40); py += 40; line = words[i]; }
          else line = line ? line + ' ' + words[i] : words[i];
          if (py > height - 90) break;
        }
        api.text(line, px, py, col, W - px - 40);
        return py;
      }
    };
    api.rect(0, 0, W, height, '#fff'); api.rect(0, 0, W, 120, '#FF8200');
    x.textBaseline = 'middle'; api.font(50, 800); api.text(title, 40, 64, '#fff', W - 80);
    return api;
  }
  /* The phone's share sheet can carry pictures but can't fill in who it goes to, so the
     addresses are copied for pasting. Without a share sheet the files are downloaded and a
     mail is opened. Resolves false if the driver backed out. */
  function mailTo() {
    var p = window.hyPrivate();
    return [window.ndGetContactEmail('dispatch', ''), p.copyTo || ''].filter(Boolean).join(', ');
  }
  function download(file) {
    var u = URL.createObjectURL(file), a = document.createElement('a');
    a.href = u; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
  }
  function sharePictures(files, subject, text) {
    var to = mailTo();
    if (to && navigator.clipboard) navigator.clipboard.writeText(to).catch(function () {});
    var payload = { files: files, title: subject, text: text };
    function fallback() {
      files.forEach(download);
      alert('The files are in your Downloads. Attach them to the email that opens next.');
      location.href = 'mailto:' + to.replace(/ /g, '') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
      return true;
    }
    if (navigator.canShare && navigator.canShare({ files: files })) {
      if (to) toast('Pick your mail app. The address is copied: paste it in To.');
      return navigator.share(payload).then(function () { return true; }, function (e) {
        return e && e.name === 'AbortError' ? false : fallback();
      });
    }
    return Promise.resolve(fallback());
  }
  function drawRows(s, y, rows) {
    rows.forEach(function (l) {
      s.font(28, 500); s.text(l[0], 40, y, '#6B625A');
      s.font(34, 700); s.text(l[1] || '—', 320, y, '#24201C', 640);
      s.rect(40, y + 25, s.W - 80, 2, '#F2C796');
      y += 52;
    });
    return y;
  }
  function tripRows(x) {
    return [['Driver', localStorage.getItem('currentDriver') || ''], ['Pickup date', val('td')], ['Pickup #', val('pki') || (x && x.pickup)], ['Customer', val('customerSelect') || (x && x.customer)], ['Tanker #', val('tki') || (x && x.trailer)]];
  }
  function reportPage(owed) {
    var note = val('nts').trim();
    var s = sheet('TRIP REPORT', 1000 + owed.length * 56 + Math.ceil(note.length / 50) * 40);
    var y = drawRows(s, 160, tripRows().concat([['Arrived', (val('arrivalDate') + ' ' + nice(val('arrivalTime'))).trim()], ['Left', (val('departureDate') + ' ' + nice(val('departureTime'))).trim()]]));
    var det = detention();
    var lines = det > 0 ? [{ desc: detentionText(), amt: det }].concat(owed) : owed;
    var total = lines.reduce(function (a, e) { return a + e.amt; }, 0);
    y += 30; s.font(36, 800); s.text('OWED TO DRIVER', 40, y); y += 52;
    s.font(30, 500);
    if (!lines.length) { s.text('Nothing extra', 40, y); y += 50; }
    lines.forEach(function (e) {
      s.text(e.desc || 'Item', 40, y, '#24201C', 700);
      s.x.textAlign = 'right'; s.text(money(e.amt), s.W - 40, y); s.x.textAlign = 'left';
      y += 50;
    });
    s.rect(24, y, s.W - 48, 70, '#FFF3E6'); s.font(40, 800); s.text('TOTAL OWED', 40, y + 37);
    s.x.textAlign = 'right'; s.text(money(total), s.W - 40, y + 37); s.x.textAlign = 'left';
    y += 120;
    if (note) { s.font(32, 700); s.text('Note:', 40, y); y += 46; s.font(30, 500); s.wrap(note, 40, y); }
    return s.canvas.toDataURL('image/jpeg', 0.9);
  }

  /* The trip's own pre-trip or post-trip inspection. */
  function inspFor(type) {
    var pk = val('pki');
    var x = formState()[type === 'pre' ? 'preInspection' : 'postInspection'];
    if (x && (!x.pickup || x.pickup === pk)) return x;
    if (!pk) return null;
    var h;
    try { h = JSON.parse(localStorage.getItem('nickeyInspectionHistory') || '[]') || []; } catch (e) { h = []; }
    for (var i = h.length - 1; i >= 0; i--) if (h[i] && h[i].type === type && h[i].pickup === pk) return h[i];
    return null;
  }
  var ITEMS = ['Marker Lights', 'Placards', 'Load Securement', 'Bill of Lading / Paperwork', 'ABS', 'Landing Gear', 'Tires', 'Hatches & Cabinets Secure', 'Lug Nuts', 'License Plate', 'Fifth Wheel Coupler Bolts'];
  function marks(x) {
    var no = 0, bad = 0;
    ITEMS.forEach(function (_, i) { var v = (x.items || {})['item-' + i]; if (!v) no++; else if (v === 'concern') bad++; });
    return { unmarked: no, concerns: bad };
  }
  function inspPage(x) {
    var s = sheet((x.type === 'post' ? 'POST-TRIP' : 'PRE-TRIP') + ' TRAILER INSPECTION', 1660);
    var y = drawRows(s, 160, tripRows(x).slice(1).concat([['Inspected', x.date]]));
    y += 20;
    ITEMS.forEach(function (n, i) {
      var v = (x.items || {})['item-' + i];
      var m = v === 'safe' ? 'SAFE' : v === 'concern' ? 'CONCERN' : 'NOT MARKED', bad = m === 'CONCERN';
      if (bad) s.rect(24, y, s.W - 48, 54, '#FDE7E5');
      s.font(31, bad ? 700 : 500); s.text(n, 40, y + 28, bad ? '#B3261E' : '#24201C', 640);
      s.rect(720, y + 6, 240, 44, m === 'SAFE' ? '#1E7B34' : bad ? '#B3261E' : '#D9D4CE');
      s.font(28, 700); s.x.textAlign = 'center'; s.text(m, 840, y + 29, m === 'NOT MARKED' ? '#24201C' : '#fff'); s.x.textAlign = 'left';
      s.rect(40, y + 55, s.W - 80, 1, '#F2C796'); y += 58;
    });
    y += 36; s.font(32, 700); s.text('Reefer gas' + (x.gasLevel ? '' : ': not marked'), 40, y);
    y += 34;
    ['Empty', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8', 'Full'].forEach(function (level, i) {
      var left = 40 + (i % 3) * 312, top = y + Math.floor(i / 3) * 76, on = x.gasLevel === level;
      var tone = i < 3 ? ['#C6201A', '#8E1510', '#fff'] : i < 6 ? ['#FFD400', '#9A7B00', '#1a1a1a'] : ['#1E8A34', '#12581F', '#fff'];
      s.rect(left, top, 296, 64, on ? tone[1] : '#F2C796');
      s.rect(left + (on ? 6 : 2), top + (on ? 6 : 2), 296 - (on ? 12 : 4), 64 - (on ? 12 : 4), on ? tone[0] : '#fff');
      s.font(32, on ? 800 : 600); s.x.textAlign = 'center'; s.text(level, left + 148, top + 33, on ? tone[2] : '#24201C'); s.x.textAlign = 'left';
    });
    y += 3 * 76 + 30; s.text('Remarks:', 40, y); y += 40; s.font(30, 500); s.wrap(x.remarks || 'None', 40, y);
    return s.canvas.toDataURL('image/jpeg', 0.9);
  }
  function captioned(data, caption) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        var h = Math.round(1000 * im.height / im.width), s = sheet(caption, 140 + h);
        s.x.drawImage(im, 0, 130, 1000, h);
        res(s.canvas.toDataURL('image/jpeg', 0.8));
      };
      im.onerror = function () { res(data); };
      im.src = data;
    });
  }
  function smaller(data, edge) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, edge / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.6));
      };
      im.onerror = function () { res(data); };
      im.src = data;
    });
  }

  function sitePages() {
    var all; try { all = JSON.parse(localStorage.getItem('hySite') || '{}') || {}; } catch (e) { all = {}; }
    return all[tripKey()] || [];
  }
  function tripKey() { return val('pki') || val('td'); }
  function sentList() { try { return JSON.parse(localStorage.getItem('hySent') || '[]') || []; } catch (e) { return []; } }
  function isSent() { return !!val('pki') && sentList().indexOf(sentMark()) !== -1; }

  /* Every fuel stop on the trip, whoever's card paid. Daniel needs the receipts for IFTA. */
  function fuelRows() { return window.collectFuelEntries ? window.collectFuelEntries() : []; }

  /* What is in, and what is missing. state: ok, miss or none (nothing needed). */
  function checklist() {
    var out = [];
    function row(label, state, detail, go) { out.push({ label: label, state: state, detail: detail, go: go }); }
    var miss = [['pki', 'pickup number'], ['customerSelect', 'customer'], ['tki', 'tanker']].filter(function (f) { return !val(f[0]); }).map(function (f) { return f[1]; });
    row('Trip details', miss.length ? 'miss' : 'ok', miss.length ? 'No ' + miss.join(', ') : 'Pickup ' + val('pki'), 'home');
    var timed = val('arrivalDate') && val('arrivalTime') && val('departureDate') && val('departureTime');
    row('Arrival and departure times', timed ? 'ok' : 'miss', timed ? nice(val('arrivalTime')) + ' to ' + nice(val('departureTime')) : 'Not filled in', 'customer');
    [['pre', 'Pre-trip inspection'], ['post', 'Post-trip inspection']].forEach(function (p) {
      var x = inspFor(p[0]), m = x && marks(x);
      row(p[1], x && !m.unmarked ? 'ok' : 'miss', !x ? 'Not done' : m.unmarked ? m.unmarked + ' items not marked' : m.concerns ? 'Done, ' + m.concerns + ' marked concern' : 'Done', 'inspection:' + p[0]);
    });
    var n = bills().filter(tripBill).length;
    row('Signed bill', n ? 'ok' : 'miss', n ? n + (n === 1 ? ' page' : ' pages') : 'No pages yet', 'signed');
    var owed = owedItems(), bare = owed.filter(function (x) { return !x.rcpt; }).length;
    var total = owed.reduce(function (s, x) { return s + x.amt; }, 0) + detention();
    if (!owed.length) row('Money owed to you', total ? 'ok' : 'none', total ? money(total) + ' detention' : 'Nothing to claim', 'pocket');
    else row('Money owed to you', bare ? 'miss' : 'ok', money(total) + (bare ? ', ' + bare + ' without a receipt picture' : ', receipts in'), 'pocket');
    var fuel = fuelRows(), noPic = fuel.filter(function (f) { return !f.rcpt; }).length;
    /* reefer fuel and gas bought on your own screen are not truck fuel, so they need no state */
    var noState = fuel.filter(function (f) { return f.rcpt && !f.state && !f.kind; }).length;
    var states = fuel.map(function (f) { return f.state; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
    row('Fuel receipts for IFTA', !fuel.length ? 'none' : noPic || noState ? 'miss' : 'ok',
      !fuel.length ? 'No fuel on this trip' : noPic ? noPic + ' without a receipt picture' : noState ? 'Pick the state on ' + noState + (noState === 1 ? ' receipt' : ' receipts') :
        fuel.length + (fuel.length === 1 ? ' receipt' : ' receipts') + (states.length ? ' (' + states.join(', ') + ')' : '') + ' going to Daniel', 'fuel');
    var hurt = mailDamage();
    row('Damage photos', hurt.length ? 'ok' : 'none', hurt.length ? hurt.length + (hurt.length === 1 ? ' picture' : ' pictures') + ' going to Daniel (' + trailersOf(hurt) + ')' : 'None to send', 'damage');
    var site = sitePages().length;
    row('Site checklist', site ? 'ok' : 'none', site ? site + ' pages' : 'None for this trip', 'site');
    return out;
  }

  /* Puts the trip into PDFs for the one email: the report and inspections, the pictures Daniel
     files away (bill of lading and receipts), and any damage photos. Everything on the screen is read right away,
     so the form can be cleared while the pictures are still loading. */
  function buildPack(limit) {
    var owed = owedItems(), mine = bills().filter(tripBill), site = sitePages(), fuel = fuelRows(), hurt = mailDamage();
    var pre = inspFor('pre'), post = inspFor('post');
    var pages = [];
    /* kind: 0 report, 1 bill and receipts, 2 damage */
    function add(kind, what) { pages.push(Promise.resolve(what).then(function (d) { return { kind: kind, data: d }; })); }
    add(0, reportPage(owed));
    if (pre) add(0, inspPage(pre));
    if (post) add(0, inspPage(post));
    site.forEach(function (id) { add(0, rcptGet(id)); });
    mine.forEach(function (b) { add(1, rcptGet(b.id)); });
    owed.forEach(function (x) { if (x.rcpt) add(1, rcptGet(x.rcpt).then(function (d) { return d ? captioned(d, 'RECEIPT ' + money(x.amt)) : ''; })); });
    fuel.forEach(function (f) {
      var amt = parseFloat(f.amount) || 0;
      if (f.rcpt) add(1, rcptGet(f.rcpt).then(function (d) { return d ? captioned(d, 'FUEL FOR IFTA' + (f.state ? ' - ' + f.state : '') + (amt ? ' ' + money(amt) : '')) : ''; }));
    });
    hurt.forEach(function (x) { add(2, rcptGet(x.id)); });
    return Promise.all(pages).then(function (got) {
      var lost = got.filter(function (g) { return !g.data; }).length;
      got = got.filter(function (g) { return g.data; });
      var stem = String(tripKey() || 'trip');
      function make(list) {
        return [['report', '-trip-report.pdf'], ['bill and receipts', '-bill-and-receipts.pdf'], ['damage', '-damage-photos.pdf']].map(function (kind, n) {
          var these = list.filter(function (g) { return g.kind === n; }).map(function (g) { return g.data; });
          return these.length ? { file: new File([makePdf(these)], stem + kind[1], { type: 'application/pdf' }), pages: these.length, what: kind[0] } : null;
        }).filter(Boolean);
      }
      function total(made) { return made.reduce(function (a, m) { return a + m.file.size; }, 0); }
      function fit(list, edge) {
        var made = make(list);
        if (total(made) <= limit || edge < 700) return { made: made, list: list };
        return Promise.all(got.map(function (g) { return smaller(g.data, edge).then(function (d) { return { kind: g.kind, data: d }; }); }))
          .then(function (l) { return fit(l, edge - 300); });
      }
      return Promise.resolve(fit(got, 1600)).then(function (r) {
        return { files: r.made.map(function (m) { return m.file; }), counts: r.made.map(function (m) { return m.pages; }), whats: r.made.map(function (m) { return m.what; }),
          datas: r.list.map(function (g) { return g.data; }), pages: r.list.length, size: total(r.made), lost: lost,
          bills: mine.map(function (b) { return b.id; }),
          damage: hurt.map(function (x) { return x.id; }), hurtTrailers: hurt.length ? trailersOf(hurt) : '' };
      });
    });
  }

  /* Built when the checklist is shown, because a phone only opens its share sheet straight from a tap. */
  var pack = null, packSig = '', armed = false;
  function signature() {
    return JSON.stringify([val('pki'), val('td'), val('customerSelect'), val('tki'), val('nts'), val('arrivalTime'), val('departureTime'),
      owedItems(), fuelRows(), bills().filter(tripBill).map(function (b) { return b.id; }), mailDamage().map(function (x) { return x.id; }), sitePages(), inspFor('pre'), inspFor('post')]);
  }
  function paintSend() {
    var rows = checklist();
    var miss = rows.filter(function (r) { return r.state === 'miss'; }).length;
    var html = rows.map(function (r) {
      return '<button type="button" class="hy-checkrow ' + r.state + '" data-goto="' + r.go + '"><i>' + (r.state === 'ok' ? '✓' : r.state === 'miss' ? '✗' : '–') + '</i><span><b>' + r.label + '</b><small>' + esc(r.detail) + '</small></span></button>';
    }).join('');
    if ($('hyCheck').dataset.html !== html) { $('hyCheck').innerHTML = html; $('hyCheck').dataset.html = html; }
    var sig = signature();
    if (sig !== packSig) {
      packSig = sig; pack = null; armed = false;
      buildPack(18e6).then(function (p) { if (packSig === sig) { pack = p; paintButton(miss); } },
        function () { if (packSig === sig) { packSig = ''; toast('Could not put the pages together. Go back and try again.'); } });
    }
    paintButton(miss);
  }
  function paintButton(miss) {
    var b = $('hySendBtn');
    var to = window.ndGetContactEmail('dispatch', '');
    b.disabled = !pack;
    b.dataset.miss = miss;
    b.textContent = !pack ? 'Getting it ready…' : armed ? 'Tap again to send without them' : miss ? 'Send anyway (' + miss + ' missing)' : '✓ Send to Daniel';
    $('hySendInfo').textContent = (pack ? 'One email, ' + (pack.files.length > 1 ? (pack.files.length === 2 ? 'two' : 'three') + ' PDFs: ' + pack.whats.map(function (w, n) { return w + ' ' + pack.counts[n] + ' p'; }).join(', ') + ', ' : 'one PDF, ' + pack.pages + ' p, ') + (pack.size / 1e6).toFixed(1) + ' MB. ' + (pack.lost ? pack.lost + ' pictures are not on this phone. ' : '') : '') +
      (to ? "Your phone's share list opens. Pick your mail app, then paste in To: the address is already copied." : 'There is no address for Daniel on this phone yet (Menu, Setup link).');
    /* this reminder is only for the phone of the driver who sends from a second Gmail */
    $('hyFromNote').hidden = !/^frank\b/i.test((localStorage.getItem('currentDriver') || '').trim());
    $('hySentLine').textContent = isSent() ? 'This trip was already handed to your mail app. You can send it again.' : '';
  }
  window.hySendDaniel = function () {
    if (!pack) return;
    var miss = +$('hySendBtn').dataset.miss;
    if (miss && !armed) { armed = true; paintButton(miss); return; }
    armed = false;
    window.sendEmail(true);
    /* a short note, signed with the first name of whoever's phone this is */
    var first = (localStorage.getItem('currentDriver') || '').trim().split(/\s+/)[0];
    var customer = val('customerSelect');
    var body = 'Trip paperwork attached for ' + (customer ? customer + ', ' : '') + 'pickup ' + (val('pki') || '(none)') + '.\n\nThanks' +
      (first && first !== 'Unknown' ? ',\n' + first : '');
    var subject = 'Dispatch Report - pickup ' + (val('pki') || '(none)') + ' - ' + (val('tki') || 'Trailer') + ' - ' + val('td') + ' (BOL scan)';
    var sending = pack;
    if (sending.damage.length) body = body.replace('.\n\nThanks', '.\nDamage photos attached, trailer ' + sending.hurtTrailers + '.\n\nThanks');
    sharePictures(sending.files, subject, body).then(function (went) {
      if (went === false) return;
      if (val('pki')) {
        var l = sentList(); l.push(sentMark()); localStorage.setItem('hySent', JSON.stringify(l.slice(-300)));
      }
      var ids = {}; sending.bills.forEach(function (i) { ids[i] = 1; });
      var today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
      saveBills(bills().map(function (x) { if (ids[x.id]) { x.sent = today; x.pickup = x.pickup || val('pki'); } return x; }));
      saveTripQuietly();
      queuePacket();
      /* after the drop box copy is read, so it keeps them too */
      var hurt = {}; sending.damage.forEach(function (i) { hurt[i] = 1; });
      saveDamages(damages().map(function (x) { if (hurt[x.id]) { x.sent = today; x.trip = val('pki') ? sentMark() : ''; x.resend = false; x.upd = Date.now(); } return x; }));
      packSig = ''; refresh();
    });
  };

  /* ── Closing a trip, and the copy to the drop box ────────────────────── */
  /* A trip counts as run once something after loading was done on it. */
  function tripRun() {
    return !!(val('departureTime') || bills().filter(tripBill).length || inspFor('post') || isSent());
  }
  /* Keeps the finished trip in Saved trips and lines up its copy for the drop box. */
  function closeTrip() {
    if (window.hyEditing()) return;
    if (!val('pki')) return;
    saveTripQuietly();
    queuePacket();
    return fileDamage();
  }
  window.hyCloseTrip = closeTrip;
  /* A new bill with a different number: the trip on screen is finished. */
  window.hyNewTripIf = function (next) {
    var now = val('pki');
    if (!next || !now || String(next) === now) return;
    /* A saved trip opened to look at is left as it was; the new bill is a new trip. */
    if (window.hyEditing()) {
      window.hyStartFresh();
      toast('Trip ' + now + ' left as it was. Starting the new one.');
      return;
    }
    if (!tripRun()) return;
    var left = closeTrip();
    window.hyStartFresh();
    toast('Trip ' + now + ' saved. Starting the new one.' + (left ? ' ' + photos(left) + ' not sent to Daniel, now under Earlier trips.' : ''));
  };
  window.hyClearQuestion = function () {
    var pk = val('pki');
    if (!pk) return 'Clear this form?';
    var left = window.hyEditing() ? 0 : unsentDamage();
    return 'Start a new trip? Pickup ' + pk + ' is kept in Saved trips' + (isSent() ? '.' : ', but it has NOT been sent to Daniel.') +
      (left ? ' ' + photos(left) + ' not sent to Daniel will be filed with this trip.' : '');
  };

  var flushing = false;
  function queue() { try { return JSON.parse(localStorage.getItem('hyQueue') || '[]') || []; } catch (e) { return []; } }
  function saveQueue(l) { localStorage.setItem('hyQueue', JSON.stringify(l)); }
  function dropBoxOn() { return !!(window.NickeyDropBox && window.NickeyDropBox.isOn()); }
  function queuePacket() {
    if (!dropBoxOn()) return;
    var pickup = val('pki'), date = val('td');
    var id = 'Q-' + (pickup || date);
    var file;
    buildPack(9e6).then(function (p) {
      /* the drop box keeps one file per trip */
      file = new File([makePdf(p.datas)], 'trip-' + (pickup || date) + '.pdf', { type: 'application/pdf' });
      return new Promise(function (res, rej) {
        var f = new FileReader();
        f.onload = function () { res(f.result.split(',')[1]); };
        f.onerror = rej;
        f.readAsDataURL(file);
      }).then(function (b64) { return rcptPut(id, b64); }).then(function () {
        var l = queue().filter(function (x) { return x.id !== id; });
        l.push({ id: id, pickup: pickup, date: date, name: file.name });
        saveQueue(l);
        flush();
      });
    }).catch(function (e) { console.error('Trip copy not queued', e); });
  }
  /* Sends waiting trip copies, one at a time. Anything that fails stays for later. */
  function flush() {
    if (flushing || !navigator.onLine) return;
    var url = localStorage.getItem('nickeyDropBoxUrl'), code = localStorage.getItem('nickeyDropBoxCode');
    var item = queue()[0];
    if (!item || !code || !GOOD_DROP.test(url || '')) return;
    flushing = true;
    rcptGet(item.id).then(function (b64) {
      if (!b64) return true;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ code: code, driver: localStorage.getItem('currentDriver') || '', action: 'packet', data: { kind: item.kind || '', pickup: item.pickup, date: item.date, name: item.name, pdf: b64 } })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (reply) { return !!(reply && reply.ok); });
    }).then(function (done) {
      flushing = false;
      if (!done) return;
      saveQueue(queue().filter(function (x) { return x.id !== item.id; }));
      rcptDrop(item.id);
      if (item.kind === 'paysheet') sheetsSent(item.pages || []);
      flush();
    }, function () { flushing = false; });
  }
  window.hyFlush = flush;

  /* ── Pay sheets ──────────────────────────────────────────────────────── */
  /* A driver's own pay. Pictures stay on this phone, filed by name, year and date;
     a copy goes to the drop box only after the driver says yes. */
  function sheets() { try { return JSON.parse(localStorage.getItem('hyPaySheets') || '[]') || []; } catch (e) { return []; } }
  function saveSheets(l) { localStorage.setItem('hyPaySheets', JSON.stringify(l)); }
  function sheetDates() {
    var by = {};
    sheets().forEach(function (p) { (by[p.date] || (by[p.date] = [])).push(p); });
    return Object.keys(by).sort().reverse().map(function (d) { return { date: d, pages: by[d] }; });
  }
  function sheetName(date, driver) {
    var who = String(driver || localStorage.getItem('currentDriver') || 'Driver').replace(/[^A-Za-z0-9]+/g, ' ').trim().slice(0, 24) || 'Driver';
    return 'Paysheet ' + who + ' ' + date.slice(0, 4) + ' ' + date + '.pdf';
  }
  function shortDate(d) {
    var p = d.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function sheetPdf(pages) {
    return Promise.all(pages.map(function (p) { return rcptGet(p.id); })).then(function (datas) {
      datas = datas.filter(Boolean);
      if (!datas.length) throw new Error('no pictures');
      var bytes = datas.reduce(function (n, d) { return n + d.length * 0.75; }, 0);
      return (bytes < 8e6 ? Promise.resolve(datas) : Promise.all(datas.map(function (d) { return smaller(d, 1300); }))).then(function (use) {
        var name = sheetName(pages[0].date, pages[0].driver);
        return new File([makePdf(use)], name, { type: 'application/pdf' });
      });
    });
  }
  function sheetSay() { return window.hyPrivate().dropOwner || 'the owner of the drop box'; }
  function paintSheets() {
    var box = $('hySheetList'); if (!box) return;
    if (!$('hySheetDate').value) $('hySheetDate').value = window.ctNow().date;
    var list = sheetDates();
    box.replaceChildren();
    var year = '';
    list.forEach(function (g) {
      if (g.date.slice(0, 4) !== year) {
        year = g.date.slice(0, 4);
        var h = document.createElement('h3'); h.textContent = year; box.appendChild(h);
      }
      var card = document.createElement('div'); card.className = 'hy-card';
      var title = document.createElement('p');
      var waiting = g.pages.some(function (p) { return !p.sent; });
      title.textContent = shortDate(g.date) + ', ' + g.pages.length + (g.pages.length === 1 ? ' page' : ' pages') + (waiting ? '' : ', in the drop box');
      card.appendChild(title);
      g.pages.forEach(function (p, i) {
        var row = document.createElement('div'); row.className = 'hy-paper';
        var img = document.createElement('img'); img.className = 'hy-page'; img.alt = 'Page ' + (i + 1);
        rcptGet(p.id).then(function (d) { if (d) img.src = d; });
        img.onclick = function () { window.hyPaperShowId(p.id, 'Paysheet ' + g.date + ' page ' + (i + 1)); };
        var text = document.createElement('div'); text.style.flex = '1'; text.textContent = 'Page ' + (i + 1);
        var del = document.createElement('button'); del.type = 'button'; del.textContent = '✕';
        del.onclick = function () {
          if (!confirm('Remove this page?')) return;
          saveSheets(sheets().filter(function (x) { return x.id !== p.id; }));
          rcptDrop(p.id); paintSheets(); queueSheets(g.date);
        };
        row.append(img, text, del); card.appendChild(row);
      });
      var send = document.createElement('button'); send.type = 'button'; send.className = 'hy-ghost'; send.textContent = '📤 Send or save a copy';
      send.onclick = function () { shareSheet(g.pages); };
      card.appendChild(send);
      box.appendChild(card);
    });
    var ok = localStorage.getItem('hyPayOk') === 'yes';
    $('hySheetAsk').textContent = 'May a copy of your pay sheets go to ' + sheetSay() + ' through the drop box, for checking?';
    Array.prototype.forEach.call($('hySheetOk').querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String((b.dataset.ok === 'yes') === ok)); });
    $('hySheetState').textContent = !dropBoxOn() ? 'The drop box isn\'t set up on this phone, so nothing goes by itself. Use Send or save a copy.'
      : ok ? 'Yes: they go by themselves when there is signal.' : 'No: they stay on this phone.';
  }
  function shareSheet(pages) {
    sheetPdf(pages).then(function (file) {
      function keep() { download(file); alert('Saved to your Downloads as ' + file.name + '. You can attach it to a text or an email.'); }
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: file.name }).catch(function (e) { if (!e || e.name !== 'AbortError') keep(); });
      }
      keep();
    }).catch(function () { toast('Could not put that pay sheet together.'); });
  }
  /* Lines up the drop box copy for every date (or the one given) that has a page not yet there. */
  function queueSheets(only) {
    if (localStorage.getItem('hyPayOk') !== 'yes' || !dropBoxOn()) return Promise.resolve();
    return sheetDates().filter(function (g) {
      return only ? g.date === only : g.pages.some(function (p) { return !p.sent; });
    }).reduce(function (chain, g) {
      return chain.then(function () {
        var id = 'Q-PAY-' + g.date;
        return sheetPdf(g.pages).then(function (file) {
          return new Promise(function (res, rej) {
            var f = new FileReader();
            f.onload = function () { res(f.result.split(',')[1]); };
            f.onerror = rej;
            f.readAsDataURL(file);
          }).then(function (b64) { return rcptPut(id, b64); }).then(function () {
            var l = queue().filter(function (x) { return x.id !== id; });
            l.push({ id: id, kind: 'paysheet', date: g.date, pickup: '', name: file.name, pages: g.pages.map(function (p) { return p.id; }) });
            saveQueue(l); flush();
          });
        }).catch(function () {});
      });
    }, Promise.resolve());
  }
  function sheetsSent(ids) {
    saveSheets(sheets().map(function (p) { if (ids.indexOf(p.id) >= 0) p.sent = window.ctNow().date; return p; }));
    if (current() === 'sheets') paintSheets();
  }
  window.hyAddSheet = function () { $('hySheetCam').value = ''; $('hySheetCam').click(); };
  window.hyPickSheets = function () { $('hySheetPick').value = ''; $('hySheetPick').click(); };
  function addSheetFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    var date = val('hySheetDate') || window.ctNow().date;
    var driver = localStorage.getItem('currentDriver') || '';
    var added = 0;
    return files.reduce(function (chain, f, i) {
      return chain.then(function () {
        return shrink(f, 2400, 0.9)
          .then(function (d) { return window.hyCrop(d, files.length > 1 ? 'Page ' + (i + 1) + ' of ' + files.length : 'Pay sheet page'); })
          .then(function (d) {
            if (!d) return;
            var id = 'PAY-' + Date.now() + '-' + i;
            return rcptPut(id, d).then(function () {
              var l = sheets(); l.push({ id: id, date: date, driver: driver, sent: '' }); saveSheets(l); added++; paintSheets();
            });
          });
      });
    }, Promise.resolve()).then(function () { if (added) return queueSheets(date); },
      function () { paintSheets(); toast('A picture could not be saved. Check the pages below.'); });
  }

  /* ── Scan (first scan of the bill) ───────────────────────────────────── */
  window.hyGallery = function () { window.openBolScanner(); window.pickBolGallery(); };

  /* ── Signed bill (second scan, goes to Daniel) ───────────────────────── */
  /* Kept on this phone, filed under the trip's pickup number. */
  function bills() { try { return JSON.parse(localStorage.getItem('hyBills') || '[]') || []; } catch (e) { return []; } }
  function saveBills(l) { localStorage.setItem('hyBills', JSON.stringify(l)); }
  function tripBill(b) { return b.pickup ? b.pickup === val('pki') : b.date === val('td'); }
  function keepBill(data) {
    var id = 'BILL-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
    return rcptPut(id, data).then(function () {
      var l = bills(); l.push({ id: id, date: val('td'), pickup: val('pki'), sent: '' }); saveBills(l);
    });
  }
  window.hyAddBill = function () { $('hyBillCam').value = ''; $('hyBillCam').click(); };
  window.hyPickBills = function () { $('hyBillPick').value = ''; $('hyBillPick').click(); };
  function addBillFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    return files.reduce(function (p, f) {
      var at = files.indexOf(f) + 1;
      var label = files.length > 1 ? 'Picture ' + at + ' of ' + files.length : 'Your page';
      return p.then(function () {
        return shrink(f, 2400, 0.9).then(function (d) { return window.hyCrop(d, label); }).then(function (d) { if (d) return keepBill(d); });
      });
    }, Promise.resolve()).then(function () { paintBills(); refresh(); }, function () { paintBills(); toast('A picture could not be saved. Check the pages below.'); });
  }
  function pageRow(b, label, sent) {
    var row = document.createElement('div'); row.className = 'hy-paper';
    var img = document.createElement('img'); img.className = 'hy-page'; img.alt = label;
    rcptGet(b.id).then(function (d) { img.src = d; });
    img.onclick = function () { window.hyPaperShowId(b.id); };
    var text = document.createElement('div');
    text.style.flex = '1';
    text.textContent = label;
    var btn = document.createElement('button'); btn.type = 'button';
    btn.textContent = sent ? 'Send again' : '✕';
    btn.onclick = function () {
      if (sent) { saveBills(bills().map(function (x) { if (x.id === b.id) x.sent = ''; return x; })); paintBills(); refresh(); }
      else if (confirm('Remove this page?')) { saveBills(bills().filter(function (x) { return x.id !== b.id; })); rcptDrop(b.id); paintBills(); refresh(); }
    };
    row.append(img, text, btn);
    return row;
  }
  function paintBills() {
    var box = $('hyBillPages'); if (!box) return;
    var waiting = bills().filter(function (b) { return !b.sent; });
    var mine = waiting.filter(tripBill), other = waiting.filter(function (b) { return !tripBill(b); });
    $('hySignedFor').textContent = val('pki') ? 'Pickup # ' + val('pki') : 'No pickup number yet';
    box.replaceChildren.apply(box, mine.map(function (b, i) { return pageRow(b, 'Page ' + (i + 1), false); }));
    var o = $('hyBillsOther');
    o.replaceChildren();
    if (other.length) {
      var h = document.createElement('h3'); h.textContent = 'From other trips, not sent yet';
      var p = document.createElement('p'); p.className = 'hy-hint';
      p.textContent = 'Open that trip from Saved trips, then send it from End of trip.';
      o.append(h, p);
      other.forEach(function (x) { o.appendChild(pageRow(x, x.pickup ? 'Pickup ' + x.pickup : x.date, false)); });
    }
    var sent = bills().filter(function (b) { return b.sent; }).reverse().slice(0, 40);
    if (sent.length) $('hyBillsSent').replaceChildren.apply($('hyBillsSent'), sent.map(function (b) { return pageRow(b, 'Pickup ' + (b.pickup || '—') + ', sent ' + b.sent, true); }));
    else $('hyBillsSent').textContent = 'None yet.';
  }
  function billState() {
    var mine = bills().filter(tripBill);
    var waiting = mine.filter(function (b) { return !b.sent; }).length;
    return { waiting: waiting, sent: mine.length > 0 && !waiting };
  }

  /* One PDF with a page per picture, the way a scanner app sends it. */
  function jpegSize(bytes) {
    var i = 2;
    while (i < bytes.length) {
      if (bytes[i] !== 0xFF) { i++; continue; }
      var m = bytes[i + 1];
      if (m >= 0xC0 && m <= 0xC3) return { h: bytes[i + 5] * 256 + bytes[i + 6], w: bytes[i + 7] * 256 + bytes[i + 8] };
      i += 2 + bytes[i + 2] * 256 + bytes[i + 3];
    }
    throw new Error('not a picture');
  }
  function makePdf(datas) {
    var enc = new TextEncoder(), parts = [], size = 0, at = [];
    function push(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; }
    function obj(n, body) { at[n] = size; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); }
    push('%PDF-1.4\n');
    var kids = datas.map(function (_, i) { return (3 + i * 3) + ' 0 R'; }).join(' ');
    obj(1, function () { push('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { push('<< /Type /Pages /Count ' + datas.length + ' /Kids [' + kids + '] >>'); });
    datas.forEach(function (data, i) {
      var bin = atob(data.split(',')[1]), jpg = new Uint8Array(bin.length);
      for (var k = 0; k < bin.length; k++) jpg[k] = bin.charCodeAt(k);
      var s = jpegSize(jpg), w = 612, h = Math.round(612 * s.h / s.w), n = 3 + i * 3;
      var draw = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q';
      obj(n, function () { push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /XObject << /Im0 ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>'); });
      obj(n + 1, function () { push('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'); });
      obj(n + 2, function () {
        push('<< /Type /XObject /Subtype /Image /Width ' + s.w + ' /Height ' + s.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n');
        push(jpg); push('\nendstream');
      });
    });
    var xref = size, count = 3 + datas.length * 3;
    push('xref\n0 ' + count + '\n0000000000 65535 f \n');
    for (var j = 1; j < count; j++) push(String(at[j]).padStart(10, '0') + ' 00000 n \n');
    push('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }
  window.hyMakePdf = makePdf;

  /* ── Pounds and gallons on the home screen ───────────────────────────── */
  /* The same weight as "Tanker weight" at the customer. Super D is 10 lb a gallon, ISO 9.43. */
  function paintLoad() {
    var box = $('hyLbs'); if (!box) return;
    if (document.activeElement !== box) box.value = val('tw');
    var t = val('tki').trim(), lbs = num(val('tw'));
    var per = /^SD/i.test(t) ? 10 : /^ISO/i.test(t) ? 9.43 : 0;
    $('hyGal').textContent = (per && lbs > 0 ? Math.round(lbs / per).toLocaleString('en-US') : '—') + ' gal';
    $('hyGalNote').textContent = per === 10 ? 'Super D, 10 lb a gallon' : per ? 'ISO tank, 9.43 lb a gallon' : t ? 'SD or ISO trailers only' : 'Pick the trailer';
  }

  /* ── Damage photos (stamped and kept on this phone) ──────────────────── */
  /* for hy-fleet.js, which shares them between drivers */
  window.hyDamageApi = {
    list: function () { return damages(); },
    photo: function (id) { return rcptGet(id).catch(function () { return ''; }); },
    onTrip: function (x) { return onTrip(x); },
    trip: function () { return sentMark(); },
    shared: function (id) { saveDamages(damages().map(function (x) { if (x.id === id) x.shared = true; return x; })); }
  };
  function damages() { try { return JSON.parse(localStorage.getItem('hyDamage') || '[]') || []; } catch (e) { return []; } }
  function saveDamages(l) { localStorage.setItem('hyDamage', JSON.stringify(l)); if (window.hyBackupSoon) window.hyBackupSoon(); }
  function damageWhen(ms) {
    return new Date(ms).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT';
  }
  /* The photos of the trip on screen. Once a trip is over its photos are filed with it (filed = pickup number)
     and leave the screen; "Earlier trips" keeps them. resend brings one back for the next email. */
  function onTrip(x) {
    var pk = val('pki');
    if (x.resend || (!x.sent && !x.filed)) return true;
    return !!pk && (x.trip === sentMark() || (window.hyEditing() && x.filed === pk));
  }
  function mailDamage() { return damages().filter(onTrip); }
  function unsentDamage() { return damages().filter(function (x) { return onTrip(x) && (x.resend || !x.sent); }).length; }
  function photos(n) { return n === 1 ? '1 damage photo' : n + ' damage photos'; }
  /* Call only while the finishing trip is still on the screen, after its drop box copy has been read. */
  function fileDamage() {
    var pk = val('pki'), left = unsentDamage();
    saveDamages(damages().map(function (x) {
      if (onTrip(x)) { x.filed = x.filed || pk; x.resend = false; x.upd = Date.now(); }
      return x;
    }));
    return left;
  }
  function trailersOf(l) { return l.map(function (x) { return x.trailer; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', '); }
  var dmgTrip = null;   /* the trip's trailer the pick list was last set from */
  function paintDamageTrailer() {
    var box = $('hyDmgTrailer'), from = $('tki'); if (!box || !from) return;
    var keep = box.value, trip = val('tki');
    if (box.options.length !== from.options.length) box.innerHTML = from.innerHTML;
    box.value = trip !== dmgTrip || !keep ? trip : keep;
    dmgTrip = trip;
  }
  /* The stamp goes on a band under the picture, so it never covers the damage. */
  function stamp(data, line) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () {
        var w = im.width, band = Math.max(40, Math.round(w * 0.085)), c = document.createElement('canvas');
        c.width = w; c.height = im.height + band;
        var x = c.getContext('2d');
        x.drawImage(im, 0, 0);
        x.fillStyle = '#000'; x.fillRect(0, im.height, w, band);
        x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center';
        x.font = '700 ' + Math.round(band * 0.5) + 'px Barlow, Arial, sans-serif';
        x.fillText(line, w / 2, im.height + band / 2, w - 16);
        res(c.toDataURL('image/jpeg', 0.85));
      };
      im.onerror = function () { rej(new Error('bad picture')); };
      im.src = data;
    });
  }
  window.hyTakeDamage = function () {
    if (!val('hyDmgTrailer')) { toast('Pick the trailer first.'); return; }
    $('hyDmgCam').value = ''; $('hyDmgCam').click();
  };
  window.hyPickDamage = function () {
    if (!val('hyDmgTrailer')) { toast('Pick the trailer first.'); return; }
    $('hyDmgPick').value = ''; $('hyDmgPick').click();
  };
  /* When a gallery picture was taken, as the camera wrote it inside the file. '' if it did not. */
  function takenAt(file) {
    return new Promise(function (res) {
      var r = new FileReader();
      r.onerror = function () { res(null); };
      r.onload = function () {
        try { res(exifDate(new DataView(r.result))); } catch (e) { res(null); }
      };
      r.readAsArrayBuffer(file.slice(0, 262144));
    });
  }
  function exifDate(v) {
    if (v.getUint16(0) !== 0xFFD8) return null;
    var at = 2;
    while (at + 10 < v.byteLength) {
      var mark = v.getUint16(at), len = v.getUint16(at + 2);
      if (mark === 0xFFE1 && v.getUint32(at + 4) === 0x45786966) break;   /* "Exif" */
      if ((mark & 0xFF00) !== 0xFF00 || mark === 0xFFDA) return null;
      at += 2 + len;
    }
    var t = at + 10, le = v.getUint16(t) === 0x4949;
    function u16(o) { return v.getUint16(t + o, le); }
    function u32(o) { return v.getUint32(t + o, le); }
    function tags(dir) {
      var out = {};
      for (var i = 0, n = u16(dir); i < n; i++) { var e = dir + 2 + i * 12; out[u16(e)] = e; }
      return out;
    }
    function text(e) {
      var n = u32(e + 4), o = n > 4 ? u32(e + 8) : e + 8, s = '';
      for (var i = 0; i < n - 1; i++) s += String.fromCharCode(v.getUint8(t + o + i));
      return s;
    }
    var top = tags(u32(4));
    if (!top[0x8769]) return null;
    var sub = tags(u32(top[0x8769] + 8)), e = sub[0x9003] || sub[0x9004];
    if (!e) return null;
    var m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(text(e));
    if (!m || m[1] === '0000') return null;
    var zone = sub[0x9011] ? /^([+-])(\d\d):(\d\d)/.exec(text(sub[0x9011])) : null;
    var ms = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
    if (!zone) return { ms: ms, clock: true };   /* the camera's own clock, zone not recorded */
    return { ms: ms - (zone[1] === '-' ? -1 : 1) * (zone[2] * 60 + +zone[3]) * 60000, clock: false };
  }
  function keepDamage(file, trailer, at, line) {
    var id = 'DMG-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
    return shrink(file, 1600, 0.85)
      .then(function (d) { return stamp(d, line + '  •  Trailer ' + trailer); })
      .then(function (d) { return rcptPut(id, d); })
      .then(function () {
        var l = damages(); l.push({ id: id, trailer: trailer, at: at.ms, clock: !!at.clock, note: at.note || '', what: val('hyDmgWhat').trim() }); saveDamages(l);
        return true;
      }, function () { return false; });
  }
  /* The date on a saved picture, the same words as its stamp. */
  function damageDate(x) {
    var when = x.clock ? new Date(x.at).toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : damageWhen(x.at);
    return x.note ? x.note + ' ' + when : when;
  }
  function addDamage(files, fromGallery) {
    var trailer = val('hyDmgTrailer'), list = Array.prototype.slice.call(files || []), failed = 0;
    return list.reduce(function (p, file) {
      return p.then(function () {
        return (fromGallery ? takenAt(file) : Promise.resolve({ ms: file.lastModified || Date.now() })).then(function (found) {
          var at = found || { ms: Date.now() };
          if (fromGallery) at.note = found ? 'Taken' : 'Added';
          return keepDamage(file, trailer, at, damageDate({ at: at.ms, clock: at.clock, note: at.note })).then(function (ok) { if (!ok) failed++; });
        });
      });
    }, Promise.resolve()).then(function () {
      if (failed < list.length && $('hyDmgWhat')) $('hyDmgWhat').value = '';
      paintDamage();
      toast(failed ? (failed === list.length ? 'That picture could not be saved. Try again.' : failed + ' pictures could not be saved.') : 'Saved with the date and trailer.');
    });
  }
  function damageFile(data, x) {
    var bin = atob(data.split(',')[1]), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    var day = new Date(x.at).toLocaleDateString('en-CA', { timeZone: x.clock ? 'UTC' : 'America/Chicago' });
    return new File([b], 'damage-' + x.trailer.replace(/[^A-Za-z0-9]+/g, '') + '-' + day + '.jpg', { type: 'image/jpeg' });
  }
  function shareDamage(data, x) {
    if (!data) return;
    var file = damageFile(data, x);
    var line = 'Damage on trailer ' + x.trailer + ', ' + damageDate(x).replace(/^(Taken|Added) /, function (w) { return w.toLowerCase(); });
    function keep() { download(file); toast('Saved to your Downloads.'); }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: line, text: line }).catch(function (e) { if (!e || e.name !== 'AbortError') keep(); });
    } else keep();
  }
  function damageCard(x, earlier) {
    var card = document.createElement('div'); card.className = 'hy-dmg';
    var img = document.createElement('img'); img.alt = 'Damage on trailer ' + x.trailer;
    rcptGet(x.id).then(function (d) { if (d) img.src = d; });
    var cap = document.createElement('p'); cap.textContent = x.trailer + ' · ' + damageDate(x) + (x.what ? ' · ' + x.what : '');
    var row = document.createElement('div'); row.className = 'hy-inline';
    var share = document.createElement('button'); share.type = 'button'; share.className = 'hy-save'; share.textContent = 'Share';
    share.onclick = function () { shareDamage(img.getAttribute('src'), x); };
    var drop = document.createElement('button'); drop.type = 'button'; drop.className = 'hy-ghost'; drop.textContent = 'Delete';
    drop.onclick = function () {
      if (!confirm('Delete this damage photo?')) return;
      saveDamages(damages().filter(function (y) { return y.id !== x.id; })); rcptDrop(x.id); paintDamage();
      if (x.shared && window.hyFleet) window.hyFleet.removed(x.id);
    };
    row.append(share, drop); card.append(img, cap, row);
    if (x.sent || earlier) {
      var went = document.createElement('p'); went.className = 'hy-hint'; went.textContent = x.sent && !x.resend ? 'Sent to Daniel ' + x.sent + '.' : 'Not sent to Daniel.';
      var again = document.createElement('button'); again.type = 'button'; again.className = 'hy-link'; again.textContent = x.sent ? 'Send him this one again' : 'Send him this one';
      again.onclick = function () {
        saveDamages(damages().map(function (y) {
          if (y.id !== x.id) return y;
          if (earlier) { y.filed = y.filed || filedUnder(y); y.resend = true; } else { y.sent = ''; y.trip = ''; }
          y.upd = Date.now();
          return y;
        }));
        paintDamage(); toast('It goes with your next email to Daniel.');
      };
      card.append(went, again);
    }
    return card;
  }
  function filedUnder(x) { return x.filed || (x.trip || '').split('|')[0]; }
  var earlierOpen = false;
  function paintDamage() {
    var box = $('hyDmgList'); if (!box) return;
    paintDamageTrailer();
    var all = damages().slice().reverse(), here = all.filter(onTrip), past = all.filter(function (x) { return !onTrip(x); });
    var out = here.map(function (x) { return damageCard(x, false); });
    if (!here.length) { var none = document.createElement('p'); none.className = 'hy-hint'; none.textContent = 'No damage photos for this trip.'; out.push(none); }
    if (past.length) {
      var fold = document.createElement('details'); fold.className = 'hy-earlier'; fold.open = earlierOpen;
      var head = document.createElement('summary'); head.textContent = 'Earlier trips (' + past.length + ')';
      fold.appendChild(head);
      /* the pictures are read only once the list is opened */
      var fill = function () {
        if (!fold.open || fold.childNodes.length > 1) return;
        var trips = [], by = {};
        past.forEach(function (x) { var k = filedUnder(x); if (!by[k]) { by[k] = []; trips.push(k); } by[k].push(x); });
        trips.forEach(function (k) {
          var h = document.createElement('h3'); h.textContent = k ? 'Pickup ' + k : 'No pickup number';
          fold.appendChild(h);
          by[k].forEach(function (x) { fold.appendChild(damageCard(x, true)); });
        });
      };
      fold.addEventListener('toggle', function () { earlierOpen = fold.open; fill(); });
      fill();
      out.push(fold);
    }
    box.replaceChildren.apply(box, out);
  }

  /* ── First responder ─────────────────────────────────────────────────── */
  /* UN numbers and ERG guides checked Dec 29, 2026 against NOAA CAMEO Chemicals. */
  var HAZ = {
    '2014': { name: 'Hydrogen peroxide, aqueous solution (20% to 60%)', erg: '140', cls: '5.1 Oxidizer, 8 Corrosive', sds: [['superd', 'Persynt 500 Super D']] },
    '2015': { name: 'Hydrogen peroxide, stabilized (more than 60%)', erg: '143', cls: '5.1 Oxidizer, 8 Corrosive', sds: [] },
    '3109': { name: 'Organic peroxide type F, liquid (peroxyacetic acid)', erg: '145', cls: '5.2 Organic peroxide', sds: [['vigorox', 'Vigorox WWT II'], ['spectrum', 'Spectrum 22']] }
  };
  /* The orange book (ERG 2024) as the National Library of Medicine publishes it. Each guide has its own spot on the page.
     Checked Dec 31, 2026: #140, #143 and #145 each open on that guide. */
  var ERG_URL = 'https://pubchem.ncbi.nlm.nih.gov/erg/guide.html#';
  var BOOK = [['2014', '50% peroxide'], ['2015', '70% peroxide'], ['3109', 'Vigorox or Spectrum']];
  function bookLink(un, label, cls) {
    return '<a class="' + cls + '" href="' + ERG_URL + HAZ[un].erg + '" target="_blank" rel="noopener">📙 ' + label + '</a>';
  }
  /* The guide for this load, only when the UN number came off the bill or was typed. A trailer number alone does not say which strength. */
  function book(l) {
    var known = l.kind === 'haz' && l.from !== 'trailer' && HAZ[l.un];
    var out = known ? bookLink(l.un, 'Orange book: Guide ' + HAZ[l.un].erg + ' for UN ' + l.un, 'hy-big hy-book') : '<p class="hy-hint">Tap the UN number that is on your shipping paper.</p>';
    BOOK.forEach(function (b) {
      if (known && b[0] === l.un) return;
      out += bookLink(b[0], 'UN ' + b[0] + ', ' + b[1] + ': Guide ' + HAZ[b[0]].erg, 'hy-ghost hy-book');
    });
    return out + '<p class="hy-hint">The orange book opens on the internet, so it needs a signal.</p>';
  }
  function paintBook() { var box = $('hyBook'); if (box) box.innerHTML = book(load()); }
  function load() {
    var t = val('tki').trim();
    var byTrailer = /^SD/i.test(t) ? '2014' : /^ISO/i.test(t) ? '3109' : /^70/.test(t) ? '2015' : '';
    var all = val('nts').match(/\bUN\s*#?\s*\d{4}\b/gi);   /* the newest bill's line comes last */
    var bill = all ? all[all.length - 1].slice(-4) : '';
    var typed = localStorage.getItem('hyTypedUN') || '';
    typed = typed.indexOf(sentMark() + '|' + t + '|') === 0 ? typed.split('|').pop() : '';
    var un = typed || bill || byTrailer;
    if (un) return { kind: 'haz', un: un, info: HAZ[un] || null, from: typed ? 'typed' : bill ? 'bill' : 'trailer', other: byTrailer && byTrailer !== un ? byTrailer : '' };
    return { kind: /^(DV|FB)/i.test(t) ? 'none' : 'unknown' };
  }
  function paintEms() {
    var l = load(), b = $('hyEmsBtn'); if (!b) return;
    b.classList.toggle('off', l.kind === 'none');
    $('hyEmsSub').textContent = l.kind === 'haz' ? 'UN ' + l.un + ' on board. Tap here' : l.kind === 'none' ? 'No hazmat picked for this load' : 'Load not picked. Check the shipping paper';
  }
  function contact() {
    var p = window.hyPrivate(), d = p.daniel || {};
    var tel = String(d.phone || '').replace(/[^\d+]/g, '');
    var html = '<div class="hy-card"><div class="hy-line"><span>Trailer</span><b>' + esc(val('tki') || '—') + '</b></div><div class="hy-line"><span>Carrier</span><b>Nickey Transportation</b></div></div>';
    if (tel) html += '<a class="hy-big" href="tel:' + tel + '">📞 ' + esc(d.name || 'Carrier contact') + ' ' + esc(d.phone) + '</a>' + (d.title ? '<p class="hy-hint">' + esc((d.name || '') + ', ' + d.title) + '</p>' : '');
    else html += '<button type="button" class="hy-ghost" onclick="hyGo(\'setup\')">Add the carrier contact\'s number</button>';
    return html;
  }
  function unBox() {
    return '<div class="fld"><label for="hyUN">UN number off the shipping paper</label><input id="hyUN" inputmode="numeric" maxlength="4" placeholder="4 digits"></div><button type="button" class="hy-ghost" onclick="hyShowUN()">Show this UN number</button>';
  }
  window.hyShowUN = function () {
    var v = val('hyUN').trim();
    if (!/^\d{4}$/.test(v)) { toast('Put in the 4 digits.'); return; }
    localStorage.setItem('hyTypedUN', sentMark() + '|' + val('tki').trim() + '|' + v);
    refresh();
  };
  function paintResponder() {
    if (document.activeElement && document.activeElement.id === 'hyUN') return;
    var l = load(), lbs = num(val('tw'));
    var call = '<a class="hy-big hy-red" href="tel:+18004249300">📞 24-hour emergency: CHEMTREC 1-800-424-9300</a><p class="hy-hint">Also check the 24-hour number printed on the shipping paper.</p>';
    var html;
    if (l.kind === 'none') {
      html = '<div class="hy-emshead off">No hazmat picked for this load</div><p>' + esc(val('tki')) + ' is a van or flatbed. If the shipping paper shows a UN number, type it here and the button turns red.</p>' + unBox() + contact();
    } else if (l.kind === 'unknown') {
      html = '<div class="hy-emshead">Load not identified</div><p><b>First responders:</b> check the shipping paper in the truck before you do anything with this load.</p>' + call + unBox() + book(l) + contact();
    } else {
      var info = l.info || {};
      html = '<div class="hy-emshead">For first responders and tow operators</div>' +
        '<div class="hy-un"><span>UN number</span><b>' + esc(l.un) + '</b><span>' + (info.erg ? 'ERG Guide ' + info.erg : 'Look this number up in the ERG') + '</span></div>' +
        (l.from !== 'trailer' && info.erg ? bookLink(l.un, 'Open the orange book to Guide ' + info.erg, 'hy-big hy-book') : book(l)) +
        (l.other ? '<div class="hy-warn">The trailer number points to UN ' + l.other + ' but the ' + (l.from === 'typed' ? 'number typed' : 'scanned bill') + ' says UN ' + esc(l.un) + '. Go by the shipping paper.</div>' : '') +
        '<div class="hy-card"><div class="hy-line"><span>Chemical</span><b>' + esc(info.name || 'See the shipping paper') + '</b></div>' +
        (info.cls ? '<div class="hy-line"><span>Class</span><b>' + info.cls + '</b></div>' : '') +
        '<div class="hy-line"><span>Weight hauled</span><b>' + (lbs ? lbs.toLocaleString() + ' lb' : 'Not entered yet') + '</b></div></div>' + call +
        (info.sds || []).map(function (x) { return '<a class="hy-ghost" href="sds.html?chem=' + x[0] + '">📄 Safety data sheet: ' + x[1] + '</a>'; }).join('') +
        (l.un === '2015' ? '<p class="hy-hint">There is no safety data sheet for 70% peroxide in the app yet.</p>' : '') +
        contact() +
        '<p class="hy-hint">' + (l.from === 'typed' ? 'UN number typed from the shipping paper.' : l.from === 'bill' ? 'UN number from the scanned bill.' : 'Worked out from the trailer number.') + ' The shipping paper in the truck is the final word.</p>' +
        (l.from === 'typed' ? unBox() : '');
    }
    $('hyResponder').innerHTML = html;
  }

  /* ── Install ─────────────────────────────────────────────────────────── */
  var installOs = 'Android';
  window.hyInstall = function (os) { installOs = os; window.hyCloseMenu(); paintInstall(); window.hyGo('install'); };
  function steps(list) {
    return '<div class="hy-card">' + list.map(function (t, i) { return '<div class="hy-line"><b>' + (i + 1) + '</b><span style="flex:1">' + t + '</span></div>'; }).join('') + '</div>';
  }
  function paintInstall() {
    var h;
    if (installOs === 'iPhone') {
      h = '<h2>Install on iPhone</h2><p>Apple doesn\'t let a web page install itself, so it takes these taps in Safari.</p>' +
        steps(['Open Haul Yeah in <b>Safari</b>.', 'Tap <b>•••</b> by the address bar, then <b>Share</b>. If you already see a Share button, tap that.', 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>.', 'Open it from the new icon, go to <b>Menu, Setup link</b>, and paste your setup link there. The icon does not share what Safari saved.']) +
        '<div class="hy-point" aria-hidden="true">••• is down here<b>↘</b></div>';
    } else {
      var pc = installOs === 'Windows';
      h = '<h2>Install on ' + installOs + '</h2><button type="button" class="hy-big" onclick="hyDoInstall()">Install Haul Yeah</button>' +
        '<p class="hy-hint">Button doesn\'t do anything? Use ' + (pc ? 'Chrome or Edge' : 'Chrome') + ':</p>' +
        steps(pc ? ['Open Haul Yeah in <b>Chrome</b> or <b>Edge</b>.', 'Click the <b>install icon</b> at the right end of the address bar.', 'Click <b>Install</b>.']
          : ['Tap <b>⋮</b> at the top right.', 'Tap <b>Add to Home screen</b> or <b>Install app</b>.', 'Tap <b>Install</b>.']);
    }
    $('hyInstall').innerHTML = h;
  }
  window.hyDoInstall = function () {
    var p = window._ndInstallPrompt;
    if (!p) { toast('Your browser has no install button right now. Use the steps below.'); return; }
    p.prompt();
    p.userChoice.then(function () { window._ndInstallPrompt = null; });
  };

  /* ── Setup link ──────────────────────────────────────────────────────── */
  var UNITS = ['Unit #52', 'Unit #94', 'Unit #45', 'Unit #37', 'Unit #5520 (BREN)'];
  var FIELDS = [
    ['dName', 'Carrier contact name', 'text'], ['dTitle', 'Their title', 'text'], ['dPhone', 'Their phone', 'tel'],
    ['cDispatch', 'Dispatcher email', 'email'], ['copyTo', 'Also send my signed bills and pictures to', 'email'], ['cIntermodal', 'Intermodal dispatcher email', 'email'], ['cBookkeeper', 'Bookkeeper email', 'email'],
    ['obsEmails', 'Site checklist problem emails (with commas)', 'text'], ['account', 'Cab card / account number', 'text'],
    ['dropUrl', 'Drop box address', 'url'], ['dropCode', 'Drop box code (the code made for that driver)', 'text'], ['dropOwner', 'Whose drop box it is', 'text'], ['botUrl', 'Bot address', 'url'], ['botKey', 'Bot key', 'text']
  ];
  function contacts() {
    try { return JSON.parse(localStorage.getItem('nickeyContacts') || '[]') || []; } catch (e) { return []; }
  }
  function setContact(purpose, label, email) {
    if (!email) return;
    var list = contacts().length ? contacts() : window.getOrInitContacts();
    var hit = list.filter(function (c) { return c.purpose === purpose; })[0];
    if (hit) hit.email = email; else list.push({ label: label, email: email, purpose: purpose });
    window.saveContactsStore(list);
  }
  function gather() {
    var p = window.hyPrivate(), d = p.daniel || {};
    var get = function (k) { return localStorage.getItem(k) || ''; };
    return {
      dName: d.name || '', dTitle: d.title || '', dPhone: d.phone || '',
      cDispatch: window.ndGetContactEmail('dispatch', ''), cIntermodal: window.ndGetContactEmail('intermodal', ''), cBookkeeper: window.ndGetContactEmail('bookkeeper', ''),
      copyTo: p.copyTo || '', dropOwner: p.dropOwner || (get('nickeyDropBoxUrl') ? get('currentDriver') : ''), obsEmails: p.obsEmails || '', account: p.account || '',
      dropUrl: get('nickeyDropBoxUrl'), dropCode: '', botUrl: get('nickeyBotApiUrl'), botKey: get('nickeyBotApiKey'),
      units: p.units || {}
    };
  }
  function paintSetup() {
    var v = gather();
    var html = FIELDS.map(function (f) { return '<div class="fld"><label for="hyS-' + f[0] + '">' + f[1] + '</label><input id="hyS-' + f[0] + '" type="' + f[2] + '" autocomplete="off" value="' + esc(v[f[0]]) + '"></div>'; }).join('');
    html += '<h3>Trailer papers</h3>' + UNITS.map(function (u, i) {
      var x = v.units[u] || {};
      return '<div class="fld"><label>' + esc(u) + '</label><div class="hy-inline"><input id="hyS-vin' + i + '" placeholder="VIN" value="' + esc(x.vin || '') + '"><input id="hyS-plate' + i + '" placeholder="Plate" value="' + esc(x.plate || '') + '"></div></div>';
    }).join('');
    $('hySetupForm').innerHTML = html;
    paintCopyNote();
  }
  function paintCopyNote() {
    var owner = window.hyPrivate().dropOwner || 'the owner of the drop box';
    $('hyCopyNote').hidden = !localStorage.getItem('nickeyDropBoxUrl');
    $('hyCopyNote').textContent = 'Your trips, bills, inspections, receipts and pictures are saved on the Google Drive of ' + owner + ', in a folder of your own, so your devices stay in step.';
  }
  function readSetupForm() {
    var v = {};
    FIELDS.forEach(function (f) { v[f[0]] = val('hyS-' + f[0]).trim(); });
    v.units = {};
    UNITS.forEach(function (u, i) {
      var vin = val('hyS-vin' + i).trim(), plate = val('hyS-plate' + i).trim();
      if (vin || plate) v.units[u] = { vin: vin, plate: plate };
    });
    return v;
  }
  var GOOD_DROP = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  /* Writes only the fields that have something in them. */
  function applySettings(v) {
    var s = function (x) { return typeof x === 'string' ? x.trim().slice(0, 600) : ''; };
    var more = {};
    if (s(v.dName) || s(v.dPhone) || s(v.dTitle)) {
      var old = window.hyPrivate().daniel || {};
      more.daniel = { name: s(v.dName) || old.name || '', title: s(v.dTitle) || old.title || '', phone: s(v.dPhone) || old.phone || '' };
    }
    if (s(v.copyTo)) more.copyTo = s(v.copyTo);
    if (s(v.dropOwner)) more.dropOwner = s(v.dropOwner);
    if (s(v.obsEmails)) more.obsEmails = s(v.obsEmails);
    if (s(v.account)) more.account = s(v.account);
    if (v.units && typeof v.units === 'object') {
      var units = window.hyPrivate().units || {};
      UNITS.forEach(function (u) {
        var x = v.units[u];
        if (x && (s(x.vin) || s(x.plate))) units[u] = { vin: s(x.vin), plate: s(x.plate) };
      });
      more.units = units;
    }
    window.hySavePrivate(more);
    setContact('dispatch', 'Dispatcher', s(v.cDispatch));
    setContact('intermodal', 'Intermodal Dispatcher', s(v.cIntermodal));
    setContact('bookkeeper', 'Bookkeeper', s(v.cBookkeeper));
    if (GOOD_DROP.test(s(v.dropUrl))) localStorage.setItem('nickeyDropBoxUrl', s(v.dropUrl));
    if (s(v.dropCode)) localStorage.setItem('nickeyDropBoxCode', s(v.dropCode));
    if (/^https:\/\//.test(s(v.botUrl))) localStorage.setItem('nickeyBotApiUrl', s(v.botUrl));
    if (s(v.botKey)) localStorage.setItem('nickeyBotApiKey', s(v.botKey));
    if (s(v.geminiKey)) localStorage.setItem('geminiApiKey', s(v.geminiKey));
  }
  window.hySaveSetupForm = function (say) {
    var v = readSetupForm();
    delete v.dropCode;   /* a code typed here is for another driver's link, not for this phone */
    applySettings(v);
    paintCopyNote();
    if (say) toast('Saved on this phone.');
    refresh();
  };
  function b64(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj)), bin = '';
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64(s) {
    var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(a));
  }
  window.hyMakeLink = function () {
    window.hySaveSetupForm(false);
    var v = readSetupForm();
    Object.keys(v).forEach(function (k) { if (!v[k] || (k === 'units' && !Object.keys(v[k]).length)) delete v[k]; });
    if ($('hyIncludeKey').checked && localStorage.getItem('geminiApiKey')) v.geminiKey = localStorage.getItem('geminiApiKey');
    if ($('hyIncludeCode').checked && localStorage.getItem('nickeyDropBoxCode')) v.dropCode = localStorage.getItem('nickeyDropBoxCode');
    if (!Object.keys(v).length) { toast('Fill something in first.'); return; }
    var link = APP_URL + '#setup=' + b64(v);
    $('hyLinkOut').innerHTML = '<p class="hy-hint">Text this only to a driver you trust. Anyone with it can read everything above.</p><div class="fld"><textarea readonly rows="4" id="hyLinkBox"></textarea></div><button type="button" class="hy-big" onclick="hyShareLink()">Send or copy the link</button>';
    $('hyLinkBox').value = link;
  };
  window.hyShareLink = function () {
    var link = val('hyLinkBox');
    /* the words travel with the link, so the other driver knows what to do with it */
    var note = 'Haul Yeah setup. Android: tap the link. iPhone: copy this whole message, open Haul Yeah, tap Menu, then Paste setup here.\n\n' + link;
    var copy = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(note).then(function () { toast('Message copied.'); }, function () { $('hyLinkBox').select(); });
      else $('hyLinkBox').select();
    };
    if (navigator.share) navigator.share({ text: note }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
    else copy();
  };
  /* ── Asking for the setup, from a phone that has none ────────────────── */
  /* This phone is set up once it has a setup link, or a dispatcher or carrier contact of its own. */
  function authorized() {
    return !!(localStorage.getItem('hyAuthorized') || (window.hyPrivate().daniel || {}).phone || window.ndGetContactEmail('dispatch', ''));
  }
  window.hyAskSetup = function () {
    var name = (localStorage.getItem('currentDriver') || '').trim();
    if (!name || name === 'Unknown Driver') {
      name = (prompt('Your full name:') || '').trim();
      if (!name) return;
      localStorage.setItem('currentDriver', name);
      if ($('driverBadge')) $('driverBadge').textContent = '👤 ' + name;
    }
    var mail = localStorage.getItem('ndsync_userEmail') || '';
    var ask = 'Haul Yeah: please send me the setup link.\nName: ' + name + (mail ? '\nGoogle account: ' + mail : '');
    window.hyCloseMenu();
    function byText() {
      if (navigator.clipboard) navigator.clipboard.writeText(ask).catch(function () {});
      location.href = 'sms:?body=' + encodeURIComponent(ask);
    }
    toast('Send it by text to whoever gave you the app.');
    if (navigator.share) navigator.share({ text: ask }).catch(function (e) { if (!e || e.name !== 'AbortError') byText(); });
    else byText();
  };
  window.hyPasteHere = function () {
    var r = openLink(val('hyPasteHere').trim());
    if (!r) { toast('That is not the setup message. Copy the whole text and paste again.'); return; }
    $('hyPasteHere').value = '';
    if (r !== 'invite' && authorized()) window.hyGo('home');
  };
  function openLink(text) {
    var m = /#setup=([A-Za-z0-9_-]+)/.exec(text || '');
    if (!m) return false;
    var v;
    try { v = unb64(m[1]); } catch (e) { alert('That setup link is damaged. Ask for it again.'); return true; }
    if (!v || typeof v !== 'object') return true;
    if (v.invite) return window.hyTakeInvite(v);
    var has = [];
    if (v.dName || v.dPhone) has.push('Carrier contact');
    if (v.cDispatch) has.push('Dispatch reports go to ' + v.cDispatch);
    if (v.copyTo) has.push('Your signed bills and pictures also go to ' + v.copyTo);
    if (v.cIntermodal) has.push('Intermodal mail goes to ' + v.cIntermodal);
    if (v.cBookkeeper) has.push('Earnings mail goes to ' + v.cBookkeeper);
    if (v.obsEmails) has.push('Site checklist problem emails');
    if (v.account || v.units) has.push('Truck and trailer numbers');
    if (v.dropUrl) has.push('Your trips, bills, inspections, receipts and pictures are saved on the Google Drive of ' + (v.dropOwner || 'the owner of this drop box') + ', in a folder of your own, so your devices stay in step');
    if (v.botUrl) has.push('Trips come from ' + v.botUrl);
    if (v.geminiKey) has.push('Bill-scan key');
    if (confirm('Save these settings on this phone? Only say OK if you know who sent the link.\n\n• ' + has.join('\n• '))) {
      applySettings(v);
      localStorage.setItem('hyAuthorized', new Date().toISOString());
      $('hySetupForm').innerHTML = '';
      later();
      toast('Settings saved on this phone.');
    }
    return true;
  }
  window.hyApplySettings = function (v) { applySettings(v); later(); };
  window.hyPasteSetup = function () {
    var r = openLink(val('hyPaste').trim());
    if (!r) { toast('That is not a setup link.'); return; }
    $('hyPaste').value = '';
    if (r !== 'invite') { paintSetup(); refresh(); }
  };

  /* ── Roadside additions ──────────────────────────────────────────────── */
  function shops() {
    try { return JSON.parse(localStorage.getItem('hyShops') || '[]') || []; } catch (e) { return []; }
  }
  window.hyAddShop = function () {
    var name = prompt('Shop or roadside name (for example PacCentral):'); if (!name || !name.trim()) return;
    var phone = prompt('Phone number:'); if (!phone || !phone.trim()) return;
    var l = shops(); l.push({ name: name.trim(), phone: phone.trim() });
    localStorage.setItem('hyShops', JSON.stringify(l)); window.openRoadsideEmergencies();
  };
  window.hyDropShop = function (i) {
    if (!confirm('Remove this number?')) return;
    var l = shops(); l.splice(i, 1); localStorage.setItem('hyShops', JSON.stringify(l)); window.openRoadsideEmergencies();
  };
  var PAPERS = [['vin', 'VIN'], ['title', 'Title'], ['reg', 'Registration / cab card']];
  function paper(id) {
    try { return (JSON.parse(localStorage.getItem('hyPapers') || '{}') || {})[id] || {}; } catch (e) { return {}; }
  }
  function setPaper(id, more) {
    var all; try { all = JSON.parse(localStorage.getItem('hyPapers') || '{}') || {}; } catch (e) { all = {}; }
    all[id] = Object.assign(all[id] || {}, more);
    localStorage.setItem('hyPapers', JSON.stringify(all));
  }
  var paperFor = '';
  window.hyPaperText = function (id, label) {
    var t = prompt(label + ':', paper(id).text || ''); if (t === null) return;
    setPaper(id, { text: t.trim() }); paintPapers();
  };
  window.hyPaperPhoto = function (id) {
    paperFor = id;
    var i = $('hyPaperInput'); i.value = ''; i.click();
  };
  window.hyPaperShow = function (id) { window.hyPaperShowId('PAPER-' + id); };
  window.hyPaperShowId = function (key, name) {
    rcptGet(key).then(function (d) {
      if (!d) return;
      var o = document.createElement('div'); o.className = 'hy-viewer';
      var img = document.createElement('img'); img.src = d; img.alt = 'Saved paper';
      var b = document.createElement('button'); b.type = 'button'; b.className = 'hy-big'; b.textContent = 'Close';
      b.onclick = function () { o.remove(); };
      var keep = document.createElement('a'); keep.className = 'hy-ghost hy-keep'; keep.textContent = 'Save a copy to this phone';
      keep.href = d; keep.download = String(name || key).replace(/[^A-Za-z0-9]+/g, '-') + '.jpg';
      o.append(b, keep, img); document.body.appendChild(o);
    });
  };
  function paperRows(prefix) {
    return PAPERS.map(function (p) {
      var id = prefix + '-' + p[0], x = paper(id);
      var arg = '\'' + id.replace(/['\\]/g, '') + '\'';
      return '<div class="hy-paper"><div><b>' + p[1] + '</b><br><small>' + esc(x.text || '') + '</small></div><div>' +
        '<button type="button" onclick="hyPaperText(' + arg + ',\'' + p[1] + '\')">' + (x.text ? 'Edit' : 'Type it') + '</button>' +
        '<button type="button" onclick="hyPaperPhoto(' + arg + ')">📷</button>' +
        (x.photo ? '<button type="button" onclick="hyPaperShow(' + arg + ')">View</button>' : '') + '</div></div>';
    }).join('');
  }
  function paintPapers() {
    var t = $('hyTruckPapers'); if (t) t.innerHTML = paperRows('truck');
    var u = $('hyUnitPapers'); if (u) u.innerHTML = paperRows(u.dataset.unit);
  }
  window.hyRoadsideExtra = function (body) {
    var d = document.createElement('div');
    d.innerHTML = '<h3>Call for help</h3><a class="hy-big hy-red" href="tel:18003286103">📞 Element Trailer Repair, roadside</a>' +
      '<a class="hy-big hy-red" href="tel:18002432476">📞 Element Fleet Roadside, 24/7</a>' +
      shops().map(function (s, i) { return '<div class="hy-paper"><a class="hy-ghost" href="tel:' + esc(s.phone.replace(/[^\d+]/g, '')) + '">📞 ' + esc(s.name) + ' ' + esc(s.phone) + '</a><div><button type="button" onclick="hyDropShop(' + i + ')">✕</button></div></div>'; }).join('') +
      '<button type="button" class="hy-ghost" onclick="hyAddShop()">+ Add PacCentral or a Peterbilt number</button>' +
      '<h3>My truck papers</h3><div class="hy-card" id="hyTruckPapers">' + paperRows('truck') + '</div>';
    body.appendChild(d);
  };
  window.hyUnitExtra = function (box, unit) {
    var d = document.createElement('div');
    var prefix = 'unit-' + unit.replace(/[^A-Za-z0-9]/g, '');
    d.innerHTML = '<h3>Papers for this trailer</h3><div class="hy-card" id="hyUnitPapers" data-unit="' + prefix + '">' + paperRows(prefix) + '</div>';
    box.appendChild(d);
  };

  /* ── Print shows the whole trip ──────────────────────────────────────── */
  window.hyPrint = function () { window.hyCloseMenu(); window.print(); };

  /* ── Trips entered in the older app ──────────────────────────────────── */
  /* One way only: reads what the older app saved on this phone and adds it here.
     Newer edits made here win, and nothing is written back. */
  /* Lists kept beside the trips. Each entry from the older app is added once, so one
     that is later removed here stays removed. */
  function readList(s) { try { var v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function bringLists(P) {
    var seen;
    try { seen = JSON.parse(localStorage.getItem('hySeen') || '{}') || {}; } catch (e) { seen = {}; }
    function fresh(list, id, v) {
      var had = seen[list] || (seen[list] = []);
      var k = String(id(v));
      if (had.indexOf(k) >= 0) return false;
      had.push(k);
      return true;
    }
    function addNew(key, id, same) {
      var old = readList(window.hyOldGet(key));
      if (!old.length) return;
      var mine = readList(localStorage.getItem(key)), n = 0;
      old.forEach(function (v) {
        if (!v || !fresh(key, id, v)) return;
        if (mine.some(function (m) { return same ? same(m, v) : String(id(m)) === String(id(v)); })) return;
        mine.push(v); n++;
      });
      if (n) localStorage.setItem(key, JSON.stringify(mine));
    }
    var byId = function (v) { return v.id || v.timestamp || v.savedAt || v.date || JSON.stringify(v); };
    addNew('nickeyInspectionHistory', byId);
    addNew('nickeyIntermodalHistory', byId);
    addNew('nickeyCustomSDS', byId);
    addNew('nickeySiteObservationHistory', byId);
    addNew('nickeyContacts', JSON.stringify, function (m, v) {
      return m.purpose === v.purpose && (!v.email || String(m.email).toLowerCase() === String(v.email).toLowerCase());
    });

    ['fuelStations', 'weeklyDeductions'].forEach(function (key) {
      var old = window.hyOldGet(key);
      if (!old || old === seen['was-' + key]) return;
      var m = P.mergeSyncKey(key, localStorage.getItem(key), '', old, '', {});
      if (m.changed) localStorage.setItem(key, m.value);
      seen['was-' + key] = old;
    });

    /* Customers carry tank limits and pay rates: a newer edit in the older app wins. */
    var name = function (c) { return String(c.name).trim().toLowerCase(); };
    var oc = readList(window.hyOldGet('nickeyCustomers'));
    if (oc.length) {
      var mc = window.ndLoadCustomers(), at = {}, changed = false;
      mc.forEach(function (c, i) { at[name(c)] = i; });
      oc.forEach(function (c) {
        if (!c || !c.name) return;
        var i = at[name(c)];
        if (i === undefined) {
          if (fresh('customers', name, c)) { mc.push(c); changed = true; }
          return;
        }
        fresh('customers', name, c);
        if (String(c.updatedAt || '') > String(mc[i].updatedAt || '')) { mc[i] = Object.assign({}, mc[i], c); changed = true; }
      });
      if (changed) window.ndSaveCustomers(mc);
    }
    var ot = readList(window.hyOldGet('nickeyTrailers'));
    if (ot.length) {
      var mt = window.ndLoadTrailers(), n2 = 0;
      ot.forEach(function (t) {
        if (fresh('trailers', String, t) && !window.ndMatchTrailer(t, mt)) { mt.push(window.ndTrailerName(t)); n2++; }
      });
      if (n2) window.ndSaveTrailers(mt);
    }
    localStorage.setItem('hySeen', JSON.stringify(seen));
  }

  /* Photos waiting on a site checklist in the older app, copied once. */
  function bringPhotos() {
    if (localStorage.getItem('hyOldPhotos') || !window.indexedDB) return;
    if (!window.hyOldGet('currentDriver') && !window.hyOldGet('nickeySiteObservationDraft')) return;
    function open(n) {
      return new Promise(function (ok, no) {
        var r = indexedDB.open(n, 1);
        r.onupgradeneeded = function () {
          if (!r.result.objectStoreNames.contains('photos')) r.result.createObjectStore('photos', { keyPath: 'id' });
        };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { no(r.error); };
      });
    }
    function get(db) {
      return new Promise(function (ok, no) {
        var r = db.transaction('photos', 'readonly').objectStore('photos').get('draft');
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { no(r.error); };
      });
    }
    Promise.all([open('nickey-site-photos'), open('haulyeah-site-photos')]).then(function (d) {
      return Promise.all([get(d[0]), get(d[1])]).then(function (r) {
        if (!r[0] || (r[1] && r[1].photos && r[1].photos.length)) return;
        return new Promise(function (ok, no) {
          var tx = d[1].transaction('photos', 'readwrite');
          tx.objectStore('photos').put(r[0]);
          tx.oncomplete = ok; tx.onerror = function () { no(tx.error); };
        });
      });
    }).then(function () { localStorage.setItem('hyOldPhotos', '1'); }).catch(function (e) { console.error('Photo copy failed', e); });
  }

  window.hyBringOver = function (say) {
    if (say) window.hyCloseMenu();
    var P = window.NickeyPersist;
    if (!P || !window.hyOldGet) return;
    var added = 0;
    try {
      var oldTombs = P.parseTombstones(window.hyOldGet('nickeyDeletedRecordIds'));
      var ctx = { localTombs: P.loadTombstones(), remoteTombs: oldTombs };
      var oldRecs = window.hyOldGet('nickeySavedRecords');
      if (oldRecs) {
        var mine = P.loadRecords().records || [];
        var m = P.mergeSyncKey('nickeySavedRecords', JSON.stringify(mine), '', oldRecs, '', ctx);
        if (m.changed && !m.skippedCorrupt) {
          var merged = JSON.parse(m.value);
          if (JSON.stringify(merged) !== JSON.stringify(mine)) {
            added = Math.max(0, merged.length - mine.length);
            P.writeRecords(merged);
          }
        }
      }
      var oldBuys = window.hyOldGet('nickeyBuys');
      if (oldBuys) {
        var b = P.mergeSyncKey('nickeyBuys', localStorage.getItem('nickeyBuys'), '', oldBuys, '', {});
        if (b.changed) localStorage.setItem('nickeyBuys', b.value);
      }
      bringLists(P);
      if (window.loadSavedRecords) window.loadSavedRecords();
      if (window.reloadHamburgerLists) window.reloadHamburgerLists();
    } catch (e) {
      console.error('Bring over failed', e);
      if (say) toast('Could not read the old app\'s trips.');
      return;
    }
    if (say) toast(added ? added + ' trips brought over.' : 'Nothing new in the old app on this phone.');
    else if (added) toast(added + ' trips brought over from the old app.');
    refresh();
  };

  /* On a phone that used the older app, take the private details it already shows
     (truck numbers and report addresses) so they need not be typed again. They are
     saved on the phone only. */
  function privateFromOld() {
    if (localStorage.getItem('hyOldPrivate')) return;
    if (!window.hyOldGet('currentDriver') && !window.hyOldGet('nickeySavedRecords')) return;
    var get = function (f) { return fetch(new URL('/nickey-pro-dispatch/' + f, location.origin)).then(function (r) { return r.ok ? r.text() : ''; }); };
    Promise.all([get('index.html'), get('site-observation.html')]).then(function (pages) {
      var app = pages[0];
      if (!app) return;
      var p = window.hyPrivate(), v = { units: {} }, m;
      var re = /\{name:"(Unit #[^"]+)",vin:"([^"]+)",plate:"([^"]+)"\}/g;
      while ((m = re.exec(app))) if (!(p.units || {})[m[1]]) v.units[m[1]] = { vin: m[2], plate: m[3] };
      m = /Cab Card \/ Account Number<\/div><div[^>]*>([^<]+)</.exec(app);
      if (m && !p.account) v.account = m[1];
      var c = /\{label:'[^']*', email:'([^']+)', purpose:'(dispatch|intermodal|bookkeeper)'\}/g;
      while ((m = c.exec(app))) {
        var key = m[2] === 'dispatch' ? 'cDispatch' : m[2] === 'intermodal' ? 'cIntermodal' : 'cBookkeeper';
        if (!window.ndGetContactEmail(m[2], '')) v[key] = m[1];
      }
      var obs = /class="nonconf">([\s\S]*?)<\/p>/.exec(pages[1] || '');
      if (obs && !p.obsEmails) v.obsEmails = (obs[1].match(/mailto:[^"]+/g) || []).map(function (x) { return x.slice(7); }).join(', ');
      applySettings(v);
      localStorage.setItem('hyOldPrivate', '1');
      refresh();
    }).catch(function () {});
  }

  /* ── Wiring ──────────────────────────────────────────────────────────── */
  function start() {
    var splash = $('splashOverlay');
    setTimeout(function () { if (splash) splash.remove(); }, 900);
    /* A phone part way through an update can hold an older page with newer code. Nothing
       below may depend on every button being there; one reload brings them level. */
    function on(id, ev, fn) { var e = $(id); if (e) e.addEventListener(ev, fn); }
    if (!$('hySheetCam') && !sessionStorage.getItem('hyHealed')) {
      sessionStorage.setItem('hyHealed', '1');
      setTimeout(function () { location.reload(); }, 2500);
    }
    var ua = navigator.userAgent;
    installOs = /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows' : 'Android';
    paintInstall();
    if ($('hyVer')) $('hyVer').textContent = window.ND_APP_VERSION || '';
    paintWhat();
    window.hyTab('arrive');
    preview();
    on('hyCheck', 'click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var to = b.dataset.goto;
      if (to === 'site') location.href = 'site-observation.html';
      else if (to.indexOf('inspection:') === 0) location.href = 'inspection.html?type=' + to.split(':')[1] + '&back=send';
      else if (to === 'fuel') { window.hyGo('pocket'); var d = document.querySelector('.screen[data-s="pocket"] details'); if (d) d.open = true; }
      else window.hyGo(to);
    });
    /* A different number typed over a trip that was run: ask if it is a new trip. */
    var before = '';
    on('pki', 'focus', function () { before = this.value; });
    on('pki', 'change', function () {
      var next = this.value, was = before;
      before = next;
      if (!was || !next || next === was || window.hyEditing()) return;
      this.value = was;
      var run = tripRun();
      if (run && confirm('New trip? OK keeps trip ' + was + ' in Saved trips and starts fresh. Cancel just fixes the number.')) {
        closeTrip();
        window.hyStartFresh();
      }
      this.value = next;
      window.upPk(); window.saveFormState(); refresh();
    });
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') flush(); });
    setInterval(flush, 60000);
    setTimeout(flush, 3000);
    on('hyPaid', 'click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      localStorage.setItem('hyPaidWith', b.dataset.card);
      $('hyPaid').innerHTML = cardButtons(b.dataset.card);
    });
    ['hySheetCam', 'hySheetPick'].forEach(function (id) {
      on(id, 'change', function () { addSheetFiles(this.files); });
    });
    on('hySheetOk', 'click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      localStorage.setItem('hyPayOk', b.dataset.ok);
      if (b.dataset.ok === 'yes') queueSheets();
      else saveQueue(queue().filter(function (x) { return x.kind !== 'paysheet'; }));
      paintSheets();
    });
    setTimeout(queueSheets, 4000);
    on('hyWhat', 'click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      what = b.dataset.what; paintWhat();
    });
    on('hyRcptInput', 'change', function () {
      var f = this.files && this.files[0]; if (!f) return;
      shrink(f, 2400, 0.9).then(function (d) { return window.hyCrop(d, 'Receipt', { receipt: true }); })
        .then(function (d) { if (d) { pending = d; preview(); } }, function () { toast('That picture would not open. Try again.'); });
    });
    var pi = document.createElement('input');
    pi.type = 'file'; pi.accept = 'image/*'; pi.id = 'hyPaperInput'; pi.hidden = true;
    pi.addEventListener('change', function () {
      var f = this.files && this.files[0]; if (!f || !paperFor) return;
      var id = paperFor;
      shrink(f).then(function (d) { return rcptPut('PAPER-' + id, d); }).then(function () {
        setPaper(id, { photo: true }); paintPapers(); toast('Picture saved on this phone.');
      }).catch(function () { toast('Could not save that picture.'); });
    });
    document.body.appendChild(pi);
    ['hyBillCam', 'hyBillPick'].forEach(function (id) {
      on(id, 'change', function () { addBillFiles(this.files); });
    });
    on('hyPasteHere', 'paste', function () { setTimeout(function () { if (/#setup=/.test(val('hyPasteHere'))) window.hyPasteHere(); }, 50); });
    on('hyDmgCam', 'change', function () { if (this.files && this.files[0]) addDamage([this.files[0]]); });
    on('hyDmgPick', 'change', function () { if (this.files && this.files.length) addDamage(this.files, true); });
    on('hyLbs', 'input', function () {
      var w = $('tw'); w.value = this.value;
      w.dispatchEvent(new Event('input', { bubbles: true }));
      paintLoad();
    });
    paintBills();
    document.addEventListener('input', later);
    document.addEventListener('change', later);
    document.addEventListener('click', later);
    new MutationObserver(later).observe($('reimbContainer'), { childList: true });
    window.addEventListener('hashchange', function () {
      if (location.hash.indexOf('#setup=') === 0) { takeHash(); return; }
      show();
    });
    function takeHash() {
      var link = location.hash;
      history.replaceState(null, '', location.pathname + location.search);
      openLink(link);
      show();
    }
    document.addEventListener('ndsync:pulled', later);
    window.addEventListener('pageshow', function () { window.hyBringOver(false); later(); });
    if (location.hash.indexOf('#setup=') === 0) takeHash(); else { show(); window.hyResumeInvite(); }
    window.hyBringOver(false);
    bringPhotos();
    privateFromOld();
  }
  window.hyStart = start;
}());
