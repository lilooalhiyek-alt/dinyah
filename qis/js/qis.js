/* © 2026 ليلى الحايك (أثر) — تطبيق «قِس». جميع الحقوق محفوظة. لا يجوز النسخ أو التعديل أو إعادة البيع أو التوزيع دون إذن مكتوب من صاحبة الحق. */
(function (root) {
  'use strict';
  var A4 = { w: 210, h: 297 };
  var FID = { size: 8, pts: [[12, 12], [198, 12], [198, 285], [12, 285]] };
  var WHITE = [[12, 25], [198, 25], [198, 272], [12, 272]];
  var BAR = { cx: 105, cy: 8.5, w: 14, h: 3 };
  var STRIP = { y: 285, x0: 35, pitch: 4, size: 3, n: 36 };
  var BUB = { r: 2.3, pitch: 7, row: 7.2, sample: 1.45 };
  var AREA = { x0: 18, x1: 192, y0: 66, y1: 266 };
  var NUM = { colPitch: 7, rowPitch: 6.1, boxH: 7, labelH: 6, padX: 8, gap: 5 };
  NUM.height = NUM.labelH + NUM.boxH + 2 + 10 * NUM.rowPitch;
  function crc8(bytes) {
    var c = 0;
    for (var i = 0; i < bytes.length; i++) {
      c ^= bytes[i];
      for (var b = 0; b < 8; b++) c = (c & 0x80) ? ((c << 1) ^ 0x07) & 0xFF : (c << 1) & 0xFF;
    }
    return c ^ 0xA5;
  }
  function encodeCode(num, seq, form) {
    var p = ((num & 0xFFF) << 12) | ((seq & 0x3FF) << 2) | (form & 3);
    var bytes = [(p >> 16) & 255, (p >> 8) & 255, p & 255];
    var c = crc8(bytes), bits = [1, 0], i;
    for (i = 23; i >= 0; i--) bits.push((p >> i) & 1);
    for (i = 7; i >= 0; i--) bits.push((c >> i) & 1);
    bits.push(0, 1);
    return bits;
  }
  function decodeBits(bits) {
    if (!bits || bits.length !== STRIP.n) return null;
    if (bits[0] !== 1 || bits[1] !== 0 || bits[34] !== 0 || bits[35] !== 1) return null;
    var p = 0, c = 0, i;
    for (i = 0; i < 24; i++) p = (p << 1) | bits[2 + i];
    for (i = 0; i < 8; i++) c = (c << 1) | bits[26 + i];
    if (crc8([(p >> 16) & 255, (p >> 8) & 255, p & 255]) !== c) return null;
    return { num: (p >> 12) & 0xFFF, seq: (p >> 2) & 0x3FF, form: p & 3 };
  }
  function codeText(code) {
    function pad(n, k) { n = String(n); while (n.length < k) n = '0' + n; return n; }
    return pad(code.num, 4) + '-' + pad(code.seq, 3) + '-' + 'ABCD'.charAt(code.form || 0);
  }
  function flatten(exam) {
    if (exam && exam.spec && exam.spec.length) return exam.spec;
    var out = [], n = 0;
    ((exam && exam.sections) || []).forEach(function (sec) {
      if (sec.type === 'essay') return;
      (sec.items || []).forEach(function (it) {
        n++;
        var o = { n: n, sid: sec.id, iid: it.id, type: sec.type };
        if (sec.type === 'mcq') o.k = Math.max(2, Math.min(5, (it.opts || []).length || 4));
        else if (sec.type === 'tf') o.k = 2;
        else if (sec.type === 'match') o.k = Math.max(2, Math.min(6, (sec.options || []).length || 4));
        else if (sec.type === 'num') o.digits = Math.max(1, Math.min(5, +it.digits || 3));
        out.push(o);
      });
    });
    return out;
  }
  function build(spec, dir) {
    dir = dir === 'ltr' ? 'ltr' : 'rtl';
    var rows = spec.filter(function (t) { return t.type !== 'num'; });
    var nums = spec.filter(function (t) { return t.type === 'num'; });
    var out = { dir: dir, items: [], overflow: false, numTop: null, count: spec.length };
    var y1 = AREA.y1;
    if (nums.length) { out.numTop = AREA.y1 - NUM.height; y1 = out.numTop - 5; }
    var kmax = 2;
    rows.forEach(function (t) { if (t.k > kmax) kmax = t.k; });
    var need = 11 + kmax * BUB.pitch + 4;
    var ncols = Math.max(1, Math.floor((AREA.x1 - AREA.x0) / need));
    var colW = (AREA.x1 - AREA.x0) / ncols;
    out.kmax = kmax; out.ncols = ncols; out.colW = colW;
    var c = 0, y = AREA.y0, lastSid = null;
    rows.forEach(function (t) {
      if (lastSid !== null && t.sid !== lastSid && y > AREA.y0) y += 2.6;
      if (y + BUB.row > y1 + 0.01) { c++; y = AREA.y0; }
      lastSid = t.sid;
      if (c >= ncols) { out.overflow = true; return; }
      var cy = y + BUB.row / 2, bubbles = [], j, lx;
      if (dir === 'rtl') {
        var xr = AREA.x1 - c * colW;
        lx = xr - 5;
        for (j = 0; j < t.k; j++) bubbles.push({ cx: xr - 11 - BUB.pitch * (j + 0.5), cy: cy });
      } else {
        var xl = AREA.x0 + c * colW;
        lx = xl + 5;
        for (j = 0; j < t.k; j++) bubbles.push({ cx: xl + 11 + BUB.pitch * (j + 0.5), cy: cy });
      }
      out.items.push({ n: t.n, sid: t.sid, iid: t.iid, type: t.type, k: t.k, bubbles: bubbles, label: { x: lx, y: cy }, col: c });
      y += BUB.row;
    });
    if (nums.length) {
      var x = AREA.x1, top = out.numTop;
      nums.forEach(function (t) {
        var bw = Math.max(34, NUM.padX * 2 + t.digits * NUM.colPitch);
        var bx0 = x - bw;
        if (bx0 < AREA.x0 - 0.01) { out.overflow = true; return; }
        var cols = [], boxes = [], d, v;
        var gx0 = bx0 + (bw - t.digits * NUM.colPitch) / 2;
        for (d = 0; d < t.digits; d++) {
          var cx = gx0 + NUM.colPitch * (d + 0.5), col = [];
          for (v = 0; v < 10; v++) col.push({ cx: cx, cy: top + NUM.labelH + NUM.boxH + 2 + NUM.rowPitch * (v + 0.5) });
          cols.push(col);
          boxes.push({ x: cx - 3, y: top + NUM.labelH, w: 6, h: NUM.boxH - 1 });
        }
        out.items.push({ n: t.n, sid: t.sid, iid: t.iid, type: 'num', digits: t.digits, cols: cols, boxes: boxes,
          frame: { x: bx0, y: top, w: bw, h: NUM.height }, label: { x: bx0 + bw / 2, y: top + NUM.labelH / 2 } });
        x = bx0 - NUM.gap;
      });
    }
    return out;
  }
  root.QISLayout = { A4: A4, FID: FID, WHITE: WHITE, BAR: BAR, STRIP: STRIP, BUB: BUB, AREA: AREA, NUM: NUM,
    encodeCode: encodeCode, decodeBits: decodeBits, codeText: codeText, flatten: flatten, build: build };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var FONT = '"IBM Plex Sans Arabic","Noto Sans Arabic","Geeza Pro","Segoe UI",Tahoma,"DejaVu Sans",sans-serif';
  var SYM = { times: '×', div: '÷', pm: '±', le: '≤', ge: '≥', ne: '≠', approx: '≈', pi: 'π', theta: 'θ', alpha: 'α',
    beta: 'β', gamma: 'γ', Delta: 'Δ', delta: 'δ', lambda: 'λ', mu: 'μ', Omega: 'Ω', omega: 'ω', sigma: 'σ', rho: 'ρ',
    phi: 'φ', infty: '∞', rightarrow: '→', to: '→', leftarrow: '←', eq: '⇌', cdot: '·', degree: '°', sum: 'Σ',
    angle: '∠', perp: '⊥', parallel: '∥', in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅',
    triangle: '△', cong: '≅', sim: '∼', therefore: '∴', because: '∵', Rightarrow: '⇒', Leftrightarrow: '⇔', int: '∫', partial: '∂' };
  var AR = '٠١٢٣٤٥٦٧٨٩';
  function ar(v) { return String(v).replace(/[0-9]/g, function (d) { return AR.charAt(+d); }); }
  function num(v, lang) { return lang === 'en' ? String(v) : ar(v); }
  function font(ctx, size, weight) { ctx.font = (weight || 400) + ' ' + size + 'px ' + FONT; }
  function isRtl(s) { return /[\u0600-\u06FF]/.test(s || ''); }
  function parseMath(src) {
    var i = 0, n = src.length;
    function group() {
      if (src[i] === '{') { i++; var r = seq('}'); if (src[i] === '}') i++; return r; }
      if (src[i] === '\\') return { t: 'row', c: [one()] };
      return { t: 'row', c: [{ t: 's', v: src[i++] || '' }] };
    }
    function rawGroup() {
      if (src[i] !== '{') return '';
      var d = 0, st = i + 1;
      for (; i < n; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) { i++; return src.slice(st, i - 1); } } }
      return src.slice(st);
    }
    function one() {
      var ch = src[i];
      if (ch === '\\') {
        var m = /^\\([A-Za-z]+)/.exec(src.slice(i));
        if (m) {
          i += m[0].length;
          if (m[1] === 'frac') { var a = group(), b = group(); return { t: 'frac', a: a, b: b }; }
          if (m[1] === 'sqrt') {
            var idx = null;
            if (src[i] === '[') { var j = src.indexOf(']', i); if (j > 0) { idx = parseMath(src.slice(i + 1, j)); i = j + 1; } }
            return { t: 'sqrt', a: group(), idx: idx };
          }
          if (m[1] === 'vec' || m[1] === 'bar' || m[1] === 'hat') return { t: 'over', k: m[1], a: group() };
          if (m[1] === 'matrix' || m[1] === 'det') {
            var raw = rawGroup();
            return { t: 'mat', k: m[1], rows: raw.split('\\\\').map(function (r) { return r.split('&').map(function (c) { return parseMath(c.trim()); }); }) };
          }
          if (src[i] === ' ') i++;
          return { t: 's', v: SYM[m[1]] || m[1] };
        }
        i++; return { t: 's', v: src[i++] || '' };
      }
      if (ch === '{') { i++; var r = seq('}'); if (src[i] === '}') i++; return r; }
      var st = i;
      while (i < n && '\\{}^_'.indexOf(src[i]) < 0) i++;
      return { t: 's', v: src.slice(st, i) };
    }
    function seq(stop) {
      var c = [];
      while (i < n && src[i] !== stop) {
        if (src[i] === '^' || src[i] === '_') { var k = src[i] === '^' ? 'sup' : 'sub'; i++; c.push({ t: k, a: group() }); continue; }
        if (src[i] === '}') { i++; continue; }
        c.push(one());
      }
      return { t: 'row', c: c };
    }
    return seq(null);
  }
  function mbox(ctx, node, size, rtl) {
    if (node.t === 's') {
      font(ctx, size, 500);
      var w = ctx.measureText(node.v).width;
      return { w: w, asc: size * 0.76, desc: size * 0.24,
        draw: function (c, x, base) { font(c, size, 500); c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = 'left'; c.fillText(node.v, x, base); } };
    }
    if (node.t === 'row') {
      if (!node.c.length) {                      // خانة لم تُملأ بعد: مربع منقّط حتى يظهر شكل المعادلة
        var q = size * 0.56;
        return { w: q + size * 0.12, asc: size * 0.7, desc: size * 0.06,
          draw: function (c, x, base) { c.save(); c.lineWidth = Math.max(1, size * 0.045); c.setLineDash([size * 0.1, size * 0.08]); c.strokeRect(x + size * 0.06, base - q, q, q); c.restore(); } };
      }
      var kids = [], W = 0, asc = size * 0.76, desc = size * 0.24, prev = null;
      node.c.forEach(function (ch) {
        var b, dy = 0, script = ch.t === 'sup' || ch.t === 'sub';
        if (ch.t === 'sup') { b = mbox(ctx, ch.a, size * 0.68, rtl); dy = -size * 0.42; asc = Math.max(asc, size * 0.42 + b.asc); }
        else if (ch.t === 'sub') { b = mbox(ctx, ch.a, size * 0.68, rtl); dy = size * 0.2; desc = Math.max(desc, size * 0.2 + b.desc); }
        else { b = mbox(ctx, ch, size, rtl); asc = Math.max(asc, b.asc); desc = Math.max(desc, b.desc); }
        if (script && prev && prev.t !== ch.t) {   // أس ودليل لنفس الأساس: فوق بعض
          kids.push({ b: b, x: prev.x, dy: dy }); W = Math.max(W, prev.x + b.w + size * 0.04); prev = null; return;
        }
        kids.push({ b: b, x: W, dy: dy });
        prev = script ? { t: ch.t, x: W } : null;
        W += b.w + (script ? size * 0.04 : 0);
      });
      return { w: W, asc: asc, desc: desc,
        draw: function (c, x, base) { kids.forEach(function (k) { k.b.draw(c, rtl ? x + W - k.x - k.b.w : x + k.x, base + k.dy); }); } };
    }
    if (node.t === 'frac') {
      var a = mbox(ctx, node.a, size * 0.82, rtl), b2 = mbox(ctx, node.b, size * 0.82, rtl);
      var fw = Math.max(a.w, b2.w) + size * 0.34, bar = size * 0.3;
      return { w: fw + size * 0.12, asc: bar + size * 0.14 + a.desc + a.asc, desc: b2.asc + b2.desc + size * 0.16 - bar,
        draw: function (cx, x, base) {
          var by = base - bar, x0 = x + size * 0.06;
          a.draw(cx, x0 + (fw - a.w) / 2, by - size * 0.14 - a.desc);
          b2.draw(cx, x0 + (fw - b2.w) / 2, by + size * 0.16 + b2.asc);
          cx.fillRect(x0, by - size * 0.03, fw, Math.max(1, size * 0.06));
        } };
    }
    if (node.t === 'sqrt') {
      var c = mbox(ctx, node.a, size, rtl), ix = node.idx ? mbox(ctx, node.idx, size * 0.52, rtl) : null;
      var h0 = ix ? Math.max(0, ix.w - size * 0.2) : 0, rw = h0 + size * 0.6, tw = c.w + rw + size * 0.1;
      return { w: tw, asc: Math.max(c.asc + size * 0.22, ix ? size * 0.5 + ix.asc : 0), desc: c.desc,
        draw: function (cx, x, base) {
          var top = base - c.asc - size * 0.1;
          function X(v) { return rtl ? x + tw - v : x + v; }      // انعكاس أفقي للكتابة العربية
          cx.save(); cx.lineWidth = Math.max(1, size * 0.07); cx.lineJoin = 'round'; cx.beginPath();
          cx.moveTo(X(h0 + size * 0.04), base - size * 0.32); cx.lineTo(X(h0 + size * 0.18), base - size * 0.36);
          cx.lineTo(X(h0 + size * 0.34), base + size * 0.08); cx.lineTo(X(rw - size * 0.04), top); cx.lineTo(X(rw + c.w + size * 0.06), top);
          cx.stroke(); cx.restore();
          if (ix) ix.draw(cx, rtl ? x + tw - ix.w - size * 0.02 : x + size * 0.02, base - size * 0.5);
          c.draw(cx, rtl ? x + size * 0.1 : x + rw, base);
        } };
    }
    if (node.t === 'over') {                      // متجه، شرطة فوقية، قبعة
      var o = mbox(ctx, node.a, size, rtl), up = size * 0.2;
      return { w: o.w + size * 0.1, asc: o.asc + up + size * 0.06, desc: o.desc,
        draw: function (cx, x, base) {
          o.draw(cx, x + size * 0.05, base);
          var y = base - o.asc - up * 0.45, x0 = x + size * 0.02, x1 = x + o.w + size * 0.08, a = size * 0.13;
          cx.save(); cx.lineWidth = Math.max(1, size * 0.06); cx.lineJoin = 'round'; cx.lineCap = 'round'; cx.beginPath();
          if (node.k === 'hat') { var mid = (x0 + x1) / 2; cx.moveTo(mid - a * 1.4, y + a * 0.4); cx.lineTo(mid, y - a * 0.6); cx.lineTo(mid + a * 1.4, y + a * 0.4); }
          else {
            cx.moveTo(x0, y); cx.lineTo(x1, y);
            if (node.k === 'vec') { var tip = rtl ? x0 : x1, back = rtl ? a : -a; cx.moveTo(tip + back, y - a * 0.75); cx.lineTo(tip, y); cx.lineTo(tip + back, y + a * 0.75); }
          }
          cx.stroke(); cx.restore();
        } };
    }
    if (node.t === 'mat') {                       // مصفوفة [ ] أو محددة | |
      var cs = size * 0.9, cells = node.rows.map(function (r) { return r.map(function (cell) { return mbox(ctx, cell, cs, rtl); }); });
      var nc = 0, colW = [], rA = [], rD = [];
      cells.forEach(function (r, i) {
        nc = Math.max(nc, r.length); rA[i] = cs * 0.76; rD[i] = cs * 0.24;
        r.forEach(function (b, j) { colW[j] = Math.max(colW[j] || 0, b.w); rA[i] = Math.max(rA[i], b.asc); rD[i] = Math.max(rD[i], b.desc); });
      });
      var gx = size * 0.62, gy = size * 0.3, pad = size * 0.26, br = size * 0.2, inner = 0, H = 0, j;
      for (j = 0; j < nc; j++) inner += (colW[j] || 0) + (j ? gx : 0);
      cells.forEach(function (r, i) { H += rA[i] + rD[i] + (i ? gy : 0); });
      var Wm = inner + 2 * (pad + br), axis = size * 0.27;
      return { w: Wm + size * 0.1, asc: H / 2 + axis + size * 0.1, desc: H / 2 - axis + size * 0.1,
        draw: function (cx, x, base) {
          var top = base - axis - H / 2, xl = x + size * 0.05, xr = xl + Wm, y = top;
          cx.save(); cx.lineWidth = Math.max(1, size * 0.065); cx.lineJoin = 'miter'; cx.beginPath();
          if (node.k === 'det') { cx.moveTo(xl + br * 0.5, top - gy * 0.3); cx.lineTo(xl + br * 0.5, top + H + gy * 0.3); cx.moveTo(xr - br * 0.5, top - gy * 0.3); cx.lineTo(xr - br * 0.5, top + H + gy * 0.3); }
          else {
            cx.moveTo(xl + br, top - gy * 0.4); cx.lineTo(xl, top - gy * 0.4); cx.lineTo(xl, top + H + gy * 0.4); cx.lineTo(xl + br, top + H + gy * 0.4);
            cx.moveTo(xr - br, top - gy * 0.4); cx.lineTo(xr, top - gy * 0.4); cx.lineTo(xr, top + H + gy * 0.4); cx.lineTo(xr - br, top + H + gy * 0.4);
          }
          cx.stroke(); cx.restore();
          cells.forEach(function (r, i) {
            var bl = y + rA[i], off = 0;
            for (var k = 0; k < nc; k++) {
              var b = r[k], cw = colW[k] || 0, left = xl + br + pad + off;
              if (rtl) left = xr - br - pad - off - cw;        // العمود الأول على اليمين في الكتابة العربية
              if (b) b.draw(cx, left + (cw - b.w) / 2, bl);
              off += cw + gx;
            }
            y += rA[i] + rD[i] + gy;
          });
        } };
    }
    return { w: 0, asc: 0, desc: 0, draw: function () {} };
  }
  function atoms(ctx, str, size, weight) {
    var out = [], parts = String(str == null ? '' : str).split(/(\$[^$]*\$|\n)/);
    parts.forEach(function (p) {
      if (!p) return;
      if (p === '\n') { out.push({ t: 'br' }); return; }
      if (p.length > 1 && p[0] === '$' && p[p.length - 1] === '$') {
        var src = p.slice(1, -1).replace(/[\u2066-\u2069\u200e\u200f\u202a-\u202e]/g, ''), b = mbox(ctx, parseMath(src), size, /[\u0600-\u06FF]/.test(src));
        out.push({ t: 'm', b: b, w: b.w }); return;
      }
      font(ctx, size, weight);
      p.split(/\s+/).forEach(function (wd) { if (wd) out.push({ t: 'w', s: wd, w: ctx.measureText(wd).width }); });
    });
    return out;
  }
  function layout(ctx, str, o) {
    var size = o.size, weight = o.weight || 400;
    var at = atoms(ctx, str, size, weight);
    font(ctx, size, weight);
    var sp = ctx.measureText(' ').width, lines = [], cur = { it: [], w: 0 };
    function push() { lines.push(cur); cur = { it: [], w: 0 }; }
    at.forEach(function (a) {
      if (a.t === 'br') { push(); return; }
      var need = (cur.it.length ? sp : 0) + a.w;
      if (cur.it.length && cur.w + need > o.w) { push(); need = a.w; }
      cur.it.push(a); cur.w += need;
    });
    if (cur.it.length || !lines.length) push();
    var baseLH = size * (o.lh || 1.62), h = 0;
    lines.forEach(function (ln) {
      var asc = size * 0.92, desc = size * 0.34;
      ln.it.forEach(function (a) { if (a.t === 'm') { asc = Math.max(asc, a.b.asc + size * 0.1); desc = Math.max(desc, a.b.desc + size * 0.1); } });
      ln.asc = asc; ln.desc = desc; ln.h = Math.max(baseLH, asc + desc + size * 0.3);
      h += ln.h;
    });
    var dir = o.dir || (isRtl(str) ? 'rtl' : 'ltr');
    return { lines: lines, h: h, size: size, weight: weight, dir: dir, sp: sp, w: o.w,
      maxW: lines.reduce(function (m, l) { return Math.max(m, l.w); }, 0) };
  }
  function draw(ctx, lay, x, y, color) {
    ctx.save();
    ctx.fillStyle = color || '#111'; ctx.strokeStyle = color || '#111'; ctx.textBaseline = 'alphabetic';
    var rtl = lay.dir === 'rtl';
    lay.lines.forEach(function (ln) {
      var base = y + (ln.h - (ln.asc + ln.desc)) / 2 + ln.asc, cx = x, i = 0;
      while (i < ln.it.length) {
        var a = ln.it[i];
        if (a.t === 'm') {
          ctx.direction = 'ltr'; ctx.textAlign = 'left';
          if (rtl) { cx -= a.w; a.b.draw(ctx, cx, base); cx -= lay.sp; } else { a.b.draw(ctx, cx, base); cx += a.w + lay.sp; }
          i++; continue;
        }
        var words = [];
        while (i < ln.it.length && ln.it[i].t === 'w') { words.push(ln.it[i].s); i++; }
        var chunk = words.join(' ');
        font(ctx, lay.size, lay.weight);
        var cw = ctx.measureText(chunk).width;
        ctx.direction = rtl ? 'rtl' : 'ltr';
        if (rtl) { ctx.textAlign = 'right'; ctx.fillText(chunk, cx, base); cx -= cw + lay.sp; }
        else { ctx.textAlign = 'left'; ctx.fillText(chunk, cx, base); cx += cw + lay.sp; }
      }
      y += ln.h;
    });
    ctx.restore();
    return lay.h;
  }
  function line(ctx, str, x, y, o) {
    o = o || {};
    ctx.save();
    font(ctx, o.size || 12, o.weight || 400);
    ctx.fillStyle = o.color || '#111';
    ctx.textBaseline = o.baseline || 'middle';
    ctx.direction = o.dir || (isRtl(str) ? 'rtl' : 'ltr');
    ctx.textAlign = o.align || 'right';
    ctx.fillText(String(str), x, y);
    var w = ctx.measureText(String(str)).width;
    ctx.restore();
    return w;
  }
  function width(ctx, str, size, weight) { font(ctx, size, weight); return ctx.measureText(String(str)).width; }
  function fit(ctx, str, maxW, size, weight) {
    str = String(str || '');
    if (width(ctx, str, size, weight) <= maxW) return str;
    while (str.length > 1 && width(ctx, str + '…', size, weight) > maxW) str = str.slice(0, -1);
    return str + '…';
  }
  function ready() {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
    var want = ['400', '500', '600', '700'].map(function (w) { return document.fonts.load(w + ' 16px "IBM Plex Sans Arabic"', 'قِس Aa ١٢٣'); });
    return Promise.race([Promise.all(want).catch(function () {}), new Promise(function (r) { setTimeout(r, 3500); })]);
  }
  root.QISText = { FONT: FONT, ar: ar, num: num, font: font, isRtl: isRtl, layout: layout, draw: draw, line: line,
    width: width, fit: fit, ready: ready, parseMath: parseMath, SYM: SYM };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var L = root.QISLayout;
  function uid(n) {
    var a = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '';
    for (var i = 0; i < (n || 8); i++) s += a.charAt(Math.floor(Math.random() * a.length));
    return s;
  }
  var TYPES = {
    mcq: { name: 'اختيار من متعدد', auto: true, title: 'اختاري الإجابة الصحيحة لكل فقرة مما يلي، ثم ظلّليها في ورقة الإجابة:', titleEn: 'Choose the correct answer, then fill it in on the answer sheet:' },
    tf: { name: 'صح أو خطأ', auto: true, title: 'ظلّلي (ص) إذا كانت العبارة صحيحة و(خ) إذا كانت خاطئة:', titleEn: 'Fill (T) if the statement is true and (F) if it is false:' },
    match: { name: 'مزاوجة', auto: true, title: 'اختاري من العمود (ب) ما يناسب كل عبارة في العمود (أ)، ثم ظلّلي حرفه في ورقة الإجابة:', titleEn: 'Match each item in column (A) with column (B), then fill its letter:' },
    num: { name: 'ناتج رقمي', auto: true, title: 'أوجدي الناتج لكل مما يلي، واكتبيه ثم ظلّلي أرقامه في ورقة الإجابة:', titleEn: 'Find the answer, write it, then fill its digits on the answer sheet:' },
    essay: { name: 'مقالي', auto: false, title: 'أجيبي عن الأسئلة التالية:', titleEn: 'Answer the following questions:' }
  };
  var KINDS = { quiz: 'اختبار قصير', period: 'اختبار فتري', final: 'اختبار نهائي' };
  var STATUS = {
    draft: { label: 'مسودة', tone: 'muted' }, sent: { label: 'بانتظار اعتماد المديرة', tone: 'warn' },
    returned: { label: 'أُعيد للتعديل', tone: 'bad' }, approved: { label: 'معتمد وجاهز للطباعة', tone: 'ok' },
    printed: { label: 'طُبعت الأوراق', tone: 'ok' }, graded: { label: 'جارٍ التصحيح', tone: 'warn' }, done: { label: 'اكتمل الرصد', tone: 'ok' }
  };
  var STEPS = ['الأسئلة', 'الإرسال', 'الاعتماد', 'الطباعة', 'المسح', 'المراجعة', 'الرصد'];
  function newSection(type, lang) {
    var s = { id: uid(6), type: type, title: lang === 'en' ? TYPES[type].titleEn : TYPES[type].title, each: 1, items: [] };
    if (type === 'match') s.options = ['', '', '', ''];
    s.items.push(newItem(type));
    return s;
  }
  function newItem(type) {
    var it = { id: uid(6), text: '', skill: '' };
    if (type === 'mcq') { it.opts = ['', '', '', '']; it.ans = 0; }
    else if (type === 'tf') it.ans = true;
    else if (type === 'match') it.ans = 0;
    else if (type === 'num') { it.ans = ''; it.digits = 3; }
    else if (type === 'essay') { it.marks = 2; it.lines = 4; }
    return it;
  }
  function newExam(school) {
    return { id: uid(10), num: 1 + Math.floor(Math.random() * 4094), title: '', subject: '', grade: '', kind: 'quiz', term: 'الأول', round: 'الأول',
      dateText: '', duration: '', lang: 'ar', teacher: (school && school.teacher) || '', classIds: [], sections: [],
      status: 'draft', note: '', version: 1, createdAt: Date.now(), updatedAt: Date.now() };
  }
  function secMarks(sec) {
    var items = sec.items || [];
    if (sec.type === 'essay') return items.reduce(function (s, it) { return s + (+it.marks || 0); }, 0);
    return items.length * (+sec.each || 0);
  }
  function totalMarks(exam) { return (exam.sections || []).reduce(function (s, sec) { return s + secMarks(sec); }, 0); }
  function findItem(exam, sid, iid) {
    var secs = exam.sections || [];
    for (var i = 0; i < secs.length; i++) if (secs[i].id === sid) {
      var its = secs[i].items || [];
      for (var j = 0; j < its.length; j++) if (its[j].id === iid) return { sec: secs[i], item: its[j] };
    }
    return null;
  }
  function essayItems(exam) {
    var out = [];
    (exam.sections || []).forEach(function (sec) { if (sec.type === 'essay') (sec.items || []).forEach(function (it) { out.push({ sec: sec, item: it }); }); });
    return out;
  }
  function answerKey(exam) {
    return L.flatten(exam).map(function (t) {
      var f = findItem(exam, t.sid, t.iid);
      if (!f) return { t: t, marks: 0, ans: null, skill: '' };
      var it = f.item, ans;
      if (t.type === 'tf') ans = it.ans ? 0 : 1;
      else if (t.type === 'num') ans = (it.ans === '' || it.ans == null || isNaN(+it.ans)) ? null : String(Math.round(+it.ans));
      else ans = +it.ans || 0;
      return { t: t, marks: +f.sec.each || 0, ans: ans, skill: it.skill || '', text: it.text || '' };
    });
  }
  function isRight(k, a) {
    if (k.ans == null) return false;
    if (k.t.type === 'num') return a != null && a !== '' && !isNaN(+a) && +a === +k.ans;
    return a === k.ans;
  }
  var REVIEW = { multi: 'أكثر من تظليل', gap: 'خانة ناقصة', check: 'تظليل ثانٍ خفيف', light: 'تظليل خفيف' };
  function needsReview(row) { return !!(row && row.f && row.f.some(function (x) { return !!REVIEW[x]; })); }
  function grade(exam, row) {
    var key = answerKey(exam), obj = 0, objMax = 0, per = [];
    key.forEach(function (k, i) {
      objMax += k.marks;
      var ok = !!(row && row.a) && isRight(k, row.a[i]);
      if (ok) obj += k.marks;
      per.push(ok);
    });
    var essay = 0, essayMax = 0, essayDone = true;
    essayItems(exam).forEach(function (x) {
      essayMax += +x.item.marks || 0;
      var v = row && row.e ? row.e[x.item.id] : undefined;
      if (v == null || v === '') essayDone = false; else essay += Math.min(+v || 0, +x.item.marks || 0);
    });
    return { obj: obj, objMax: objMax, essay: essay, essayMax: essayMax, essayDone: essayDone || essayMax === 0,
      total: obj + essay, max: objMax + essayMax, per: per, scanned: !!(row && row.a) };
  }
  function normName(s) {
    return String(s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\u0621-\u064Aa-zA-Z ]/g, ' ').toLowerCase().split(/\s+/)
      .filter(function (w) { return w && w !== 'بنت' && w !== 'بن' && w !== 'ابن'; }).join(' ');
  }
  function toLatinDigits(s) { return String(s).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }); }
  function parseNames(text) {
    var seen = {}, out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var cells = line.split(/\t+/).map(function (c) { return c.trim(); }).filter(Boolean);
      var best = '';
      cells.forEach(function (c) { var only = c.replace(/[0-9٠-٩.\-–)(/]+/g, ' ').replace(/\s+/g, ' ').trim(); if (/[\u0621-\u064Aa-zA-Z]/.test(only) && only.length > best.length) best = only; });
      if (best.split(' ').length < 2) return;
      var k = normName(best);
      if (!k || seen[k]) return;
      seen[k] = 1; out.push(best);
    });
    return out;
  }
  function parseMarks(text) {
    var out = [];
    toLatinDigits(text || '').split(/\r?\n/).forEach(function (line) {
      var cells = line.split(/\t+| {2,}/).map(function (c) { return c.trim(); }).filter(Boolean);
      if (cells.length < 2) { var m = /^(.*?)[\s:،,]+(\d+(?:\.\d+)?)\s*$/.exec(line.trim()); if (m) cells = [m[1], m[2]]; }
      var name = '', mark = null;
      cells.forEach(function (c) {
        if (/^\d+(\.\d+)?$/.test(c)) mark = +c;
        else if (/[\u0621-\u064A]/.test(c) && c.length > name.length) name = c;
      });
      if (name && mark != null) out.push({ name: name, mark: mark });
    });
    return out;
  }
  function matchByName(students, name) {
    var k = normName(name), i, t = k.split(' ');
    for (i = 0; i < students.length; i++) if (normName(students[i].name) === k) return students[i];
    var hits = students.filter(function (s) { var p = normName(s.name).split(' '); return p[0] === t[0] && p[p.length - 1] === t[t.length - 1]; });
    return hits.length === 1 ? hits[0] : null;
  }
  function report(exam, students, rowsByStudent) {
    var key = answerKey(exam), n = key.length, right = new Array(n).fill(0), blank = new Array(n).fill(0), scanned = 0;
    var list = students.map(function (s) {
      var row = rowsByStudent[s.id] || null, g = grade(exam, row);
      if (g.scanned) { scanned++; g.per.forEach(function (ok, i) { if (ok) right[i]++; else if (row.a[i] === -1 || row.a[i] === '') blank[i]++; }); }
      return { s: s, row: row, g: g, absent: !!(row && row.abs), review: needsReview(row) };
    });
    var done = list.filter(function (x) { return x.g.scanned && !x.absent; });
    var totals = done.map(function (x) { return x.g.total; });
    var max = totalMarks(exam);
    var avg = totals.length ? totals.reduce(function (a, b) { return a + b; }, 0) / totals.length : 0;
    var items = key.map(function (k, i) { return { n: k.t.n, type: k.t.type, text: k.text, skill: k.skill, pct: scanned ? right[i] / scanned : null, blank: blank[i] }; });
    var sk = {};
    key.forEach(function (k, i) { if (!k.skill) return; var o = sk[k.skill] || (sk[k.skill] = { skill: k.skill, right: 0, all: 0, weak: {} }); o.right += right[i]; o.all += scanned; });
    Object.keys(sk).forEach(function (name) {
      done.forEach(function (x) {
        var r = 0, a = 0;
        key.forEach(function (k, i) { if (k.skill === name) { a++; if (x.g.per[i]) r++; } });
        if (a && r / a < 0.5) sk[name].weak[x.s.id] = x.s.name;
      });
    });
    var skills = Object.keys(sk).map(function (k) { var o = sk[k]; o.pct = o.all ? o.right / o.all : null; o.weakNames = Object.keys(o.weak).map(function (id) { return o.weak[id]; }); return o; })
      .sort(function (a, b) { return (a.pct == null ? 2 : a.pct) - (b.pct == null ? 2 : b.pct); });
    return { list: list, scanned: scanned, count: students.length, max: max, avg: avg,
      hi: totals.length ? Math.max.apply(null, totals) : 0, lo: totals.length ? Math.min.apply(null, totals) : 0,
      pass: totals.length ? totals.filter(function (t) { return max && t / max >= 0.5; }).length / totals.length : 0,
      items: items, skills: skills, review: list.filter(function (x) { return x.review; }).length,
      essayPending: list.filter(function (x) { return x.g.scanned && !x.g.essayDone; }).length };
  }
  function step(exam, rep) {
    var st = exam.status, i = { draft: 0, returned: 0, sent: 1, approved: 2, printed: 3, graded: 4, done: 6 }[st] || 0;
    if (rep && rep.scanned) { i = Math.max(i, 4); if (rep.scanned >= rep.count && !rep.review && !rep.essayPending) i = Math.max(i, 5); }
    return i;
  }
  function hijri(d) {
    try { return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(d || new Date()).replace(/\u200f/g, ''); }
    catch (e) { return ''; }
  }
  function fmt(v) { var r = Math.round(v * 100) / 100; return String(r % 1 === 0 ? r : r.toFixed(r * 10 % 1 === 0 ? 1 : 2)); }
  function sample() {
    var names = ['نورة عبدالله السالم', 'ريم خالد العتيبي', 'جود فهد الدوسري', 'لمى سعد القحطاني', 'شهد محمد الحربي', 'دانة علي الشمري',
      'غلا ناصر المطيري', 'رهف إبراهيم الزهراني', 'ميار حسن الغامدي', 'تالا يوسف العنزي', 'لين أحمد الشهري', 'وعد صالح البلوي'];
    var cls = { id: 'demo' + uid(5), name: 'فصل تجريبي ١/١', demo: true, createdAt: Date.now(),
      students: names.map(function (n, i) { return { id: 's' + (i + 1) + uid(4), name: n }; }) };
    var ex = newExam({});
    ex.title = 'اختبار قصير — تمثيل البيانات (تجريبي)'; ex.subject = 'التقنية الرقمية ١'; ex.grade = 'الأول الثانوي'; ex.kind = 'quiz';
    ex.duration = '٢٠ دقيقة'; ex.dateText = hijri(); ex.classIds = [cls.id]; ex.demo = true; ex.teacher = '';
    var S = function (type, each, title) { var s = newSection(type, 'ar'); s.items = []; s.each = each; if (title) s.title = title; ex.sections.push(s); return s; };
    var I = function (s, o) { var it = newItem(s.type); Object.keys(o).forEach(function (k) { it[k] = o[k]; }); s.items.push(it); };
    var a = S('mcq', 1);
    I(a, { text: 'النظام العددي الذي يستخدمه الحاسب لتمثيل البيانات داخليًا هو النظام:', opts: ['العشري', 'الثنائي', 'الثماني', 'الست عشري'], ans: 1, skill: 'الأنظمة العددية' });
    I(a, { text: 'عدد البتات في البايت الواحد يساوي:', opts: ['٤', '٨', '١٦', '٣٢'], ans: 1, skill: 'وحدات القياس' });
    I(a, { text: 'عدد الرموز المستخدمة في النظام الست عشري:', opts: ['٢', '٨', '١٠', '١٦'], ans: 3, skill: 'الأنظمة العددية' });
    I(a, { text: 'ناتج $2^5$ يساوي:', opts: ['١٠', '١٦', '٢٥', '٣٢'], ans: 3, skill: 'الأنظمة العددية' });
    I(a, { text: 'أصغر وحدة لتمثيل البيانات في الحاسب هي:', opts: ['البت', 'البايت', 'الكيلوبايت', 'الميجابايت'], ans: 0, skill: 'وحدات القياس' });
    var b = S('tf', 1);
    I(b, { text: 'الرقم (٢) من أرقام النظام الثنائي.', ans: false, skill: 'الأنظمة العددية' });
    I(b, { text: 'الكيلوبايت أكبر من البايت.', ans: true, skill: 'وحدات القياس' });
    I(b, { text: 'يُستخدم ترميز يونيكود لتمثيل حروف لغات متعددة منها العربية.', ans: true, skill: 'ترميز النصوص' });
    I(b, { text: 'العدد الثنائي $(100)_2$ يساوي العدد العشري (٥).', ans: false, skill: 'التحويل بين الأنظمة' });
    var c = S('num', 2);
    I(c, { text: 'حوّلي العدد الثنائي $(1011)_2$ إلى النظام العشري.', ans: 11, digits: 2, skill: 'التحويل بين الأنظمة' });
    I(c, { text: 'حوّلي العدد الثنائي $(11001)_2$ إلى النظام العشري.', ans: 25, digits: 2, skill: 'التحويل بين الأنظمة' });
    var d = S('essay', 0);
    I(d, { text: 'اشرحي بأسلوبك لماذا يستخدم الحاسب النظام الثنائي بدل النظام العشري.', marks: 3, lines: 4, skill: 'الأنظمة العددية' });
    var school = { country: 'المملكة العربية السعودية', ministry: 'وزارة التعليم', dept: 'الإدارة العامة للتعليم بـ …', office: '', name: 'مدرسة تجريبية (غيّريها من الإعدادات)',
      year: '١٤٤٨هـ', teacher: '', principal: '', logoMoe: '', logoSchool: '' };
    return { school: school, cls: cls, exam: ex };
  }
  root.QISCore = { uid: uid, TYPES: TYPES, KINDS: KINDS, STATUS: STATUS, STEPS: STEPS, REVIEW: REVIEW, newSection: newSection, newItem: newItem,
    newExam: newExam, secMarks: secMarks, totalMarks: totalMarks, findItem: findItem, essayItems: essayItems, answerKey: answerKey,
    isRight: isRight, needsReview: needsReview, grade: grade, normName: normName, toLatinDigits: toLatinDigits, parseNames: parseNames,
    parseMarks: parseMarks, matchByName: matchByName, report: report, step: step, hijri: hijri, fmt: fmt, sample: sample };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var L = root.QISLayout, T = root.QISText;
  var AR_LET = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'], EN_LET = ['A', 'B', 'C', 'D', 'E', 'F'];
  function letters(lang) { return lang === 'en' ? EN_LET : AR_LET; }
  function draw(ctx, S, o) {
    var lay = o.layout, lang = o.lang === 'en' ? 'en' : 'ar', let_ = letters(lang);
    function R(x, y, w, h) { ctx.fillRect(x * S, y * S, w * S, h * S); }
    function frame(x, y, w, h, r, lw, color) {
      ctx.save(); ctx.strokeStyle = color || '#222'; ctx.lineWidth = (lw || 0.25) * S; ctx.beginPath();
      var X = x * S, Y = y * S, W = w * S, H = h * S, rr = (r || 0) * S;
      ctx.moveTo(X + rr, Y); ctx.arcTo(X + W, Y, X + W, Y + H, rr); ctx.arcTo(X + W, Y + H, X, Y + H, rr);
      ctx.arcTo(X, Y + H, X, Y, rr); ctx.arcTo(X, Y, X + W, Y, rr); ctx.closePath(); ctx.stroke(); ctx.restore();
    }
    function txt(s, x, y, size, weight, align, color, dir) {
      return T.line(ctx, s, x * S, y * S, { size: size * S, weight: weight, align: align || 'right', color: color || '#111', dir: dir });
    }
    function bubble(cx, cy, label) {
      ctx.save(); ctx.beginPath(); ctx.arc(cx * S, cy * S, L.BUB.r * S, 0, Math.PI * 2);
      ctx.lineWidth = 0.22 * S; ctx.strokeStyle = '#2b2b2b'; ctx.stroke(); ctx.restore();
      if (label != null) T.line(ctx, label, cx * S, (cy + 0.15) * S, { size: 2.5 * S, weight: 500, align: 'center', color: '#a9a9a9' });
    }
    function mark(cx, cy, strength) {
      ctx.save(); ctx.globalAlpha = strength == null ? 0.86 : strength; ctx.fillStyle = '#26262b';
      ctx.beginPath(); ctx.arc((cx + (Math.random() - 0.5) * 0.3) * S, (cy + (Math.random() - 0.5) * 0.3) * S, 2.05 * S, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L.A4.w * S, L.A4.h * S);
    if (o.wm) { ctx.save(); ctx.translate(105 * S, 165 * S); ctx.rotate(-Math.PI / 5); T.line(ctx, o.wm, 0, 0, { size: 30 * S, weight: 700, align: 'center', color: 'rgba(0,0,0,.05)', dir: 'rtl' }); ctx.restore(); }
    ctx.fillStyle = '#000';
    L.FID.pts.forEach(function (p) { R(p[0] - L.FID.size / 2, p[1] - L.FID.size / 2, L.FID.size, L.FID.size); });
    R(L.BAR.cx - L.BAR.w / 2, L.BAR.cy - L.BAR.h / 2, L.BAR.w, L.BAR.h);
    var bits = L.encodeCode(o.code.num, o.code.seq, o.code.form || 0);
    for (var i = 0; i < bits.length; i++) if (bits[i]) R(L.STRIP.x0 + i * L.STRIP.pitch - L.STRIP.size / 2, L.STRIP.y - L.STRIP.size / 2, L.STRIP.size, L.STRIP.size);
    txt((lang === 'en' ? 'Sheet ' : 'رمز الورقة ') + '\u2066' + L.codeText(o.code) + '\u2069', 105, 279.3, 2.6, 500, 'center', '#555', lang === 'en' ? 'ltr' : 'rtl');
    txt(lang === 'en' ? 'Answer Sheet' : 'ورقة الإجابة', 188, 19.5, 6.2, 700, 'right');
    txt(T.fit(ctx, o.school || '', 80 * S, 3.3 * S, 500), 22, 17.6, 3.3, 500, 'left', '#333');
    txt('قِس © أثر', 22, 22.4, 3.2, 700, 'left', '#8a6a3a', 'rtl');
    frame(20, 26, 170, 25, 2.2, 0.3, '#333');
    txt(lang === 'en' ? 'Student:' : 'اسم الطالبة:', 186, 33, 3.3, 500, 'right', '#555');
    if (o.sample) txt(lang === 'en' ? '(sample)' : '(عينة للمعاينة — الاسم يُطبع هنا)', 164, 33, 3.6, 500, 'right', '#999');
    else txt(T.fit(ctx, o.student || '', 92 * S, 5 * S, 700), 164, 33, 5, 700, 'right');
    var info = [];
    if (o.cls) info.push((lang === 'en' ? 'Class: ' : 'الفصل: ') + o.cls);
    if (o.subject) info.push((lang === 'en' ? 'Subject: ' : 'المادة: ') + o.subject);
    txt(T.fit(ctx, info.join('   |   '), 118 * S, 3.4 * S, 500), 186, 40.2, 3.4, 500, 'right', '#222');
    txt(T.fit(ctx, o.title || '', 118 * S, 3.2 * S, 400), 186, 46.3, 3.2, 400, 'right', '#444');
    ctx.save(); ctx.strokeStyle = '#333'; ctx.lineWidth = 0.25 * S; ctx.beginPath(); ctx.moveTo(62 * S, 28 * S); ctx.lineTo(62 * S, 49 * S); ctx.stroke(); ctx.restore();
    txt(lang === 'en' ? 'No.' : 'التسلسل', 41, 31.4, 2.9, 500, 'center', '#666');
    txt(o.sample ? '—' : T.num(o.seat != null ? o.seat : o.code.seq, lang), 41, 40.5, 9, 700, 'center', '#111', 'ltr');
    var ins = lang === 'en' ? 'Fill the circle completely with a dark pencil or pen. Do not write on the black marks.'
      : 'ظلّلي الدائرة كاملةً بقلم رصاص غامق أو قلم أزرق أو أسود، ولا تكتبي على العلامات السوداء.';
    txt(ins, 188, 57, 3, 400, 'right', '#333');
    ctx.save(); ctx.fillStyle = '#26262b'; ctx.beginPath(); ctx.arc(28 * S, 57 * S, 2.05 * S, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    txt('✓', 33, 57, 3.2, 700, 'left', '#2f7d4f', 'ltr');
    bubble(42, 57, null);
    ctx.save(); ctx.strokeStyle = '#26262b'; ctx.lineWidth = 0.5 * S; ctx.beginPath(); ctx.moveTo(40.8 * S, 58 * S); ctx.lineTo(43.2 * S, 56 * S); ctx.stroke(); ctx.restore();
    txt('✗', 47, 57, 3.2, 700, 'left', '#b3402e', 'ltr');
    ctx.save(); ctx.strokeStyle = '#bbb'; ctx.lineWidth = 0.2 * S; ctx.beginPath(); ctx.moveTo(18 * S, 61.6 * S); ctx.lineTo(192 * S, 61.6 * S); ctx.stroke(); ctx.restore();
    var fill = o.fill || null;
    lay.items.forEach(function (it) {
      var f = fill ? fill[it.n - 1] : undefined;
      if (it.type === 'num') {
        frame(it.frame.x, it.frame.y, it.frame.w, it.frame.h, 1.6, 0.2, '#999');
        txt((lang === 'en' ? 'Q' : 'س ') + T.num(it.n, lang), it.label.x, it.label.y + 0.4, 3.2, 700, 'center');
        it.boxes.forEach(function (b, d) {
          frame(b.x, b.y, b.w, b.h, 0.6, 0.2, '#555');
          if (typeof f === 'string' && f.length) {
            var ch = f.length >= it.digits ? f.charAt(d) : (d >= it.digits - f.length ? f.charAt(d - (it.digits - f.length)) : '');
            if (ch) txt(ch, b.x + b.w / 2, b.y + b.h / 2 + 0.2, 4, 500, 'center', '#3a3a5a', 'ltr');
          }
        });
        it.cols.forEach(function (col, d) {
          col.forEach(function (b, v) { bubble(b.cx, b.cy, T.num(v, lang)); });
          if (typeof f === 'string' && f.length) {
            var pos = d - (it.digits - f.length);
            if (pos >= 0 && pos < f.length) { var dv = +f.charAt(pos); mark(col[dv].cx, col[dv].cy); }
          }
        });
        return;
      }
      txt(T.num(it.n, lang), it.label.x, it.label.y + 0.2, 3.3, 600, 'center', '#111', 'ltr');
      it.bubbles.forEach(function (b, j) {
        var lab = it.type === 'tf' ? (lang === 'en' ? ['T', 'F'][j] : ['ص', 'خ'][j]) : let_[j];
        bubble(b.cx, b.cy, lab);
      });
      if (f != null && f !== '') {
        if (Array.isArray(f)) f.forEach(function (m) { mark(it.bubbles[m.i].cx, it.bubbles[m.i].cy, m.s); });
        else if (f >= 0 && it.bubbles[f]) mark(it.bubbles[f].cx, it.bubbles[f].cy);
      }
    });
    ctx.restore();
  }
  function canvas(S, o) {
    var c = document.createElement('canvas');
    c.width = Math.round(L.A4.w * S); c.height = Math.round(L.A4.h * S);
    draw(c.getContext('2d'), S, o);
    return c;
  }
  root.QISSheet = { draw: draw, canvas: canvas, letters: letters };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var T = root.QISText, L = root.QISLayout, C = root.QISCore, Sheet = root.QISSheet;
  var ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
  var X0 = 12, X1 = 198, W = 186, TOP = 10, BOTTOM = 279;
  function marksWord(n, en) {
    var v = C.fmt(n);
    if (en) return v + (n === 1 ? ' mark' : ' marks');
    if (n === 1) return 'درجة واحدة';
    if (n === 2) return 'درجتان';
    return T.ar(v) + (n >= 3 && n <= 10 ? ' درجات' : ' درجة');
  }
  function plan(ctx, exam, school, S, images) {
    school = school || {}; images = images || {};
    var en = exam.lang === 'en', rtl = !en, dir = rtl ? 'rtl' : 'ltr', quiz = exam.kind === 'quiz';
    var let_ = Sheet.letters(en ? 'en' : 'ar'), blocks = [], model = { pages: [], S: S, count: 1 };
    var spec = L.flatten(exam), nOf = {};
    spec.forEach(function (t) { nOf[t.sid + '/' + t.iid] = t.n; });
    var secs = exam.sections || [], total = C.totalMarks(exam);
    function rich(str, wmm, size, weight, d) { return T.layout(ctx, str, { w: wmm * S, size: size * S, weight: weight, dir: d || dir }); }
    function sx(off) { return rtl ? X1 - off : X0 + off; }            // نقطة تبعد off عن حافة البداية
    function ex(off) { return rtl ? X0 + off : X1 - off; }            // نقطة تبعد off عن حافة النهاية
    function put(c, lay, off, y, color) { T.draw(c, lay, sx(off) * S, y * S, color); }
    function line(c, s, x, y, size, weight, align, color, d) { return T.line(c, s, x * S, y * S, { size: size * S, weight: weight, align: align, color: color, dir: d }); }
    function frame(c, x, y, w, h, r, lw, color, fill) {
      c.save(); c.beginPath();
      var X = x * S, Y = y * S, Wd = w * S, H = h * S, rr = (r || 0) * S;
      c.moveTo(X + rr, Y); c.arcTo(X + Wd, Y, X + Wd, Y + H, rr); c.arcTo(X + Wd, Y + H, X, Y + H, rr); c.arcTo(X, Y + H, X, Y, rr); c.arcTo(X, Y, X + Wd, Y, rr); c.closePath();
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (lw !== 0) { c.strokeStyle = color || '#222'; c.lineWidth = (lw || 0.3) * S; c.stroke(); }
      c.restore();
    }
    function rule(c, x0, y0, x1, y1, lw, color, dash) {
      c.save(); c.strokeStyle = color || '#222'; c.lineWidth = (lw || 0.25) * S; if (dash) c.setLineDash([dash * S, dash * S]);
      c.beginPath(); c.moveTo(x0 * S, y0 * S); c.lineTo(x1 * S, y1 * S); c.stroke(); c.restore();
    }
    function img(c, ref, cx, top, maxW, maxH) {
      var im = images[ref];
      if (!im || !im.width) return 0;
      var k = Math.min(maxW / im.width, maxH / im.height), w = im.width * k, h = im.height * k;
      try { c.drawImage(im, (cx - w / 2) * S, top * S, w * S, h * S); } catch (e) {}
      return h;
    }
    function imgSize(ref, maxW, maxH) {
      var im = images[ref];
      if (!im || !im.width) return null;
      var k = Math.min(maxW / im.width, maxH / im.height);
      return { w: im.width * k, h: im.height * k };
    }
    var HH = 31, nSec = Math.min(secs.length, 8);
    var headH = HH + 2 + 9 + 2 + 9 + (quiz ? 3 : 2 + 18.6 + 1.5 + 7 + 2) + (spec.length ? 6 : 0);
    blocks.push({ h: headH, draw: function (c, y) {
      frame(c, X0, y, W, HH, 2, 0.3);
      var right = [school.country || 'المملكة العربية السعودية', school.ministry || 'وزارة التعليم', school.dept, school.office, school.name].filter(Boolean);
      var pr = Math.min(5.5, (HH - 4) / right.length), yr = y + (HH - pr * right.length) / 2 + pr / 2;
      right.forEach(function (s, i) { line(c, T.fit(c, s, 64 * S, 3.4 * S, 600), X1 - 4, yr + i * pr, 3.4, 600, 'right', '#111', 'rtl'); });
      var left = [['المادة', exam.subject], ['الصف', exam.grade], ['الزمن', exam.duration], ['التاريخ', exam.dateText], ['عدد الصفحات', T.ar(model.count)]]
        .filter(function (p) { return p[1]; });
      var pl = Math.min(5.5, (HH - 4) / Math.max(1, left.length)), yl = y + (HH - pl * left.length) / 2 + pl / 2;
      left.forEach(function (p, i) { line(c, T.fit(c, p[0] + ': ' + p[1], 58 * S, 3.4 * S, 600), X0 + 62, yl + i * pl, 3.4, 600, 'right', '#111', 'rtl'); });
      var a = imgSize(school.logoMoe, 40, 25), b = imgSize(school.logoSchool, 24, 22);
      if (a && b) { img(c, school.logoMoe, 105 + 13, y + (HH - a.h) / 2, 40, 25); img(c, school.logoSchool, 105 - 24, y + (HH - b.h) / 2, 24, 22); }
      else if (a) img(c, school.logoMoe, 105, y + (HH - a.h) / 2, 40, 25);
      else if (b) img(c, school.logoSchool, 105, y + (HH - b.h) / 2, 24, 22);
      var y2 = y + HH + 2;
      frame(c, X0, y2, W, 9, 1.5, 0.3, '#222', '#efefef');
      var title = exam.title || ((C.KINDS[exam.kind] || 'اختبار') + (exam.subject ? ' — ' + exam.subject : ''));
      var sub = 'الفصل الدراسي ' + (exam.term || 'الأول') + (exam.kind === 'final' ? ' (الدور ' + (exam.round || 'الأول') + ')' : '') + (school.year ? ' — العام ' + school.year : '');
      var full = title + '  |  ' + sub, size = 4.1;
      while (size > 2.9 && T.width(c, full, size * S, 700) > (W - 8) * S) size -= 0.15;
      line(c, T.fit(c, full, (W - 6) * S, size * S, 700), 105, y2 + 4.6, size, 700, 'center', '#111', 'rtl');
      var y3 = y2 + 11;
      frame(c, X0, y3, W, 9, 1.5, 0.3);
      var my = y3 + 4.7, w1 = line(c, 'اسم الطالبة:', X1 - 4, my, 3.5, 600, 'right', '#111', 'rtl') / S;
      var nameEnd = quiz ? X0 + 78 : X0 + 88;
      rule(c, X1 - 5 - w1, my + 1.9, nameEnd, my + 1.9, 0.2, '#555', 0.6);
      var w2 = line(c, 'الشعبة:', nameEnd - 3, my, 3.5, 600, 'right', '#111', 'rtl') / S;
      var clsEnd = quiz ? X0 + 46 : X0 + 52;
      rule(c, nameEnd - 4 - w2, my + 1.9, clsEnd, my + 1.9, 0.2, '#555', 0.6);
      if (quiz) {
        var w3 = line(c, 'الدرجة:', clsEnd - 3, my, 3.5, 600, 'right', '#111', 'rtl') / S;
        frame(c, X0 + 3, y3 + 1.4, clsEnd - 6 - w3 - (X0 + 3), 6.2, 1, 0.25, '#333');
        line(c, T.ar(C.fmt(total)) + ' /', X0 + 5, my, 3.6, 700, 'left', '#111', 'rtl');
      } else {
        var w4 = line(c, 'رقم الجلوس:', clsEnd - 3, my, 3.5, 600, 'right', '#111', 'rtl') / S;
        rule(c, clsEnd - 4 - w4, my + 1.9, X0 + 4, my + 1.9, 0.2, '#555', 0.6);
      }
      var y4 = y3 + (quiz ? 12 : 11);
      if (!quiz) {
        var labW = 32, colW = (W - labW) / (nSec + 1), rh = 6.2, r, k;
        frame(c, X0, y4, W, rh * 3, 1.2, 0.3);
        rule(c, X0, y4 + rh, X1, y4 + rh, 0.2); rule(c, X0, y4 + rh * 2, X1, y4 + rh * 2, 0.2);
        rule(c, X1 - labW, y4, X1 - labW, y4 + rh * 3, 0.2);
        for (k = 1; k <= nSec; k++) rule(c, X1 - labW - colW * k, y4, X1 - labW - colW * k, y4 + rh * 3, 0.2);
        c.save(); c.fillStyle = '#efefef'; c.fillRect((X1 - labW) * S, (y4 + 0.15) * S, (labW - 0.15) * S, (rh * 3 - 0.3) * S); c.restore();
        ['السؤال', 'الدرجة الكاملة', 'درجة الطالبة'].forEach(function (s, i) { line(c, s, X1 - labW / 2, y4 + rh * (i + 0.5) + 0.2, 3.2, 600, 'center', '#111', 'rtl'); });
        for (k = 0; k <= nSec; k++) {
          var cx = X1 - labW - colW * (k + 0.5), last = k === nSec;
          line(c, last ? 'المجموع' : (ORD[k] || T.ar(k + 1)), cx, y4 + rh * 0.5 + 0.2, 3.2, last ? 700 : 600, 'center', '#111', 'rtl');
          line(c, T.ar(C.fmt(last ? total : C.secMarks(secs[k]))), cx, y4 + rh * 1.5 + 0.2, 3.4, 700, 'center', '#111', 'rtl');
        }
        r = y4 + rh * 3 + 1.5 + 3.8;
        var third = W / 3;
        ['المصححة', 'المراجعة', 'المدققة'].forEach(function (s, i) {
          var xr = X1 - third * i - 2, wl = line(c, s + ':', xr, r, 3.3, 600, 'right', '#111', 'rtl') / S;
          rule(c, xr - wl - 1, r + 1.8, xr - third + 6, r + 1.8, 0.2, '#555', 0.6);
        });
        y4 = r + 5.2;
      }
      if (spec.length) {
        var note = en ? 'Note: answers to items (1) to (' + spec.length + ') are filled in on the attached answer sheet.'
          : 'تنبيه: إجابات الفقرات من (١) إلى (' + T.ar(spec.length) + ') تُظلَّل في ورقة الإجابة المرفقة.';
        line(c, note, sx(1), y4 + 2.2, 3.1, 500, rtl ? 'right' : 'left', '#333', dir);
      }
    } });
    var NW = 9;
    function numLay(s) { return rich(s, NW, 4.1, 700); }
    secs.forEach(function (sec, si) {
      var sm = C.secMarks(sec);
      var head = (en ? 'Question ' + (si + 1) + ': ' : 'السؤال ' + (ORD[si] || T.ar(si + 1)) + ': ') + (sec.title || '');
      var hl = rich(head, W - 30, 4.2, 700);
      blocks.push({ h: hl.h / S + 4.5, keep: true, draw: function (c, y) {
        put(c, hl, 0, y + 2.5);
        frame(c, rtl ? X0 : X1 - 26, y + 2.3, 26, 7, 1.4, 0.3, '#222', '#f4f4f4');
        line(c, marksWord(sm, en), (rtl ? X0 : X1 - 26) + 13, y + 6, 3.2, 700, 'center', '#111', dir);
      } });
      if (sec.type === 'match') { blocks.push(matchBlock(sec)); return; }
      (sec.items || []).forEach(function (it, ii) {
        var n = nOf[sec.id + '/' + it.id];
        if (sec.type === 'mcq') blocks.push(mcqBlock(it, n));
        else if (sec.type === 'tf') blocks.push(simpleBlock(it, n));
        else if (sec.type === 'num') blocks.push(numBlock(it, n));
        else blocks.push(essayBlock(it, ii));
      });
    });
    function mcqBlock(it, n) {
      var nl = numLay(T.num(n, en ? 'en' : 'ar') + '-'), tl = rich(it.text, W - NW, 4.1, 500), opts = it.opts || [];
      var isz = it.img ? imgSize(it.img, 70, 45) : null;
      var avail = W - NW, maxW = 0;
      opts.forEach(function (o) { var l = T.layout(ctx, o, { w: 9999, size: 3.9 * S, weight: 400, dir: dir }); maxW = Math.max(maxW, l.maxW / S); });
      var cols = opts.length <= 2 ? opts.length : 4;
      if (opts.length === 3) cols = 3; if (opts.length === 5) cols = 5;
      if (maxW + 9 > avail / cols) cols = opts.length > 2 ? 2 : 1;
      if (maxW + 9 > avail / cols) cols = 1;
      var cw = avail / cols, ol = opts.map(function (o) { return rich(o, cw - 9, 3.9, 400); });
      var ll = opts.map(function (o, j) { return rich(let_[j] + ')', 7, 3.9, 700); });
      var rows = [], r;
      for (r = 0; r * cols < opts.length; r++) { var hh = 0; for (var k = 0; k < cols && r * cols + k < opts.length; k++) hh = Math.max(hh, ol[r * cols + k].h / S); rows.push(hh); }
      var h = tl.h / S + (isz ? isz.h + 2 : 0) + rows.reduce(function (a, b) { return a + b; }, 0) + 2.4;
      return { h: h, draw: function (c, y) {
        put(c, nl, 0, y); put(c, tl, NW, y);
        var yy = y + tl.h / S;
        if (isz) { img(c, it.img, 105, yy + 0.5, 70, 45); yy += isz.h + 2; }
        opts.forEach(function (o, j) {
          var rr = Math.floor(j / cols), cc = j % cols, top = yy;
          for (var q = 0; q < rr; q++) top += rows[q];
          put(c, ll[j], NW + cc * cw, top); put(c, ol[j], NW + cc * cw + 7, top);
        });
      } };
    }
    function simpleBlock(it, n) {
      var nl = numLay(T.num(n, en ? 'en' : 'ar') + '-'), tl = rich(it.text, W - NW, 4.1, 500);
      return { h: tl.h / S + 1.6, draw: function (c, y) { put(c, nl, 0, y); put(c, tl, NW, y); } };
    }
    function numBlock(it, n) {
      var nl = numLay(T.num(n, en ? 'en' : 'ar') + '-'), tl = rich(it.text, W - NW, 4.1, 500), d = Math.max(1, Math.min(5, +it.digits || 3));
      var isz = it.img ? imgSize(it.img, 70, 45) : null;
      return { h: tl.h / S + (isz ? isz.h + 2 : 0) + 10.5, draw: function (c, y) {
        put(c, nl, 0, y); put(c, tl, NW, y);
        var yy = y + tl.h / S;
        if (isz) { img(c, it.img, 105, yy + 0.5, 70, 45); yy += isz.h + 2; }
        var lab = en ? 'Answer:' : 'الناتج:', x = sx(NW);
        var lw = line(c, lab, x, yy + 4.5, 3.7, 600, rtl ? 'right' : 'left', '#111', dir) / S;
        var bx = rtl ? x - lw - 3 - d * 7.5 : x + lw + 3;
        for (var k = 0; k < d; k++) frame(c, bx + k * 7.5, yy + 1, 6.6, 7, 0.8, 0.25, '#333');
      } };
    }
    function essayBlock(it, ii) {
      var mk = +it.marks || 0, lines = Math.max(0, Math.min(30, +it.lines || 0));
      var lab = en ? '(' + String.fromCharCode(97 + ii) + ')' : '(' + (let_[ii] || T.ar(ii + 1)) + ')';
      var nl = numLay(lab), tl = rich(it.text, W - NW - 26, 4.1, 500), isz = it.img ? imgSize(it.img, 90, 55) : null;
      var h = Math.max(tl.h / S, 7) + (isz ? isz.h + 2 : 0) + lines * 8.6 + 3;
      return { h: h, draw: function (c, y) {
        put(c, nl, 0, y); put(c, tl, NW, y);
        line(c, '(' + marksWord(mk, en) + ')', ex(0), y + 3.2, 3.1, 600, rtl ? 'left' : 'right', '#333', dir);
        var yy = y + Math.max(tl.h / S, 7);
        if (isz) { img(c, it.img, 105, yy + 0.5, 90, 55); yy += isz.h + 2; }
        for (var k = 1; k <= lines; k++) rule(c, X0 + 2, yy + k * 8.6 - 1.5, X1 - 2, yy + k * 8.6 - 1.5, 0.18, '#aaa');
      } };
    }
    function matchBlock(sec) {
      var wa = W * 0.56, wb = W * 0.4, gap = W * 0.04, opts = sec.options || [];
      var A = (sec.items || []).map(function (it) {
        return { nl: numLay(T.num(nOf[sec.id + '/' + it.id], en ? 'en' : 'ar') + '-'), tl: rich(it.text, wa - NW - 2, 4, 500) };
      });
      var B = opts.map(function (o, j) { return { ll: rich(let_[j] + ')', 7, 4, 700), tl: rich(o, wb - 9, 4, 500) }; });
      var ha = A.reduce(function (s, a) { return s + a.tl.h / S + 0.8; }, 0), hb = B.reduce(function (s, b) { return s + b.tl.h / S + 0.8; }, 0);
      var body = Math.max(ha, hb);
      return { h: 8 + body + 3.5, draw: function (c, y) {
        frame(c, rtl ? X1 - wa : X0, y, wa, 7 + body + 1.5, 1.4, 0.25, '#555');
        frame(c, rtl ? X0 : X1 - wb, y, wb, 7 + body + 1.5, 1.4, 0.25, '#555');
        line(c, en ? 'Column (A)' : 'العمود (أ)', (rtl ? X1 - wa / 2 : X0 + wa / 2), y + 3.8, 3.5, 700, 'center', '#111', dir);
        line(c, en ? 'Column (B)' : 'العمود (ب)', (rtl ? X0 + wb / 2 : X1 - wb / 2), y + 3.8, 3.5, 700, 'center', '#111', dir);
        rule(c, rtl ? X1 - wa : X0, y + 7, rtl ? X1 : X0 + wa, y + 7, 0.2, '#777');
        rule(c, rtl ? X0 : X1 - wb, y + 7, rtl ? X0 + wb : X1, y + 7, 0.2, '#777');
        var ya = y + 7.6, yb = y + 7.6;
        A.forEach(function (a) { put(c, a.nl, 1.5, ya); put(c, a.tl, NW + 1.5, ya); ya += a.tl.h / S + 0.8; });
        B.forEach(function (b) { put(c, b.ll, wa + gap + 1.5, yb); put(c, b.tl, wa + gap + 8.5, yb); yb += b.tl.h / S + 0.8; });
      } };
    }
    blocks.push({ h: 15, draw: function (c, y) {
      line(c, en ? 'End of questions — Good luck' : 'انتهت الأسئلة ،، مع تمنياتي لكنّ بالتوفيق والنجاح', 105, y + 6.5, 4, 700, 'center', '#111', dir);
      if (exam.teacher) line(c, (en ? 'Teacher: ' : 'معلمة المادة: ') + exam.teacher, 105, y + 12.3, 3.5, 600, 'center', '#222', dir);
    } });
    var pages = [[]], y = TOP;
    blocks.forEach(function (b, i) {
      var need = b.h + (b.keep && blocks[i + 1] ? Math.min(blocks[i + 1].h, 60) : 0);
      if (y + need > BOTTOM && pages[pages.length - 1].length) { pages.push([]); y = TOP + 2; }
      pages[pages.length - 1].push({ b: b, y: y });
      y += b.h;
    });
    model.pages = pages; model.count = pages.length;
    model.footer = function (c, i) {
      rule(c, X0, 283, X1, 283, 0.25, '#444');
      line(c, en ? 'Page ' + (i + 1) + ' of ' + pages.length : 'صفحة ' + T.ar(i + 1) + ' من ' + T.ar(pages.length), sx(0), 287.3, 3.1, 600, rtl ? 'right' : 'left', '#222', dir);
      if (i < pages.length - 1) line(c, en ? 'Continued →' : 'يتبع ←', 105, 287.3, 3.3, 700, 'center', '#222', dir);
      line(c, 'قِس © أثر | ن' + T.ar(exam.version || 1) + ' | \u2066' + ('000' + (exam.num || 0)).slice(-4) + '\u2069', ex(0), 287.3, 2.6, 500, rtl ? 'left' : 'right', '#9a8566', 'rtl');
    };
    return model;
  }
  function drawPage(ctx, model, i) {
    var S = model.S;
    ctx.save(); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 210 * S, 297 * S); ctx.restore();
    (model.pages[i] || []).forEach(function (p) { p.b.draw(ctx, p.y); });
    model.footer(ctx, i);
  }
  root.QISPaper = { plan: plan, drawPage: drawPage, marksWord: marksWord };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  function enc(s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; }
  function build(pages, title) {
    var chunks = [], offsets = [], pos = 0;
    function put(x) { var b = typeof x === 'string' ? enc(x) : x; chunks.push(b); pos += b.length; }
    function obj(n, body) { offsets[n] = pos; put(n + ' 0 obj\n' + body + '\nendobj\n'); }
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    var n = pages.length, kids = [], i;
    for (i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');
    var PW = 595.28, PH = 841.89;
    for (i = 0; i < n; i++) {
      var pg = 3 + i * 3, ct = pg + 1, im = pg + 2, p = pages[i];
      obj(pg, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im' + i + ' ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
      var stream = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im' + i + ' Do Q';
      obj(ct, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
      offsets[im] = pos;
      put(im + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.bytes.length + ' >>\nstream\n');
      put(p.bytes);
      put('\nendstream\nendobj\n');
    }
    var info = 3 + n * 3;
    obj(info, '<< /Producer (Qis - Athar) /Creator (Qis \\(c\\) 2026 Laila Al-Hayek - Athar. All rights reserved.) >>');
    var count = info + 1, xref = pos, x = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
    for (i = 1; i < count; i++) { var o = String(offsets[i]); while (o.length < 10) o = '0' + o; x += o + ' 00000 n \n'; }
    put(x + 'trailer\n<< /Size ' + count + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(pos), at = 0;
    chunks.forEach(function (c) { out.set(c, at); at += c.length; });
    return out;
  }
  function canvasJpeg(canvas, q) {
    return new Promise(function (res, rej) {
      canvas.toBlob(function (b) {
        if (!b) return rej(new Error('تعذّر تحويل الصفحة إلى صورة'));
        b.arrayBuffer().then(function (buf) { res({ bytes: new Uint8Array(buf), w: canvas.width, h: canvas.height }); }, rej);
      }, 'image/jpeg', q || 0.9);
    });
  }
  root.QISPdf = { build: build, canvasJpeg: canvasJpeg };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var L = root.QISLayout;
  function toGray(rgba, n) {
    var g = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }
  function shrink(g, w, h, f) {
    if (f <= 1) return { g: g, w: w, h: h };
    var W = Math.floor(w / f), H = Math.floor(h / f), o = new Uint8Array(W * H), a = f * f;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var s = 0, by = y * f, bx = x * f;
        for (var dy = 0; dy < f; dy++) { var p = (by + dy) * w + bx; for (var dx = 0; dx < f; dx++) s += g[p + dx]; }
        o[y * W + x] = (s / a) | 0;
      }
    }
    return { g: o, w: W, h: H };
  }
  function adaptive(g, w, h, win, k) {
    var W1 = w + 1, I = new Float64Array(W1 * (h + 1)), x, y;
    for (y = 0; y < h; y++) {
      var rs = 0;
      for (x = 0; x < w; x++) { rs += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + rs; }
    }
    var r = win >> 1, out = new Uint8Array(w * h);
    for (y = 0; y < h; y++) {
      var y0 = y - r < 0 ? 0 : y - r, y1 = y + r >= h ? h - 1 : y + r;
      for (x = 0; x < w; x++) {
        var x0 = x - r < 0 ? 0 : x - r, x1 = x + r >= w ? w - 1 : x + r;
        var cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
        var sum = I[(y1 + 1) * W1 + x1 + 1] - I[y0 * W1 + x1 + 1] - I[(y1 + 1) * W1 + x0] + I[y0 * W1 + x0];
        out[y * w + x] = g[y * w + x] * cnt < sum * k ? 1 : 0;
      }
    }
    return out;
  }
  function components(bin, w, h, minA, maxA) {
    var seen = new Uint8Array(w * h), out = [], stack = [];
    for (var i0 = 0; i0 < w * h; i0++) {
      if (!bin[i0] || seen[i0]) continue;
      var area = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0;
      stack.length = 0; stack.push(i0); seen[i0] = 1;
      while (stack.length) {
        var i = stack.pop(), x = i % w, y = (i - x) / w;
        area++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && bin[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
        if (x < w - 1 && bin[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
        if (y > 0 && bin[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
        if (y < h - 1 && bin[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
      }
      if (area >= minA && area <= maxA) out.push({ area: area, x0: x0, x1: x1, y0: y0, y1: y1, cx: sx / area, cy: sy / area });
    }
    return out;
  }
  function findFiducials(gray, w, h) {
    var f = Math.max(1, Math.round(Math.max(w, h) / 1200));
    var s = shrink(gray, w, h, f), M = Math.max(s.w, s.h);
    var win = Math.max(31, Math.round(M / 9) | 1);
    var bin = adaptive(s.g, s.w, s.h, win, 0.72);
    var smin = M * 0.008, smax = M * 0.065;
    var comps = components(bin, s.w, s.h, smin * smin * 0.6, smax * smax);
    var cands = comps.filter(function (c) {
      var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
      if (bw < smin || bh < smin || bw > smax || bh > smax) return false;
      var ar = bw / bh;
      if (ar < 0.6 || ar > 1.67) return false;
      return c.area / (bw * bh) >= 0.62;
    });
    if (cands.length < 4) return null;
    cands.sort(function (a, b) { return b.area - a.area; });
    var ref = cands[3].area;
    var keep = cands.filter(function (c) { return c.area >= ref * 0.5; });
    function ext(fn) { var best = keep[0], bv = fn(best); for (var i = 1; i < keep.length; i++) { var v = fn(keep[i]); if (v > bv) { bv = v; best = keep[i]; } } return best; }
    var tl = ext(function (c) { return -(c.cx + c.cy); }), br = ext(function (c) { return c.cx + c.cy; });
    var tr = ext(function (c) { return c.cx - c.cy; }), bl = ext(function (c) { return c.cy - c.cx; });
    var q = [tl, tr, br, bl];
    for (var a = 0; a < 4; a++) for (var b = a + 1; b < 4; b++) if (q[a] === q[b]) return null;
    return q.map(function (c) { return [(c.cx + 0.5) * f - 0.5, (c.cy + 0.5) * f - 0.5]; });
  }
  function homography(src, dst) {
    var A = [], i, j, k;
    for (i = 0; i < 4; i++) {
      var X = src[i][0], Y = src[i][1], x = dst[i][0], y = dst[i][1];
      A.push([X, Y, 1, 0, 0, 0, -x * X, -x * Y, x]);
      A.push([0, 0, 0, X, Y, 1, -y * X, -y * Y, y]);
    }
    for (i = 0; i < 8; i++) {
      var p = i;
      for (j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      if (Math.abs(A[p][i]) < 1e-12) return null;
      var t = A[i]; A[i] = A[p]; A[p] = t;
      for (j = i + 1; j < 8; j++) { var m = A[j][i] / A[i][i]; for (k = i; k < 9; k++) A[j][k] -= m * A[i][k]; }
    }
    var hh = new Array(9);
    for (i = 7; i >= 0; i--) { var sum = A[i][8]; for (k = i + 1; k < 8; k++) sum -= A[i][k] * hh[k]; hh[i] = sum / A[i][i]; }
    hh[8] = 1;
    return hh;
  }
  function mapPt(H, X, Y) { var d = H[6] * X + H[7] * Y + 1; return [(H[0] * X + H[1] * Y + H[2]) / d, (H[3] * X + H[4] * Y + H[5]) / d]; }
  function disk(g, w, h, cx, cy, r) {
    var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
    var y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
    var s = 0, n = 0, r2 = r * r;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r2) { s += g[y * w + x]; n++; }
    }
    return n ? s / n : 255;
  }
  function makeCtx(gray, w, h, H) {
    var a = mapPt(H, 12, 12), b = mapPt(H, 198, 12), c = mapPt(H, 12, 285);
    var pxmm = (Math.hypot(b[0] - a[0], b[1] - a[1]) / 186 + Math.hypot(c[0] - a[0], c[1] - a[1]) / 273) / 2;
    var K = L.FID.pts.map(function (p) { var m = mapPt(H, p[0], p[1]); return disk(gray, w, h, m[0], m[1], 2.2 * pxmm); });
    var W = L.WHITE.map(function (p) { var m = mapPt(H, p[0], p[1]); return disk(gray, w, h, m[0], m[1], 2 * pxmm); });
    function bil(v, X, Y) {
      var u = Math.min(1, Math.max(0, (X - 12) / 186)), t = Math.min(1, Math.max(0, (Y - 12) / 273));
      return (v[0] * (1 - u) + v[1] * u) * (1 - t) + (v[3] * (1 - u) + v[2] * u) * t;
    }
    return {
      gray: gray, w: w, h: h, H: H, pxmm: pxmm, K: K, W: W,
      dark: function (X, Y, rmm) {
        var m = mapPt(H, X, Y), v = disk(gray, w, h, m[0], m[1], Math.max(1, rmm * pxmm));
        var wl = bil(W, X, Y), kl = bil(K, X, Y), span = wl - kl;
        if (span < 25) span = 25;
        var n = (wl - v) / span;
        return n < 0 ? 0 : n > 1.2 ? 1.2 : n;
      }
    };
  }
  function readStrip(ctx) {
    var S = L.STRIP, bits = [];
    for (var i = 0; i < S.n; i++) bits.push(ctx.dark(S.x0 + i * S.pitch, S.y, 0.9) > 0.5 ? 1 : 0);
    return bits;
  }
  function locate(gray, w, h) {
    var q = findFiducials(gray, w, h);
    if (!q) return { ok: false, why: 'fiducials' };
    var best = null;
    for (var r = 0; r < 4; r++) {
      var dst = [q[r % 4], q[(r + 1) % 4], q[(r + 2) % 4], q[(r + 3) % 4]];
      var H = homography(L.FID.pts, dst);
      if (!H) continue;
      var ctx = makeCtx(gray, w, h, H);
      if (ctx.pxmm < 2) continue;
      var code = L.decodeBits(readStrip(ctx));
      var bar = ctx.dark(L.BAR.cx, L.BAR.cy, 0.9);
      var cand = { rot: r, code: code, bar: bar, ctx: ctx };
      if (code) { best = cand; break; }
      if (!best || cand.bar > best.bar) best = cand;
    }
    if (!best) return { ok: false, why: 'geometry' };
    if (!best.code && best.bar < 0.5) return { ok: false, why: 'notsheet' };
    var contrast = (best.ctx.W[0] + best.ctx.W[1] + best.ctx.W[2] + best.ctx.W[3] - best.ctx.K[0] - best.ctx.K[1] - best.ctx.K[2] - best.ctx.K[3]) / 4;
    return { ok: true, rot: best.rot, code: best.code, ctx: best.ctx, pxmm: best.ctx.pxmm, contrast: contrast };
  }
  var T1 = 0.45, T0 = 0.25;
  function decide(scores) {
    var filled = [], maybe = [], i;
    for (i = 0; i < scores.length; i++) { if (scores[i] >= T1) filled.push(i); else if (scores[i] >= T0) maybe.push(i); }
    if (filled.length === 1) return { ans: filled[0], flag: maybe.length ? 'check' : '' };
    if (filled.length === 0) {
      if (maybe.length === 1) return { ans: maybe[0], flag: 'light' };
      if (!maybe.length) return { ans: -1, flag: 'blank' };
      return { ans: -2, flag: 'multi' };
    }
    filled.sort(function (a, b) { return scores[b] - scores[a]; });
    if (filled.length === 2 && scores[filled[0]] - scores[filled[1]] >= 0.28) return { ans: filled[0], flag: 'check' };
    return { ans: -2, flag: 'multi' };
  }
  function readSheet(ctx, layout) {
    var answers = [], flags = [], r = L.BUB.sample, n = layout.count || layout.items.length, k;
    for (k = 0; k < n; k++) { answers.push(-1); flags.push('blank'); }
    layout.items.forEach(function (it) {
      var at = it.n - 1;
      if (it.type === 'num') {
        var digits = [], bad = '';
        it.cols.forEach(function (col) {
          var d = decide(col.map(function (b) { return ctx.dark(b.cx, b.cy, r); }));
          digits.push(d.ans);
          if (d.ans === -2) bad = 'multi'; else if (d.flag === 'check' || d.flag === 'light') bad = bad || d.flag;
        });
        var a = 0, z = digits.length - 1;
        while (a <= z && digits[a] === -1) a++;
        while (z >= a && digits[z] === -1) z--;
        if (bad === 'multi') { answers[at] = null; flags[at] = 'multi'; return; }
        if (a > z) { answers[at] = ''; flags[at] = 'blank'; return; }
        var str = '';
        for (var i = a; i <= z; i++) { if (digits[i] < 0) { bad = 'gap'; str += '?'; } else str += digits[i]; }
        if (bad === 'gap') { answers[at] = null; flags[at] = 'gap'; return; }
        answers[at] = str; flags[at] = bad;
      } else {
        var d2 = decide(it.bubbles.map(function (b) { return ctx.dark(b.cx, b.cy, r); }));
        answers[at] = d2.ans; flags[at] = d2.flag;
      }
    });
    return { answers: answers, flags: flags };
  }
  function warp(ctx, rect, outW) {
    var outH = Math.max(1, Math.round(outW * rect.h / rect.w)), data = new Uint8ClampedArray(outW * outH * 4);
    var g = ctx.gray, w = ctx.w, h = ctx.h;
    for (var y = 0; y < outH; y++) for (var x = 0; x < outW; x++) {
      var m = mapPt(ctx.H, rect.x + (x + 0.5) / outW * rect.w, rect.y + (y + 0.5) / outH * rect.h);
      var px = Math.round(m[0]), py = Math.round(m[1]);
      var v = (px >= 0 && py >= 0 && px < w && py < h) ? g[py * w + px] : 255, o = (y * outW + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
    }
    return { w: outW, h: outH, data: data };
  }
  function scannerLike(loc, w, h) {
    var H = loc.ctx.H, c = [[0, 0], [L.A4.w, 0], [L.A4.w, L.A4.h], [0, L.A4.h]].map(function (p) { return mapPt(H, p[0], p[1]); });
    function d(a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); }
    var top = d(c[0], c[1]), bot = d(c[3], c[2]), left = d(c[0], c[3]), right = d(c[1], c[2]);
    var persp = Math.max(Math.abs(top - bot) / Math.max(top, bot), Math.abs(left - right) / Math.max(left, right));
    var v1 = [c[1][0] - c[0][0], c[1][1] - c[0][1]], v2 = [c[3][0] - c[0][0], c[3][1] - c[0][1]];
    var ang = Math.abs(Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (top * left)))) * 180 / Math.PI - 90);
    var area = 0, i;
    for (i = 0; i < 4; i++) { var a = c[i], b = c[(i + 1) % 4]; area += a[0] * b[1] - b[0] * a[1]; }
    var cover = Math.abs(area) / 2 / (w * h);
    var t = Math.abs(Math.atan2(v1[1], v1[0]) * 180 / Math.PI) % 90; t = Math.min(t, 90 - t);
    var ratio = ((top + bot) / 2) / ((left + right) / 2);
    return { ok: persp < 0.03 && ang < 1.6 && cover > 0.72 && t < 9 && Math.abs(ratio - L.A4.w / L.A4.h) < 0.03,
      persp: persp, ang: ang, cover: cover, tilt: t, ratio: ratio };
  }
  root.QISOMR = { toGray: toGray, locate: locate, readSheet: readSheet, warp: warp, decide: decide, scannerLike: scannerLike,
    _: { findFiducials: findFiducials, homography: homography, mapPt: mapPt } };
})(typeof window !== 'undefined' ? window : globalThis);

(function (root) {
  'use strict';
  var C = root.QISCore;
  var S = { mode: 'boot', school: null, schoolLoaded: false, classes: {}, exams: {}, sheets: {}, resultDocs: {}, loaded: {},
    slow: false, canWrite: true, canUpload: false, error: '' };
  var subs = [], db = null, assets = null, downloadsP = null, queue = {}, dirty = {}, LS = 'qis:v1', localAssets = {}, imgCache = {}, lsTimer = null;
  var META = ['status', 'note', 'spec', 'sentAt', 'approvedAt', 'printedAt', 'doneAt'], known = {}, schoolKnown = false;
  function emit() { subs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  function on(f) { subs.push(f); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function init() {
    var cl = root.qisHost;
    if (!cl || !cl.use) { startLocal(false); return; }
    setTimeout(function () { if (S.mode === 'boot' || (S.mode === 'db' && !S.loaded.exams)) { S.slow = true; emit(); } }, 10000);
    cl.use('db').then(function (d) { if (!d) { startLocal(true); return; } db = d; S.mode = 'db'; listen(); emit(); }, function () { startLocal(true); });
    cl.use('assets').then(function (a) { assets = a; S.canUpload = !!a; emit(); }, function () {});
    downloadsP = cl.use('downloads').catch(function () { return null; });
    cl.use('user').then(function (u) {
      if (!u || !u.can) return;
      return u.can('data.write').then(function (v) { if (v === false) { S.canWrite = false; emit(); } });
    }).catch(function () {});
  }
  function startLocal(inside) {
    S.mode = 'local'; S.inside = !!inside; S.canUpload = true;
    try {
      var raw = root.localStorage && root.localStorage.getItem(LS);
      if (raw) { var d = JSON.parse(raw); S.school = d.school || null; S.classes = d.classes || {}; S.exams = d.exams || {}; S.sheets = d.sheets || {}; S.resultDocs = d.resultDocs || {}; localAssets = d.assets || {}; }
    } catch (e) {}
    S.schoolLoaded = true; S.loaded = { classes: true, exams: true, sheets: true, resultDocs: true };
    emit();
  }
  function persistLocal() {
    if (S.mode !== 'local') return;
    clearTimeout(lsTimer);
    lsTimer = setTimeout(function () {
      try { root.localStorage.setItem(LS, JSON.stringify({ school: S.school, classes: S.classes, exams: S.exams, sheets: S.sheets, resultDocs: S.resultDocs, assets: localAssets })); S.error = ''; }
      catch (e) { S.error = 'تعذّر الحفظ على هذا الجهاز (المساحة ممتلئة أو الحفظ مقفل).'; emit(); }
    }, 250);
  }
  function listen() {
    function coll(name) {
      db.collection(name === 'resultDocs' ? 'results' : name).onSnapshot(function (snap) {
        var m = {};
        snap.docs.forEach(function (d) {
          var v = d.data();
          if (!v) return;
          var key = d.id || (name === 'resultDocs' ? v.examId + '_' + v.classId : (name === 'sheets' ? v.examId : v.id));
          if (key) m[key] = clone(v);
        });
        if (name === 'exams') {
          Object.keys(m).forEach(function (id) { known[id] = 1; });
          Object.keys(dirty).forEach(function (id) {
            var loc = S.exams[id];
            if (!loc) return;
            if (m[id]) META.forEach(function (k) { if (m[id][k] !== undefined) loc[k] = m[id][k]; });
            m[id] = loc;
          });
        }
        S[name] = m; S.loaded[name] = true; S.slow = false; emit();
      }, function (e) { S.error = 'انقطع الاتصال بالحفظ. أعيدي فتح الصفحة.'; S.errCode = e && e.code; emit(); });
    }
    coll('classes'); coll('exams'); coll('sheets'); coll('resultDocs');
    db.doc('meta/school').onSnapshot(function (snap) { if (snap.exists) schoolKnown = true; S.school = snap.exists ? clone(snap.data()) : null; S.schoolLoaded = true; emit(); }, function () {});
  }
  function write(path, fn) {
    var p = (queue[path] || Promise.resolve()).then(function () { return fn(db.doc(path)); });
    queue[path] = p.then(function () { if (S.error && !S.errCode) { S.error = ''; emit(); } }, function (e) {
      console.error('save failed', path, e);
      S.error = e && e.code === 'quota_exceeded' ? 'امتلأت مساحة الحفظ. احذفي اختبارات قديمة.' : 'تعذّر حفظ آخر تعديل. تأكدي من الاتصال ثم أعيدي المحاولة.';
      emit();
    });
    return p;
  }
  function saveSchool(obj) {
    S.school = obj;
    if (S.mode === 'db') { var d = clone(obj), had = schoolKnown; schoolKnown = true; return write('meta/school', function (r) { return had ? r.update(d) : r.set(d); }); }
    persistLocal(); emit(); return Promise.resolve();
  }
  function saveClass(cls) {
    S.classes[cls.id] = cls;
    if (S.mode === 'db') { var d = clone(cls); emit(); return write('classes/' + cls.id, function (r) { return r.set(d); }); }
    persistLocal(); emit(); return Promise.resolve();
  }
  function deleteClass(id) {
    delete S.classes[id];
    if (S.mode === 'db') { emit(); return write('classes/' + id, function (r) { return r.delete(); }); }
    persistLocal(); emit(); return Promise.resolve();
  }
  function saveExam(exam) {
    exam.updatedAt = Date.now(); S.exams[exam.id] = exam;
    if (S.mode === 'db') {
      var tok = (dirty[exam.id] = (dirty[exam.id] || 0) + 1), d = clone(exam), fresh = !known[exam.id];
      known[exam.id] = 1;
      if (!fresh) META.forEach(function (k) { delete d[k]; });
      return write('exams/' + exam.id, function (r) { return fresh ? r.set(d) : r.update(d); }).then(function () { if (dirty[exam.id] === tok) delete dirty[exam.id]; });
    }
    persistLocal(); return Promise.resolve();
  }
  function patchExam(id, patch) {
    var e = S.exams[id];
    if (!e) return Promise.reject(new Error('الاختبار غير موجود'));
    Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
    e.updatedAt = Date.now();
    if (S.mode === 'db') {
      var d = clone(patch); d.updatedAt = e.updatedAt; emit();
      return write('exams/' + id, function (r) { return r.update(d); });
    }
    persistLocal(); emit(); return Promise.resolve();
  }
  function deleteExam(id) {
    delete S.exams[id]; delete S.sheets[id]; delete dirty[id]; delete known[id];
    var docs = Object.keys(S.resultDocs).filter(function (k) { return S.resultDocs[k].examId === id; });
    docs.forEach(function (k) { delete S.resultDocs[k]; });
    if (S.mode === 'db') {
      emit();
      docs.forEach(function (k) { write('results/' + k, function (r) { return r.delete(); }); });
      write('sheets/' + id, function (r) { return r.delete(); });
      return write('exams/' + id, function (r) { return r.delete(); });
    }
    persistLocal(); emit(); return Promise.resolve();
  }
  function clearResults(examId) {
    var docs = Object.keys(S.resultDocs).filter(function (k) { return S.resultDocs[k].examId === examId; });
    docs.forEach(function (k) { delete S.resultDocs[k]; if (S.mode === 'db') write('results/' + k, function (r) { return r.delete(); }); });
    delete S.sheets[examId];
    if (S.mode === 'db') write('sheets/' + examId, function (r) { return r.delete(); });
    persistLocal(); emit();
  }
  function studentsOf(exam) {
    var out = [];
    (exam.classIds || []).forEach(function (cid) {
      var c = S.classes[cid];
      if (c) (c.students || []).forEach(function (s) { out.push({ id: s.id, name: s.name, classId: cid, className: c.name }); });
    });
    return out;
  }
  function ensureSheets(exam) {
    var cur = S.sheets[exam.id], doc = cur ? clone(cur) : { examId: exam.id, list: [] }, have = {}, changed = !cur;
    doc.list.forEach(function (k) { have[k] = 1; });
    studentsOf(exam).forEach(function (s) { var k = s.classId + '|' + s.id; if (!have[k]) { doc.list.push(k); have[k] = 1; changed = true; } });
    if (changed) {
      S.sheets[exam.id] = doc;
      if (S.mode === 'db') { var d = clone(doc); write('sheets/' + exam.id, function (r) { return r.set(d); }); } else persistLocal();
    }
    return doc.list;
  }
  function seqOf(exam, classId, studentId) { var l = (S.sheets[exam.id] || {}).list || [], i = l.indexOf(classId + '|' + studentId); return i < 0 ? 0 : i + 1; }
  function bySeq(exam, seq) {
    var k = ((S.sheets[exam.id] || {}).list || [])[seq - 1];
    if (!k) return null;
    var p = k.split('|'), c = S.classes[p[0]], st = c && (c.students || []).filter(function (s) { return s.id === p[1]; })[0];
    return st ? { id: st.id, name: st.name, classId: p[0], className: c.name } : null;
  }
  function examByNum(num) { var ids = Object.keys(S.exams); for (var i = 0; i < ids.length; i++) if (S.exams[ids[i]].num === num) return S.exams[ids[i]]; return null; }
  function rows(examId) {
    var out = {};
    Object.keys(S.resultDocs).forEach(function (k) {
      var d = S.resultDocs[k];
      if (d.examId === examId && d.rows) Object.keys(d.rows).forEach(function (sid) { out[sid] = d.rows[sid]; });
    });
    return out;
  }
  function saveRow(examId, classId, studentId, row) {
    var id = examId + '_' + classId, cur = S.resultDocs[id], full = { a: row.a || null, f: row.f || [], e: row.e || {}, abs: !!row.abs, at: row.at || Date.now(), src: row.src || 'manual' };
    if (!cur) {
      cur = S.resultDocs[id] = { examId: examId, classId: classId, rows: {} }; cur.rows[studentId] = full;
      if (S.mode === 'db') { var d = clone(cur); return write('results/' + id, function (r) { return r.set(d); }); }
    } else {
      cur.rows[studentId] = full;
      if (S.mode === 'db') { var patch = { rows: {} }; patch.rows[studentId] = clone(full); return write('results/' + id, function (r) { return r.update(patch); }); }
    }
    persistLocal(); return Promise.resolve();
  }
  function shrink(file, maxDim) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, maxDim / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        var png = /png/i.test(file.type), x = c.getContext('2d');
        if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? res({ blob: b, canvas: c, type: png ? 'image/png' : 'image/jpeg' }) : rej(new Error('blob')); }, png ? 'image/png' : 'image/jpeg', 0.88);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('الملف ليس صورة مقروءة')); };
      im.src = url;
    });
  }
  function putImage(file, maxDim) {
    return shrink(file, maxDim || 1200).then(function (r) {
      if (S.mode === 'db') {
        if (!assets) return Promise.reject(new Error('رفع الصور متاح لصاحبة الصفحة ومحرراتها فقط'));
        return assets.upload(r.blob, { type: r.type }).then(function (u) { return 'a:' + u.id; });
      }
      var key = C.uid(8); localAssets[key] = r.canvas.toDataURL(r.type, 0.85); persistLocal(); return 'l:' + key;
    });
  }
  function imageUrl(ref) {
    if (!ref) return '';
    if (ref.slice(0, 2) === 'a:') return '/_blob/' + ref.slice(2);
    if (ref.slice(0, 2) === 'l:') return localAssets[ref.slice(2)] || '';
    return '';
  }
  function loadImages(refs) {
    var out = {};
    return Promise.all((refs || []).filter(Boolean).map(function (ref) {
      if (imgCache[ref]) { out[ref] = imgCache[ref]; return null; }
      var url = imageUrl(ref);
      if (!url) return null;
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { imgCache[ref] = im; out[ref] = im; res(); };
        im.onerror = function () { res(); };
        im.src = url;
      });
    })).then(function () { return out; });
  }
  function examImages(exam, school) {
    var refs = [];
    if (school) { refs.push(school.logoMoe, school.logoSchool); }
    (exam.sections || []).forEach(function (sec) { (sec.items || []).forEach(function (it) { if (it.img) refs.push(it.img); }); });
    return loadImages(refs);
  }
  function download(filename, blob) {
    var cl = root.qisHost;
    if (cl && cl.use) {
      return Promise.race([downloadsP || Promise.resolve(null), new Promise(function (r) { setTimeout(function () { r(null); }, 6000); })]).then(function (d) {
        if (!d) return Promise.reject({ code: 'unavailable' });
        return d.save({ filename: filename, data: blob });
      });
    }
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
    return Promise.resolve({ status: 'saved' });
  }
  function downloadError(e) {
    var c = e && e.code;
    if (c === 'declined') return 'أُلغي التحميل.';
    if (c === 'rate_limited') return 'فيه نافذة تحميل مفتوحة. أغلقيها ثم جرّبي.';
    if (c === 'host_unavailable') return 'هذا التطبيق ما يقدر يحفظ ملفات هنا. افتحي الصفحة من المتصفح أو الكمبيوتر.';
    if (c === 'unavailable' || c === 'not_granted') return 'التحميل غير متاح في هذا العرض. افتحي الصفحة من حسابك.';
    return 'تعذّر تجهيز الملف' + (e && e.message ? ': ' + e.message : '.');
  }
  function loadSample() {
    var s = C.sample();
    if (!S.school) saveSchool(s.school);
    saveClass(s.cls);
    saveExam(s.exam).then(emit);
    emit();
    return s.exam.id;
  }
  root.QISStore = { S: S, META: META, on: on, emit: emit, init: init, clone: clone, saveSchool: saveSchool, saveClass: saveClass, deleteClass: deleteClass,
    saveExam: saveExam, patchExam: patchExam, deleteExam: deleteExam, clearResults: clearResults, studentsOf: studentsOf, ensureSheets: ensureSheets, seqOf: seqOf,
    bySeq: bySeq, examByNum: examByNum, rows: rows, saveRow: saveRow, putImage: putImage, imageUrl: imageUrl, loadImages: loadImages,
    examImages: examImages, download: download, downloadError: downloadError, loadSample: loadSample };
})(typeof window !== 'undefined' ? window : globalThis);

