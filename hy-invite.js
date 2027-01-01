/* hy-invite.js — get another driver signed in without hunting through menus.
   The owner of the drop box sends an invite by text, email or QR code. It never holds a code.
   The driver opens it and is asked for their code, and nothing else. */
(function () {
  'use strict';
  var KEY = 'hyInvite';
  var APP_URL = location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '');
  var $ = function (id) { return document.getElementById(id); };
  function get(k) { return localStorage.getItem(k) || ''; }
  function say(m) { if (window.hyToast) window.hyToast(m); }
  function same(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  function pack(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj)), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unpack(s) {
    var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(a));
  }
  function waiting() { try { return JSON.parse(get(KEY) || 'null'); } catch (e) { return null; } }

  /* A new phone that was opened from an invite already knows who it belongs to. */
  window.hyInviteName = function () {
    var m = /#setup=([A-Za-z0-9_-]+)/.exec(location.hash);
    try {
      var v = m ? unpack(m[1]) : waiting();
      return v && v.invite && v.driver ? String(v.driver) : '';
    } catch (e) { return ''; }
  };

  /* ── Sending an invite (the owner) ───────────────────────────────────── */
  function inviteFor(name) {
    var p = window.hyPrivate(), d = p.daniel || {};
    var mail = function (k) { return window.ndGetContactEmail(k, ''); };
    /* the owner's own bookkeeper, copy address, codes and keys stay behind */
    var v = {
      invite: 1, driver: name, dropUrl: get('nickeyDropBoxUrl'), dropOwner: p.dropOwner || get('currentDriver'),
      dName: d.name, dTitle: d.title, dPhone: d.phone, cDispatch: mail('dispatch'), cIntermodal: mail('intermodal'),
      obsEmails: p.obsEmails, account: p.account, units: p.units
    };
    Object.keys(v).forEach(function (k) {
      if (!v[k] || (k === 'units' && !Object.keys(v[k]).length)) delete v[k];
    });
    return v;
  }
  function message(name, link) {
    return 'Haul Yeah invite for ' + name + '. Tap the link, then type your code.\n\n' + link +
      '\n\nAlready have Haul Yeah on your Home Screen? Copy this whole message, open Haul Yeah, tap Menu, then Paste setup here.';
  }
  function copy(text, done) {
    var fail = function () {
      var screen = document.querySelector('.screen.on'), t = $('hyCopyBox') || el('textarea');
      t.id = 'hyCopyBox'; t.rows = 5; t.readOnly = true; t.value = text; screen.appendChild(t); t.select();
      say('Press and hold the box to copy.');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { say(done); }, fail); else fail();
  }
  function showQr(name, link) {
    var qr, level = link.length > 850 ? 'L' : 'M';
    try { qr = window.qrcode(0, level); qr.addData(link, 'Byte'); qr.make(); }
    catch (e) { say('Too long for a QR code. Text or email it.'); return; }
    var n = qr.getModuleCount(), quiet = 4, room = Math.min(window.innerWidth - 24, window.innerHeight - 200, 640);
    var dots = Math.max(2, Math.floor(room * (window.devicePixelRatio || 1) / (n + quiet * 2))), side = (n + quiet * 2) * dots;
    var c = document.createElement('canvas'); c.width = c.height = side; c.id = 'hyQr';
    c.style.cssText = 'width:' + Math.max(280, room) + 'px;max-width:100%;height:auto;image-rendering:pixelated;background:#fff';
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, side, side); g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var x = 0; x < n; x++) if (qr.isDark(r, x)) g.fillRect((x + quiet) * dots, (r + quiet) * dots, dots, dots);
    var o = el('div', 'hy-viewer'), b = el('button', 'hy-big', 'Close');
    o.id = 'hyQrView'; b.type = 'button'; b.onclick = function () { o.remove(); };
    o.append(el('p', 'hy-qr-note', name + ': point your camera at this.'), c, b);
    document.body.appendChild(o);
  }
  window.hyInvite = function (how) {
    var name = ($('hyInvName').value || '').replace(/\s+/g, ' ').trim();
    if (!get('nickeyDropBoxUrl')) { say('Connect your drop box on this phone first.'); return; }
    if (!name) { say('Type the driver\'s full name first.'); $('hyInvName').focus(); return; }
    if (same(name, get('currentDriver'))) { say('That is your own name. Type the other driver\'s.'); return; }
    var link = APP_URL + '#setup=' + pack(inviteFor(name)), text = message(name, link);
    if (how === 'qr') showQr(name, link);
    else if (how === 'text') location.href = 'sms:?&body=' + encodeURIComponent(text);
    else if (how === 'email') location.href = 'mailto:' + encodeURIComponent(($('hyInvMail').value || '').trim()).replace(/%40/g, '@') +
      '?subject=' + encodeURIComponent('Haul Yeah invite for ' + name) + '&body=' + encodeURIComponent(text);
    else copy(text, 'Invite copied. Paste it anywhere.');
    window.hyInviteLink = link;
  };

  /* ── Taking an invite (the new driver) ───────────────────────────────── */
  function paint() {
    var v = waiting();
    if (!v || !$('hyJoinWho')) return;
    $('hyJoinWho').textContent = 'You\'ll be signed in as ' + v.driver + '.';
    $('hyJoinWhere').textContent = 'Your trips, bills, inspections, receipts and pictures are saved on the Google Drive of ' +
      (v.dropOwner || 'the person who invited you') + ', in a folder of your own. Only go on if you know who sent this.';
    var installed = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    $('hyJoinElsewhere').hidden = !!installed;
  }
  window.hyTakeInvite = function (v) {
    var url = String(v.dropUrl || ''), name = String(v.driver || '').trim();
    if (!name || !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
      alert('That invite is damaged. Ask for it again.');
      return true;
    }
    localStorage.setItem(KEY, JSON.stringify(v));
    if ($('hyJoinState')) { $('hyJoinState').textContent = ''; $('hyJoinCode').value = ''; }
    window.hyGo('join');
    paint();
    return 'invite';
  };
  window.hyResumeInvite = function () {
    if (waiting() && (!location.hash || location.hash === '#home' || location.hash === '#join')) { window.hyGo('join'); paint(); }
  };
  window.hyCopyInvite = function () {
    var v = waiting();
    if (v) copy(message(v.driver, APP_URL + '#setup=' + pack(v)), 'Copied. Open Haul Yeah, tap Menu, Paste setup here.');
  };
  window.hyJoinCancel = function () { localStorage.removeItem(KEY); window.hyGo('home'); };

  /* One driver's saved trips must never go up under another driver's code. */
  function otherDriver(name) {
    var mine = get('currentDriver');
    if (get('nickeyDropBoxCode') && mine && mine !== 'Unknown Driver' && !same(mine, name)) return { block: mine };
    if (get('hyDropIsOwner') === 'yes' && !same(mine, name)) return { block: mine };
    var recs = window.NickeyPersist ? window.NickeyPersist.loadRecords().records : [];
    var theirs = recs.filter(function (r) { return r.driverName && r.driverName !== 'Unknown Driver' && !same(r.driverName, name); });
    return theirs.length ? { ask: theirs.length + ' saved trips on this phone under ' + theirs[0].driverName } : null;
  }
  var busy = false;
  window.hyJoin = function () {
    var v = waiting(), state = $('hyJoinState');
    if (!v || busy) return;
    var code = ($('hyJoinCode').value || '').trim();
    var other = otherDriver(v.driver);
    if (other && other.block) {
      state.textContent = 'This phone is already signed in as ' + other.block + '. Open the invite on the phone or tablet of ' + v.driver + '.';
      return;
    }
    if (!code) { state.textContent = 'Type your code first.'; return; }
    if (other && !confirm('There are ' + other.ask + '. They would go into the folder of ' + v.driver + '. Go on?')) return;
    busy = true; state.textContent = 'Checking your code…';
    fetch(v.dropUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code: code, driver: v.driver, action: 'ping' }) })
      .then(function (r) { if (!r.ok) throw new Error('offline'); return r.json(); })
      .then(function (r) {
        busy = false;
        if (!r || !r.ok) {
          state.textContent = /Wrong secret code/.test(r && r.error) ? 'That code didn\'t work. Check it and try again.' : (r && r.error) || 'That didn\'t work. Try again.';
          return;
        }
        localStorage.setItem('currentDriver', v.driver);
        if (window.setupDriverName) window.setupDriverName();
        window.hyApplySettings(v);
        localStorage.setItem('nickeyDropBoxCode', code);
        localStorage.setItem('hyAuthorized', new Date().toISOString());
        localStorage.removeItem(KEY);
        $('hyJoinCode').value = ''; state.textContent = '';
        if (window.NickeyDropBox) { window.NickeyDropBox.paintItem(); window.NickeyDropBox.send(); }
        if (window.hyDropSyncNow) window.hyDropSyncNow();
        window.hyGo('home');
        say('You\'re signed in.');
      }, function () {
        busy = false;
        state.textContent = 'Couldn\'t reach the drop box. Check the internet and try again.';
      });
  };
}());
