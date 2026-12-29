/* Confidence Boost: Magic Man, the make-believe safety man, runs out onto whatever
   page is showing, says his bit, shows off his shirt and blows up. Then a hand catches
   his hard hat, wipes it clean and pulls it away sparkling. */
(function () {
  /* To add one of his lines, add it here. */
  var LINES = [
    "Don't make me buff you up!",
    "I saw that. I saw you climb that ladder.",
    "Forgot to open that valve, didn't you? Back up the ladder you go.",
    "Sounds like somebody needs retraining.",
    "You better have on your PPE.",
    "I smell a violation...",
    "Great job today. I only wrote down four things.",
    "You're doing fine. I'm still gonna watch you.",
    "Three points of contact. I counted two and a half.",
    "Is that a smudge on your hard hat? Shine it."
  ];
  /* Cartoon scenes are filled in when the app is built, from acts.txt beside the .webp files. */
  var SCENES = [{ src: 'mm-scene-1.webp?v=7b17f41b', secs: 17.33 }, { src: 'mm-scene-2.webp?v=63622ea1', secs: 21.25 }, { src: 'mm-scene-3.webp?v=82642086', secs: 18.17 }, { src: 'mm-scene-4.webp?v=0f61f347', secs: 20.58 }, { src: 'mm-scene-5.webp?v=5591969d', secs: 20.58 }];

  var FRAMES = ['run1', 'run2', 'stand', 'talk', 'done'];
  FRAMES.forEach(function (f) { new Image().src = 'mm-' + f + '.svg'; });

  var box = null, timers = [], url = '';
  var ENDING = { src: 'mm-ending.webp', secs: 3.9 };       /* the KA-BOOM and hard hat clean-up */
  function stop() {
    timers.forEach(clearTimeout); timers = [];
    if (box) { box.remove(); box = null; }
    if (url) { URL.revokeObjectURL(url); url = ''; }
  }
  window.addEventListener('hashchange', stop);
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function el(tag, cls) { var e = document.createElement(tag); e.className = cls; if (box) box.appendChild(e); return e; }
  function open() { stop(); box = document.createElement('div'); box.className = 'mm-stage'; document.body.appendChild(box); return box; }

  /* Every other tap is one of the cartoons, and every cartoon is seen before any comes round
     again. The taps in between are one of his lines, at random. */
  function unseen() { /* cartoons still to be seen this round, next one first */
    var l = [];
    try { l = JSON.parse(localStorage.getItem('hyBoostScenes') || '[]') || []; } catch (e) {}
    return l.filter(function (n) { return n >= 0 && n < SCENES.length; });
  }
  function keep(l) { localStorage.setItem('hyBoostScenes', JSON.stringify(l)); }
  function newRound() {
    var l = SCENES.map(function (_, n) { return n; });
    for (var k = l.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)), t = l[k]; l[k] = l[j]; l[j] = t; }
    if (l.length > 1 && String(l[0]) === localStorage.getItem('hyBoostSeen')) l.push(l.shift());
    return l;
  }
  /* A cartoon counts as seen once it is on the screen. One that will not load goes to the back. */
  function seen(n) { keep(unseen().filter(function (x) { return x !== n; })); localStorage.setItem('hyBoostSeen', n); }
  function putOff(n) { keep(unseen().filter(function (x) { return x !== n; }).concat(n)); }
  /* Numbers below LINES.length are his lines; the ones after are the cartoons. */
  function pick() {
    var cartoon = SCENES.length > 0 && localStorage.getItem('hyBoostNext') !== 'line', i;
    localStorage.setItem('hyBoostNext', cartoon ? 'line' : 'cartoon');
    if (cartoon) {
      var l = unseen(); if (!l.length) l = newRound();
      keep(l); i = LINES.length + l[0];
    } else {
      var last = +(localStorage.getItem('hyBoostLine') || -1);
      do { i = Math.floor(Math.random() * LINES.length); } while (LINES.length > 1 && i === last);
      localStorage.setItem('hyBoostLine', i);
    }
    localStorage.setItem('hyBoostLast', i);
    return i;
  }

  /* One little act: run on, speak, zoom to the shirt, bounce, explode. */
  function act(line) {
    open();
    var vw = window.innerWidth, vh = window.innerHeight;
    var unit = 0.9 * vw / 210;                              /* screen pixels per drawing unit, fully zoomed */
    var floor = vh - 24;
    var small = Math.min(vh * 0.44, vw * 1.0) / (970 * unit);  /* how small he stands before the zoom */
    var man = el('img', 'mm-guy');
    man.alt = 'Magic Man';
    man.style.width = 660 * unit + 'px';
    man.style.height = 970 * unit + 'px';
    man.style.left = (vw - 660 * unit) / 2 + 'px';
    man.style.top = floor - 930 * unit + 'px';
    man.onclick = stop;
    function frame(f) { man.src = 'mm-' + f + '.svg'; }
    function at(x, y, s) { return 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')'; }
    function say() {
      var b = el('p', 'mm-say');
      b.setAttribute('role', 'status');
      b.textContent = line;
      b.style.bottom = vh - floor + 890 * unit * small + 14 + 'px';
      return b;
    }
    var hold = 1900 + line.length * 45;

    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame('stand'); man.style.transform = at(0, 0, small); say(); later(hold + 1000, stop); return;
    }

    var off = -(vw / 2 + 330 * unit * small);
    frame('run1');
    man.style.transform = at(0, 0, small);
    man.animate([{ transform: at(off, 0, small) }, { transform: at(off * 0.66, -26, small) }, { transform: at(off * 0.33, 0, small) },
      { transform: at(off * 0.12, -20, small) }, { transform: at(0, 0, small) }], { duration: 1300, easing: 'linear' });
    for (var t = 140, k = 1; t < 1300; t += 140, k++) later(t, frame.bind(null, k % 2 ? 'run2' : 'run1'));

    var bubble;
    later(1300, function () {
      frame('stand');
      man.animate([{ transform: at(0, 0, small) }, { transform: at(0, -40, small) }, { transform: at(0, 0, small) }], { duration: 260 });
    });
    later(1600, function () { bubble = say(); });
    for (var u = 1600, m = 0; u < 2900; u += 170, m++) later(u, frame.bind(null, m % 2 ? 'stand' : 'talk'));
    later(2900, frame.bind(null, 'stand'));

    var zoomAt = 1600 + hold;
    var up = vh / 2 - (floor - 388 * unit);                  /* brings the shirt to the middle */
    later(zoomAt, function () {
      if (bubble) bubble.remove();
      frame('done');
      man.style.transform = at(0, up, 1);
      man.animate([{ transform: at(0, 0, small) }, { transform: at(0, up, 1) }], { duration: 600, easing: 'ease-in' });
    });
    later(zoomAt + 700, function () {                        /* bounce in and out */
      man.animate([1, 0.72, 1.14, 0.8, 1.08, 1].map(function (s) { return { transform: at(0, up, s) }; }), { duration: 1300, easing: 'ease-in-out' });
    });
    later(zoomAt + 2100, function () {
      man.remove();
      show(ENDING, 'mm-end', stop);
    });
  }

  /* A see-through animation over the page. A new address each time plays it from the start. */
  function show(s, cls, missing, shown) {
    var mine = box, wait = null;
    /* a cartoon that is not on the phone yet takes a moment to come down */
    if (cls === 'mm-scene') later(500, function () { wait = el('p', 'mm-wait'); wait.textContent = 'Magic Man is on his way...'; });
    fetch(s.src).then(function (r) { if (!r.ok) throw new Error('missing'); return r.blob(); }).then(function (b) {
      if (box !== mine) return;
      url = URL.createObjectURL(b);
      var img = el('img', cls); img.alt = 'Magic Man cartoon'; img.onclick = stop;
      /* the clock starts once the picture is really on the screen */
      img.onload = function () { if (box !== mine) return; timers.forEach(clearTimeout); timers = []; if (wait) wait.remove(); later(s.secs * 1000 + 300, stop); if (shown) shown(); };
      img.onerror = function () { if (box === mine) missing(); };
      img.src = url;
    }).catch(function () { if (box === mine) missing(); });
  }

  /* A finished cartoon scene; if its file is not there, one of his lines instead. */
  function scene(n) {
    open();
    show(SCENES[n], 'mm-scene', function () { putOff(n); act(LINES[Math.floor(Math.random() * LINES.length)]); }, function () { seen(n); });
  }

  window.hyBoost = function () {
    var i = pick();
    if (i < LINES.length) act(LINES[i]); else scene(i - LINES.length);
  };
})();