(function () {
  'use strict';
  var C = QISCore, T = QISText, Store = QISStore, S = Store.S;
  var A = window.QISApp = { role: 'teacher', route: 'home', tab: 'q', views: {}, exam: null, dirty: false, cls: '', _pending: false };
  function h(tag, a) {
    var el = document.createElement(tag), k, i;
    if (a) for (k in a) {
      var v = a[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden' || k === 'multiple') el[k] = !!v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  var ICON = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14.3c2 .8 3.5 2.9 3.5 5.7"/>',
    scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M3 12h18"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M9 6l6 6-6 6"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    send: '<path d="M20 4L4 11l6 2.5L12.5 20z"/><path d="M10 13.5L20 4"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', img: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M4 16l4.5-4.5 4 4 3-3L20 17"/><circle cx="9" cy="9.5" r="1.3"/>',
    copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V5a1 1 0 0 1 1-1h9"/>', print: '<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M8 14h8v6H8z"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17v.4"/>'
  };
  function ic(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICON[name] || '';
    return s;
  }
  function btn(label, icon, cls, fn, extra) {
    var a = { class: 'btn ' + (cls || ''), type: 'button', onclick: fn };
    if (extra) for (var k in extra) a[k] = extra[k];
    return h('button', a, icon ? ic(icon) : null, h('span', { text: label }));
  }
  function chip(label, tone) { return h('span', { class: 'chip ' + (tone || 'muted'), text: label }); }
  function field(label, input, hint) { return h('label', { class: 'field' }, h('span', { class: 'lab', text: label }), input, hint ? h('small', { text: hint }) : null); }
  function toast(msg, tone) {
    var box = document.getElementById('toasts'), t = h('div', { class: 'toast ' + (tone || ''), role: 'status', text: msg });
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 320); }, tone === 'bad' ? 5200 : 3000);
  }
  function modal(o) {
    var root = document.getElementById('modal'), prev = document.activeElement;
    function close() {
      if (o.onclose) try { o.onclose(); } catch (e) {}
      root.textContent = ''; root.hidden = true; document.removeEventListener('keydown', esc);
      if (prev && prev.focus && prev.isConnected) try { prev.focus(); } catch (e) {}
      if (A._pending) setTimeout(requestRender, 0);
    }
    function esc(e) { if (e.key === 'Escape') close(); }
    var foot = h('div', { class: 'm-foot' }, (o.actions || []).map(function (ac) {
      return btn(ac.label, ac.icon, ac.cls || '', function () { var r = ac.run ? ac.run() : undefined; if (r !== false) close(); });
    }));
    var card = h('div', { class: 'm-card' + (o.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title },
      h('div', { class: 'm-head' }, h('h3', { text: o.title }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إغلاق', onclick: close }, ic('x'))),
      h('div', { class: 'm-body' }, typeof o.body === 'string' ? h('p', { text: o.body }) : o.body), foot);
    root.textContent = ''; root.hidden = false;
    root.appendChild(h('div', { class: 'm-back', onclick: close })); root.appendChild(card);
    document.addEventListener('keydown', esc);
    var f = card.querySelector('input,textarea,select,.m-foot .btn.primary'); if (f) setTimeout(function () { f.focus(); }, 30);
    return close;
  }
  function confirmBox(title, msg, yes, tone) {
    return new Promise(function (res) {
      var done = false;
      modal({ title: title, body: msg, actions: [{ label: 'تراجع', cls: 'ghost', run: function () { if (!done) { done = true; res(false); } } },
        { label: yes || 'تأكيد', cls: tone === 'bad' ? 'danger' : 'primary', run: function () { done = true; res(true); } }] });
    });
  }
  function ask(title, label, value, yes) {
    return new Promise(function (res) {
      var ta = h('textarea', { id: 'ask-text', rows: '3', value: value || '' });
      modal({ title: title, body: h('div', null, field(label, ta)), actions: [{ label: 'تراجع', cls: 'ghost', run: function () { res(null); } },
        { label: yes || 'حفظ', cls: 'primary', run: function () { res(ta.value.trim()); } }] });
    });
  }
  function busy(text) {
    var el = h('div', { class: 'busy', role: 'status' }, h('div', { class: 'busy-card' }, h('div', { class: 'spin' }), h('p', { text: text })));
    document.body.appendChild(el);
    return { set: function (t) { el.querySelector('p').textContent = t; }, done: function () { el.remove(); } };
  }
  function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function safeName(s) {
    var out;
    try { out = String(s).replace(/[^\p{L}\p{N} ._-]+/gu, ' '); } catch (e) { out = String(s).replace(/[\\/:*?"<>|#&'()]+/g, ' '); }
    return out.replace(/\s+/g, ' ').trim().slice(0, 80) || 'قس';
  }
  function school() { return S.school || { country: 'المملكة العربية السعودية', ministry: 'وزارة التعليم', dept: '', office: '', name: '', year: '', teacher: '' }; }
  function classNames(exam) { return (exam.classIds || []).map(function (id) { return S.classes[id] ? S.classes[id].name : null; }).filter(Boolean); }
  function locked(exam) { return exam.status !== 'draft' && exam.status !== 'returned'; }
  function scannable(exam) { return ['approved', 'printed', 'graded', 'done'].indexOf(exam.status) >= 0; }
  function reportOf(exam) { return C.report(exam, Store.studentsOf(exam), Store.rows(exam.id)); }
  function parseHash() {
    var x = (location.hash || '').replace(/^#/, '');
    if (x.indexOf('exam-') === 0) return { route: 'exam', id: x.slice(5) };
    if (['classes', 'scan', 'setup'].indexOf(x) >= 0) return { route: x };
    return { route: 'home' };
  }
  function go(hash) { if (location.hash === '#' + hash) render(); else location.hash = hash; }
  function flush() {
    if (A.dirty && A.exam) { A.dirty = false; clearTimeout(A._saveT); Store.saveExam(A.exam); setSaved('saving'); }
  }
  function touch() {
    A.dirty = true; setSaved('dirty');
    clearTimeout(A._saveT);
    A._saveT = setTimeout(function () {
      if (!A.dirty || !A.exam) return;
      A.dirty = false; setSaved('saving');
      Store.saveExam(A.exam).then(function () { if (!A.dirty) setSaved('saved'); }, function () { setSaved('error'); });
    }, 900);
  }
  function setSaved(state) {
    var el = document.getElementById('save-state');
    if (!el) return;
    el.className = 'save ' + state;
    el.textContent = { dirty: 'تعديلات غير محفوظة…', saving: 'جارٍ الحفظ…', saved: S.mode === 'db' ? 'محفوظ في حسابك' : 'محفوظ على هذا الجهاز', error: 'تعذّر الحفظ' }[state] || '';
  }
  function hash(str) { var x = 5381; for (var i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0; return x; }
  function sig() {
    var p = parseHash(), parts = [A.role, S.mode, S.error, S.slow, S.canWrite, S.canUpload, S.schoolLoaded, JSON.stringify(S.loaded)];
    if (p.route === 'exam') {
      var e = S.exams[p.id];
      parts.push(e ? Store.META.map(function (k) { return k === 'spec' ? (e.spec ? e.spec.length : 0) : e[k]; }).join('~') : 'x');
      parts.push(hash(JSON.stringify([Store.rows(p.id), S.sheets[p.id] || 0, S.classes])));
    } else parts.push(hash(JSON.stringify([S.exams, S.classes, S.sheets, S.resultDocs, S.school])));
    return parts.join('|');
  }
  function render() {
    A._pending = false;
    var p = parseHash(), v = document.getElementById('view'), same = A._last === location.hash, y = window.scrollY;
    document.body.setAttribute('data-as', A.role);
    if (p.route === 'scan' && A.role === 'teacher') { location.hash = 'home'; return; }
    if (A.exam && (p.route !== 'exam' || p.id !== A.exam.id)) { flush(); A.exam = null; }
    A.route = p.route;
    if (p.route === 'exam') {
      var src = S.exams[p.id];
      if (!src) { if (S.loaded.exams) { toast('الاختبار غير موجود', 'bad'); location.hash = 'home'; return; } }
      else if (!A.exam || A.exam.id !== p.id || !A.dirty) A.exam = Store.clone(src);
      else if (src !== A.exam) Store.META.forEach(function (k) { if (src[k] !== undefined) A.exam[k] = src[k]; });
    }
    A._sig = sig();
    v.textContent = '';
    banners(v);
    if (!S.loaded.exams && S.mode !== 'local') v.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spin' }), h('p', { text: S.slow ? 'ما وصلنا لبياناتك المحفوظة للحين. خلّي الصفحة مفتوحة، وبتظهر أول ما يرجع الاتصال.' : 'جارٍ تحميل بياناتك…' })));
    else (A.views[p.route] || A.views.home)(v, p);
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === (p.route === 'exam' ? 'home' : p.route)); });
    document.querySelectorAll('.role [data-role]').forEach(function (b) { var on = b.getAttribute('data-role') === A.role; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    window.scrollTo(0, same ? y : 0);
    A._last = location.hash;
  }
  function requestRender() {
    var ae = document.activeElement, v = document.getElementById('view');
    if (document.getElementById('modal') && !document.getElementById('modal').hidden) { A._pending = true; return; }
    if (sig() === A._sig) { A._pending = false; return; }
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && v.contains(ae)) { A._pending = true; return; }
    render();
  }
  function banners(v) {
    if (S.error) v.appendChild(h('div', { class: 'note bad' }, ic('alert'), h('span', { text: S.error })));
    if (S.mode === 'local' && S.inside) v.appendChild(h('div', { class: 'note warn' }, ic('alert'), h('span', { text: 'الحفظ الآن على هذا الجهاز فقط. سجّلي الدخول بحسابك حتى تنحفظ بياناتك وتظهر على أجهزتك الأخرى.' })));
    if (!S.canWrite) v.appendChild(h('div', { class: 'note warn' }, ic('alert'), h('span', { text: 'صلاحيتك في هذه الصفحة للقراءة فقط، فالتعديلات ما تنحفظ.' })));
  }
  function setRole(r) {
    A.role = r;
    try { localStorage.setItem('qis:role', r); } catch (e) {}
    if (A.route === 'exam') { A.tab = ''; render(); } else if (A.route === 'scan' && r === 'principal') render(); else go('home');
  }
  function start(d) {
    d = d || {};
    try { A.role = d.role || localStorage.getItem('qis:role') || 'teacher'; } catch (e) { A.role = d.role || 'teacher'; }
    if (d.tab) A.tab = d.tab;
    document.querySelectorAll('.role [data-role]').forEach(function (b) { b.addEventListener('click', function () { setRole(b.getAttribute('data-role')); }); });
    window.addEventListener('hashchange', render);
    document.addEventListener('focusout', function () { setTimeout(function () { if (A._pending) requestRender(); }, 220); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
    window.addEventListener('pagehide', flush);
    Store.on(requestRender);
    Store.init();
    if (d.draft && d.draft.id) { A.exam = d.draft; A.dirty = true; }
    if (d.route && d.route !== location.hash) location.hash = d.route;
    T.ready().then(function () { A.fontsReady = true; render(); if (A.exam && A.dirty) touch(); });
    render();
  }
  var hot = window.qisHost && window.qisHost.hot;
  if (hot && hot.snapshot) hot.snapshot(function () { return { route: location.hash, role: A.role, tab: A.tab, draft: A.dirty ? A.exam : null }; });
  A.h = h; A.ic = ic; A.btn = btn; A.chip = chip; A.field = field; A.toast = toast; A.modal = modal; A.confirm = confirmBox; A.ask = ask;
  A.busy = busy; A.tick = tick; A.safeName = safeName; A.school = school; A.classNames = classNames; A.locked = locked; A.scannable = scannable;
  A.reportOf = reportOf; A.go = go; A.render = render; A.requestRender = requestRender; A.touch = touch; A.flush = flush; A.setSaved = setSaved;
  A.boot = function () { if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {}); };
})();

(function () {
  'use strict';
  var C = QISCore, T = QISText, L = QISLayout, Store = QISStore, S = Store.S, A = QISApp;
  var PDF_S = 8;  // ٨ بكسل لكل مليمتر ≈ ٢٠٣ نقطة في البوصة
  var DEMO = !!window.QIS_DEMO, WM = 'نسخة عرض';
  function wmPage(ctx, S) {
    if (!DEMO) return;
    ctx.save(); ctx.translate(105 * S, 150 * S); ctx.rotate(-Math.PI / 5);
    T.line(ctx, 'نسخة عرض — قِس', 0, 0, { size: 25 * S, weight: 700, align: 'center', color: 'rgba(70,35,10,.08)', dir: 'rtl' });
    ctx.restore();
  }
  function a4(scale) { var c = document.createElement('canvas'); c.width = Math.round(210 * scale); c.height = Math.round(297 * scale); return c; }
  function dirOf(exam) { return exam.lang === 'en' ? 'ltr' : 'rtl'; }
  function layoutOf(exam) { return L.build(L.flatten(exam), dirOf(exam)); }
  function paperPreview(box, exam) {
    var sc = A.school();
    return Store.examImages(exam, sc).then(function (images) {
      var css = Math.min(820, Math.max(280, box.clientWidth || 340)), dpr = Math.min(2, window.devicePixelRatio || 1), scale = Math.max(css * dpr, 1260) / 210;
      var first = a4(scale), model = QISPaper.plan(first.getContext('2d'), exam, sc, scale, images);
      box.textContent = '';
      for (var i = 0; i < model.count; i++) {
        var c = i === 0 ? first : a4(scale);
        QISPaper.drawPage(c.getContext('2d'), model, i); wmPage(c.getContext('2d'), scale);
        c.className = 'page'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'ورقة الاختبار، صفحة ' + (i + 1));
        box.appendChild(c);
      }
      return model.count;
    });
  }
  function paperPdf(exam, onStep) {
    var sc = A.school(), c = a4(PDF_S), ctx = c.getContext('2d');
    return Store.examImages(exam, sc).then(function (images) {
      var model = QISPaper.plan(ctx, exam, sc, PDF_S, images), pages = [], i = 0;
      function next() {
        if (i >= model.count) return new Blob([QISPdf.build(pages)], { type: 'application/pdf' });
        QISPaper.drawPage(ctx, model, i); wmPage(ctx, PDF_S);
        if (onStep) onStep(i + 1, model.count);
        return QISPdf.canvasJpeg(c, 0.9).then(function (j) { pages.push(j); i++; return A.tick().then(next); });
      }
      return next();
    });
  }
  function sheetOpts(exam, st, extra) {
    var o = { layout: layoutOf(exam), code: { num: exam.num, seq: st ? Store.seqOf(exam, st.classId, st.id) : 0, form: 0 }, lang: exam.lang,
      title: exam.title || C.KINDS[exam.kind], subject: exam.subject, school: A.school().name, student: st ? st.name : '', cls: st ? st.className : '', sample: !st, wm: DEMO ? WM : '' };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }
  function sheetPreview(box, exam, st, extra) {
    var css = Math.min(820, Math.max(280, box.clientWidth || 340)), dpr = Math.min(2, window.devicePixelRatio || 1), scale = Math.max(css * dpr, 1260) / 210;
    var c = a4(scale);
    QISSheet.draw(c.getContext('2d'), scale, sheetOpts(exam, st, extra));
    c.className = 'page'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'ورقة الإجابة');
    box.textContent = ''; box.appendChild(c);
  }
  function sheetsPdf(exam, classId, onStep) {
    Store.ensureSheets(exam);
    var list = Store.studentsOf(exam).filter(function (s) { return !classId || s.classId === classId; });
    var c = a4(PDF_S), ctx = c.getContext('2d'), pages = [], i = 0;
    function next() {
      if (i >= list.length) return new Blob([QISPdf.build(pages)], { type: 'application/pdf' });
      QISSheet.draw(ctx, PDF_S, sheetOpts(exam, list[i]));
      if (onStep) onStep(i + 1, list.length);
      return QISPdf.canvasJpeg(c, 0.9).then(function (j) { pages.push(j); i++; return A.tick().then(next); });
    }
    return next();
  }
  function keyFill(exam) { return C.answerKey(exam).map(function (k) { return k.ans == null ? null : k.ans; }); }
  function keyPdf(exam) {
    var c = a4(PDF_S);
    QISSheet.draw(c.getContext('2d'), PDF_S, sheetOpts(exam, null, { sample: false, student: 'نموذج الإجابة — خاص بالمعلمة', cls: A.classNames(exam).join('، '), fill: keyFill(exam), seat: '✓' }));
    return QISPdf.canvasJpeg(c, 0.9).then(function (j) { return new Blob([QISPdf.build([j])], { type: 'application/pdf' }); });
  }
  var crops = {};   // قصاصات السطور التي تحتاج مراجعة (تبقى خلال الجلسة فقط): crops[examId|studentId][n] = dataURL
  function cropOf(examId, studentId, n) { var c = crops[examId + '|' + studentId]; return (c && c[n]) || ''; }
  function grayOf(src, w, h) {
    var k = Math.min(1, 2200 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    var x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
    var d = x.getImageData(0, 0, c.width, c.height);
    return { gray: QISOMR.toGray(d.data, c.width * c.height), w: c.width, h: c.height };
  }
  function decode(blob) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(blob), im = new Image();
      im.onload = function () { try { res(grayOf(im, im.naturalWidth, im.naturalHeight)); } catch (e) { rej(e); } URL.revokeObjectURL(url); };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('الملف ليس صورة مقروءة (المقبول: JPG أو PNG أو PDF من الماسح).')); };
      im.src = url;
    });
  }
  function pdfPages(buf) {
    var u = new Uint8Array(buf), n = u.length, out = [], i = 0;
    function find(str, from, to) {
      var c0 = str.charCodeAt(0), L2 = str.length;
      for (var p = from; p <= to - L2; p++) { if (u[p] !== c0) continue; var k = 1; while (k < L2 && u[p + k] === str.charCodeAt(k)) k++; if (k === L2) return p; }
      return -1;
    }
    while (i < n) {
      var st = find('stream', i, n);
      if (st < 0) break;
      if (st >= 3 && u[st - 3] === 101 && u[st - 2] === 110 && u[st - 1] === 100) { i = st + 6; continue; }   // endstream
      var ds = Math.max(0, st - 600), dict = '';
      for (var p = ds; p < st; p++) dict += String.fromCharCode(u[p]);
      var o = dict.lastIndexOf('obj'); if (o >= 0) dict = dict.slice(o);
      var a = st + 6; if (u[a] === 13) a++; if (u[a] === 10) a++;
      var e = find('endstream', a, n);
      if (e < 0) break;
      if (/\/DCTDecode/.test(dict) && /\/Subtype\s*\/Image/.test(dict) && !/\/SMask\s*true/.test(dict)) {
        var z = e; while (z > a && (u[z - 1] === 10 || u[z - 1] === 13)) z--;
        if (z - a > 20000 && u[a] === 0xFF && u[a + 1] === 0xD8) out.push(new Blob([u.subarray(a, z)], { type: 'image/jpeg' }));
      }
      i = e + 9;
    }
    return out;
  }
  function pagesOf(file) {
    var isPdf = /pdf$/i.test(file.type || '') || /\.pdf$/i.test(file.name || '');
    if (!isPdf) return Promise.resolve([{ blob: file, name: file.name || 'صورة' }]);
    return file.arrayBuffer().then(function (buf) {
      var imgs = pdfPages(buf);
      if (!imgs.length) throw new Error('ما لقينا صور صفحات داخل هذا الـPDF. اضبطي الماسح على «تدرّج رمادي» أو «ألوان» بدل «أبيض وأسود»، أو احفظي JPEG.');
      return imgs.map(function (b, i) { return { blob: b, name: (file.name || 'ملف') + ' — صفحة ' + T.ar(i + 1) }; });
    });
  }
  function rectOf(it) {
    var xs = [], ys = [];
    if (it.type === 'num') return { x: it.frame.x - 1, y: it.frame.y - 1, w: it.frame.w + 2, h: it.frame.h + 2 };
    it.bubbles.forEach(function (b) { xs.push(b.cx); ys.push(b.cy); });
    var x0 = Math.min.apply(null, xs.concat([it.label.x])) - 4.5, x1 = Math.max.apply(null, xs.concat([it.label.x])) + 4.5;
    return { x: x0, y: ys[0] - 3.9, w: x1 - x0, h: 7.8 };
  }
  function saveCrops(loc, lay, flags, key) {
    var m = {};
    lay.items.forEach(function (it) {
      if (!C.REVIEW[flags[it.n - 1]]) return;
      try {
        var r = rectOf(it), outW = Math.round(r.w * 7), im = QISOMR.warp(loc.ctx, r, outW), c = document.createElement('canvas');
        c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(im.data, im.w, im.h), 0, 0);
        m[it.n] = c.toDataURL('image/jpeg', 0.72);
      } catch (e) {}
    });
    crops[key] = m;
  }
  function readGray(g, src, strict) {
    var loc = QISOMR.locate(g.gray, g.w, g.h);
    if (!loc.ok) return { ok: false, why: 'ما تعرّفنا عليها كورقة إجابة. تأكدي أن الزوايا السوداء الأربع ظاهرة كاملة.' };
    if (strict && !QISOMR.scannerLike(loc, g.w, g.h).ok) return { ok: false, why: 'الصورة تبدو مصوّرة بالجوال أو مقصوصة. المعتمد صور الماسح الضوئي فقط (الورقة كاملة ومسطّحة).' };
    if (!loc.code) return { ok: false, why: 'تعذّرت قراءة رمز الورقة أسفل الصفحة. أعيدي مسحها بدقة ٣٠٠.' };
    var exam = Store.examByNum(loc.code.num);
    if (!exam) return { ok: false, why: 'رمز الورقة (' + L.codeText(loc.code) + ') لا يطابق أي اختبار هنا.' };
    if (!A.scannable(exam)) return { ok: false, why: 'أسئلة «' + (exam.title || 'الاختبار') + '» لم تُعتمد بعد، فلا يُقبل مسح أوراقه.' };
    var st = Store.bySeq(exam, loc.code.seq);
    if (!st) return { ok: false, why: 'تسلسل الطالبة (' + T.ar(loc.code.seq) + ') غير موجود في فصول «' + (exam.title || 'الاختبار') + '».' };
    var lay = layoutOf(exam), r = QISOMR.readSheet(loc.ctx, lay), prev = Store.rows(exam.id)[st.id];
    var row = { a: r.answers, f: r.flags, e: (prev && prev.e) || {}, abs: false, at: Date.now(), src: src || 'scan' };
    Store.saveRow(exam.id, st.classId, st.id, row);
    saveCrops(loc, lay, r.flags, exam.id + '|' + st.id);
    if (exam.status === 'approved' || exam.status === 'printed') Store.patchExam(exam.id, { status: 'graded' });
    return { ok: true, exam: exam, student: st, row: row, grade: C.grade(exam, row), review: C.needsReview(row), again: !!(prev && prev.a) };
  }
  function readPage(blob) {
    return decode(blob).then(function (g) { return readGray(g, 'scan', true); }, function (e) { return { ok: false, why: e.message || 'تعذّر فتح الملف' }; });
  }
  function simulate(exam, classId, onStep, onSheet) {
    Store.ensureSheets(exam);
    var list = Store.studentsOf(exam).filter(function (s) { return !classId || s.classId === classId; });
    var key = C.answerKey(exam), SC = 6, base = a4(SC), out = a4(SC), i = 0, okCount = 0;
    function next() {
      if (i >= list.length) return okCount;
      var st = list[i], skill = 0.5 + Math.random() * 0.47;
      var odd = Math.random() < 0.28 ? Math.floor(Math.random() * key.length) : -1, light = Math.random() < 0.35;
      var fill = key.map(function (k, j) {
        var r = Math.random();
        if (r < 0.025) return null;                                  // تركتها فارغة
        if (k.t.type === 'num') return r < skill ? k.ans : String(Math.max(0, +k.ans + (Math.random() < 0.5 ? 1 : -1) * (1 + Math.floor(Math.random() * 4)))).slice(0, k.t.digits);
        var n = k.t.k, w = Math.floor(Math.random() * n), pick = r < skill ? k.ans : (w === k.ans ? (w + 1) % n : w);
        if (j === odd) return light ? [{ i: pick, s: 0.3 }] : [{ i: pick, s: 0.86 }, { i: (pick + 1) % n, s: 0.86 }];
        return pick;
      });
      QISSheet.draw(base.getContext('2d'), SC, sheetOpts(exam, st, { fill: fill }));
      var x = out.getContext('2d', { willReadFrequently: true });
      x.save(); x.fillStyle = '#fff'; x.fillRect(0, 0, out.width, out.height);
      x.translate(out.width / 2, out.height / 2); x.rotate((Math.random() - 0.5) * 0.035);
      x.drawImage(base, -out.width / 2 + (Math.random() - 0.5) * 8, -out.height / 2 + (Math.random() - 0.5) * 8); x.restore();
      var d = x.getImageData(0, 0, out.width, out.height);
      var res = readGray({ gray: QISOMR.toGray(d.data, out.width * out.height), w: out.width, h: out.height }, 'sim', false);
      if (res.ok) okCount++;
      i++; if (onStep) onStep(i, list.length);
      if (onSheet) { onSheet(base, res, i, list.length, st); return new Promise(function (r) { setTimeout(r, 430); }).then(next); }
      return A.tick().then(next);
    }
    return A.tick().then(next);
  }
  function reconcilePdf(exam, clsName, rowsArr) {
    var c = a4(PDF_S), ctx = c.getContext('2d'), sc = A.school(), per = 30, pages = [], total = Math.max(1, Math.ceil(rowsArr.length / per)), p = 0;
    function ln(s, x, y, size, w, align, color) { T.line(ctx, s, x * PDF_S, y * PDF_S, { size: size * PDF_S, weight: w, align: align || 'right', color: color || '#111', dir: 'rtl' }); }
    function rule(x0, y0, x1, y1, lw) { ctx.save(); ctx.strokeStyle = '#333'; ctx.lineWidth = (lw || 0.25) * PDF_S; ctx.beginPath(); ctx.moveTo(x0 * PDF_S, y0 * PDF_S); ctx.lineTo(x1 * PDF_S, y1 * PDF_S); ctx.stroke(); ctx.restore(); }
    function page() {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      [sc.country || 'المملكة العربية السعودية', sc.ministry || 'وزارة التعليم', sc.dept, sc.name].filter(Boolean).forEach(function (s, i) { ln(s, 198, 14 + i * 5.2, 3.4, 600); });
      ln('محضر مطابقة درجات نظام نور مع كشف التصحيح الآلي', 105, 42, 4.6, 700, 'center');
      ln((exam.title || 'اختبار') + ' — ' + (exam.subject || '') + ' — ' + clsName, 105, 49.5, 3.6, 500, 'center', '#333');
      var y = 58, cols = [198, 186, 96, 68, 40, 12];
      ctx.save(); ctx.fillStyle = '#efefef'; ctx.fillRect(12 * PDF_S, y * PDF_S, 186 * PDF_S, 7 * PDF_S); ctx.restore();
      ['م', 'اسم الطالبة', 'كشف «قِس»', 'كشف نور', 'النتيجة'].forEach(function (s, i) { ln(s, (cols[i] + cols[i + 1]) / 2, y + 3.7, 3.3, 700, 'center'); });
      rule(12, y, 198, y); rule(12, y + 7, 198, y + 7);
      var part = rowsArr.slice(p * per, p * per + per);
      part.forEach(function (r, i) {
        var yy = y + 7 + i * 6.4;
        ln(T.ar(p * per + i + 1), (cols[0] + cols[1]) / 2, yy + 3.4, 3.2, 500, 'center');
        ln(T.fit(ctx, r.name, 84 * PDF_S, 3.3 * PDF_S, 500), cols[1] - 2, yy + 3.4, 3.3, 500, 'right');
        ln(r.qis == null ? '—' : T.ar(C.fmt(r.qis)), (cols[2] + cols[3]) / 2, yy + 3.4, 3.3, 600, 'center');
        ln(r.noor == null ? '—' : T.ar(C.fmt(r.noor)), (cols[3] + cols[4]) / 2, yy + 3.4, 3.3, 600, 'center');
        ln(r.ok ? 'مطابق' : 'مختلف', (cols[4] + cols[5]) / 2, yy + 3.4, 3.2, 700, 'center', r.ok ? '#1f6b3f' : '#a3301f');
        rule(12, yy + 6.4, 198, yy + 6.4, 0.12);
      });
      var bottom = y + 7 + part.length * 6.4;
      cols.forEach(function (x) { rule(x, y, x, bottom); });
      if (p === total - 1) {
        var bad = rowsArr.filter(function (r) { return !r.ok; }).length, ys = Math.min(262, bottom + 10);
        ln('عدد الطالبات: ' + T.ar(rowsArr.length) + '   —   المطابق: ' + T.ar(rowsArr.length - bad) + '   —   المختلف: ' + T.ar(bad), 198, ys, 3.5, 600);
        ln('معلمة المادة: ' + (exam.teacher || '................................'), 198, ys + 11, 3.5, 600); ln('التوقيع: ........................', 110, ys + 11, 3.5, 500);
        ln('عضو لجنة الكنترول: ................................', 198, ys + 20, 3.5, 600); ln('التوقيع: ........................', 110, ys + 20, 3.5, 500);
      }
      ln('صفحة ' + T.ar(p + 1) + ' من ' + T.ar(total) + '   |   ' + C.hijri(), 198, 288, 2.9, 500, 'right', '#555');
      ln('قِس © أثر', 12, 288, 2.9, 700, 'left', '#9a8566');
    }
    function next() {
      if (p >= total) return new Blob([QISPdf.build(pages)], { type: 'application/pdf' });
      page(); wmPage(ctx, PDF_S);
      return QISPdf.canvasJpeg(c, 0.9).then(function (j) { pages.push(j); p++; return next(); });
    }
    return next();
  }
  function save(name, makeBlob, waitText) {
    var b = A.busy(waitText || 'جارٍ تجهيز الملف…');
    return Promise.resolve().then(function () { return makeBlob(b); }).then(function (blob) {
      b.done();
      return Store.download(A.safeName(name) + '.' + (blob.type === 'text/csv' ? 'csv' : 'pdf'), blob).then(function (r) { A.toast(r && r.status === 'delivered' ? 'تم إرسال الملف.' : 'الملف جاهز عندك.', 'ok'); return true; });
    }).catch(function (e) { b.done(); A.toast(Store.downloadError(e), e && e.code === 'declined' ? '' : 'bad'); return false; });
  }
  window.QISDocs = { layoutOf: layoutOf, paperPreview: paperPreview, paperPdf: paperPdf, sheetPreview: sheetPreview, sheetsPdf: sheetsPdf,
    keyPdf: keyPdf, keyFill: keyFill, pagesOf: pagesOf, readPage: readPage, readGray: readGray, simulate: simulate, cropOf: cropOf,
    reconcilePdf: reconcilePdf, save: save, pdfPages: pdfPages };
})();

