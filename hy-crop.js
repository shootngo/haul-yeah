
/* ── Clean bill pictures ───────────────────────────────────────────────────
   Finds the paper in a photo, cuts away what is around it and squares it up.
   The driver always sees the outline first and can drag the corners, so no part
   of a bill is cut off unseen. Everything happens on the phone. */
(function () {
  'use strict';
  var WORK = 480;

  /* 1 where the picture looks like paper: bright and not strongly colored. */
  function paperMask(data, w, h) {
    var n = w * h, v = new Uint8Array(n), tmp = new Uint8Array(n), i, x, y;
    for (i = 0; i < n; i++) v[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = y * w + x;
      tmp[i] = (v[i] * 4 + (v[i - 1] + v[i + 1] + v[i - w] + v[i + w]) * 2 + v[i - w - 1] + v[i - w + 1] + v[i + w - 1] + v[i + w + 1]) >> 4;
    }
    var hist = new Array(256).fill(0), total = 0, sum = 0;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { hist[tmp[y * w + x]]++; total++; sum += tmp[y * w + x]; }
    var wb = 0, sb = 0, best = -1, cut = 128;
    for (i = 0; i < 256; i++) {
      wb += hist[i]; if (!wb || wb === total) continue;
      sb += i * hist[i];
      var mb = sb / wb, mf = (sum - sb) / (total - wb), between = wb * (total - wb) * (mb - mf) * (mb - mf);
      if (between > best) { best = between; cut = i; }
    }
    var m = new Uint8Array(n);
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x; m[i] = tmp[i] > cut ? 1 : 0; }
    return { mask: m, gray: tmp };
  }

  /* grow (want = 1) or shrink (want = 0) the paper by r pixels */
  function spread(m, w, h, r, want) {
    for (var k = 0; k < r; k++) {
      var out = m.slice();
      for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
        var i = y * w + x;
        if (m[i] !== want && (m[i - 1] === want || m[i + 1] === want || m[i - w] === want || m[i + w] === want)) out[i] = want;
      }
      m = out;
    }
    return m;
  }

  /* print and writing inside the paper count as paper */
  function fillHoles(m, w, h) {
    var seen = new Uint8Array(w * h), stack = [], x, y;
    function push(i) { if (!m[i] && !seen[i]) { seen[i] = 1; stack.push(i); } }
    for (x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      var i = stack.pop(); x = i % w; y = (i / w) | 0;
      if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
    }
    for (var j = 0; j < w * h; j++) m[j] = seen[j] ? 0 : 1;
    return m;
  }

  function largest(m, w, h) {
    var label = new Int32Array(w * h), id = 0, bestId = 0, bestSize = 0;
    for (var s = 0; s < w * h; s++) {
      if (!m[s] || label[s]) continue;
      id++; var size = 0, stack = [s]; label[s] = id;
      while (stack.length) {
        var i = stack.pop(), x = i % w, y = (i / w) | 0; size++;
        var near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        for (var k = 0; k < 4; k++) { var j = near[k]; if (j >= 0 && m[j] && !label[j]) { label[j] = id; stack.push(j); } }
      }
      if (size > bestSize) { bestSize = size; bestId = id; }
    }
    var out = new Uint8Array(w * h);
    for (var p = 0; p < w * h; p++) out[p] = bestId && label[p] === bestId ? 1 : 0;
    return { mask: out, size: bestSize };
  }

  function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
  function hull(pts) {
    pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
    for (i = pts.length - 1; i >= 0; i--) { while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }
  function area(p) {
    var a = 0;
    for (var i = 0; i < p.length; i++) { var q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return Math.abs(a) / 2;
  }
  /* drop the hull points that matter least until few enough remain */
  function thin(p, max) {
    p = p.slice();
    while (p.length > max) {
      var drop = 0, low = Infinity;
      for (var i = 0; i < p.length; i++) {
        var t = Math.abs(cross(p[(i + p.length - 1) % p.length], p[i], p[(i + 1) % p.length]));
        if (t < low) { low = t; drop = i; }
      }
      p.splice(drop, 1);
    }
    return p;
  }
  function biggestFour(p) {
    var n = p.length, best = 0, out = null, i, j, k;
    if (n < 4) return null;
    for (i = 0; i < n; i++) for (k = i + 2; k < n; k++) {
      var b = -1, bv = 0, d = -1, dv = 0;
      for (j = i + 1; j < k; j++) { var t = Math.abs(cross(p[i], p[j], p[k])); if (t > bv) { bv = t; b = j; } }
      for (j = (k + 1) % n; j !== i; j = (j + 1) % n) { var u = Math.abs(cross(p[i], p[j], p[k])); if (u > dv) { dv = u; d = j; } }
      if (b >= 0 && d >= 0 && bv + dv > best) { best = bv + dv; out = [p[i], p[b], p[k], p[d]]; }
    }
    return out;
  }
  /* top left, top right, bottom right, bottom left */
  function order(q) {
    var cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    var s = q.slice().sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); });
    var first = 0;
    for (var i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[first][0] + s[first][1]) first = i;
    return s.slice(first).concat(s.slice(0, first));
  }
  function angles(q) {
    return q.map(function (p, i) {
      var a = q[(i + 3) % 4], b = q[(i + 1) % 4];
      var x1 = a[0] - p[0], y1 = a[1] - p[1], x2 = b[0] - p[0], y2 = b[1] - p[1];
      return Math.acos((x1 * x2 + y1 * y2) / (Math.hypot(x1, y1) * Math.hypot(x2, y2) || 1)) * 180 / Math.PI;
    });
  }

  var WHOLE = [[0, 0], [1, 0], [1, 1], [0, 1]];

  /* Corners as fractions of the picture. sure = the outline is worth trusting.
     full = the paper already fills the picture. */
  /* opts.receipt: a narrow slip can be a small part of the picture. */
  function findPaper(img, opts) {
    var receipt = !!(opts && opts.receipt), least = receipt ? 0.05 : 0.1, smallest = receipt ? 0.08 : 0.2;
    var k = Math.min(1, WORK / Math.max(img.width, img.height));
    var w = Math.max(8, Math.round(img.width * k)), h = Math.max(8, Math.round(img.height * k));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    var pm = paperMask(g.getImageData(0, 0, w, h).data, w, h);
    var tries = [2, 5], best = null;
    for (var t = 0; t < tries.length; t++) {
      /* cut thin bridges to other bright things, then close gaps left by print */
      var m = fillHoles(spread(spread(pm.mask, w, h, 4, 1), w, h, 4, 0), w, h);
      m = spread(spread(m, w, h, tries[t], 0), w, h, tries[t], 1);
      var big = largest(m, w, h);
      if (big.size < w * h * least) continue;
      /* another sizable light patch may be the rest of a creased or shaded sheet */
      var lit = 0; for (var z = 0; z < w * h; z++) lit += m[z];
      var rest = (lit - big.size) / big.size;
      var edge = [];
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var i = y * w + x;
        if (big.mask[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !big.mask[i - 1] || !big.mask[i + 1] || !big.mask[i - w] || !big.mask[i + w])) edge.push([x, y]);
      }
      var hl = hull(edge), q = biggestFour(thin(hl, 60));
      if (!q) continue;
      q = order(q);
      var qa = area(q), share = qa / (w * h), solid = Math.min(1, big.size / qa), bulge = area(hl) / qa;
      var inside = 0, ni = 0, outside = 0, no = 0;
      for (var p = 0; p < w * h; p += 3) { if (big.mask[p]) { inside += pm.gray[p]; ni++; } else { outside += pm.gray[p]; no++; } }
      var contrast = ni && no ? inside / ni - outside / no : 0;
      var square = angles(q).every(function (a) { return a > 60 && a < 120; });
      var score = solid - Math.max(0, bulge - 1);
      if (!best || score > best.score) best = { q: q, share: share, solid: solid, bulge: bulge, contrast: contrast, square: square, score: score, rest: rest };
    }
    if (!best) return { quad: WHOLE, sure: false, full: false };
    if (best.share > 0.93) return { quad: WHOLE, sure: true, full: true };
    var cx = 0, cy = 0;
    best.q.forEach(function (p) { cx += p[0] / 4; cy += p[1] / 4; });
    /* a little past the edge, so the outside of the paper is never shaved */
    var quad = best.q.map(function (p) {
      return [Math.max(0, Math.min(1, (p[0] + (p[0] - cx) * 0.012) / (w - 1))), Math.max(0, Math.min(1, (p[1] + (p[1] - cy) * 0.012) / (h - 1)))];
    });
    var sure = best.share > smallest && best.solid > 0.9 && best.bulge < 1.08 && best.contrast > 40 && best.square && best.rest < 0.12;
    /* not sure: start with the whole picture, so nothing is lost by tapping Use this */
    return { quad: sure ? quad : WHOLE, sure: sure, full: false };
  }

  /* Pull the four-cornered area out of the picture as a straight rectangle. */
  function flatten(img, quad, maxEdge) {
    var W = img.width, H = img.height, q = quad.map(function (p) { return [p[0] * (W - 1), p[1] * (H - 1)]; });
    var len = function (a, b) { return Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]); };
    var ow = Math.max(len(0, 1), len(3, 2)), oh = Math.max(len(0, 3), len(1, 2));
    var k = Math.min(1, maxEdge / Math.max(ow, oh));
    ow = Math.max(2, Math.round(ow * k)); oh = Math.max(2, Math.round(oh * k));
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var den = dx1 * dy2 - dx2 * dy1 || 1;
    var g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
    var a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
    var sc = document.createElement('canvas'); sc.width = W; sc.height = H;
    var sg = sc.getContext('2d', { willReadFrequently: true }); sg.drawImage(img, 0, 0);
    var src = sg.getImageData(0, 0, W, H).data;
    var oc = document.createElement('canvas'); oc.width = ow; oc.height = oh;
    var og = oc.getContext('2d'), out = og.createImageData(ow, oh), o = out.data;
    for (var y = 0; y < oh; y++) {
      var v = y / (oh - 1);
      for (var x = 0; x < ow; x++) {
        var u = x / (ow - 1), z = g * u + hh * v + 1;
        var sx = (a * u + b * v + x0) / z, sy = (d * u + e * v + y0) / z;
        sx = sx < 0 ? 0 : sx > W - 1.001 ? W - 1.001 : sx; sy = sy < 0 ? 0 : sy > H - 1.001 ? H - 1.001 : sy;
        var ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, i = (iy * W + ix) * 4, j = i + W * 4, t = (y * ow + x) * 4;
        for (var ch = 0; ch < 3; ch++) {
          o[t + ch] = (src[i + ch] * (1 - fx) + src[i + 4 + ch] * fx) * (1 - fy) + (src[j + ch] * (1 - fx) + src[j + 4 + ch] * fx) * fy;
        }
        o[t + 3] = 255;
      }
    }
    og.putImageData(out, 0, 0);
    return oc.toDataURL('image/jpeg', 0.82);
  }

  function load(data) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('bad picture')); };
      im.src = data;
    });
  }
  function whole(img, maxEdge) {
    var k = Math.min(1, maxEdge / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  }

  /* The screen with the outline. Resolves the finished picture, or '' if the
     driver backs out of this one. */
  function review(img, found, label) {
    return new Promise(function (done) {
      var quad = found.quad.map(function (p) { return p.slice(); });
      var box = document.createElement('div'); box.id = 'hyCrop';
      box.innerHTML = '<div class="hy-crop-top"><b></b><p></p></div><div class="hy-crop-stage"><div class="hy-crop-pic"><canvas></canvas>' +
        '<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><path class="hy-crop-shade" fill-rule="evenodd"/><polygon/></svg>' +
        '<i data-i="0"></i><i data-i="1"></i><i data-i="2"></i><i data-i="3"></i></div><canvas class="hy-crop-loupe" width="130" height="130" hidden></canvas></div>' +
        '<div class="hy-crop-buttons"><button type="button" class="hy-big" data-do="use">✓ Use this</button>' +
        '<button type="button" class="hy-ghost" data-do="whole">Keep the whole picture</button>' +
        '<button type="button" class="hy-ghost" data-do="cancel">Cancel this one</button></div>';
      box.querySelector('b').textContent = label;
      box.querySelector('p').textContent = found.full ? 'I didn\'t find a background to cut. If there is one, drag the dots to the paper.'
        : found.sure ? 'Check the outline, top to bottom. If any of the paper is outside it, drag that dot.'
          : 'I can\'t see the edges for sure, so the whole picture is kept unless you drag the dots in.';
      document.body.appendChild(box);
      var stage = box.querySelector('.hy-crop-stage'), pic = box.querySelector('.hy-crop-pic'), cv = pic.querySelector('canvas');
      var dots = box.querySelectorAll('i'), poly = box.querySelector('polygon'), shade = box.querySelector('path'), loupe = box.querySelector('.hy-crop-loupe');
      var k = Math.min(1, 1100 / Math.max(img.width, img.height));
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      function fit() {
        var s = Math.min((stage.clientWidth - 44) / img.width, (stage.clientHeight - 44) / img.height);
        pic.style.width = Math.round(img.width * s) + 'px'; pic.style.height = Math.round(img.height * s) + 'px';
      }
      function paint() {
        var pts = quad.map(function (p) { return (p[0] * 1000).toFixed(1) + ',' + (p[1] * 1000).toFixed(1); });
        poly.setAttribute('points', pts.join(' '));
        shade.setAttribute('d', 'M0,0H1000V1000H0Z M' + pts.join(' L') + 'Z');
        quad.forEach(function (p, i) { dots[i].style.left = (p[0] * 100) + '%'; dots[i].style.top = (p[1] * 100) + '%'; });
      }
      function zoom(p) {
        var g = loupe.getContext('2d'), side = 90;
        g.fillStyle = '#000'; g.fillRect(0, 0, 130, 130);
        g.drawImage(cv, p[0] * cv.width - side / 2, p[1] * cv.height - side / 2, side, side, 0, 0, 130, 130);
        g.strokeStyle = '#FF8200'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(65, 45); g.lineTo(65, 85); g.moveTo(45, 65); g.lineTo(85, 65); g.stroke();
        loupe.style.left = p[0] < 0.5 ? 'auto' : '8px'; loupe.style.right = p[0] < 0.5 ? '8px' : 'auto';
      }
      Array.prototype.forEach.call(dots, function (dot) {
        var i = +dot.dataset.i, from = null;
        dot.addEventListener('pointerdown', function (e) {
          e.preventDefault(); dot.setPointerCapture(e.pointerId);
          from = { x: e.clientX, y: e.clientY, p: quad[i].slice() };
          loupe.hidden = false; zoom(quad[i]);
        });
        dot.addEventListener('pointermove', function (e) {
          if (!from) return;
          var r = pic.getBoundingClientRect();
          quad[i] = [Math.max(0, Math.min(1, from.p[0] + (e.clientX - from.x) / r.width)), Math.max(0, Math.min(1, from.p[1] + (e.clientY - from.y) / r.height))];
          paint(); zoom(quad[i]);
        });
        ['pointerup', 'pointercancel'].forEach(function (n) { dot.addEventListener(n, function () { from = null; loupe.hidden = true; }); });
      });
      function close(result) { window.removeEventListener('resize', fit); box.remove(); done(result); }
      box.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.do === 'cancel') return close('');
        var all = b.dataset.do === 'whole';
        box.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
        b.textContent = 'Working…';
        setTimeout(function () {
          var out;
          try { out = all ? whole(img, 2000) : flatten(img, quad, 2000); }
          catch (err) { console.error('Crop failed', err); out = whole(img, 2000); }
          close(out);
        }, 30);
      });
      window.addEventListener('resize', fit);
      fit(); paint();
    });
  }

  /* data: the picture as taken. Resolves the picture to keep, or '' to drop it.
     If anything here fails, the picture is kept as it was taken. */
  window.hyCrop = function (data, label, opts) {
    return load(data).then(function (img) {
      var found;
      try { found = findPaper(img, opts); }
      catch (e) { console.error('Edge finding failed', e); found = { quad: WHOLE, sure: false, full: false }; }
      return review(img, found, label);
    });
  };
  window.hyFindPaper = function (data, opts) { return load(data).then(function (img) { return findPaper(img, opts); }); };
}());