(function () {
  'use strict';
  var A = QISApp, T = QISText, h = A.h;
  var TPL = [
    { name: 'كسر', ins: '\\frac{}{}', at: 6, show: '$\\frac{س}{ص}$' },
    { name: 'جذر', ins: '\\sqrt{}', at: 6, show: '$\\sqrt{س}$' },
    { name: 'جذر نوني', ins: '\\sqrt[٣]{}', at: 9, show: '$\\sqrt[٣]{س}$' },
    { name: 'أُس', ins: '^{}', at: 2, show: '$س^{٢}$' },
    { name: 'دليل', ins: '_{}', at: 2, show: '$س_{١}$' },
    { name: 'متجه', ins: '\\vec{}', at: 5, show: '$\\vec{أب}$' },
    { name: 'وسط', ins: '\\bar{}', at: 5, show: '$\\bar{س}$' },
    { name: 'مصفوفة', ins: '\\matrix{ & \\\\ & }', at: 8, show: '$\\matrix{١ & ٢ \\\\ ٣ & ٤}$' },
    { name: 'محدِّدة', ins: '\\det{ & \\\\ & }', at: 5, show: '$\\det{١ & ٢ \\\\ ٣ & ٤}$' }
  ];
  var GROUPS = [
    { name: 'أساسي', s: ['+', '−', '×', '÷', '±', '=', '≠', '≈', '<', '>', '≤', '≥', '(', ')', '[', ']', '|', '°', '%', '∞', 'π', '√'] },
    { name: 'جبر وتحليل', s: ['س', 'ص', 'ع', 'ن', 'د(س)', '∑', '∫', 'نهـــا', 'لــو', 'لــط', '←', '→', '⇐', '⇒', '⇔', '∴', '∵', 'Δ', '∂', '!'] },
    { name: 'هندسة', s: ['∠', '△', '⊥', '∥', '≅', '∼', '°', '⌒', '□', '○', 'π', '′', '″'] },
    { name: 'مجموعات', s: ['∈', '∉', '⊂', '⊆', '⊄', '∪', '∩', '∅', '{', '}', 'ح', 'ص', 'ط', 'ن', 'ℝ', 'ℤ', 'ℕ', 'ℚ'] },
    { name: 'مثلثات', s: ['جا', 'جتا', 'ظا', 'قا', 'قتا', 'ظتا', 'θ', 'α', 'β', 'sin', 'cos', 'tan'] },
    { name: 'يوناني', s: ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'φ', 'ω', 'Δ', 'Σ', 'Ω'] },
    { name: 'علوم', s: ['→', '⇌', '↑', '↓', 'Δ', '°', 'λ', 'μ', 'Ω', '·', '⁺', '⁻', 'H_{2}O', 'CO_{2}', 'م/ث', 'م/ث^{٢}'] }
  ];
  var active = null, host = null, group = 0, panel = null, grid = null, tabs = null;
  function keep(e) { e.preventDefault(); }             // لا تسحب المؤشر من خانة الكتابة
  function track(el) {
    function save() { try { el._a = el.selectionStart; el._b = el.selectionEnd; } catch (e) {} }
    ['keyup', 'click', 'select', 'input', 'focus', 'blur'].forEach(function (ev) { el.addEventListener(ev, save); });
  }
  function inMath(text, pos) { return (text.slice(0, pos).split('$').length - 1) % 2 === 1; }
  function insert(text, at, structural) {
    var el = active;
    if (!el || !el.isConnected || el.disabled) { A.toast('اضغطي أولًا داخل خانة النص التي تريدين الكتابة فيها.'); return; }
    var v = el.value, a = el._a == null ? v.length : Math.min(el._a, v.length), b = el._b == null ? a : Math.min(el._b, v.length);
    var ins = text, off = at == null ? text.length : at;
    if (structural && !inMath(v, a)) { ins = '$\u2066' + text + '\u2069$'; off += 2; }
    el.value = v.slice(0, a) + ins + v.slice(b);
    var pos = a + off;
    el.focus();
    try { el.setSelectionRange(pos, pos); } catch (e) {}
    el._a = el._b = pos;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function next() {
    var el = active;
    if (!el || !el.isConnected) return;
    var v = el.value, a = el._a == null ? v.length : el._a, re = /\{|&\s?|\\\\\s?|\$/g, m, pos = v.length;
    re.lastIndex = a;
    if ((m = re.exec(v))) pos = m.index + m[0].length;
    el.focus();
    try { el.setSelectionRange(pos, pos); } catch (e) {}
    el._a = el._b = pos;
  }
  function fillGrid() {
    grid.textContent = '';
    GROUPS[group].s.forEach(function (sym) {
      var st = /[_^]/.test(sym);
      grid.appendChild(h('button', { class: 'mp-s' + (sym.length > 2 ? ' w' : ''), type: 'button', onmousedown: keep, onclick: function () { insert(sym, null, st); } }, sym.replace(/[{}]/g, '')));
    });
    Array.prototype.forEach.call(tabs.children, function (b, i) { b.classList.toggle('on', i === group); b.setAttribute('aria-pressed', i === group ? 'true' : 'false'); });
  }
  function build() {
    tabs = h('div', { class: 'mp-tabs' }, GROUPS.map(function (g, i) {
      return h('button', { type: 'button', onmousedown: keep, onclick: function () { group = i; fillGrid(); } }, g.name);
    }));
    grid = h('div', { class: 'mp-grid' });
    panel = h('div', { class: 'mp', role: 'group', 'aria-label': 'لوحة الرموز والمعادلات' },
      h('div', { class: 'mp-row' },
        TPL.map(function (t) {
          var cv = h('canvas', { class: 'mp-cv', 'aria-hidden': 'true' });
          var b = h('button', { class: 'mp-t', type: 'button', title: t.name, onmousedown: keep, onclick: function () { insert(t.ins, t.at, true); } }, cv, h('span', { text: t.name }));
          b._draw = function () { tile(cv, t.show); };
          return b;
        }),
        h('button', { class: 'mp-t next', type: 'button', onmousedown: keep, onclick: next }, h('b', { text: '⇤' }), h('span', { text: 'الخانة التالية' }))),
      tabs, grid,
      h('p', { class: 'mp-hint', text: 'القالب يُكتب بين علامتي $ $، و«الخانة التالية» ينقلك للجزء التالي منه. أي رمز ما لقيتيه؟ أرفقي صورة المعادلة بزر الصورة.' }));
    fillGrid();
  }
  function tile(cv, src) {
    var d = Math.min(2, window.devicePixelRatio || 1), w = 54, hh = 34;
    cv.width = w * d; cv.height = hh * d; cv.style.width = w + 'px'; cv.style.height = hh + 'px';
    var ctx = cv.getContext('2d'), lay = T.layout(ctx, src, { w: 400 * d, size: 13 * d, weight: 500, dir: 'rtl' });
    ctx.clearRect(0, 0, cv.width, cv.height);
    T.draw(ctx, lay, (cv.width + lay.maxW) / 2, (cv.height - lay.h) / 2, '#3d2517');
  }
  function open(el, box) {
    if (!panel) build();
    active = el; host = box;
    grid.setAttribute('dir', box.getAttribute('dir') || 'rtl');   // الرموز تظهر في اللوحة كما ستظهر في الخانة
    box.appendChild(panel);
    Array.prototype.forEach.call(panel.querySelectorAll('.mp-t'), function (b) { if (b._draw) b._draw(); });
    box.classList.add('open');
  }
  function close() { if (host) host.classList.remove('open'); if (panel && panel.parentNode) panel.parentNode.removeChild(panel); host = null; }
  function toggle(el, box) {
    if (panel && panel.isConnected && host === box) { close(); return; }
    if (host) host.classList.remove('open');
    open(el, box);
    el.focus();
  }
  function preview(cv, text, dir) {
    var css = (cv.parentNode && cv.parentNode.clientWidth) || 300, d = Math.min(2, window.devicePixelRatio || 1), pad = 9 * d;
    var ctx = cv.getContext('2d'), lay = T.layout(ctx, text, { w: css * d - 2 * pad, size: 16 * d, weight: 500, dir: dir });
    cv.width = Math.round(css * d); cv.height = Math.round(lay.h + 2 * pad);
    cv.style.height = Math.round(cv.height / d) + 'px';
    ctx = cv.getContext('2d');
    T.draw(ctx, lay, dir === 'rtl' ? cv.width - pad : pad, pad, '#2a1a10');
  }
  function wrap(el, o) {
    o = o || {};
    var pv = h('canvas', { class: 'mf-pv', hidden: true, role: 'img', 'aria-label': 'معاينة المعادلة كما ستُطبع' });
    var box = h('div', { class: 'mf' + (o.small ? ' sm' : '') }, h('div', { class: 'mf-in' }, el,
      el.disabled ? null : h('button', { class: 'mf-btn', type: 'button', title: 'رموز ومعادلات', 'aria-label': 'رموز ومعادلات', onmousedown: keep, onclick: function () { toggle(el, box); } }, '∑')), pv);
    function dir() { return typeof o.dir === 'function' ? o.dir() : (o.dir || 'rtl'); }
    box.setAttribute('dir', dir());
    function upd() {
      if (!pv.isConnected) return;
      if (/\$[^$]+\$/.test(el.value)) { pv.hidden = false; try { preview(pv, el.value, dir()); } catch (e) { pv.hidden = true; } } else pv.hidden = true;
    }
    track(el);
    el.addEventListener('focus', function () { active = el; if (panel && panel.isConnected && host !== box) { host.classList.remove('open'); open(el, box); } });
    el.addEventListener('input', upd);
    setTimeout(upd, 0);
    return box;
  }
  window.QISMath = { wrap: wrap, close: close, preview: preview, TPL: TPL, GROUPS: GROUPS };
})();

(function () {
  'use strict';
  var A = QISApp, C = QISCore, T = QISText, Store = QISStore, S = Store.S, h = A.h, btn = A.btn, chip = A.chip, ic = A.ic, field = A.field;
  function exams() { return Object.keys(S.exams).map(function (id) { return S.exams[id]; }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }); }
  function head(title, sub, action) { return h('div', { class: 'head' }, h('div', null, h('h1', { text: title }), sub ? h('p', { class: 'sub', text: sub }) : null), action || null); }
  function stepper(i) {
    return h('ol', { class: 'steps', 'aria-label': 'مراحل الاختبار' }, C.STEPS.map(function (s, k) {
      return h('li', { class: k < i ? 'done' : k === i ? 'now' : '' }, h('span', { class: 'dot' }), h('span', { class: 'sl', text: s }));
    }));
  }
  A.stepper = stepper; A.head = head;
  function nextAction(e, rep) {
    var pr = A.role === 'principal';
    switch (e.status) {
      case 'draft': return pr ? 'المعلمة ما أرسلته بعد' : 'أكملي الأسئلة ثم أرسليها للمديرة';
      case 'returned': return pr ? 'أُعيد للمعلمة للتعديل' : 'المديرة أعادته بملاحظة — عدّلي وأعيدي الإرسال';
      case 'sent': return pr ? 'راجعي الورقة واعتمديها' : 'بانتظار اعتماد المديرة';
      case 'approved': return pr ? 'اطبعي أوراق الإجابة بأسماء الطالبات' : 'معتمد — الإدارة تطبع أوراق الإجابة';
      case 'printed': return pr ? 'بعد الاختبار: امسحي الأوراق من محطة المسح' : 'بانتظار الاختبار ومسح الأوراق';
      case 'graded':
        if (rep && rep.scanned < rep.count) return 'مُسحت ' + T.ar(rep.scanned) + ' من ' + T.ar(rep.count) + ' ورقة';
        if (rep && rep.review) return pr ? T.ar(rep.review) + ' ورقة بانتظار مراجعة المعلمة' : 'راجعي ' + T.ar(rep.review) + ' ورقة فيها تظليل غير واضح';
        if (rep && rep.essayPending) return pr ? 'بانتظار رصد المقالي' : 'ارصدي درجات المقالي (' + T.ar(rep.essayPending) + ')';
        return pr ? 'جاهز للرصد في نور' : 'الكشف جاهز — ارصديه في نور وطابقيه';
      case 'done': return 'اكتمل الرصد والمطابقة';
    }
    return '';
  }
  function examCard(e) {
    var rep = A.scannable(e) ? A.reportOf(e) : null, st = C.STATUS[e.status] || C.STATUS.draft;
    var meta = [e.subject, A.classNames(e).join('، '), T.ar(C.fmt(C.totalMarks(e))) + ' درجة'].filter(Boolean).join(' | ');
    return h('a', { class: 'card exam-card', href: '#exam-' + e.id, onclick: function () { A.tab = ''; } },
      h('div', { class: 'row' }, h('h3', { text: e.title || 'اختبار بلا عنوان' }), chip(st.label, st.tone)),
      h('p', { class: 'meta', text: meta }),
      stepper(C.step(e, rep)),
      h('p', { class: 'next' }, h('span', { text: nextAction(e, rep) }), ic('back')));
  }
  function newExam() {
    var e = C.newExam(A.school()), guard = 0;
    while (Store.examByNum(e.num) && guard++ < 50) e.num = 1 + Math.floor(Math.random() * 4094);
    var ids = Object.keys(S.classes);
    if (ids.length === 1) e.classIds = [ids[0]];
    e.dateText = C.hijri();
    Store.saveExam(e);
    A.tab = 'q';
    A.go('exam-' + e.id);
  }
  function emptyTeacher() {
    return h('section', { class: 'card empty' },
      h('h2', { text: 'ابدئي أول اختبار' }),
      h('ol', { class: 'how' },
        h('li', null, h('b', { text: 'اكتبي الأسئلة' }), ' — اختيار من متعدد، صح وخطأ، مزاوجة، ناتج رقمي، ومقالي، مع رموز الرياضيات والعلوم.'),
        h('li', null, h('b', { text: 'أرسليها للمديرة' }), ' — تطلع ورقة اختبار رسمية PDF بترويسة المدرسة، وورقة الإجابة تتولّد تلقائيًا.'),
        h('li', null, h('b', { text: 'بعد المسح' }), ' — تراجعين الأوراق غير الواضحة، ترصدين المقالي، ثم تنسخين الكشف إلى نور وتطابقينه.')),
      h('div', { class: 'acts' }, btn('اختبار جديد', 'plus', 'primary', newExam), btn('جرّبي بمثال جاهز', 'eye', 'ghost', function () { var id = Store.loadSample(); A.toast('أضفنا فصلًا واختبارًا تجريبيين.', 'ok'); A.tab = 'q'; A.go('exam-' + id); })));
  }
  A.views.home = function (v) {
    var list = exams();
    if (A.role === 'principal') return principalHome(v, list);
    v.appendChild(head('اختباراتي', 'من كتابة السؤال إلى كشف نور، في مكان واحد.', list.length ? btn('اختبار جديد', 'plus', 'primary', newExam) : null));
    if (!list.length) { v.appendChild(emptyTeacher()); return; }
    if (!Object.keys(S.classes).length) v.appendChild(h('div', { class: 'note' }, ic('users'), h('span', null, 'ما أضفتِ فصولك بعد. ', h('a', { href: '#classes', text: 'أضيفي فصلًا وأسماء طالباته' }), ' حتى تُطبع أوراق الإجابة بأسمائهن.')));
    list.forEach(function (e) { v.appendChild(examCard(e)); });
  };
  function principalHome(v, list) {
    var inbox = list.filter(function (e) { return e.status === 'sent'; });
    var print = list.filter(function (e) { return e.status === 'approved' || e.status === 'printed'; });
    var run = list.filter(function (e) { return e.status === 'graded'; }), done = list.filter(function (e) { return e.status === 'done'; });
    v.appendChild(head('لوحة الإدارة', 'اعتماد الأسئلة، طباعة أوراق الإجابة، ومتابعة التصحيح والرصد.'));
    v.appendChild(h('div', { class: 'tiles' },
      tile(inbox.length, 'بانتظار اعتمادك', inbox.length ? 'warn' : ''), tile(print.length, 'للطباعة والمسح'), tile(run.length, 'قيد التصحيح'), tile(done.length, 'اكتمل رصدها', done.length ? 'ok' : '')));
    function block(title, arr, emptyText) {
      v.appendChild(h('h2', { class: 'sec', text: title }));
      if (!arr.length) v.appendChild(h('p', { class: 'quiet', text: emptyText }));
      arr.forEach(function (e) { v.appendChild(examCard(e)); });
    }
    block('وارد الاعتماد', inbox, 'لا يوجد اختبار بانتظار الاعتماد الآن.');
    if (print.length) block('معتمدة: طباعة ثم مسح', print, '');
    if (run.length) block('قيد التصحيح والمراجعة', run, '');
    if (done.length) block('مكتملة', done, '');
    var drafts = list.filter(function (e) { return e.status === 'draft' || e.status === 'returned'; });
    if (drafts.length) v.appendChild(h('p', { class: 'quiet', text: 'عند المعلمات ' + T.ar(drafts.length) + ' اختبار قيد الإعداد لم يُرسل بعد.' }));
  }
  function tile(n, label, tone) { return h('div', { class: 'tile ' + (tone || '') }, h('b', { text: typeof n === 'number' ? T.ar(n) : n }), h('span', { text: label })); }
  A.tile = tile;
  function usedBy(classId) { return exams().filter(function (e) { return (e.classIds || []).indexOf(classId) >= 0; }); }
  function editClass(cls) {
    var isNew = !cls, name = h('input', { type: 'text', value: cls ? cls.name : '', placeholder: 'مثال: أول ثانوي — ١/٣', maxlength: '60' });
    var names = h('textarea', { rows: '9', placeholder: 'الصقي الأسماء هنا: اسم في كل سطر', value: cls ? (cls.students || []).map(function (s) { return s.name; }).join('\n') : '' });
    var count = h('small', { text: '' });
    function upd() { count.textContent = 'عدد الأسماء المقروءة: ' + T.ar(C.parseNames(names.value).length); }
    names.addEventListener('input', upd); upd();
    A.modal({ title: isNew ? 'فصل جديد' : 'تعديل الفصل', wide: true,
      body: h('div', null, field('اسم الفصل', name), field('أسماء الطالبات', names, 'انسخي عمود الأسماء من كشف نور أو من إكسل والصقيه. التسلسل والأرقام تُحذف تلقائيًا، ولا نحفظ رقم الهوية.'), count),
      actions: [{ label: 'تراجع', cls: 'ghost' }, { label: 'حفظ', cls: 'primary', icon: 'check', run: function () {
        var nm = name.value.trim(), list = C.parseNames(names.value);
        if (!nm) { A.toast('اكتبي اسم الفصل.', 'bad'); return false; }
        if (!list.length) { A.toast('الصقي أسماء الطالبات (اسم ثنائي على الأقل في كل سطر).', 'bad'); return false; }
        var old = {};
        ((cls && cls.students) || []).forEach(function (s) { old[C.normName(s.name)] = s.id; });
        var out = { id: cls ? cls.id : 'c' + C.uid(7), name: nm, createdAt: cls ? cls.createdAt : Date.now(),
          students: list.map(function (n) { return { id: old[C.normName(n)] || 's' + C.uid(7), name: n }; }) };
        if (cls && cls.demo) out.demo = true;
        Store.saveClass(out);
        A.toast('حُفظ الفصل: ' + T.ar(list.length) + ' طالبة.', 'ok');
        A.render();
      } }] });
  }
  A.views.classes = function (v) {
    var list = Object.keys(S.classes).map(function (id) { return S.classes[id]; }).sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    var demo = !!window.QIS_DEMO;   // نسخة العرض العامة: فصل تجريبي ثابت
    v.appendChild(head('الفصول', 'أسماء الطالبات تُطبع على أوراق الإجابة، وبها يتعرّف التصحيح على صاحبة كل ورقة.', demo ? null : btn('فصل جديد', 'plus', 'primary', function () { editClass(null); })));
    if (demo) v.appendChild(h('div', { class: 'note' }, ic('alert'), h('span', { text: 'في نسخة العرض الفصل تجريبي ثابت بأسماء غير حقيقية. فصول مدرستك وأسماء طالباتك تُضاف في النسخة المرخّصة.' })));
    if (!list.length) v.appendChild(h('section', { class: 'card empty' }, h('h2', { text: 'لا يوجد فصل بعد' }), h('p', { text: 'أضيفي فصلًا والصقي أسماء طالباته من كشف نور.' })));
    list.forEach(function (c) {
      var used = usedBy(c.id);
      v.appendChild(h('section', { class: 'card class-card' },
        h('div', { class: 'row' }, h('h3', { text: c.name }), c.demo ? chip('تجريبي', 'warn') : null, chip(T.ar((c.students || []).length) + ' طالبة', 'muted')),
        h('p', { class: 'meta', text: (c.students || []).slice(0, 4).map(function (s) { return s.name; }).join('، ') + ((c.students || []).length > 4 ? ' …' : '') }),
        demo ? null : h('div', { class: 'acts' }, btn('تعديل الأسماء', 'edit', 'ghost small', function () { editClass(c); }),
          btn('حذف', 'trash', 'ghost small danger-text', function () {
            if (used.length) { A.toast('الفصل مرتبط باختبار «' + (used[0].title || 'بلا عنوان') + '». احذفي الاختبار أو أزيلي الفصل منه أولًا.', 'bad'); return; }
            A.confirm('حذف الفصل', 'يُحذف «' + c.name + '» وأسماء طالباته نهائيًا.', 'حذف', 'bad').then(function (ok) { if (ok) { Store.deleteClass(c.id); A.render(); } });
          }))));
    });
    v.appendChild(h('div', { class: 'note' }, ic('alert'), h('span', { text: 'الجلب المباشر لفصول المعلمة المسندة لها من نور يتفعّل مع إضافة «رصد نور» عند تشغيل قِس على نطاق المدرسة. إلى ذلك الحين: النسخ واللصق من كشف نور يأخذ ثواني.' })));
  };
  A.views.setup = function (v) {
    if (S.mode === 'db' && !S.schoolLoaded) { v.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spin' }), h('p', { text: 'جارٍ تحميل إعدادات المدرسة…' }))); return; }
    var sc = Store.clone(A.school()), tmr = null;
    function save() { clearTimeout(tmr); tmr = setTimeout(function () { Store.saveSchool(sc); }, 500); }
    function f(key, label, ph) {
      var el = h('input', { type: 'text', value: sc[key] || '', placeholder: ph || '', maxlength: '80' });
      el.addEventListener('input', function () { sc[key] = el.value; save(); });
      return field(label, el);
    }
    function logo(key, title, hint) {
      var url = Store.imageUrl(sc[key]), input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        if (!file) return;
        var b = A.busy('جارٍ رفع الشعار…');
        Store.putImage(file, 700).then(function (ref) { sc[key] = ref; return Store.saveSchool(sc); }).then(function () { b.done(); A.toast('حُفظ الشعار.', 'ok'); A.render(); },
          function (e) { b.done(); A.toast('تعذّر رفع الشعار: ' + ((e && e.message) || 'حاولي مرة ثانية'), 'bad'); });
      });
      return h('div', { class: 'logo-slot' },
        h('div', { class: 'logo-box' }, url ? h('img', { src: url, alt: title }) : h('span', { text: 'لا يوجد' })),
        h('div', null, h('b', { text: title }), h('small', { text: hint }),
          h('div', { class: 'acts' }, btn(url ? 'تغيير' : 'رفع الشعار', 'img', 'ghost small', function () { input.click(); }),
            url ? btn('إزالة', 'x', 'ghost small', function () { sc[key] = ''; Store.saveSchool(sc); A.render(); }) : null)), input);
    }
    v.appendChild(head('الإعدادات', 'هذه البيانات تظهر في ترويسة ورقة الاختبار وأوراق الإجابة.'));
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: 'ترويسة المدرسة' }),
      h('div', { class: 'grid2' }, f('name', 'اسم المدرسة', 'مثال: الثانوية الأولى بـ…'), f('dept', 'إدارة التعليم', 'مثال: الإدارة العامة للتعليم بـ…'),
        f('office', 'مكتب التعليم (اختياري)', ''), f('year', 'العام الدراسي', 'مثال: ١٤٤٨هـ'), f('teacher', 'اسم المعلمة (يُكتب على الورقة)', ''), f('ministry', 'السطر الثاني في الترويسة', 'وزارة التعليم'))));
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: 'الشعارات' }),
      logo('logoMoe', 'شعار الوزارة', 'ارفعي الشعار الرسمي من ملفات مدرستك؛ قِس لا يرسمه من عنده.'),
      logo('logoSchool', 'شعار المدرسة (اختياري)', 'يظهر بجانب شعار الوزارة في الترويسة.'),
      S.mode === 'db' && !S.canUpload ? h('p', { class: 'quiet', text: 'رفع الصور متاح لصاحبة الصفحة ومحرراتها.' }) : null));
    var demoE = exams().filter(function (e) { return e.demo; }), demoC = Object.keys(S.classes).filter(function (id) { return S.classes[id].demo; });
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: 'البيانات التجريبية' }),
      h('p', { class: 'quiet', text: demoE.length || demoC.length ? 'عندك ' + T.ar(demoE.length) + ' اختبار و' + T.ar(demoC.length) + ' فصل تجريبي بأسماء مخترعة للتجربة فقط.' : 'لا توجد بيانات تجريبية الآن.' }),
      h('div', { class: 'acts' },
        btn('أضيفي مثالًا تجريبيًا', 'plus', 'ghost', function () { Store.loadSample(); A.toast('أضفنا فصلًا واختبارًا تجريبيين.', 'ok'); A.render(); }),
        demoE.length || demoC.length ? btn('احذفي التجريبي كله', 'trash', 'ghost danger-text', function () {
          A.confirm('حذف البيانات التجريبية', 'تُحذف الاختبارات والفصول التجريبية ونتائجها. بياناتك الحقيقية ما تتأثر.', 'حذف', 'bad').then(function (ok) {
            if (!ok) return;
            demoE.forEach(function (e) { Store.deleteExam(e.id); });
            demoC.forEach(function (id) { if (!usedBy(id).length) Store.deleteClass(id); });
            A.toast('حُذفت البيانات التجريبية.', 'ok'); A.render();
          });
        }) : null)));
    v.appendChild(h('section', { class: 'card about' }, h('h2', { text: 'عن هذه النسخة' }),
      h('p', { text: S.mode === 'db' ? 'بياناتك محفوظة في حسابك وتظهر على جوالك وكمبيوترك.' : 'بياناتك محفوظة على هذا الجهاز فقط.' }),
      h('ul', { class: 'plain' },
        h('li', { text: 'يعمل الآن: بناء الأسئلة ورموز الرياضيات، ورقة الاختبار PDF، الإرسال والاعتماد، أوراق الإجابة بالأسماء، قراءة صور الماسح و PDF، المراجعة، المقالي، التقارير، كشف نور والمطابقة.' }),
        h('li', { text: 'التصحيح من الماسح الضوئي فقط وبعد اعتماد الأسئلة؛ صور الجوال تُرفض.' }),
        h('li', { text: 'يتفعّل عند التشغيل على نطاق المدرسة: حساب لكل معلمة بصلاحياتها، جلب الفصول من نور، والرصد بإضافة «رصد نور».' })),
      h('p', { class: 'brandline' }, h('b', { text: 'قِس' }), ' — من أثر — النسخة ١٫٠')));
    v.appendChild(h('section', { class: 'card about' }, h('h2', { text: 'التواصل وطلب العرض' }),
      h('p', { text: 'لطلب عرض تجريبي لمدرستك أو الاستفسار عن الترخيص السنوي:' }),
      h('div', { class: 'acts' },
        h('a', { class: 'btn primary', href: 'https://wa.me/966554352811', target: '_blank', rel: 'noopener' }, h('span', { text: 'واتساب ٠٥٥٤٣٥٢٨١١' })),
        h('a', { class: 'btn', href: 'https://www.instagram.com/athar_861', target: '_blank', rel: 'noopener' }, h('span', { text: 'إنستغرام أثر @athar_861', dir: 'auto' })))));
    v.appendChild(h('section', { class: 'card about' }, h('h2', { text: 'الحقوق' }),
      h('p', { text: '© ٢٠٢٦ ليلى الحايك (أثر). جميع الحقوق محفوظة.' }),
      h('p', { class: 'quiet', text: 'فكرة «قِس» وتصميمه وشعاره ونموذج ورقة الإجابة وبرمجته حقوق محفوظة لصاحبتها. لا يجوز نسخ التطبيق أو تعديله أو إعادة بيعه أو توزيعه، كليًا أو جزئيًا، دون إذن مكتوب. استخدام المدرسة له يكون بترخيص سنوي لا ينقل الملكية.' })));
  };
})();

(function () {
  'use strict';
  var A = QISApp, C = QISCore, T = QISText, L = QISLayout, Store = QISStore, S = Store.S, D = QISDocs, M = QISMath;
  var h = A.h, btn = A.btn, chip = A.chip, ic = A.ic, field = A.field;
  var ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
  var TABS = { teacher: [['q', 'الأسئلة'], ['p', 'الورقة'], ['s', 'التظليل'], ['r', 'النتائج'], ['n', 'نور']],
    principal: [['p', 'الاعتماد'], ['k', 'الطباعة'], ['r', 'المتابعة']] };
  var uiState = {};   // حالة عرض غير محفوظة لكل اختبار
  function ust(e) { return uiState[e.id] || (uiState[e.id] = { seg: 'list', key: false, cls: '', noorMax: '', round: 'none', paste: '', cmp: null }); }
  function ord(i) { return ORD[i] || T.ar(i + 1); }
  function iconBtn(icon, label, fn, cls) { return h('button', { class: 'icon-btn ' + (cls || ''), type: 'button', 'aria-label': label, title: label, onclick: fn }, ic(icon)); }
  function note(tone, text, extra) { return h('div', { class: 'note ' + (tone || '') }, ic(tone === 'ok' ? 'check' : 'alert'), h('span', { text: text }), extra || null); }
  function plain(t) {
    return String(t || '').replace(/[\u2066-\u2069]/g, '').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\\sqrt(\[[^\]]*\])?\{([^{}]*)\}/g, '√$2')
      .replace(/\\(vec|bar|hat)\{([^{}]*)\}/g, '$2').replace(/\\(matrix|det)\{[^{}]*\}/g, '[مصفوفة]').replace(/\\([A-Za-z]+)/g, function (m, n) { return T.SYM[n] || ''; }).replace(/[{}$]/g, '');
  }
  function grow(el) { el.style.height = 'auto'; el.style.height = Math.min(420, el.scrollHeight + 2) + 'px'; }
  function inp(obj, key, o) {
    o = o || {};
    var el = h(o.area ? 'textarea' : 'input', { type: o.area ? null : 'text', value: obj[key] == null ? '' : String(obj[key]), placeholder: o.ph || null, disabled: o.disabled,
      rows: o.area ? String(o.rows || 2) : null, inputmode: o.num ? 'decimal' : null, dir: o.dir || 'rtl', 'aria-label': o.label || o.ph || null, maxlength: o.max ? String(o.max) : null, class: o.cls || null });
    el.addEventListener('input', function () {
      if (o.num) { var raw = C.toLatinDigits(el.value).replace(/[^0-9.]/g, ''); obj[key] = raw === '' || isNaN(+raw) ? '' : +raw; } else obj[key] = el.value;
      A.touch(); if (o.area) grow(el); if (o.after) o.after();
    });
    if (o.area) setTimeout(function () { if (el.isConnected) grow(el); }, 0);
    return el;
  }
  function sel(obj, key, pairs, o) {
    o = o || {};
    var el = h('select', { disabled: o.disabled, 'aria-label': o.label || null }, pairs.map(function (p) { return h('option', { value: String(p[0]), selected: String(obj[key]) === String(p[0]) }, p[1]); }));
    el.addEventListener('change', function () { obj[key] = o.num ? +el.value : el.value; A.touch(); if (o.after) o.after(); });
    return el;
  }
  function seg(pairs, get, set, o) {
    var box = h('div', { class: 'seg ' + ((o && o.cls) || ''), role: 'group', 'aria-label': (o && o.label) || null });
    pairs.forEach(function (p) {
      box.appendChild(h('button', { type: 'button', class: get() === p[0] ? 'on' : '', 'aria-pressed': get() === p[0] ? 'true' : 'false', onclick: function () {
        set(p[0]);
        Array.prototype.forEach.call(box.children, function (b, i) { var on = pairs[i][0] === get(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      } }, p[1]));
    });
    return box;
  }
  function issues(e) {
    var out = [];
    if (!String(e.title || '').trim()) out.push('اكتبي عنوان الاختبار.');
    if (!String(e.subject || '').trim()) out.push('اكتبي اسم المادة.');
    if (!(e.classIds || []).filter(function (id) { return S.classes[id]; }).length) out.push('اختاري فصلًا واحدًا على الأقل.');
    if (!(e.sections || []).length) out.push('أضيفي سؤالًا واحدًا على الأقل.');
    (e.sections || []).forEach(function (sec, si) {
      var name = 'السؤال ' + ord(si);
      if (!(sec.items || []).length) out.push(name + ': بلا فقرات.');
      if (sec.type !== 'essay' && !(+sec.each > 0)) out.push(name + ': حدّدي درجة الفقرة.');
      if (sec.type === 'match' && (sec.options || []).some(function (o) { return !String(o).trim(); })) out.push(name + ': أكملي خيارات العمود (ب).');
      (sec.items || []).forEach(function (it, ii) {
        var tag = name + '، الفقرة ' + T.ar(ii + 1);
        if (!String(it.text || '').trim() && !it.img) out.push(tag + ': بلا نص.');
        if ((String(it.text || '').split('$').length - 1) % 2) out.push(tag + ': معادلة غير مغلقة (علامة $ ناقصة).');
        if (sec.type === 'mcq') {
          if ((it.opts || []).some(function (o) { return !String(o).trim(); })) out.push(tag + ': فيها خيار فارغ.');
          if (!(+it.ans >= 0 && +it.ans < (it.opts || []).length)) out.push(tag + ': حدّدي الإجابة الصحيحة.');
        }
        if (sec.type === 'match' && !(+it.ans >= 0 && +it.ans < (sec.options || []).length)) out.push(tag + ': حدّدي الحرف الصحيح.');
        if (sec.type === 'num') {
          if (it.ans === '' || it.ans == null || isNaN(+it.ans) || +it.ans < 0 || +it.ans % 1) out.push(tag + ': الإجابة عدد صحيح غير سالب.');
          else if (String(+it.ans).length > (+it.digits || 3)) out.push(tag + ': الإجابة أطول من عدد الخانات.');
        }
        if (sec.type === 'essay' && !(+it.marks > 0)) out.push(tag + ': حدّدي درجتها.');
      });
    });
    if (D.layoutOf(e).overflow) out.push('الفقرات الموضوعية أكثر مما تتحمله ورقة إجابة واحدة. قلّليها أو اقسمي الاختبار.');
    return out;
  }
  function issueBox(iss) {
    return h('div', { class: 'note warn col' }, h('b', { text: 'قبل الإرسال، أكملي التالي:' }),
      h('ul', null, iss.slice(0, 6).map(function (s) { return h('li', { text: s }); }), iss.length > 6 ? h('li', { text: 'و' + T.ar(iss.length - 6) + ' ملاحظات أخرى…' }) : null));
  }
  function defaultTab(e, role) {
    if (role === 'principal') return e.status === 'approved' || e.status === 'printed' ? 'k' : (e.status === 'graded' || e.status === 'done' ? 'r' : 'p');
    return { draft: 'q', returned: 'q', sent: 'p', approved: 's', printed: 's', graded: 'r', done: 'n' }[e.status] || 'q';
  }
  A.views.exam = function (v) {
    var e = A.exam;
    if (!e) { v.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spin' }), h('p', { text: 'جارٍ فتح الاختبار…' }))); return; }
    var role = A.role === 'principal' ? 'principal' : 'teacher', tabs = TABS[role], sc = C.STATUS[e.status] || C.STATUS.draft;
    if (!tabs.some(function (t) { return t[0] === A.tab; })) A.tab = defaultTab(e, role);
    v.appendChild(h('div', { class: 'exam-head' },
      h('a', { class: 'icon-btn', href: '#home', 'aria-label': 'رجوع للقائمة' }, ic('back')),
      h('div', { class: 'grow' }, h('h1', { text: e.title || 'اختبار بلا عنوان' }),
        h('p', { class: 'sub', text: [e.subject, A.classNames(e).join('، ')].filter(Boolean).join(' | ') || 'أكملي بيانات الاختبار' })),
      chip(sc.label, sc.tone)));
    v.appendChild(A.stepper(C.step(e, A.scannable(e) ? A.reportOf(e) : null)));
    if (e.status === 'returned' && e.note) v.appendChild(note('bad', 'ملاحظة المديرة: ' + e.note));
    v.appendChild(h('div', { class: 'tabbar', role: 'tablist' }, tabs.map(function (t) {
      return h('button', { type: 'button', role: 'tab', 'aria-selected': t[0] === A.tab ? 'true' : 'false', class: t[0] === A.tab ? 'on' : '', onclick: function () { A.flush(); A.tab = t[0]; M.close(); A.render(); window.scrollTo(0, 0); } }, t[1]);
    })));
    var body = h('div', { class: 'tab-body' });
    v.appendChild(body);
    ({ q: tabQ, p: tabP, s: tabS, k: tabK, r: tabR, n: tabN })[A.tab](body, e, role);
  };
  function tabQ(v, e) {
    var lock = A.locked(e), nOf = {}, sumBox = h('section', { class: 'card sum' }), pills = [];
    L.flatten(e).forEach(function (t) { nOf[t.sid + '/' + t.iid] = t.n; });
    function dir() { return e.lang === 'en' ? 'ltr' : 'rtl'; }
    function refresh() {
      pills.forEach(function (p) { p.el.textContent = T.ar(C.fmt(C.secMarks(p.sec))) + ' درجة'; });
      var iss = lock ? [] : issues(e);
      sumBox.textContent = '';
      sumBox.appendChild(h('div', { class: 'tiles' }, A.tile(T.ar(C.fmt(C.totalMarks(e))), 'مجموع الدرجات'), A.tile(L.flatten(e).length, 'فقرة تُصحَّح آليًا'), A.tile(C.essayItems(e).length, 'فقرة مقالية')));
      if (!lock) {
        sumBox.appendChild(iss.length ? issueBox(iss) : note('ok', 'الاختبار مكتمل وجاهز للمعاينة والإرسال.'));
        sumBox.appendChild(h('div', { class: 'acts' }, btn('معاينة ورقة الاختبار', 'eye', 'primary', function () { A.flush(); A.tab = 'p'; M.close(); A.render(); window.scrollTo(0, 0); })));
      }
    }
    function redraw(focusId) {
      A.touch(); M.close(); A.render();
      if (focusId) setTimeout(function () { var el = document.querySelector('#it-' + focusId + ' textarea'); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } }, 30);
    }
    function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; redraw(); }
    if (lock) {
      v.appendChild(h('div', { class: 'note warn col' },
        h('span', { text: e.status === 'sent' ? 'أُرسل الاختبار للمديرة، فتعديل الأسئلة مقفل.' : 'الاختبار معتمد، فترتيب الأسئلة ونصوصها ثابتة حتى تبقى أوراق الإجابة المطبوعة صالحة.' }),
        h('span', { text: 'تقدرين تصححين «الإجابة الصحيحة» لأي فقرة في أي وقت، والدرجات تُعاد احتسابها فورًا.' }),
        e.status === 'sent' ? h('div', { class: 'acts' }, btn('سحب للتعديل', 'edit', 'small', function () { Store.patchExam(e.id, { status: 'draft' }).then(function () { A.toast('رجع الاختبار مسودة.', 'ok'); }); A.exam.status = 'draft'; A.render(); })) : null));
    }
    var clsIds = Object.keys(S.classes);
    var clsBox = h('div', { class: 'chips' }, clsIds.map(function (id) {
      var on = (e.classIds || []).indexOf(id) >= 0;
      return h('button', { type: 'button', class: 'pickchip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', disabled: lock, onclick: function () {
        var i = e.classIds.indexOf(id); if (i >= 0) e.classIds.splice(i, 1); else e.classIds.push(id);
        this.classList.toggle('on', i < 0); this.setAttribute('aria-pressed', i < 0 ? 'true' : 'false'); A.touch(); refresh();
      } }, S.classes[id].name + ' (' + T.ar((S.classes[id].students || []).length) + ')');
    }));
    var dateIn = inp(e, 'dateText', { ph: 'مثال: ١٥/٧/١٤٤٨هـ', disabled: lock });
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: 'بيانات الاختبار' }),
      h('div', { class: 'grid2' },
        field('عنوان الاختبار', inp(e, 'title', { ph: 'مثال: اختبار الفترة الأولى', disabled: lock, max: 90, after: refresh })),
        field('المادة', inp(e, 'subject', { ph: 'مثال: الرياضيات ١-١', disabled: lock, max: 60, after: refresh })),
        field('الصف', inp(e, 'grade', { ph: 'مثال: الأول الثانوي', disabled: lock, max: 40 })),
        field('نوع الاختبار', sel(e, 'kind', Object.keys(C.KINDS).map(function (k) { return [k, C.KINDS[k]]; }), { disabled: lock })),
        field('الفصل الدراسي', sel(e, 'term', [['الأول', 'الأول'], ['الثاني', 'الثاني'], ['الثالث', 'الثالث']], { disabled: lock })),
        field('الزمن', inp(e, 'duration', { ph: 'مثال: ساعة ونصف', disabled: lock, max: 30 })),
        field('التاريخ', h('div', { class: 'with-btn' }, dateIn, lock ? null : btn('اليوم', null, 'ghost small', function () { e.dateText = C.hijri(); dateIn.value = e.dateText; A.touch(); }))),
        field('لغة الورقة', sel(e, 'lang', [['ar', 'عربية (من اليمين)'], ['en', 'English (من اليسار)']], { disabled: lock, after: function () {
          (e.sections || []).forEach(function (sec) { var ty = C.TYPES[sec.type]; if (sec.title === ty.title || sec.title === ty.titleEn) sec.title = e.lang === 'en' ? ty.titleEn : ty.title; });
          redraw();
        } })),
        field('اسم المعلمة', inp(e, 'teacher', { ph: 'يظهر في آخر الورقة', disabled: lock, max: 60 }))),
      h('div', { class: 'field' }, h('span', { class: 'lab', text: 'الفصول المختبَرة' }),
        clsIds.length ? clsBox : h('p', { class: 'quiet' }, 'ما عندك فصول بعد. ', h('a', { href: '#classes', text: 'أضيفي فصلًا وأسماء طالباته' }), '.'))));
    var skills = {};
    (e.sections || []).forEach(function (sec) { (sec.items || []).forEach(function (it) { if (it.skill) skills[it.skill] = 1; }); });
    v.appendChild(h('datalist', { id: 'skills' }, Object.keys(skills).map(function (s) { return h('option', { value: s }); })));
    var let_ = QISSheet.letters(e.lang);
    (e.sections || []).forEach(function (sec, si) {
      var ty = C.TYPES[sec.type], pill = h('span', { class: 'pill' });
      pills.push({ el: pill, sec: sec });
      var card = h('section', { class: 'card qsec' },
        h('div', { class: 'row' }, h('h2', { text: 'السؤال ' + ord(si) }), chip(ty.name, ty.auto ? 'gold' : 'muted'), pill,
          lock ? null : h('span', { class: 'tools' }, si > 0 ? iconBtn('back', 'تقديم السؤال', function () { move(e.sections, si, -1); }, 'up') : null,
            si < e.sections.length - 1 ? iconBtn('back', 'تأخير السؤال', function () { move(e.sections, si, 1); }, 'dn') : null,
            iconBtn('trash', 'حذف السؤال', function () { A.confirm('حذف السؤال', 'يُحذف السؤال ' + ord(si) + ' وكل فقراته.', 'حذف', 'bad').then(function (ok) { if (ok) { e.sections.splice(si, 1); redraw(); } }); }))),
        field('رأس السؤال (التعليمات)', inp(sec, 'title', { area: true, rows: 2, disabled: lock, dir: dir() })),
        sec.type !== 'essay' ? field('درجة كل فقرة', inp(sec, 'each', { num: true, disabled: lock, cls: 'short', after: refresh })) : null);
      if (sec.type === 'match') {
        var ob = h('div', { class: 'opts' });
        (sec.options || []).forEach(function (o, k) {
          ob.appendChild(h('div', { class: 'opt' }, h('span', { class: 'letter', text: let_[k] }), M.wrap(inp(sec.options, k, { ph: 'عبارة العمود (ب)', disabled: lock, after: refresh, dir: dir() }), { small: true, dir: dir }),
            !lock && sec.options.length > 2 ? iconBtn('x', 'حذف الخيار', function () { sec.options.splice(k, 1); sec.items.forEach(function (it) { if (it.ans > k) it.ans--; else if (it.ans === k) it.ans = 0; }); redraw(); }) : null));
        });
        card.appendChild(h('div', { class: 'field' }, h('span', { class: 'lab', text: 'العمود (ب): الخيارات' }), ob,
          !lock && sec.options.length < 6 ? btn('خيار', 'plus', 'ghost small', function () { sec.options.push(''); redraw(); }) : null));
      }
      (sec.items || []).forEach(function (it, ii) {
        var n = nOf[sec.id + '/' + it.id], box = h('div', { class: 'item', id: 'it-' + it.id });
        var file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
        file.addEventListener('change', function () {
          var f = file.files && file.files[0];
          if (!f) return;
          var b = A.busy('جارٍ إرفاق الصورة…');
          Store.putImage(f, 1100).then(function (ref) { b.done(); it.img = ref; redraw(); }, function (er) { b.done(); A.toast('تعذّر إرفاق الصورة: ' + ((er && er.message) || ''), 'bad'); });
        });
        box.appendChild(h('div', { class: 'row' }, h('span', { class: 'qn', text: sec.type === 'essay' ? T.ar(ii + 1) : (n ? T.ar(n) : '•') }),
          h('span', { class: 'qn-lab', text: sec.type === 'essay' ? 'مقالي — تُصحَّح يدويًا' : 'رقمها في ورقة الإجابة' }),
          lock ? null : h('span', { class: 'tools' }, iconBtn('img', 'إرفاق صورة أو رسم', function () { file.click(); }),
            ii > 0 ? iconBtn('back', 'تقديم الفقرة', function () { move(sec.items, ii, -1); }, 'up') : null,
            ii < sec.items.length - 1 ? iconBtn('back', 'تأخير الفقرة', function () { move(sec.items, ii, 1); }, 'dn') : null,
            iconBtn('trash', 'حذف الفقرة', function () { sec.items.splice(ii, 1); redraw(); })), file));
        box.appendChild(M.wrap(inp(it, 'text', { area: true, rows: 2, ph: sec.type === 'match' ? 'عبارة العمود (أ)' : 'نص الفقرة…', disabled: lock, after: refresh, dir: dir() }), { dir: dir }));
        if (it.img) box.appendChild(h('div', { class: 'thumb' }, h('img', { src: Store.imageUrl(it.img), alt: 'صورة مرفقة بالفقرة' }),
          lock ? null : btn('إزالة الصورة', 'x', 'ghost small', function () { delete it.img; redraw(); })));
        if (sec.type === 'mcq') {
          var ob2 = h('div', { class: 'opts' });
          function paint() { Array.prototype.forEach.call(ob2.children, function (r, k) { r.classList.toggle('right', +it.ans === k); }); }
          (it.opts || []).forEach(function (o, k) {
            ob2.appendChild(h('div', { class: 'opt' },
              h('label', { class: 'pick', title: 'الإجابة الصحيحة' }, h('input', { type: 'radio', name: 'ans-' + it.id, checked: +it.ans === k, 'aria-label': 'الإجابة الصحيحة: ' + let_[k], onchange: function () { it.ans = k; A.touch(); paint(); refresh(); } }), h('span', { text: let_[k] })),
              M.wrap(inp(it.opts, k, { ph: 'الخيار ' + let_[k], disabled: lock, after: refresh, dir: dir() }), { small: true, dir: dir }),
              !lock && it.opts.length > 2 ? iconBtn('x', 'حذف الخيار', function () { it.opts.splice(k, 1); if (it.ans > k) it.ans--; else if (it.ans === k) it.ans = 0; redraw(); }) : null));
          });
          paint();
          box.appendChild(ob2);
          box.appendChild(h('div', { class: 'row sub-row' }, h('small', { text: 'علّمي دائرة الإجابة الصحيحة.' }), !lock && it.opts.length < 5 ? btn('خيار', 'plus', 'ghost small', function () { it.opts.push(''); redraw(); }) : null));
        } else if (sec.type === 'tf') {
          box.appendChild(h('div', { class: 'field inline' }, h('span', { class: 'lab', text: 'الإجابة الصحيحة' }),
            seg([[true, 'صح'], [false, 'خطأ']], function () { return !!it.ans; }, function (val) { it.ans = val; A.touch(); }, { label: 'الإجابة الصحيحة' })));
        } else if (sec.type === 'match') {
          box.appendChild(h('div', { class: 'field inline' }, h('span', { class: 'lab', text: 'يقابلها في العمود (ب)' }),
            sel(it, 'ans', (sec.options || []).map(function (o, k) { return [k, let_[k] + (o ? ' — ' + plain(o).slice(0, 28) : '')]; }), { num: true, label: 'الحرف الصحيح' })));
        } else if (sec.type === 'num') {
          box.appendChild(h('div', { class: 'grid2 tight' },
            field('الإجابة الصحيحة', inp(it, 'ans', { num: true, ph: 'عدد صحيح', after: refresh }), 'عدد صحيح غير سالب تظلّله الطالبة خانةً خانة.'),
            field('عدد الخانات', sel(it, 'digits', [1, 2, 3, 4, 5].map(function (d) { return [d, T.ar(d)]; }), { num: true, disabled: lock, after: refresh }))));
        } else {
          box.appendChild(h('div', { class: 'grid2 tight' },
            field('الدرجة', inp(it, 'marks', { num: true, disabled: lock, after: refresh })),
            field('أسطر الإجابة', sel(it, 'lines', [2, 3, 4, 5, 6, 8, 10, 12].map(function (d) { return [d, T.ar(d)]; }), { num: true, disabled: lock }))));
        }
        var sk = inp(it, 'skill', { ph: 'المهارة أو ناتج التعلّم (اختياري)', disabled: lock, max: 50, cls: 'skill' });
        sk.setAttribute('list', 'skills');
        box.appendChild(sk);
        card.appendChild(box);
      });
      if (!lock) card.appendChild(btn('فقرة جديدة', 'plus', 'ghost', function () { var it = C.newItem(sec.type); sec.items.push(it); redraw(it.id); }));
      v.appendChild(card);
    });
    if (!lock) {
      v.appendChild(h('section', { class: 'card add' }, h('h2', { text: (e.sections || []).length ? 'أضيفي سؤالًا آخر' : 'أضيفي أول سؤال' }),
        h('div', { class: 'addgrid' }, Object.keys(C.TYPES).map(function (k) {
          var ty = C.TYPES[k];
          return h('button', { type: 'button', class: 'addbtn', onclick: function () { var s = C.newSection(k, e.lang); e.sections.push(s); redraw(s.items[0].id); } },
            h('b', { text: ty.name }), h('small', { text: ty.auto ? 'تصحيح آلي' : 'ترصدينه أنتِ' }));
        }))));
    }
    refresh();
    v.appendChild(sumBox);
    if (A.role === 'teacher') v.appendChild(h('div', { class: 'acts end' }, btn('حذف الاختبار', 'trash', 'ghost danger-text small', function () {
      A.confirm('حذف الاختبار', 'يُحذف «' + (e.title || 'الاختبار') + '» مع نتائجه نهائيًا.', 'حذف', 'bad').then(function (ok) {
        if (!ok) return;
        A.dirty = false; A.exam = null; Store.deleteExam(e.id); A.toast('حُذف الاختبار.', 'ok'); A.go('home');
      });
    })));
  }
  function pagesBox() {
    var box = h('div', { class: 'pages', title: 'اضغطي على الورقة للتكبير' });
    box.addEventListener('click', function (ev) { if (ev.target && ev.target.classList && ev.target.classList.contains('page')) box.classList.toggle('zoom'); });
    return box;
  }
  function paperBox(e) {
    var box = pagesBox(); box.appendChild(h('p', { class: 'quiet', text: 'جارٍ رسم الورقة…' }));
    setTimeout(function () {
      if (!box.isConnected) return;
      D.paperPreview(box, e).catch(function (er) { console.error(er); box.textContent = ''; box.appendChild(note('bad', 'تعذّر رسم المعاينة.')); });
    }, 20);
    return box;
  }
  function dlPaper(e) { return btn('تحميل PDF', 'down', '', function () { A.flush(); D.save('ورقة اختبار - ' + (e.title || 'بلا عنوان'), function (b) { return D.paperPdf(e, function (i, n) { b.set('جارٍ تجهيز الصفحة ' + T.ar(i) + ' من ' + T.ar(n) + '…'); }); }, 'جارٍ تجهيز ورقة الاختبار…'); }); }
  function tabP(v, e, role) {
    if (role === 'teacher') {
      var iss = issues(e);
      if (e.status === 'draft' || e.status === 'returned') {
        if (iss.length) v.appendChild(issueBox(iss));
        v.appendChild(h('div', { class: 'acts' },
          btn(e.status === 'returned' ? 'إعادة الإرسال للمديرة' : 'إرسال للمديرة', 'send', 'primary', function () {
            if (iss.length) { A.toast('أكملي الملاحظات أولًا.', 'bad'); return; }
            A.confirm('إرسال للمديرة', 'تُرسل ورقة «' + e.title + '» للاعتماد، ويُقفل تعديل الأسئلة إلى أن تعتمدها المديرة أو تعيدها.', 'إرسال').then(function (ok) {
              if (!ok) return;
              if (e.status === 'returned') { e.version = (e.version || 1) + 1; A.dirty = true; }
              A.flush();
              Store.patchExam(e.id, { status: 'sent', sentAt: Date.now(), note: '' });
              A.exam.status = 'sent'; A.toast('أُرسلت للمديرة.', 'ok'); A.render();
            });
          }, { disabled: !!iss.length }),
          dlPaper(e)));
        v.appendChild(h('p', { class: 'quiet', text: 'حمّلي الـPDF لمشاركته أو طباعته. ورقة الإجابة تتولّد تلقائيًا من أسئلتك.' }));
      } else if (e.status === 'sent') {
        v.appendChild(note('warn', 'الورقة عند المديرة بانتظار الاعتماد.'));
        v.appendChild(h('div', { class: 'acts' }, btn('سحب للتعديل', 'edit', '', function () { Store.patchExam(e.id, { status: 'draft' }); A.exam.status = 'draft'; A.tab = 'q'; A.render(); }), dlPaper(e)));
      } else { v.appendChild(note('ok', 'الورقة معتمدة من المديرة.')); v.appendChild(h('div', { class: 'acts' }, dlPaper(e))); }
    } else {
      if (e.status === 'sent') {
        v.appendChild(h('div', { class: 'acts' },
          btn('اعتماد الأسئلة', 'check', 'primary', function () {
            A.confirm('اعتماد الأسئلة', 'الاعتماد يثبّت الأسئلة وترتيبها، ويولّد ورقة إجابة باسم كل طالبة. بعده يُفتح المسح والتصحيح لهذا الاختبار.', 'اعتماد').then(function (ok) {
              if (!ok) return;
              var spec = L.flatten({ sections: e.sections });
              Store.patchExam(e.id, { status: 'approved', approvedAt: Date.now(), spec: spec, note: '' });
              Store.ensureSheets(S.exams[e.id]);
              A.exam = Store.clone(S.exams[e.id]); A.tab = 'k'; A.toast('اعتُمدت الأسئلة. أوراق الإجابة جاهزة للطباعة.', 'ok'); A.render(); window.scrollTo(0, 0);
            });
          }),
          btn('إعادة للمعلمة بملاحظة', 'edit', '', function () {
            A.ask('إعادة للمعلمة', 'ملاحظتك (تظهر للمعلمة أعلى الاختبار)', '', 'إعادة').then(function (txt) {
              if (txt == null) return;
              Store.patchExam(e.id, { status: 'returned', note: txt || 'يُرجى المراجعة.' });
              A.toast('أُعيدت للمعلمة.', 'ok'); A.go('home');
            });
          }),
          dlPaper(e)));
      } else if (e.status === 'draft' || e.status === 'returned') v.appendChild(note('', 'المعلمة لم ترسل هذه الورقة للاعتماد بعد.'));
      else { v.appendChild(note('ok', 'اعتمدتِ هذه الورقة.')); v.appendChild(h('div', { class: 'acts' }, dlPaper(e))); }
    }
    v.appendChild(paperBox(e));
  }
  function tabS(v, e) {
    var lay = D.layoutOf(e), u = ust(e), box = pagesBox();
    if (!lay.count) { v.appendChild(note('', 'ما في فقرات موضوعية، فلا تُولَّد ورقة إجابة. الاختبار المقالي يُرصد يدويًا من «النتائج».')); return; }
    if (lay.overflow) v.appendChild(note('bad', 'الفقرات أكثر مما تتحمله ورقة واحدة.'));
    v.appendChild(note('', 'هذه عيّنة للشكل فقط. الأوراق المسمّاة باسم كل طالبة ورمزها تطبعها الإدارة بعد الاعتماد، والتصحيح يكون من الماسح الضوئي.'));
    function draw() { D.sheetPreview(box, e, null, u.key ? { fill: D.keyFill(e), sample: false, student: 'نموذج الإجابة — خاص بالمعلمة' } : null); }
    v.appendChild(h('div', { class: 'acts' },
      seg([[false, 'ورقة فارغة'], [true, 'نموذج الإجابة']], function () { return u.key; }, function (val) { u.key = val; draw(); }, { label: 'نوع المعاينة' }),
      btn('تحميل نموذج الإجابة PDF', 'down', '', function () { D.save('نموذج الإجابة - ' + (e.title || 'اختبار'), function () { return D.keyPdf(e); }); })));
    v.appendChild(box);
    setTimeout(function () { if (box.isConnected) draw(); }, 20);
  }
  function tabK(v, e) {
    if (!A.scannable(e)) { v.appendChild(note('', 'الطباعة تُفتح بعد اعتماد الأسئلة.')); return; }
    var lay = D.layoutOf(e), list = Store.studentsOf(e), box = pagesBox();
    Store.ensureSheets(e);
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: 'أوراق الإجابة بأسماء الطالبات' }),
      lay.count ? h('div', { class: 'rows' }, (e.classIds || []).filter(function (id) { return S.classes[id]; }).map(function (id) {
        var c = S.classes[id], n = (c.students || []).length;
        return h('div', { class: 'rowline' }, h('div', { class: 'grow' }, h('b', { text: c.name }), h('small', { text: T.ar(n) + ' ورقة' })),
          btn('تحميل PDF', 'down', 'small', function () {
            D.save('أوراق الإجابة - ' + c.name + ' - ' + (e.title || ''), function (b) { return D.sheetsPdf(e, id, function (i, t) { b.set('جارٍ تجهيز الورقة ' + T.ar(i) + ' من ' + T.ar(t) + '…'); }); }, 'جارٍ تجهيز الأوراق…');
          }));
      })) : h('p', { class: 'quiet', text: 'الاختبار مقالي كله، فلا توجد أوراق تظليل.' }),
      h('ul', { class: 'plain' },
        h('li', { text: 'اطبعي بالحجم الفعلي ١٠٠٪ على A4 أبيض، بدون «ملاءمة للصفحة».' }),
        h('li', { text: 'لكل طالبة ورقة باسمها ورمز خاص؛ لا تُصوَّر ورقة واحدة لعدة طالبات.' }),
        h('li', { text: 'التظليل بقلم أزرق أو أسود غامق أو رصاص HB.' }))));
    v.appendChild(h('div', { class: 'acts' }, dlPaper(e),
      e.status === 'approved' ? btn('تمّت الطباعة', 'check', 'primary', function () { Store.patchExam(e.id, { status: 'printed', printedAt: Date.now() }); A.exam.status = 'printed'; A.toast('سُجّلت الطباعة. بعد الاختبار: محطة المسح.', 'ok'); A.render(); }) : null,
      e.status !== 'approved' ? h('a', { class: 'btn', href: '#scan' }, ic('scan'), h('span', { text: 'محطة المسح' })) : null));
    if (lay.count && list.length) {
      v.appendChild(h('h2', { class: 'sec', text: 'معاينة: ورقة ' + list[0].name }));
      v.appendChild(box);
      setTimeout(function () { if (box.isConnected) D.sheetPreview(box, e, list[0]); }, 20);
    }
  }
  function ansText(e, k, a) {
    var let_ = QISSheet.letters(e.lang);
    if (k.t.type === 'num') return a == null ? '؟' : (a === '' ? '—' : T.num(a, e.lang));
    if (a === -1 || a == null) return '—';
    if (a === -2) return '؟';
    return k.t.type === 'tf' ? (a === 0 ? 'ص' : 'خ') : (let_[a] || '؟');
  }
  function gradeText(g) { return T.ar(C.fmt(g.total)) + ' من ' + T.ar(C.fmt(g.max)); }
  function studentModal(e, x, canEdit) {
    var key = C.answerKey(e), let_ = QISSheet.letters(e.lang), essays = C.essayItems(e);
    var row = x.row ? Store.clone(x.row) : { a: null, f: [], e: {}, abs: false, at: 0, src: 'manual' }, open = {}, body = h('div', { class: 'stu' });
    function draw() {
      var g = C.grade(e, row);
      body.textContent = '';
      body.appendChild(h('div', { class: 'tiles' }, A.tile(row.abs ? 'غائبة' : gradeText(g), 'المجموع'), A.tile(T.ar(C.fmt(g.obj)) + ' من ' + T.ar(C.fmt(g.objMax)), 'الموضوعي'),
        essays.length ? A.tile(T.ar(C.fmt(g.essay)) + ' من ' + T.ar(C.fmt(g.essayMax)), 'المقالي') : null));
      if (canEdit) body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: row.abs, onchange: function () { row.abs = this.checked; draw(); } }), h('span', { text: 'غائبة عن الاختبار' })));
      if (essays.length) {
        body.appendChild(h('h4', { text: 'درجات المقالي' }));
        essays.forEach(function (es, i) {
          var el = h('input', { type: 'text', inputmode: 'decimal', class: 'short', disabled: !canEdit, value: row.e[es.item.id] == null ? '' : String(row.e[es.item.id]), 'aria-label': 'درجة المقالي ' + (i + 1) });
          el.addEventListener('change', function () {
            var raw = C.toLatinDigits(el.value).replace(/[^0-9.]/g, '');
            if (raw === '' || isNaN(+raw)) row.e[es.item.id] = null; else row.e[es.item.id] = Math.max(0, Math.min(+raw, +es.item.marks || 0));
            draw();
          });
          body.appendChild(h('div', { class: 'rowline' }, h('div', { class: 'grow' }, h('b', { text: 'مقالي ' + T.ar(i + 1) }), h('small', { text: plain(es.item.text).slice(0, 70) })), el, h('span', { class: 'of', text: 'من ' + T.ar(C.fmt(+es.item.marks || 0)) })));
        });
      }
      if (!key.length) return;
      body.appendChild(h('h4', { text: 'إجابات ورقة التظليل' }));
      if (!row.a) { body.appendChild(h('p', { class: 'quiet', text: 'لم تُمسح ورقتها بعد.' })); return; }
      var tb = h('div', { class: 'ans' });
      key.forEach(function (k, i) {
        var a = row.a[i], fl = row.f[i], ok = C.isRight(k, a), need = !!C.REVIEW[fl], crop = need ? D.cropOf(e.id, x.s.id, k.t.n) : '';
        var line = h('div', { class: 'ans-row' + (need ? ' need' : '') },
          h('span', { class: 'qn', text: T.ar(k.t.n) }),
          h('span', { class: 'a', text: ansText(e, k, a) }),
          h('span', { class: 'k', text: 'الصحيح: ' + ansText(e, k, k.ans) }),
          h('span', { class: 'mk ' + (ok ? 'ok' : 'no'), text: ok ? '✓' : '✗' }),
          need ? chip(C.REVIEW[fl], 'warn') : (fl === 'fixed' ? chip('عُدّلت يدويًا', 'muted') : null),
          canEdit && !need && !open[i] ? h('button', { type: 'button', class: 'link', onclick: function () { open[i] = 1; draw(); } }, 'تعديل') : null);
        tb.appendChild(line);
        if (crop) tb.appendChild(h('img', { class: 'crop', src: crop, alt: 'صورة سطر الفقرة ' + k.t.n + ' من ورقة الطالبة' }));
        if (canEdit && (need || open[i])) {
          var fix;
          if (k.t.type === 'num') {
            fix = h('input', { type: 'text', inputmode: 'numeric', class: 'short', value: a == null ? '' : String(a), placeholder: 'الناتج', 'aria-label': 'الناتج الذي كتبته الطالبة' });
            fix.addEventListener('change', function () { row.a[i] = C.toLatinDigits(fix.value).replace(/[^0-9]/g, ''); row.f[i] = 'fixed'; delete open[i]; draw(); });
          } else {
            var pairs = [[-1, 'فارغة / ملغاة']];
            for (var j = 0; j < k.t.k; j++) pairs.push([j, k.t.type === 'tf' ? (j === 0 ? 'صح' : 'خطأ') : let_[j]]);
            fix = h('select', { 'aria-label': 'الإجابة المعتمدة بعد المراجعة' }, h('option', { value: '', text: 'اختاري الإجابة المعتمدة…' }), pairs.map(function (p) { return h('option', { value: String(p[0]) }, p[1]); }));
            fix.addEventListener('change', function () { if (fix.value === '') return; row.a[i] = +fix.value; row.f[i] = 'fixed'; delete open[i]; draw(); });
          }
          tb.appendChild(h('div', { class: 'fix' }, h('small', { text: 'ارجعي للورقة الأصلية ثم ثبّتي الإجابة:' }), fix));
        }
      });
      body.appendChild(tb);
    }
    draw();
    A.modal({ title: x.s.name, wide: true, body: body, actions: canEdit ? [{ label: 'تراجع', cls: 'ghost' }, { label: 'حفظ', cls: 'primary', icon: 'check', run: function () {
      if (!row.a && !key.length) row.a = [];
      Store.saveRow(e.id, x.s.classId, x.s.id, row); A.toast('حُفظت.', 'ok'); A.render();
    } }] : [{ label: 'إغلاق', cls: 'primary' }] });
  }
  function essayModal(e, rep) {
    var essays = C.essayItems(e), edits = {}, body = h('div', { class: 'stu' }), list = rep.list.filter(function (x) { return !x.absent; });
    function rowOf(x) { return edits[x.s.id] || (edits[x.s.id] = x.row ? Store.clone(x.row) : { a: L.flatten(e).length ? null : [], f: [], e: {}, abs: false, at: 0, src: 'manual' }); }
    essays.forEach(function (es, i) {
      body.appendChild(h('h4', { text: 'مقالي ' + T.ar(i + 1) + ' (من ' + T.ar(C.fmt(+es.item.marks || 0)) + ')' }));
      body.appendChild(h('p', { class: 'quiet', text: plain(es.item.text).slice(0, 120) }));
      list.forEach(function (x) {
        var cur = x.row && x.row.e ? x.row.e[es.item.id] : null;
        var el = h('input', { type: 'text', inputmode: 'decimal', class: 'short', value: cur == null ? '' : String(cur), 'aria-label': 'درجة ' + x.s.name });
        el.addEventListener('input', function () {
          var raw = C.toLatinDigits(el.value).replace(/[^0-9.]/g, ''), r = rowOf(x);
          if (raw === '' || isNaN(+raw)) r.e[es.item.id] = null; else r.e[es.item.id] = Math.max(0, Math.min(+raw, +es.item.marks || 0));
        });
        body.appendChild(h('div', { class: 'rowline' }, h('span', { class: 'grow', text: x.s.name }), el));
      });
    });
    A.modal({ title: 'رصد المقالي', wide: true, body: body, actions: [{ label: 'تراجع', cls: 'ghost' }, { label: 'حفظ الدرجات', cls: 'primary', icon: 'check', run: function () {
      var n = 0;
      list.forEach(function (x) { var r = edits[x.s.id]; if (r) { Store.saveRow(e.id, x.s.classId, x.s.id, r); n++; } });
      A.toast(n ? 'حُفظت درجات ' + T.ar(n) + ' طالبة.' : 'ما تغيّر شيء.', 'ok'); A.render();
    } }] });
  }
  function tabR(v, e, role) {
    if (!A.scannable(e)) { v.appendChild(note('', 'النتائج تظهر بعد اعتماد الأسئلة ومسح أوراق الإجابة من الماسح الضوئي.')); return; }
    var rep = A.reportOf(e), u = ust(e), canEdit = role === 'teacher', pct = function (x) { return x == null ? '—' : T.ar(Math.round(x * 100)) + '٪'; };
    var objCount = L.flatten(e).length;
    v.appendChild(h('div', { class: 'tiles' },
      A.tile(T.ar(rep.scanned) + ' من ' + T.ar(rep.count), objCount ? 'أوراق مُسحت' : 'طالبات رُصدن'),
      A.tile(rep.scanned ? T.ar(C.fmt(Math.round(rep.avg * 10) / 10)) : '—', 'المتوسط من ' + T.ar(C.fmt(rep.max))),
      A.tile(rep.scanned ? T.ar(C.fmt(rep.hi)) : '—', 'أعلى درجة'), A.tile(rep.scanned ? T.ar(C.fmt(rep.lo)) : '—', 'أدنى درجة'),
      A.tile(rep.scanned ? pct(rep.pass) : '—', 'نسبة الاجتياز')));
    if (!rep.scanned && objCount) v.appendChild(note('', role === 'teacher' ? 'ما مُسحت أوراق بعد. بعد الاختبار تمسحها الإدارة من محطة المسح وتظهر الدرجات هنا مباشرة.' : 'ما مُسحت أوراق بعد. افتحي محطة المسح وارفعي صور الماسح.'));
    if (rep.review) v.appendChild(note('warn', T.ar(rep.review) + ' ورقة فيها تظليل غير واضح (أكثر من دائرة أو تظليل خفيف).' + (canEdit ? ' افتحي الطالبة المعلَّمة وثبّتي الإجابة.' : ' بانتظار مراجعة المعلمة.')));
    if (C.essayItems(e).length && canEdit) v.appendChild(h('div', { class: 'note ' + (rep.essayPending || !rep.scanned ? 'warn' : 'ok') }, ic(rep.essayPending ? 'alert' : 'check'),
      h('span', { text: rep.essayPending ? 'المقالي لم يُرصد لـ' + T.ar(rep.essayPending) + ' طالبة.' : 'في الاختبار أسئلة مقالية تُرصد يدويًا.' }), btn('رصد المقالي', 'edit', 'small', function () { essayModal(e, rep); })));
    v.appendChild(h('div', { class: 'acts' }, seg([['list', 'الطالبات'], ['items', 'تحليل الفقرات'], ['skills', 'المهارات']], function () { return u.seg; }, function (val) { u.seg = val; A.render(); }, { label: 'عرض النتائج' })));
    if (u.seg === 'list') {
      var box = h('section', { class: 'card flush' });
      rep.list.slice().sort(function (a, b) { return (b.review ? 1 : 0) - (a.review ? 1 : 0); }).forEach(function (x) {
        box.appendChild(h('button', { type: 'button', class: 'stu-row', onclick: function () { studentModal(e, x, canEdit); } },
          h('span', { class: 'grow' }, h('b', { text: x.s.name }), (e.classIds || []).length > 1 ? h('small', { text: x.s.className }) : null),
          x.absent ? chip('غائبة', 'muted') : null, x.review ? chip('مراجعة', 'warn') : null,
          !x.absent && !x.g.scanned ? chip(objCount ? 'لم تُمسح' : 'لم تُرصد', 'muted') : null,
          x.g.scanned && !x.g.essayDone && !x.absent ? chip('مقالي', 'warn') : null,
          h('span', { class: 'score', text: x.absent ? 'غ' : (x.g.scanned ? gradeText(x.g) : '—') })));
      });
      if (!rep.list.length) box.appendChild(h('p', { class: 'quiet pad', text: 'لا توجد طالبات في فصول هذا الاختبار.' }));
      v.appendChild(box);
    } else if (u.seg === 'items') {
      if (!rep.scanned) { v.appendChild(h('p', { class: 'quiet', text: 'يظهر التحليل بعد مسح الأوراق.' })); return; }
      var ib = h('section', { class: 'card' }, h('h2', { text: 'نسبة الإجابة الصحيحة لكل فقرة' }));
      rep.items.forEach(function (it) {
        var p = it.pct || 0;
        ib.appendChild(h('div', { class: 'bar-row' }, h('span', { class: 'qn', text: T.ar(it.n) }),
          h('div', { class: 'bar', role: 'img', 'aria-label': 'الفقرة ' + it.n + ': ' + Math.round(p * 100) + '٪' }, h('i', { class: p < 0.5 ? 'low' : (p < 0.75 ? 'mid' : ''), style: 'width:' + Math.max(2, Math.round(p * 100)) + '%' })),
          h('span', { class: 'pc', text: pct(it.pct) }), it.blank ? h('small', { text: T.ar(it.blank) + ' تركنها' }) : null));
      });
      var hard = rep.items.filter(function (it) { return it.pct != null && it.pct < 0.5; });
      ib.appendChild(h('p', { class: 'quiet', text: hard.length ? 'فقرات تحتاج إعادة شرح: ' + hard.map(function (it) { return T.ar(it.n); }).join('، ') + '.' : 'لا توجد فقرة أقل من ٥٠٪.' }));
      v.appendChild(ib);
    } else {
      if (!rep.skills.length) { v.appendChild(note('', 'اكتبي «المهارة» مع كل فقرة في الأسئلة، وهنا يطلع لك مستوى الفصل في كل مهارة ومن تحتاج دعمًا فيها.')); return; }
      if (!rep.scanned) { v.appendChild(h('p', { class: 'quiet', text: 'تظهر المهارات بعد مسح الأوراق.' })); return; }
      rep.skills.forEach(function (sk) {
        v.appendChild(h('section', { class: 'card' }, h('div', { class: 'row' }, h('h3', { text: sk.skill }), chip(pct(sk.pct), sk.pct < 0.5 ? 'bad' : (sk.pct < 0.75 ? 'warn' : 'ok'))),
          h('div', { class: 'bar' }, h('i', { class: sk.pct < 0.5 ? 'low' : (sk.pct < 0.75 ? 'mid' : ''), style: 'width:' + Math.max(2, Math.round((sk.pct || 0) * 100)) + '%' })),
          h('p', { class: 'quiet', text: sk.weakNames.length ? 'يحتجن دعمًا: ' + sk.weakNames.join('، ') : 'لا توجد طالبة أقل من النصف في هذه المهارة.' })));
      });
    }
  }
  function noorMark(total, max, u) {
    var v = total;
    if (+u.noorMax > 0 && max > 0) v = total / max * +u.noorMax;
    if (u.round === 'half') v = Math.round(v * 2) / 2; else if (u.round === 'up') v = Math.ceil(v - 1e-9); else if (u.round === 'near') v = Math.round(v); else v = Math.round(v * 100) / 100;
    return v;
  }
  function tabN(v, e) {
    if (!A.scannable(e)) { v.appendChild(note('', 'كشف الرصد يظهر بعد اعتماد الأسئلة وتصحيح الأوراق.')); return; }
    var rep = A.reportOf(e), u = ust(e), ids = (e.classIds || []).filter(function (id) { return S.classes[id]; });
    if (!u.cls || ids.indexOf(u.cls) < 0) u.cls = ids[0] || '';
    var cname = S.classes[u.cls] ? S.classes[u.cls].name : '', list = rep.list.filter(function (x) { return x.s.classId === u.cls; });
    var open = list.filter(function (x) { return !x.absent && (!x.g.scanned || x.review || !x.g.essayDone); }).length;
    function mark(x) { return x.absent || !x.g.scanned ? null : noorMark(x.g.total, x.g.max, u); }
    if (ids.length > 1) v.appendChild(h('div', { class: 'acts' }, seg(ids.map(function (id) { return [id, S.classes[id].name]; }), function () { return u.cls; }, function (val) { u.cls = val; u.cmp = null; A.render(); }, { label: 'الفصل' })));
    if (open) v.appendChild(note('warn', 'الكشف غير مكتمل: ' + T.ar(open) + ' طالبة لم تُمسح ورقتها أو تحتاج مراجعة أو رصد مقالي.'));
    var maxIn = h('input', { type: 'text', inputmode: 'decimal', class: 'short', value: u.noorMax, placeholder: T.ar(C.fmt(rep.max)), 'aria-label': 'الدرجة العظمى في نور' });
    maxIn.addEventListener('change', function () { u.noorMax = C.toLatinDigits(maxIn.value).replace(/[^0-9.]/g, ''); u.cmp = null; A.render(); });
    var rd = h('select', { 'aria-label': 'التقريب' }, [['none', 'بدون تقريب'], ['half', 'لأقرب نصف'], ['near', 'لأقرب درجة'], ['up', 'جبر الكسر لأعلى']].map(function (p) { return h('option', { value: p[0], selected: u.round === p[0] }, p[1]); }));
    rd.addEventListener('change', function () { u.round = rd.value; u.cmp = null; A.render(); });
    var lines = list.map(function (x) { var m = mark(x); return x.s.name + '\t' + (x.absent ? 'غ' : (m == null ? '' : C.fmt(m))); });
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: '١ — كشف الدرجات: ' + cname }),
      h('div', { class: 'grid2 tight' }, field('الدرجة العظمى في نور', maxIn, 'اتركيها فارغة إذا كانت نفس درجة الاختبار (' + T.ar(C.fmt(rep.max)) + ').'), field('التقريب', rd)),
      h('div', { class: 'sheet' }, list.map(function (x, i) {
        var m = mark(x);
        return h('div', { class: 'sheet-row' }, h('span', { class: 'i', text: T.ar(i + 1) }), h('span', { class: 'grow', text: x.s.name }), h('b', { text: x.absent ? 'غ' : (m == null ? '—' : T.ar(C.fmt(m))) }));
      })),
      h('div', { class: 'acts' },
        btn('نسخ الكشف', 'copy', 'primary', function () {
          var txt = lines.join('\n');
          function manual() { var ta = h('textarea', { rows: '10', value: txt, readonly: true, dir: 'rtl' }); A.modal({ title: 'انسخي الكشف', body: h('div', null, h('p', { class: 'quiet', text: 'حدّدي الكل ثم انسخي.' }), ta), actions: [{ label: 'تم', cls: 'primary' }] }); setTimeout(function () { ta.focus(); ta.select(); }, 60); }
          try { navigator.clipboard.writeText(txt).then(function () { A.toast('نُسخ الكشف (الاسم ثم الدرجة).', 'ok'); }, manual); } catch (er) { manual(); }
        }),
        btn('تحميل CSV', 'down', '', function () {
          var csv = '\uFEFFم,اسم الطالبة,الدرجة\r\n' + list.map(function (x, i) { var m = mark(x); return (i + 1) + ',"' + x.s.name.replace(/"/g, '""') + '",' + (x.absent ? 'غ' : (m == null ? '' : C.fmt(m))); }).join('\r\n');
          D.save('كشف درجات - ' + cname + ' - ' + (e.title || ''), function () { return new Blob([csv], { type: 'text/csv' }); });
        }))));
    var ta = h('textarea', { rows: '6', placeholder: 'الصقي هنا كشف نور بعد الرصد: الاسم والدرجة في كل سطر', value: u.paste, dir: 'rtl' });
    ta.addEventListener('input', function () { u.paste = ta.value; });
    var cmpBox = h('div');
    function showCmp() {
      cmpBox.textContent = '';
      if (!u.cmp) return;
      var bad = u.cmp.filter(function (r) { return !r.ok; }).length;
      cmpBox.appendChild(note(bad ? 'bad' : 'ok', bad ? T.ar(bad) + ' درجة مختلفة أو غير موجودة في كشف نور.' : 'كل الدرجات مطابقة لكشف نور (' + T.ar(u.cmp.length) + ' طالبة).'));
      cmpBox.appendChild(h('div', { class: 'sheet' }, u.cmp.map(function (r) {
        return h('div', { class: 'sheet-row' + (r.ok ? '' : ' bad') }, h('span', { class: 'grow', text: r.name }), h('span', { class: 'two', text: 'قِس ' + (r.qis == null ? '—' : T.ar(C.fmt(r.qis))) + ' | نور ' + (r.noor == null ? '—' : T.ar(C.fmt(r.noor))) }), chip(r.ok ? 'مطابق' : 'مختلف', r.ok ? 'ok' : 'bad'));
      })));
      cmpBox.appendChild(h('div', { class: 'acts' },
        btn('محضر المطابقة PDF', 'down', '', function () { D.save('محضر مطابقة - ' + cname + ' - ' + (e.title || ''), function () { return D.reconcilePdf(e, cname, u.cmp); }); }),
        !bad && e.status !== 'done' ? btn('اعتماد اكتمال الرصد', 'check', 'primary', function () { Store.patchExam(e.id, { status: 'done', doneAt: Date.now() }); A.exam.status = 'done'; A.toast('اكتمل الرصد والمطابقة.', 'ok'); A.render(); }) : null));
    }
    v.appendChild(h('section', { class: 'card' }, h('h2', { text: '٢ — المطابقة مع نور' }),
      h('p', { class: 'quiet', text: 'بعد الرصد في نور انسخي جدول الدرجات من صفحة نور والصقيه هنا؛ قِس يقارن كل طالبة ويطلع لك محضر المطابقة للتوقيع.' }),
      ta, h('div', { class: 'acts' }, btn('طابقي', 'check', '', function () {
        var parsed = C.parseMarks(u.paste);
        if (!parsed.length) { A.toast('ما قرأنا أسماء ودرجات من النص الملصوق.', 'bad'); return; }
        u.cmp = list.filter(function (x) { return !x.absent; }).map(function (x) {
          var hit = C.matchByName(parsed, x.s.name), q = mark(x);
          return { name: x.s.name, qis: q, noor: hit ? hit.mark : null, ok: !!hit && q != null && Math.abs(hit.mark - q) < 0.005 };
        });
        showCmp();
      })), cmpBox));
    showCmp();
    v.appendChild(h('section', { class: 'card' }, h('div', { class: 'row' }, h('h2', { text: '٣ — الرصد في نور بنقرة واحدة' }), chip('قريبًا', 'gold')),
      h('p', { class: 'quiet', text: 'أداة «قِس» تظهر داخل صفحة إدخال الدرجات في نور، وبنقرة واحدة تنتقل درجات الفصل من قِس إلى خاناتها. تراجعينها ثم تضغطين «حفظ» في نور بنفسك.' }),
      h('div', { class: 'acts' }, btn('شاهدي المحاكاة', 'eye', 'primary', function () { noorSim(e, cname, list, mark); }))));
  }
  function noorSim(e, cname, list, mark) {
    var rows = list.filter(function (x) { return !x.absent; }), inputs = [], status = h('span', { class: 'nsim-status', role: 'status' });
    var save = h('button', { type: 'button', class: 'btn', disabled: true }, h('span', { text: 'حفظ' }));
    var move = h('button', { type: 'button', class: 'btn primary nsim-move' }, h('span', { text: 'انقلي الدرجات' }));
    var table = h('div', { class: 'nsim-table' }, h('div', { class: 'nsim-tr hd' }, h('span', { text: 'م' }), h('span', { class: 'grow', text: 'اسم الطالبة' }), h('span', { text: 'الدرجة' })),
      rows.map(function (x, i) {
        var inp = h('span', { class: 'nsim-in', text: '' }); inputs.push(inp);
        return h('div', { class: 'nsim-tr' }, h('span', { text: T.ar(i + 1) }), h('span', { class: 'grow', text: x.s.name }), inp);
      }));
    var ov = h('div', { class: 'nsim', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'محاكاة الرصد في نور بنقرة واحدة' },
      h('div', { class: 'nsim-win' },
        h('div', { class: 'nsim-bar' }, h('span', { class: 'nsim-dots' }, h('i'), h('i'), h('i')), h('span', { class: 'nsim-tab', text: 'نظام نور — إدخال الدرجات' }),
          h('span', { class: 'nsim-ext' }, h('img', { src: 'img/qis-icon.jpg', alt: '' }), h('span', { text: 'قِس' })),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'إغلاق', onclick: function () { ov.remove(); } }, ic('x'))),
        h('div', { class: 'nsim-note', text: 'شكل توضيحي لطريقة العمل، وليس نظام نور. الميزة قريبًا.' }),
        h('div', { class: 'nsim-body' },
          h('div', { class: 'nsim-head' }, h('b', { text: 'إدخال الدرجات' }), h('span', { text: 'الحساب: مديرة المدرسة' }), h('span', { text: [cname, e.subject].filter(Boolean).join(' | ') })),
          h('div', { class: 'nsim-tool' }, h('img', { src: 'img/qis-icon.jpg', alt: '' }),
            h('div', { class: 'grow' }, h('b', { text: 'قِس — رصد نور' }), h('small', { text: T.ar(rows.length) + ' درجة جاهزة للنقل' })), move),
          table, h('div', { class: 'nsim-foot' }, save, status))));
    move.addEventListener('click', function () {
      move.disabled = true; var i = 0;
      (function step() {
        if (!ov.isConnected) return;
        if (i >= rows.length) { document.dispatchEvent(new CustomEvent('qis:noorsim')); save.disabled = false; save.classList.add('primary', 'pulse'); status.textContent = 'نُقلت ' + T.ar(rows.length) + ' درجة من قِس. راجعيها ثم اضغطي «حفظ».'; return; }
        var m = mark(rows[i]); inputs[i].textContent = m == null ? '—' : T.ar(C.fmt(m)); inputs[i].parentNode.classList.add('in');
        inputs[i].scrollIntoView({ block: 'nearest' }); i++; setTimeout(step, 85);
      })();
    });
    save.addEventListener('click', function () { save.disabled = true; save.classList.remove('pulse'); status.textContent = '✓ حُفظت الدرجات (محاكاة).'; status.classList.add('ok'); });
    document.body.appendChild(ov);
  }
  A.examIssues = issues;
})();

(function () {
  'use strict';
  var A = QISApp, C = QISCore, T = QISText, Store = QISStore, S = Store.S, D = QISDocs, h = A.h, btn = A.btn, chip = A.chip, ic = A.ic;
  var session = [];   // نتائج هذه الجلسة (لا تُحفظ؛ الدرجات نفسها محفوظة في الاختبار)
  function accepted(f) { return /\.(jpe?g|png|pdf)$/i.test(f.name || '') || /^(image\/(jpeg|png)|application\/pdf)$/.test(f.type || ''); }
  function process(fileList) {
    var all = Array.prototype.slice.call(fileList || []), list = all.filter(accepted).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'en', { numeric: true }); });
    if (!list.length) { A.toast(all.length ? 'الصيغة غير مدعومة. المقبول من الماسح: JPG أو PNG أو PDF.' : 'ما اخترتِ ملفات.', 'bad'); return; }
    var b = A.busy('جارٍ قراءة الأوراق…'), okN = 0, badN = 0, n = 0;
    function one(i) {
      if (i >= list.length) return Promise.resolve();
      return D.pagesOf(list[i]).then(function (pages) {
        var j = 0;
        function page() {
          if (j >= pages.length) return null;
          var pg = pages[j++];
          n++; b.set('جارٍ قراءة الورقة ' + T.ar(n) + '…');
          return A.tick().then(function () { return D.readPage(pg.blob); }).then(function (r) { r.name = pg.name; session.unshift(r); if (r.ok) okN++; else badN++; return page(); });
        }
        return page();
      }, function (e) { badN++; session.unshift({ ok: false, name: list[i].name, why: (e && e.message) || 'تعذّر فتح الملف' }); }).then(function () { return one(i + 1); });
    }
    one(0).then(function () {
      b.done();
      A.toast('صُحّحت ' + T.ar(okN) + ' ورقة' + (badN ? '، و' + T.ar(badN) + ' لم تُقبل' : '') + '.', badN && !okN ? 'bad' : 'ok');
      A.render();
    }, function (e) { b.done(); console.error(e); A.toast('توقفت القراءة: ' + ((e && e.message) || 'خطأ غير متوقع'), 'bad'); A.render(); });
  }
  function runSim(e) {
    var cv = h('canvas', { width: 420, height: 594, class: 'simu-cv', role: 'img', 'aria-label': 'صورة الورقة الجاري قراءتها' });
    var beam = h('i', { class: 'beam' }), listEl = h('div', { class: 'simu-list', 'aria-live': 'polite' }), cnt = h('b', { text: T.ar(0) }), title = h('h3', { text: 'جارٍ مسح أوراق الفصل…' });
    var card = h('div', { class: 'simu-card' }, title,
      h('div', { class: 'simu-body' }, h('div', { class: 'simu-sheet' }, cv, beam),
        h('div', { class: 'simu-side' }, h('p', { class: 'simu-count' }, cnt, h('span', { text: ' ورقة قُرئت' })), listEl)),
      h('p', { class: 'quiet', text: 'أوراق مظلّلة تُولَّد للتجربة، وتُقرأ بالمحرك نفسه الذي يقرأ صور الماسح.' }));
    var ov = h('div', { class: 'simu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'محاكاة المسح' }, card);
    document.body.appendChild(ov);
    var x = cv.getContext('2d');
    D.simulate(e, null, null, function (sheet, res, i, n, st) {
      x.drawImage(sheet, 0, 0, cv.width, cv.height);
      beam.classList.remove('go'); void beam.offsetWidth; beam.classList.add('go');
      cnt.textContent = T.ar(i) + ' من ' + T.ar(n);
      listEl.insertBefore(h('div', { class: 'simu-row' + (res.ok && res.review ? ' warn' : '') }, h('span', { class: 'grow', text: st.name }),
        res.ok && res.review ? chip('مراجعة', 'warn') : null, h('b', { text: res.ok ? T.ar(C.fmt(res.grade.obj)) + ' من ' + T.ar(C.fmt(res.grade.objMax)) : '—' })), listEl.firstChild);
      while (listEl.children.length > 6) listEl.removeChild(listEl.lastChild);
    }).then(function (n) {
      beam.classList.remove('go');
      title.textContent = 'تم: ' + T.ar(n) + ' ورقة صُحّحت';
      card.appendChild(h('div', { class: 'acts' }, btn('عرض النتائج', 'check', 'primary', function () { ov.remove(); A.tab = 'r'; A.go('exam-' + e.id); }),
        btn('إغلاق', null, 'ghost', function () { ov.remove(); A.render(); })));
    }, function (er) { ov.remove(); console.error(er); A.toast('تعذّرت المحاكاة.', 'bad'); });
  }
  A.views.scan = function (v) {
    var ready = Object.keys(S.exams).map(function (id) { return S.exams[id]; }).filter(A.scannable).sort(function (a, b) { return (b.approvedAt || 0) - (a.approvedAt || 0); });
    v.appendChild(A.head('محطة المسح', 'ارفعي صور الأوراق من مجلد الماسح الضوئي. كل ورقة تعرّف بصاحبتها واختبارها من رمزها، فتقدرين تمسحين أكثر من فصل واختبار دفعة واحدة.'));
    if (!ready.length) {
      v.appendChild(h('section', { class: 'card empty' }, h('h2', { text: 'لا يوجد اختبار معتمد للمسح' }),
        h('p', { text: 'المسح والتصحيح يُفتحان بعد اعتماد المديرة لأسئلة المعلمة وطباعة أوراق الإجابة.' }), h('div', { class: 'acts' }, h('a', { class: 'btn', href: '#home' }, h('span', { text: 'وارد الاعتماد' })))));
      return;
    }
    var input = h('input', { type: 'file', multiple: true, accept: '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf', hidden: true });
    input.addEventListener('change', function () { var f = input.files; process(f); input.value = ''; });
    var folder = h('input', { type: 'file', hidden: true }), canFolder = 'webkitdirectory' in folder;
    if (canFolder) { folder.setAttribute('webkitdirectory', ''); folder.addEventListener('change', function () { process(folder.files); folder.value = ''; }); }
    var zone = h('section', { class: 'card drop' }, ic('scan'),
      h('b', { text: 'اسحبي ملفات الماسح هنا' }),
      h('small', { text: 'صور JPG أو PNG، أو ملف PDF من الماسح — ورقة في كل صفحة.' }),
      h('div', { class: 'acts' }, btn('اختيار الملفات', 'plus', 'primary', function () { input.click(); }), canFolder ? btn('مجلد المسح كاملًا', null, '', function () { folder.click(); }) : null),
      h('small', { class: 'strict', text: 'المعتمد صور الماسح الضوئي فقط. صور كاميرا الجوال تُرفض تلقائيًا.' }), input, folder);
    zone.addEventListener('dragover', function (ev) { ev.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', function () { zone.classList.remove('over'); });
    zone.addEventListener('drop', function (ev) { ev.preventDefault(); zone.classList.remove('over'); if (ev.dataTransfer && ev.dataTransfer.files) process(ev.dataTransfer.files); });
    v.appendChild(zone);
    if (session.length) {
      var okN = session.filter(function (r) { return r.ok; }).length, rev = session.filter(function (r) { return r.ok && r.review; }).length, bad = session.length - okN;
      var box = h('section', { class: 'card flush' }, h('div', { class: 'row pad' }, h('h2', { text: 'نتيجة هذه الجلسة' }),
        h('button', { type: 'button', class: 'link', onclick: function () { session = []; A.render(); } }, 'تفريغ القائمة')));
      box.appendChild(h('div', { class: 'tiles pad' }, A.tile(okN, 'ورقة صُحّحت', okN ? 'ok' : ''), A.tile(rev, 'تحتاج مراجعة المعلمة', rev ? 'warn' : ''), A.tile(bad, 'لم تُقبل', bad ? 'bad' : '')));
      session.forEach(function (r) {
        box.appendChild(r.ok
          ? h('a', { class: 'stu-row', href: '#exam-' + r.exam.id, onclick: function () { A.tab = 'r'; } },
            h('span', { class: 'grow' }, h('b', { text: r.student.name }), h('small', { text: (r.exam.title || 'اختبار') + ' | ' + r.student.className })),
            r.again ? chip('أُعيد مسحها', 'muted') : null, r.review ? chip('مراجعة', 'warn') : null,
            h('span', { class: 'score', text: T.ar(C.fmt(r.grade.obj)) + ' من ' + T.ar(C.fmt(r.grade.objMax)) }))
          : h('div', { class: 'stu-row bad' }, h('span', { class: 'grow' }, h('b', { text: r.name || 'ملف' }), h('small', { text: r.why })), chip('لم تُقبل', 'bad')));
      });
      v.appendChild(box);
    }
    v.appendChild(h('h2', { class: 'sec', text: 'اختبارات مفتوحة للمسح' }));
    ready.forEach(function (e) {
      var rep = A.reportOf(e);
      v.appendChild(h('section', { class: 'card' },
        h('div', { class: 'row' }, h('h3', { text: e.title || 'اختبار' }), e.demo ? chip('تجريبي', 'warn') : null, chip(T.ar(rep.scanned) + ' من ' + T.ar(rep.count) + ' ورقة', rep.scanned >= rep.count && rep.count ? 'ok' : 'muted')),
        h('p', { class: 'meta', text: [e.subject, A.classNames(e).join('، '), 'رمز الاختبار ' + e.num].filter(Boolean).join(' | ') }),
        h('div', { class: 'acts' },
          h('a', { class: 'btn small', href: '#exam-' + e.id, onclick: function () { A.tab = 'r'; } }, h('span', { text: 'المتابعة' })),
          e.demo ? btn('محاكاة مسح أوراق الفصل (للتجربة)', 'scan', 'small', function () { runSim(e); }) : null)));
    });
    v.appendChild(h('details', { class: 'card tips' }, h('summary', { text: 'إعدادات الماسح الضوئي المناسبة' }),
      h('ul', { class: 'plain' },
        h('li', { text: 'الدقة ٣٠٠ نقطة (300 dpi)، تدرّج رمادي، مقاس A4 بدون تصغير.' }),
        h('li', { text: 'الصيغة: JPEG (ملف لكل صفحة) أو PDF بتدرّج رمادي. لا تختاري «أبيض وأسود» ولا «PDF عالي الضغط».' }),
        h('li', { text: 'كيوسيرا: Send ← Scan to Folder (SMB) إلى مجلد مشترك على كمبيوتر المحطة، ومن Format اختاري File Separation: Each Page.' }),
        h('li', { text: 'لا يلزم ترتيب الأوراق ولا اتجاهها؛ الورقة المقلوبة تُقرأ صحيحة.' }))));
  };
})();

window.QIS_DEMO_SEED = {"school":{"country":"المملكة العربية السعودية","ministry":"وزارة التعليم","dept":"الإدارة العامة للتعليم","office":"","name":"مدرسة العرض التجريبي","year":"١٤٤٨هـ","teacher":"أ. سارة العمر","logoMoe":"","logoSchool":""},"classes":{"adcls1":{"id":"adcls1","name":"ثاني ثانوي ٢/١","createdAt":1798133491925,"students":[{"id":"st01","name":"نورة عبدالله السالم"},{"id":"st02","name":"ريم خالد العتيبي"},{"id":"st03","name":"جود فهد الدوسري"},{"id":"st04","name":"لمى سعد القحطاني"},{"id":"st05","name":"شهد محمد الحربي"},{"id":"st06","name":"دانة علي الشمري"},{"id":"st07","name":"غلا ناصر المطيري"},{"id":"st08","name":"رهف إبراهيم الزهراني"},{"id":"st09","name":"ميار حسن الغامدي"},{"id":"st10","name":"تالا يوسف العنزي"},{"id":"st11","name":"لين أحمد الشهري"},{"id":"st12","name":"وعد صالح البلوي"}],"demo":true}},"exams":{"admath":{"id":"admath","num":1202,"title":"اختبار فتري — الرياضيات","subject":"الرياضيات ٢-١","grade":"الثاني الثانوي","kind":"period","term":"الأول","round":"الأول","dateText":"١٥/٧/١٤٤٨ هـ","duration":"٤٥ دقيقة","lang":"ar","teacher":"أ. سارة العمر","classIds":["adcls1"],"sections":[{"id":"58hr8u","type":"mcq","title":"اختاري الإجابة الصحيحة لكل فقرة مما يلي، ثم ظلّليها في ورقة الإجابة:","each":1,"items":[{"id":"6s21pb","text":"قيمة $⁦\\frac{٣}{٤} + \\frac{١}{٢}⁩$ تساوي:","skill":"الكسور","opts":["$⁦\\frac{٤}{٦}⁩$","$⁦\\frac{٥}{٤}⁩$","$⁦\\frac{٣}{٨}⁩$","١"],"ans":1},{"id":"7ig665","text":"إذا كان $⁦س^{٢} - ٩ = ٠⁩$ فإن قيم س هي:","skill":"المعادلات التربيعية","opts":["±٣","٣ فقط","٩","$⁦\\sqrt{٣}⁩$"],"ans":0},{"id":"xo26fc","text":"ناتج $⁦\\sqrt[٣]{٢٧} + \\sqrt{١٦}⁩$ يساوي:","skill":"الجذور","opts":["٥","٧","٩","١١"],"ans":1},{"id":"ghas4c","text":"قيمة المحدِّدة $⁦\\det{٢ & ١ \\\\ ٣ & ٤}⁩$ تساوي:","skill":"المصفوفات","opts":["٥","٨","١١","١٠"],"ans":0},{"id":"2ur04x","text":"قيمة $⁦\\sum_{ن=١}^{٤} ن^{٢}⁩$ تساوي:","skill":"المتتابعات","opts":["١٠","١٦","٣٠","٢٤"],"ans":2},{"id":"3n52d0","text":"إذا كان المتجه $⁦\\vec{أب}⁩$ = (٣ ، ٤) فإن طوله يساوي:","skill":"المتجهات","opts":["٥","٧","$⁦\\sqrt{٧}⁩$","٢٥"],"ans":0},{"id":"ltard2","text":"عدد عناصر المجموعة {س : س ∈ ط ، س ≤ ٣} يساوي:","skill":"المجموعات","opts":["٢","٣","٤","غير منتهٍ"],"ans":1},{"id":"hbboak","text":"جا ٣٠° + جتا ٦٠° يساوي:","skill":"حساب المثلثات","opts":["$⁦\\frac{١}{٢}⁩$","١","$⁦\\frac{\\sqrt{٣}}{٢}⁩$","صفر"],"ans":1}]},{"id":"cpub8p","type":"tf","title":"ظلّلي (ص) إذا كانت العبارة صحيحة و(خ) إذا كانت خاطئة:","each":1,"items":[{"id":"v5wn4k","text":"الوسط الحسابي $⁦\\bar{س}⁩$ للأعداد ٢ ، ٤ ، ٦ يساوي ٤.","skill":"الإحصاء","ans":true},{"id":"aag9j8","text":"العدد π عدد نسبي.","skill":"الأعداد الحقيقية","ans":false},{"id":"6fewgt","text":"إذا كان قياس ∠أ = ٩٠° فإن المثلث أ ب جـ قائم الزاوية.","skill":"الهندسة","ans":true},{"id":"feht8m","text":"$⁦(س + ٢)^{٢} = س^{٢} + ٤⁩$ لجميع قيم س.","skill":"المعادلات التربيعية","ans":false}]},{"id":"ehrj50","type":"num","title":"أوجدي الناتج لكل مما يلي، واكتبيه ثم ظلّلي أرقامه في ورقة الإجابة:","each":2,"items":[{"id":"ty7zoy","text":"أوجدي ناتج: $⁦٢^{٥} + ٣ × ٤⁩$","skill":"ترتيب العمليات","ans":44,"digits":2},{"id":"7yvhnb","text":"أوجدي قيمة س إذا كان: ٣س − ٧ = ٢٩","skill":"المعادلات الخطية","ans":12,"digits":2}]},{"id":"1ftwip","type":"essay","title":"أجيبي عن الأسئلة التالية:","each":0,"items":[{"id":"znsym9","text":"حلّي المعادلة $⁦س^{٢} - ٥س + ٦ = ٠⁩$ بالتحليل إلى العوامل، موضّحةً خطوات الحل.","skill":"المعادلات التربيعية","marks":4,"lines":6}]}],"status":"graded","note":"","version":1,"createdAt":1798133497925,"updatedAt":1798133500925,"spec":[{"n":1,"sid":"58hr8u","iid":"6s21pb","type":"mcq","k":4},{"n":2,"sid":"58hr8u","iid":"7ig665","type":"mcq","k":4},{"n":3,"sid":"58hr8u","iid":"xo26fc","type":"mcq","k":4},{"n":4,"sid":"58hr8u","iid":"ghas4c","type":"mcq","k":4},{"n":5,"sid":"58hr8u","iid":"2ur04x","type":"mcq","k":4},{"n":6,"sid":"58hr8u","iid":"3n52d0","type":"mcq","k":4},{"n":7,"sid":"58hr8u","iid":"ltard2","type":"mcq","k":4},{"n":8,"sid":"58hr8u","iid":"hbboak","type":"mcq","k":4},{"n":9,"sid":"cpub8p","iid":"v5wn4k","type":"tf","k":2},{"n":10,"sid":"cpub8p","iid":"aag9j8","type":"tf","k":2},{"n":11,"sid":"cpub8p","iid":"6fewgt","type":"tf","k":2},{"n":12,"sid":"cpub8p","iid":"feht8m","type":"tf","k":2},{"n":13,"sid":"ehrj50","iid":"ty7zoy","type":"num","digits":2},{"n":14,"sid":"ehrj50","iid":"7yvhnb","type":"num","digits":2}],"sentAt":1798133500025,"approvedAt":1798133500125,"printedAt":1798133500225,"demo":true},"admathdraft":{"id":"admathdraft","num":1203,"title":"اختبار نهاية الوحدة — الرياضيات","subject":"الرياضيات ٢-١","grade":"الثاني الثانوي","kind":"period","term":"الأول","round":"الأول","dateText":"١٥/٧/١٤٤٨ هـ","duration":"٤٥ دقيقة","lang":"ar","teacher":"أ. سارة العمر","classIds":["adcls1"],"sections":[{"id":"35eqd9","type":"mcq","title":"اختاري الإجابة الصحيحة لكل فقرة مما يلي، ثم ظلّليها في ورقة الإجابة:","each":1,"items":[{"id":"3xw8f9","text":"قيمة $⁦\\frac{٣}{٤} + \\frac{١}{٢}⁩$ تساوي:","skill":"الكسور","opts":["$⁦\\frac{٤}{٦}⁩$","$⁦\\frac{٥}{٤}⁩$","$⁦\\frac{٣}{٨}⁩$","١"],"ans":1},{"id":"jb2cpf","text":"إذا كان $⁦س^{٢} - ٩ = ٠⁩$ فإن قيم س هي:","skill":"المعادلات التربيعية","opts":["±٣","٣ فقط","٩","$⁦\\sqrt{٣}⁩$"],"ans":0},{"id":"ojvhm7","text":"ناتج $⁦\\sqrt[٣]{٢٧} + \\sqrt{١٦}⁩$ يساوي:","skill":"الجذور","opts":["٥","٧","٩","١١"],"ans":1},{"id":"200kv0","text":"قيمة المحدِّدة $⁦\\det{٢ & ١ \\\\ ٣ & ٤}⁩$ تساوي:","skill":"المصفوفات","opts":["٥","٨","١١","١٠"],"ans":0},{"id":"0o9if3","text":"قيمة $⁦\\sum_{ن=١}^{٤} ن^{٢}⁩$ تساوي:","skill":"المتتابعات","opts":["١٠","١٦","٣٠","٢٤"],"ans":2},{"id":"umicab","text":"إذا كان المتجه $⁦\\vec{أب}⁩$ = (٣ ، ٤) فإن طوله يساوي:","skill":"المتجهات","opts":["٥","٧","$⁦\\sqrt{٧}⁩$","٢٥"],"ans":0},{"id":"8rk9jf","text":"عدد عناصر المجموعة {س : س ∈ ط ، س ≤ ٣} يساوي:","skill":"المجموعات","opts":["٢","٣","٤","غير منتهٍ"],"ans":1},{"id":"g7xqkv","text":"جا ٣٠° + جتا ٦٠° يساوي:","skill":"حساب المثلثات","opts":["$⁦\\frac{١}{٢}⁩$","١","$⁦\\frac{\\sqrt{٣}}{٢}⁩$","صفر"],"ans":1}]},{"id":"89koig","type":"tf","title":"ظلّلي (ص) إذا كانت العبارة صحيحة و(خ) إذا كانت خاطئة:","each":1,"items":[{"id":"4jj7yg","text":"الوسط الحسابي $⁦\\bar{س}⁩$ للأعداد ٢ ، ٤ ، ٦ يساوي ٤.","skill":"الإحصاء","ans":true},{"id":"h3uvtz","text":"العدد π عدد نسبي.","skill":"الأعداد الحقيقية","ans":false},{"id":"etrvvj","text":"إذا كان قياس ∠أ = ٩٠° فإن المثلث أ ب جـ قائم الزاوية.","skill":"الهندسة","ans":true},{"id":"gkg44p","text":"$⁦(س + ٢)^{٢} = س^{٢} + ٤⁩$ لجميع قيم س.","skill":"المعادلات التربيعية","ans":false}]},{"id":"z40jgk","type":"num","title":"أوجدي الناتج لكل مما يلي، واكتبيه ثم ظلّلي أرقامه في ورقة الإجابة:","each":2,"items":[{"id":"t8ucu9","text":"أوجدي ناتج: $⁦٢^{٥} + ٣ × ٤⁩$","skill":"ترتيب العمليات","ans":44,"digits":2},{"id":"lirtuf","text":"أوجدي قيمة س إذا كان: ٣س − ٧ = ٢٩","skill":"المعادلات الخطية","ans":12,"digits":2}]},{"id":"co32zs","type":"essay","title":"أجيبي عن الأسئلة التالية:","each":0,"items":[{"id":"0oe23t","text":"حلّي المعادلة $⁦س^{٢} - ٥س + ٦ = ٠⁩$ بالتحليل إلى العوامل، موضّحةً خطوات الحل.","skill":"المعادلات التربيعية","marks":4,"lines":6}]}],"status":"draft","note":"","version":1,"createdAt":1798133499925,"updatedAt":1798133500925,"demo":true},"adchem":{"id":"adchem","num":1204,"title":"اختبار قصير — الروابط الكيميائية","subject":"الكيمياء ٢-١","grade":"الثاني الثانوي","kind":"quiz","term":"الأول","round":"الأول","dateText":"١٥/٧/١٤٤٨ هـ","duration":"٢٠ دقيقة","lang":"ar","teacher":"أ. هيفاء الناصر","classIds":["adcls1"],"sections":[{"id":"5t1boj","type":"mcq","title":"اختاري الإجابة الصحيحة لكل فقرة مما يلي، ثم ظلّليها في ورقة الإجابة:","each":1,"items":[{"id":"c7n9dn","text":"الصيغة الكيميائية للماء هي:","skill":"الصيغ الكيميائية","opts":["$⁦H_{2}O⁩$","$⁦CO_{2}⁩$","$⁦O_{2}⁩$","NaCl"],"ans":0},{"id":"h6lbsp","text":"عدد ذرات الأكسجين في جزيء $⁦CO_{2}⁩$ يساوي:","skill":"الصيغ الكيميائية","opts":["١","٢","٣","٤"],"ans":1},{"id":"2p7dnj","text":"الرقم الهيدروجيني للمحلول المتعادل يساوي:","skill":"الأحماض والقواعد","opts":["٠","٧","١٠","١٤"],"ans":1},{"id":"6k0b4a","text":"ناتج التفاعل $⁦2H_{2} + O_{2} →⁩$ هو:","skill":"المعادلات الكيميائية","opts":["$⁦2H_{2}O⁩$","$⁦H_{2}O_{2}⁩$","$⁦2HO⁩$","$⁦H_{4}O⁩$"],"ans":0},{"id":"jt6y5i","text":"شحنة البروتون:","skill":"تركيب الذرة","opts":["موجبة","سالبة","متعادلة","متغيرة"],"ans":0}]},{"id":"06ci1q","type":"tf","title":"ظلّلي (ص) إذا كانت العبارة صحيحة و(خ) إذا كانت خاطئة:","each":1,"items":[{"id":"klel6u","text":"الرابطة الأيونية تنشأ من انتقال الإلكترونات بين الذرات.","skill":"الروابط","ans":true},{"id":"tegpwr","text":"الغازات النبيلة نشطة كيميائيًا.","skill":"الجدول الدوري","ans":false}]}],"status":"sent","note":"","version":1,"createdAt":1798133498925,"updatedAt":1798133500925,"sentAt":1798133500425,"demo":true},"adquiz":{"id":"adquiz","num":1201,"title":"اختبار قصير — تمثيل البيانات","subject":"التقنية الرقمية ١","grade":"الأول الثانوي","kind":"quiz","term":"الأول","round":"الأول","dateText":"١٥/٧/١٤٤٨ هـ","duration":"٢٠ دقيقة","lang":"ar","teacher":"أ. سارة العمر","classIds":["adcls1"],"sections":[{"id":"gcblev","type":"mcq","title":"اختاري الإجابة الصحيحة لكل فقرة مما يلي، ثم ظلّليها في ورقة الإجابة:","each":1,"items":[{"id":"csu2n3","text":"النظام العددي الذي يستخدمه الحاسب لتمثيل البيانات داخليًا هو النظام:","skill":"الأنظمة العددية","opts":["العشري","الثنائي","الثماني","الست عشري"],"ans":1},{"id":"nc1y11","text":"عدد البتات في البايت الواحد يساوي:","skill":"وحدات القياس","opts":["٤","٨","١٦","٣٢"],"ans":1},{"id":"rr0wrq","text":"عدد الرموز المستخدمة في النظام الست عشري:","skill":"الأنظمة العددية","opts":["٢","٨","١٠","١٦"],"ans":3},{"id":"gp8dth","text":"ناتج $2^5$ يساوي:","skill":"الأنظمة العددية","opts":["١٠","١٦","٢٥","٣٢"],"ans":3},{"id":"vqrmxm","text":"أصغر وحدة لتمثيل البيانات في الحاسب هي:","skill":"وحدات القياس","opts":["البت","البايت","الكيلوبايت","الميجابايت"],"ans":0}]},{"id":"khicd4","type":"tf","title":"ظلّلي (ص) إذا كانت العبارة صحيحة و(خ) إذا كانت خاطئة:","each":1,"items":[{"id":"qx40ih","text":"الرقم (٢) من أرقام النظام الثنائي.","skill":"الأنظمة العددية","ans":false},{"id":"8r5vuy","text":"الكيلوبايت أكبر من البايت.","skill":"وحدات القياس","ans":true},{"id":"gv31se","text":"يُستخدم ترميز يونيكود لتمثيل حروف لغات متعددة منها العربية.","skill":"ترميز النصوص","ans":true},{"id":"lxg2k8","text":"العدد الثنائي $(100)_2$ يساوي العدد العشري (٥).","skill":"التحويل بين الأنظمة","ans":false}]},{"id":"hjxztv","type":"num","title":"أوجدي الناتج لكل مما يلي، واكتبيه ثم ظلّلي أرقامه في ورقة الإجابة:","each":2,"items":[{"id":"72ugj9","text":"حوّلي العدد الثنائي $(1011)_2$ إلى النظام العشري.","skill":"التحويل بين الأنظمة","ans":11,"digits":2},{"id":"3dm8pv","text":"حوّلي العدد الثنائي $(11001)_2$ إلى النظام العشري.","skill":"التحويل بين الأنظمة","ans":25,"digits":2}]},{"id":"7j9tzw","type":"essay","title":"أجيبي عن الأسئلة التالية:","each":0,"items":[{"id":"38nccu","text":"اشرحي بأسلوبك لماذا يستخدم الحاسب النظام الثنائي بدل النظام العشري.","skill":"الأنظمة العددية","marks":3,"lines":4}]}],"status":"printed","note":"","version":1,"createdAt":1798133496925,"updatedAt":1798133500925,"spec":[{"n":1,"sid":"gcblev","iid":"csu2n3","type":"mcq","k":4},{"n":2,"sid":"gcblev","iid":"nc1y11","type":"mcq","k":4},{"n":3,"sid":"gcblev","iid":"rr0wrq","type":"mcq","k":4},{"n":4,"sid":"gcblev","iid":"gp8dth","type":"mcq","k":4},{"n":5,"sid":"gcblev","iid":"vqrmxm","type":"mcq","k":4},{"n":6,"sid":"khicd4","iid":"qx40ih","type":"tf","k":2},{"n":7,"sid":"khicd4","iid":"8r5vuy","type":"tf","k":2},{"n":8,"sid":"khicd4","iid":"gv31se","type":"tf","k":2},{"n":9,"sid":"khicd4","iid":"lxg2k8","type":"tf","k":2},{"n":10,"sid":"hjxztv","iid":"72ugj9","type":"num","digits":2},{"n":11,"sid":"hjxztv","iid":"3dm8pv","type":"num","digits":2}],"sentAt":1798133500025,"approvedAt":1798133500125,"printedAt":1798133500225,"demo":true}},"sheets":{"admath":{"examId":"admath","list":["adcls1|st01","adcls1|st02","adcls1|st03","adcls1|st04","adcls1|st05","adcls1|st06","adcls1|st07","adcls1|st08","adcls1|st09","adcls1|st10","adcls1|st11","adcls1|st12"]},"adquiz":{"examId":"adquiz","list":["adcls1|st01","adcls1|st02","adcls1|st03","adcls1|st04","adcls1|st05","adcls1|st06","adcls1|st07","adcls1|st08","adcls1|st09","adcls1|st10","adcls1|st11","adcls1|st12"]}},"resultDocs":{"admath_adcls1":{"examId":"admath","classId":"adcls1","rows":{"st01":{"a":[1,0,1,0,-1,1,0,1,0,1,1,-1,"46","12"],"f":["","","","","blank","","","","","","","blank","",""],"e":{"znsym9":4},"abs":false,"at":1798133500325,"src":"scan"},"st02":{"a":[3,2,2,0,3,0,2,1,1,1,0,0,"44","9"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":3},"abs":false,"at":1798133500326,"src":"scan"},"st03":{"a":[1,2,1,1,-2,1,1,2,0,1,0,1,"41","12"],"f":["","","","","multi","","","","","","","","",""],"e":{"znsym9":2},"abs":false,"at":1798133500327,"src":"scan"},"st04":{"a":[0,0,1,1,2,1,2,1,0,0,0,0,"46","9"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":3},"abs":false,"at":1798133500328,"src":"scan"},"st05":{"a":[1,0,1,0,2,0,0,3,0,1,0,1,"44","12"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":4},"abs":false,"at":1798133500329,"src":"scan"},"st06":{"a":[1,0,1,0,2,0,1,1,0,0,0,1,"44","12"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":2},"abs":false,"at":1798133500330,"src":"scan"},"st07":{"a":[1,0,2,1,2,1,1,1,0,0,0,1,"44","14"],"f":["","light","","","","","","","","","","","",""],"e":{"znsym9":3},"abs":false,"at":1798133500331,"src":"scan"},"st08":{"a":[1,0,1,3,2,0,1,2,0,0,1,1,"46","14"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":2},"abs":false,"at":1798133500332,"src":"scan"},"st09":{"a":[1,2,2,3,2,0,3,-1,1,1,1,1,"46","12"],"f":["","","","","","","","blank","","","","","",""],"e":{"znsym9":4},"abs":false,"at":1798133500333,"src":"scan"},"st10":{"a":[1,0,1,0,2,0,0,1,1,1,0,0,"44","12"],"f":["","","","","","","","","","","","","",""],"e":{"znsym9":3},"abs":false,"at":1798133500334,"src":"scan"},"st11":{"a":[-1,0,1,2,2,1,0,1,1,1,1,0,"44","12"],"f":["blank","","","","","","","","","","","","",""],"e":{"znsym9":3},"abs":false,"at":1798133500335,"src":"scan"},"st12":{"a":[1,1,1,1,3,2,1,2,0,1,1,1,"44","12"],"f":["","","","","","","","","","","","","",""],"e":{},"abs":false,"at":1798133500336,"src":"scan"}}}},"assets":{}};
(function () {
  'use strict';
  if (!window.QIS_DEMO) return;
  var KEY = 'qis:v1', FLAG = 'qis:demo:v2', TOUR = 'qis:tour:v2', WA = 'https://wa.me/966554352811', IG = 'https://www.instagram.com/athar_861';
  function seedText() { var s = JSON.parse(JSON.stringify(window.QIS_DEMO_SEED)), now = Date.now(); Object.keys(s.exams).forEach(function (id) { s.exams[id].updatedAt = now; }); return JSON.stringify(s); }
  try {
    if (!localStorage.getItem(FLAG) || !localStorage.getItem(KEY)) { localStorage.setItem(KEY, seedText()); localStorage.setItem(FLAG, '1'); localStorage.removeItem(TOUR); }
  } catch (e) {}
  function start() {
    var A = QISApp, Store = QISStore, S = Store.S, h = A.h, T = QISText;
    if (!Object.keys(S.exams).length) {            // الحفظ المحلي مقفل: حمّلي البيانات في الذاكرة
      var seed = JSON.parse(seedText());
      S.school = seed.school; S.classes = seed.classes; S.exams = seed.exams; S.sheets = seed.sheets; S.resultDocs = seed.resultDocs; Store.emit();
    }
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem(TOUR) || '{}') || {}; } catch (e) {}
    function keep() { try { localStorage.setItem(TOUR, JSON.stringify(seen)); } catch (e) {} }
    function role(r) { var b = document.querySelector('.role [data-role=' + r + ']'); if (A.role !== r && b) b.click(); }
    function reset() {
      A.confirm('إعادة ضبط العرض', 'ترجع البيانات التجريبية كما كانت، ويُمسح ما أضفتِه في هذه النسخة.', 'إعادة ضبط').then(function (ok) {
        if (!ok) return;
        try { localStorage.removeItem(KEY); localStorage.removeItem(FLAG); localStorage.removeItem(TOUR); } catch (e) {}
        location.hash = 'home'; location.reload();
      });
    }
    var KINDS = [['demo', 'عرض تجريبي', 'أرغب في عرض تجريبي لـ«قِس» في مدرستي.'], ['sub', 'اشتراك', 'أرغب في الاشتراك في «قِس» لمدرستي.'], ['ask', 'استفسار', 'عندي استفسار عن «قِس».']];
    function request(kind) {
      var cur = kind || 'demo', seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'نوع الرسالة' });
      var school = h('input', { type: 'text', autocomplete: 'organization', placeholder: 'مثال: الثانوية الأولى' }), city = h('input', { type: 'text', autocomplete: 'address-level2', placeholder: 'مثال: الأحساء' });
      var msg = h('textarea', { rows: '3', placeholder: 'اكتبي طلبك أو سؤالك (اختياري)' });
      function paint() {
        seg.textContent = '';
        KINDS.forEach(function (k) { seg.appendChild(h('button', { type: 'button', class: k[0] === cur ? 'on' : '', 'aria-pressed': k[0] === cur ? 'true' : 'false', onclick: function () { cur = k[0]; paint(); } }, k[1])); });
      }
      paint();
      function text() {
        var k = KINDS.filter(function (x) { return x[0] === cur; })[0], out = ['السلام عليكم،', k[2]];
        if (school.value.trim()) out.push('المدرسة: ' + school.value.trim());
        if (city.value.trim()) out.push('المدينة: ' + city.value.trim());
        if (msg.value.trim()) out.push(msg.value.trim());
        out.push('(من النسخة التجريبية)');
        return out.join('\n');
      }
      function copy(t) {
        try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return false; }); } catch (e) {}
        return Promise.resolve(false);
      }
      A.modal({ title: 'اطلبي قِس لمدرستك', body: h('div', { class: 'req' },
          h('div', { class: 'field' }, h('span', { class: 'lab', text: 'نوع الرسالة' }), seg),
          A.field('اسم المدرسة', school), A.field('المدينة', city), A.field('رسالتك', msg),
          h('p', { class: 'quiet', text: 'لا يُحفظ شيء هنا: تُفتح رسالة جاهزة في واتساب وترسلينها بنفسك.' }),
          h('p', { class: 'req-contact' }, h('span', { text: 'واتساب ' }), h('b', { dir: 'ltr', text: '٠٥٥٤٣٥٢٨١١' }), h('span', { text: ' | إنستغرام ' }), h('b', { dir: 'ltr', text: '@athar_861' }))),
        actions: [
          { label: 'إنستغرام', cls: '', run: function () {
              var t = text(); copy(t).then(function (ok) { A.toast(ok ? 'نُسخت رسالتك. الصقيها في رسائل إنستغرام.' : 'افتحي الرسائل في حساب أثر واكتبي طلبك.', ok ? 'ok' : ''); });
              window.open(IG, '_blank', 'noopener'); } },
          { label: 'إرسال عبر واتساب', cls: 'primary', run: function () { window.open(WA + '?text=' + encodeURIComponent(text()), '_blank', 'noopener'); } }] });
    }
    var top = document.querySelector('.top');
    top.parentNode.insertBefore(h('div', { class: 'demobar' }, h('span', { text: 'نسخة تجريبية للتجربة فقط. البيانات تجريبية وتبقى على جهازك.' }),
      h('span', { class: 'demobar-acts' }, h('button', { type: 'button', class: 'btn small primary', onclick: function () { request('demo'); } }, h('span', { text: 'اطلبي قِس لمدرستك' })),
        h('button', { type: 'button', class: 'link', onclick: reset }, 'إعادة ضبط'))), top.nextSibling);
    var steps = [
      { id: 's1', t: 'اكتبي سؤالًا برموز الرياضيات', d: 'في اختبار الرياضيات اضغطي ∑ بجانب أي فقرة: كسر، جذر، مصفوفة… والمعاينة تظهر فورًا.',
        go: function () { role('teacher'); A.tab = 'q'; A.go('exam-admathdraft'); seen.s1 = 1; }, done: function () { return !!seen.s1; } },
      { id: 's2', t: 'شوفي الورقة الرسمية وأرسليها', d: 'من تبويب «الورقة»: ورقة اختبار بترويسة المدرسة، ثم «إرسال للمديرة».',
        go: function () { role('teacher'); A.tab = 'p'; A.go('exam-admathdraft'); }, done: function () { var e = S.exams.admathdraft; return !!e && e.status !== 'draft' && e.status !== 'returned'; } },
      { id: 's3', t: 'بدّلي إلى الإدارة واعتمدي', d: 'المديرة تراجع الورقة وتعتمدها، فتتولّد ورقة إجابة باسم كل طالبة.',
        go: function () { role('principal'); A.tab = 'p'; A.go('exam-' + (S.exams.admathdraft && S.exams.admathdraft.status === 'sent' ? 'admathdraft' : 'adchem')); },
        done: function () { return ['admathdraft', 'adchem'].some(function (id) { return S.exams[id] && A.scannable(S.exams[id]); }); } },
      { id: 's4', t: 'امسحي أوراق فصل كامل', d: 'في محطة المسح اضغطي «محاكاة مسح»، وشوفي الأوراق تتصحح قدامك ورقةً ورقة.',
        go: function () { role('principal'); A.go('scan'); }, done: function () { return ['adquiz', 'admathdraft', 'adchem'].some(function (id) { return Object.keys(Store.rows(id)).length > 0; }); } },
      { id: 's5', t: 'النتائج والتحليل', d: 'عند المعلمة: درجة كل طالبة، والفقرات والمهارات التي تحتاج إعادة شرح.',
        go: function () { role('teacher'); A.tab = 'r'; A.go('exam-admath'); seen.s5 = 1; }, done: function () { return !!seen.s5; } },
      { id: 's6', t: 'الرصد في نور بنقرة واحدة', d: 'من تبويب «نور» اضغطي «شاهدي المحاكاة»: أداة قِس داخل صفحة الدرجات تنقل درجات الفصل بنقرة.',
        go: function () { role('teacher'); A.tab = 'n'; A.go('exam-admath'); }, done: function () { return !!seen.s6; } }
    ];
    document.addEventListener('qis:noorsim', function () { seen.s6 = 1; keep(); draw(); });
    var open = false, panel = h('div', { class: 'tour', hidden: true, role: 'dialog', 'aria-label': 'جولة العرض' }), fab = h('button', { type: 'button', class: 'tour-fab', onclick: function () { open = !open; draw(); } });
    document.body.appendChild(panel); document.body.appendChild(fab);
    function draw() {
      var n = steps.filter(function (s) { return s.done(); }).length;
      if (n === steps.length && !seen.finale) { seen.finale = 1; keep(); open = true; }
      fab.textContent = ''; fab.appendChild(h('span', { text: 'جولة العرض' })); fab.appendChild(h('b', { text: T.ar(n) + ' / ' + T.ar(steps.length) }));
      panel.hidden = !open; fab.hidden = open;
      if (!open) return;
      panel.textContent = '';
      panel.appendChild(h('div', { class: 'row' }, h('h3', { text: n === steps.length ? 'أكملتِ الرحلة كاملة' : 'جرّبي الرحلة بنفسك' }),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'إخفاء الجولة', onclick: function () { open = false; draw(); } }, A.ic('x'))));
      steps.forEach(function (s, i) {
        var ok = s.done();
        panel.appendChild(h('button', { type: 'button', class: 'tour-step' + (ok ? ' done' : ''), onclick: function () { s.go(); keep(); open = false; draw(); window.scrollTo(0, 0); } },
          h('span', { class: 'n', text: ok ? '✓' : T.ar(i + 1) }), h('span', null, h('b', { text: s.t }), h('small', { text: s.d }))));
      });
      panel.appendChild(h('div', { class: 'tour-cta' }, h('b', { text: 'تبغين قِس في مدرستك؟' }),
        h('button', { type: 'button', class: 'btn primary', onclick: function () { open = false; draw(); request('demo'); } }, h('span', { text: 'اطلبي العرض أو استفسري' })),
        h('div', { class: 'acts' }, h('a', { class: 'btn small', href: WA, target: '_blank', rel: 'noopener' }, h('span', { text: 'واتساب ٠٥٥٤٣٥٢٨١١' })),
          h('a', { class: 'btn small', href: IG, target: '_blank', rel: 'noopener' }, h('span', { text: 'إنستغرام أثر' })))));
    }
    Store.on(function () { setTimeout(draw, 0); });
    window.addEventListener('hashchange', function () { setTimeout(draw, 0); });
    draw();
    if (!seen.hello) {
      seen.hello = 1; keep();
      A.modal({ title: 'أهلًا بك في قِس', body: h('div', null,
          h('p', { text: 'هذي نسخة عرض ببيانات تجريبية. جرّبي رحلة الاختبار كاملة بنفسك، من كتابة السؤال إلى الرصد في نور، في دقائق.' }),
          h('p', { class: 'quiet', text: 'كل شيء يعمل فعلًا: الأسئلة، الورقة الرسمية، الاعتماد، التصحيح، والتحليل. وما تجرّبينه يبقى على جهازك.' })),
        actions: [{ label: 'أتجوّل لوحدي', cls: 'ghost' }, { label: 'ابدئي الجولة', cls: 'primary', run: function () { open = true; draw(); } }] });
    }
  }
  window.QISDemo = { start: start };
})();
