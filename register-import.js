/* استيراد ملف الجرد (xlsx) — يُحمَّل في صفحة الاستيراد وحدها.
   يقرأ المتصفحُ الملفَّ بنفسه (فكّ ضغط + قراءة XML) ثم يرسل إلى الخادم سطورًا منظَّمة على دفعات صغيرة،
   فلا يُرفع الملف كما هو ولا تُستعمل أي مكتبة خارجية. كل ما في الملف يُعرض نصًّا (textContent) لا HTML. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var csrf = function () { return document.body.getAttribute('data-csrf') || ''; };
  var nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  var fmt = function (n) { return nf.format(Math.round(n * 100) / 100); };

  // ---------- أدوات نصوص ----------
  var latin = function (s) {
    return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
      .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6f0; });
  };
  // توحيد للمطابقة (أسماء الأعمدة والأصناف): بلا تشكيل، همزات/ياء/تاء مربوطة موحَّدة، مسافات مفردة
  var norm = function (s) {
    return latin(s).toLowerCase().replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[^\u0621-\u064Aa-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  };
  var clean = function (v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); };
  // «سطر/سطران/3 سطور/11 سطرًا»
  var rowsWord = function (n) { return n === 1 ? 'سطر واحد' : n === 2 ? 'سطران' : n >= 3 && n <= 10 ? n + ' سطور' : n + ' سطرًا'; };

  // ---------- SHA-256 (للتعرّف على الملف نفسه إن رُفع مرتين؛ crypto.subtle غير متاحة على http العادي) ----------
  var K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  function sha256hex(bytes) {
    var H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    var l = bytes.length, padLen = ((l + 9 + 63) >> 6) << 6, buf = new Uint8Array(padLen);
    buf.set(bytes); buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor(l / 0x20000000), false);
    dv.setUint32(padLen - 4, (l << 3) >>> 0, false);
    var w = new Uint32Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var off = 0; off < padLen; off += 64) {
      var i;
      for (i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = '';
    for (var k = 0; k < 8; k++) out += ('00000000' + (H[k] >>> 0).toString(16)).slice(-8);
    return out;
  }
  function randomId() {
    var a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  // ---------- ZIP ----------
  function readZip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf), n = u8.length, i = n - 22, min = Math.max(0, n - 22 - 65535);
    for (; i >= min; i--) if (dv.getUint32(i, true) === 0x06054b50) break;
    if (i < min) throw new Error('هذا ليس ملف Excel بصيغة xlsx. افتحه في Excel واحفظه باسم جديد بصيغة «مصنف Excel (*.xlsx)».');
    var count = dv.getUint16(i + 10, true), cdOff = dv.getUint32(i + 16, true);
    if (count === 0xffff || cdOff === 0xffffffff) throw new Error('الملف كبير جدًا أو بصيغة ZIP64 غير مدعومة.');
    var entries = {}, p = cdOff, td = new TextDecoder('utf-8');
    for (var k = 0; k < count; k++) {
      if (p + 46 > n || dv.getUint32(p, true) !== 0x02014b50) throw new Error('بنية ملف Excel تالفة.');
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
      entries[name] = { method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), lho: dv.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    return { u8: u8, dv: dv, entries: entries };
  }
  async function inflate(data, cap) {
    if (typeof DecompressionStream !== 'function') throw new Error('متصفحك قديم ولا يستطيع فتح ملفات Excel هنا. حدّث Chrome أو Edge ثم أعد المحاولة.');
    var reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    var parts = [], total = 0;
    for (;;) {
      var r = await reader.read();
      if (r.done) break;
      total += r.value.length;
      if (total > cap) { try { await reader.cancel(); } catch (_) { /* ignore */ } throw new Error('الملف أكبر من المتوقع بعد فكّ الضغط. احذف الصفوف الفارغة الكثيرة من Excel واحفظه من جديد.'); }
      parts.push(r.value);
    }
    var out = new Uint8Array(total), off = 0;
    parts.forEach(function (p) { out.set(p, off); off += p.length; });
    return out;
  }
  async function entryBytes(zip, name, cap) {
    var e = zip.entries[name];
    if (!e) return null;
    var lh = e.lho;
    if (zip.dv.getUint32(lh, true) !== 0x04034b50) throw new Error('بنية ملف Excel تالفة.');
    var start = lh + 30 + zip.dv.getUint16(lh + 26, true) + zip.dv.getUint16(lh + 28, true);
    var data = zip.u8.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method !== 8) throw new Error('طريقة ضغط غير مدعومة داخل الملف.');
    return inflate(data, cap);
  }
  function parseXml(bytes) {
    var doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('ملف Excel تالف (تعذّرت قراءة محتواه).');
    return doc;
  }
  var NS = '*';
  var kids = function (el, local) {
    var out = [];
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === local) out.push(c);
    return out;
  };

  // ---------- مصنف xlsx ----------
  function colIndex(ref) {
    var m = /^([A-Za-z]+)/.exec(ref || ''), s = m ? m[1].toUpperCase() : '', n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }
  var BUILTIN_DATE = [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58];
  function isDateCode(code) {
    var s = String(code).replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
    return /[dmyhs]/i.test(s) && !/^general$/i.test(s.trim());
  }
  function serialToIso(n) {
    var t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    return t.toISOString().slice(0, 10);
  }
  function readStrings(doc) {
    var out = [], sis = doc.getElementsByTagNameNS(NS, 'si');
    for (var i = 0; i < sis.length; i++) {
      var si = sis[i], txt = '';
      for (var c = si.firstElementChild; c; c = c.nextElementSibling) {
        if (c.localName === 't') txt += c.textContent;
        else if (c.localName === 'r') kids(c, 't').forEach(function (t) { txt += t.textContent; }); // نتجاهل rPh (النطق)
      }
      out.push(txt);
    }
    return out;
  }
  function readDateStyles(doc) {
    var custom = {}, isDate = {};
    var nfs = doc.getElementsByTagNameNS(NS, 'numFmt');
    for (var i = 0; i < nfs.length; i++) custom[nfs[i].getAttribute('numFmtId')] = nfs[i].getAttribute('formatCode');
    var xfs = doc.getElementsByTagNameNS(NS, 'cellXfs')[0];
    if (xfs) kids(xfs, 'xf').forEach(function (xf, idx) {
      var id = parseInt(xf.getAttribute('numFmtId'), 10);
      isDate[idx] = custom[id] != null ? isDateCode(custom[id]) : BUILTIN_DATE.indexOf(id) >= 0;
    });
    return isDate;
  }
  function readSheet(doc, ctx) {
    var rows = [], rowEls = doc.getElementsByTagNameNS(NS, 'row');
    for (var i = 0; i < rowEls.length; i++) {
      var re = rowEls[i], rn = parseInt(re.getAttribute('r'), 10) || (rows.length ? rows[rows.length - 1].r + 1 : 1);
      var cells = {}, any = false, next = 0;
      for (var ce = re.firstElementChild; ce; ce = ce.nextElementSibling) {
        if (ce.localName !== 'c') continue;
        var ref = ce.getAttribute('r'), col = ref ? colIndex(ref) : next;
        next = col + 1;
        var t = ce.getAttribute('t'), v = null, vEl = null, isEl = null;
        for (var x = ce.firstElementChild; x; x = x.nextElementSibling) { if (x.localName === 'v') vEl = x; else if (x.localName === 'is') isEl = x; }
        var raw = vEl ? vEl.textContent : '';
        if (t === 's') v = raw === '' ? null : (ctx.sst[parseInt(raw, 10)] != null ? ctx.sst[parseInt(raw, 10)] : null);
        else if (t === 'inlineStr') { var tx = ''; if (isEl) { var ts = isEl.getElementsByTagNameNS(NS, 't'); for (var q = 0; q < ts.length; q++) tx += ts[q].textContent; } v = tx; }
        else if (t === 'str' || t === 'd') v = raw;
        else if (t === 'b') v = raw === '1' ? 'صح' : raw === '0' ? 'خطأ' : null;
        else if (t === 'e') v = null;
        else if (raw !== '') {
          var num = Number(raw);
          if (!isFinite(num)) v = null;
          else if (ctx.dateXf[ce.getAttribute('s')] && num > 0) v = serialToIso(num + (ctx.d1904 ? 1462 : 0));
          else v = num;
        }
        if (typeof v === 'string') { v = v.trim(); if (v === '') v = null; }
        if (v !== null) { cells[col] = v; any = true; }
      }
      if (any) rows.push({ r: rn, cells: cells });
    }
    return rows;
  }
  async function readWorkbook(buf) {
    var zip = readZip(buf), CAP = 150 * 1024 * 1024;
    var wbBytes = await entryBytes(zip, 'xl/workbook.xml', CAP);
    if (!wbBytes) throw new Error('هذا ليس مصنف Excel (xlsx) صالحًا.');
    var wb = parseXml(wbBytes);
    var relsBytes = await entryBytes(zip, 'xl/_rels/workbook.xml.rels', CAP);
    var rels = {};
    if (relsBytes) {
      var rd = parseXml(relsBytes).getElementsByTagNameNS(NS, 'Relationship');
      for (var i = 0; i < rd.length; i++) rels[rd[i].getAttribute('Id')] = rd[i].getAttribute('Target');
    }
    var sstBytes = await entryBytes(zip, 'xl/sharedStrings.xml', CAP);
    var stBytes = await entryBytes(zip, 'xl/styles.xml', CAP);
    var wbPr = wb.getElementsByTagNameNS(NS, 'workbookPr')[0];
    var ctx = {
      sst: sstBytes ? readStrings(parseXml(sstBytes)) : [],
      dateXf: stBytes ? readDateStyles(parseXml(stBytes)) : {},
      d1904: !!(wbPr && /^(1|true)$/i.test(wbPr.getAttribute('date1904') || ''))
    };
    var sheets = [], sh = wb.getElementsByTagNameNS(NS, 'sheet');
    for (var j = 0; j < sh.length; j++) {
      var rid = sh[j].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh[j].getAttribute('r:id');
      var target = rels[rid] || ('worksheets/sheet' + (j + 1) + '.xml');
      var path = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      sheets.push({ name: sh[j].getAttribute('name') || ('ورقة ' + (j + 1)), path: path, hidden: /hidden/i.test(sh[j].getAttribute('state') || '') });
    }
    return { zip: zip, ctx: ctx, sheets: sheets, cap: CAP };
  }

  // ---------- أسماء الأعمدة ----------
  var ALIASES = {
    no: ['تسلسل', 'التسلسل', 'م', 'رقم', 'الرقم', 'الرقم التسلسلي'],
    base: ['اساس', 'الاساس', 'نوع المكان'],
    place: ['المكان', 'مكان', 'الصاله', 'صاله', 'الموقع', 'القسم', 'الفرع'],
    custodian: ['المسوول', 'مسوول', 'المسؤول', 'المسؤول عن العهده', 'العهده', 'امين العهده'],
    type: ['النوع', 'الفئه', 'فئه', 'نوع الاصل'],
    name: ['الصنف', 'صنف', 'اسم الصنف', 'الاسم', 'البيان', 'الاصل'],
    qty: ['العدد', 'عدد', 'الكميه', 'كميه'],
    specs: ['المواصفات', 'مواصفات'],
    notes: ['ملاحظات', 'ملاحظه'],
    price: ['السعر', 'سعر الوحده', 'سعر القطعه'],
    total: ['الاجمالي', 'اجمالي', 'الاجمالى', 'القيمه', 'القيمه الاجماليه', 'المبلغ'],
    rate: ['نسبه الاستهلاك', 'نسبه الاهلاك', 'نسبه الاستهلاك السنويه', 'نسبه الاهلاك السنويه'],
    opening: ['القيمه الجديده', 'القيمه الدفتريه', 'القيمه الافتتاحيه'],
    year: ['عام الشراء', 'سنه الشراء'],
    date: ['تاريخ الشراء']
  };
  var LABELS = { no: 'تسلسل', base: 'اساس', place: 'المكان', custodian: 'المسؤول', type: 'النوع', name: 'الصنف', qty: 'العدد', specs: 'المواصفات', notes: 'ملاحظات', price: 'السعر', total: 'الإجمالي', rate: 'نسبة الاستهلاك', opening: 'القيمة الجديدة', year: 'عام الشراء', date: 'تاريخ الشراء' };
  var ALIAS_MAP = {};
  Object.keys(ALIASES).forEach(function (k) { ALIASES[k].forEach(function (a) { ALIAS_MAP[norm(a)] = k; }); });
  var DEP_RE = /^(?:استهلاك|اهلاك)\s*(\d{4})$/;

  function findHeader(rows) {
    for (var i = 0; i < rows.length && rows[i].r <= 60; i++) {
      var cols = {}, dep = {}, ignored = [], hits = 0;
      Object.keys(rows[i].cells).forEach(function (ci) {
        var v = rows[i].cells[ci];
        if (typeof v !== 'string') return;
        var n = norm(v), key = ALIAS_MAP[n], m = DEP_RE.exec(n);
        if (key && cols[key] === undefined) { cols[key] = +ci; hits++; }
        else if (m && dep[m[1]] === undefined) { dep[m[1]] = +ci; hits++; }
        else ignored.push(v);
      });
      if (cols.name !== undefined && cols.place !== undefined && hits >= 3) return { index: i, cols: cols, dep: dep, ignored: ignored };
    }
    return null;
  }

  async function loadTable(buf) {
    var wb = await readWorkbook(buf), tried = [];
    var order = wb.sheets.filter(function (s) { return !s.hidden; });
    order.sort(function (a, b) { // الورقة الأقرب لاسم «ثوابت/جرد» أولًا
      var sc = function (s) { var n = norm(s.name); return /ثوابت|جرد|اصول|ثابت/.test(n) ? 0 : 1; };
      return sc(a) - sc(b);
    });
    for (var i = 0; i < order.length; i++) {
      var s = order[i], bytes = await entryBytes(wb.zip, s.path, wb.cap);
      if (!bytes) continue;
      var rows = readSheet(parseXml(bytes), wb.ctx), h = findHeader(rows);
      tried.push(s.name);
      if (!h) continue;
      var depYears = Object.keys(h.dep).map(Number).sort(function (a, b) { return a - b; });
      var out = [], blank = 0;
      for (var r = h.index + 1; r < rows.length; r++) {
        var row = rows[r], o = { line: row.r }, has = false;
        Object.keys(h.cols).forEach(function (k) {
          var v = row.cells[h.cols[k]];
          if (v !== undefined) { o[k] = v; has = true; }
        });
        o.dep = {};
        depYears.forEach(function (y) { var v = row.cells[h.dep[y]]; o.dep[y] = v === undefined ? null : v; });
        if (!has) { blank++; continue; }
        out.push(o);
      }
      return { sheet: s.name, headerLine: rows[h.index].r, cols: h.cols, depYears: depYears, ignored: h.ignored, rows: out, blank: blank };
    }
    throw new Error('لم أجد في الملف صفّ العناوين. يجب أن يحتوي على الأعمدة «الصنف» و«المكان» على الأقل (الأوراق التي فحصتُها: ' + (tried.join('، ') || 'لا شيء') + ').');
  }

  // ---------- خطة التجهيز: الصالات والفئات ونسبة الإهلاك ----------
  function topKey(counts) {
    var best = null, bn = 0;
    Object.keys(counts).forEach(function (k) { if (counts[k] > bn || (counts[k] === bn && best !== null && k < best)) { best = k; bn = counts[k]; } });
    return best;
  }
  function makePlan(rows) {
    var byName = {}, guessed = 0, blankType = 0;
    rows.forEach(function (r) { // نوع كل اسم صنف كما كُتب في سطور أخرى
      var t = clean(r.type), nm = norm(clean(r.name));
      if (!t || !nm) return;
      var m = byName[nm] = byName[nm] || {};
      var key = norm(t);
      m[key] = m[key] || { label: t, n: 0 }; m[key].n++;
    });
    rows.forEach(function (r) {
      if (clean(r.type)) return;
      var m = byName[norm(clean(r.name))], ks = m ? Object.keys(m) : [];
      if (ks.length === 1) { r.type = m[ks[0]].label; r.guess = true; guessed++; } else blankType++;
    });
    var halls = {}, cats = {};
    rows.forEach(function (r) {
      var place = clean(r.place);
      if (place) {
        var pk = norm(place), h = halls[pk] = halls[pk] || { name: place, kinds: { hall: 0, office: 0 }, mgr: {}, label: {} };
        var b = norm(clean(r.base));
        if (/^(مكتب|مكاتب|اداره)/.test(b)) h.kinds.office++; else if (/^صال/.test(b)) h.kinds.hall++;
        var cu = clean(r.custodian); if (cu) h.mgr[cu] = (h.mgr[cu] || 0) + 1;
      }
      var t = clean(r.type);
      if (t) {
        var tk = norm(t), k = cats[tk] = cats[tk] || { name: t, rates: {} };
        var rt = typeof r.rate === 'number' ? (r.rate > 1 ? r.rate / 100 : r.rate) : null;
        if (rt !== null && rt >= 0) { var rk = String(Math.round(rt * 10000) / 10000); k.rates[rk] = (k.rates[rk] || 0) + 1; }
      }
    });
    var hallList = Object.keys(halls).map(function (k) {
      var h = halls[k];
      return { name: h.name, kind: h.kinds.office > h.kinds.hall ? 'office' : 'hall', manager: topKey(h.mgr) || '' };
    });
    var catList = Object.keys(cats).map(function (k) { var rk = topKey(cats[k].rates); return { name: cats[k].name, rate: rk === null ? null : Number(rk) }; });
    if (blankType) catList.push({ name: 'أخرى', rate: null });
    return { halls: hallList, cats: catList, guessed: guessed, blankType: blankType };
  }

  // ---------- واجهة المعالج ----------
  var WARN_LABEL = {
    no_type: 'بلا نوع في الملف (وُضعت في فئة «أخرى»)',
    type_guess: 'النوع غير مكتوب فاستُنتج من أصناف مطابقة بالاسم',
    blank_open: 'لها قيمة لكن بلا «القيمة الجديدة» (لا تدخل في الإهلاك كما في ملفك)',
    price_only: 'بلا إجمالي فحُسبت قيمتها = السعر × العدد',
    qty_blank: 'العدد فارغ (اعتُبر 1)',
    bad_date: 'تاريخ شراء غير مفهوم (تُجوهل)',
    bad_year: 'عام شراء غير صالح (تُجوهل)',
    serial_year: 'خانة «عام الشراء» فيها رقم تاريخ من Excel (حُوّل إلى تاريخ)',
    bad_number: 'قيمة ليست رقمًا (اعتُبرت فارغة)',
    bad_rate: 'نسبة إهلاك غير مفهومة (تُركت)',
    truncated: 'نص طويل فقُصّ'
  };

  function initRegister(box) {
    var prepareUrl = box.getAttribute('data-prepare-url'), rowsUrl = box.getAttribute('data-rows-url');
    var file = $('[data-reg-file]', box), bCheck = $('[data-reg-check]', box), bRun = $('[data-reg-run]', box);
    var bar = $('[data-reg-bar]', box), out = $('[data-reg-out]', box);
    var CHUNK = 150; // الخادم يقبل حتى 200 سطر في الدفعة
    var st;

    function reset() { st = { table: null, plan: null, hash: '', batch: randomId(), chunks: null, next: 0, created: 0, minId: null, maxId: null, depFrom: 2024, checked: false, already: null, busy: false, errors: [] }; }
    reset();

    function node(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function say(cls, text) { out.textContent = ''; var d = node('div', cls, text); out.appendChild(d); return d; }
    function setBusy(b) { st.busy = b; file.disabled = b; bCheck.disabled = b || !st.table; bRun.disabled = b || !st.checked; }
    function post(url, payload) {
      if (window.A400 && window.A400.api) {
        return window.A400.api('POST', url, { headers: { 'X-CSRF-Token': csrf() }, json: payload }).then(function (r) {
          try { return r.json(); } catch (_) { return { ok: false, error: 'رد غير متوقع من الخادم (HTTP ' + r.status + ')' }; }
        });
      }
      return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf() }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'رد غير متوقع من الخادم (HTTP ' + r.status + ')' }; }); });
    }
    function rowsOf(chunk) {
      return chunk.map(function (r) {
        var o = {}; Object.keys(r).forEach(function (k) { if (k !== 'dep') o[k] = r[k]; });
        var dep = {}; st.table.depYears.forEach(function (y) { if (y >= st.depFrom) dep[y] = r.dep[y]; });
        o.dep = dep; return o;
      });
    }
    function colsMeta() {
      return { opening: st.table.cols.opening !== undefined, dep: st.table.depYears.filter(function (y) { return y >= st.depFrom; }) };
    }
    function preparePayload(dry) { return { dry: dry, file: st.hash, halls: st.plan.halls, cats: st.plan.cats }; }

    function table(rows) {
      var t = node('table', 'tbl'), tb = node('tbody');
      rows.forEach(function (r) {
        var tr = node('tr'); tr.appendChild(node('td', '', r[0])); var td = node('td', 'num', r[1]); td.setAttribute('dir', 'ltr'); tr.appendChild(td); tb.appendChild(tr);
      });
      t.appendChild(tb); return t;
    }
    function details(title, lines) {
      var d = node('details'); d.appendChild(node('summary', '', title));
      var ul = node('ul'); lines.forEach(function (l) { ul.appendChild(node('li', '', l)); }); d.appendChild(ul); return d;
    }

    // ----- قراءة الملف -----
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      reset(); bar.hidden = true; out.textContent = ''; bCheck.disabled = bRun.disabled = true;
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) { say('flash err', 'الملف كبير جدًا (الحد 15 ميغابايت).'); return; }
      say('flash', 'جارٍ قراءة الملف…');
      setBusy(true);
      f.arrayBuffer().then(function (buf) {
        st.hash = sha256hex(new Uint8Array(buf));
        return loadTable(buf);
      }).then(function (t) {
        st.table = t;
        if (!t.rows.length) throw new Error('لا توجد سطور بيانات تحت صفّ العناوين.');
        st.plan = makePlan(t.rows);
        st.chunks = []; for (var i = 0; i < t.rows.length; i += CHUNK) st.chunks.push(t.rows.slice(i, i + CHUNK));
        st.depFrom = 2024; setBusy(false); showRead();
      }).catch(function (err) { st.table = null; setBusy(false); bCheck.disabled = bRun.disabled = true; say('flash err', err && err.message ? err.message : String(err)); });
    });

    function showRead() {
      var t = st.table;
      out.textContent = '';
      out.appendChild(node('div', 'flash ok', 'قُرئت الورقة «' + t.sheet + '»: ' + t.rows.length + ' سطر بيانات (صفّ العناوين رقم ' + t.headerLine + ').'));
      var found = Object.keys(t.cols).map(function (k) { return LABELS[k]; });
      if (t.depYears.length) found.push('الإهلاك: ' + t.depYears.join('، '));
      out.appendChild(node('p', 'muted', 'الأعمدة التي فهمتُها: ' + found.join('، ') + '.'));
      if (t.ignored.length) out.appendChild(node('p', 'muted', 'أعمدة لم تُستخدم: ' + t.ignored.join('، ') + '.'));
      if (t.cols.total === undefined && t.cols.price === undefined) out.appendChild(node('div', 'flash warn', 'لا يوجد عمود «الإجمالي» ولا «السعر»؛ ستُستورد السطور بلا قيم.'));
      out.appendChild(node('p', '', 'اضغط «فحص الملف» لأعرض لك ما سيحدث بالأرقام قبل أي كتابة.'));
    }

    // ----- الفحص (لا يكتب شيئًا) -----
    bCheck.addEventListener('click', function () {
      if (!st.table || st.busy) return;
      setBusy(true); bar.hidden = false; bar.value = 0; st.checked = false;
      var agg = { valid: 0, ecount: 0, errors: [], wcount: {}, wsamples: {}, pieces: 0, cost: 0, base: 0, noValue: 0, dep: {} };
      var prep = null;
      post(prepareUrl, preparePayload(true)).then(function (p) {
        if (!p.ok) throw new Error(p.error || 'خطأ في الخادم');
        prep = p; st.already = p.already; if (p.depFrom) st.depFrom = p.depFrom;
        var i = 0;
        return (function step() {
          if (i >= st.chunks.length) return;
          return post(rowsUrl, { dry: true, assume: true, file: st.hash, cols: colsMeta(), rows: rowsOf(st.chunks[i]) }).then(function (d) {
            if (!d.ok) throw new Error(d.error || 'خطأ في الخادم');
            agg.valid += d.valid; agg.ecount += d.ecount || 0;
            (d.errors || []).forEach(function (e) { if (agg.errors.length < 300) agg.errors.push(e); });
            Object.keys(d.wcount || {}).forEach(function (k) { agg.wcount[k] = (agg.wcount[k] || 0) + d.wcount[k]; });
            (d.warnings || []).forEach(function (w) { var s = agg.wsamples[w.kind] = agg.wsamples[w.kind] || []; if (s.length < 8) s.push('السطر ' + w.line + ': ' + w.msg); });
            var t = d.totals || {};
            agg.pieces += t.pieces || 0; agg.cost += t.cost || 0; agg.base += t.base || 0; agg.noValue += t.noValue || 0;
            Object.keys(t.dep || {}).forEach(function (y) { agg.dep[y] = (agg.dep[y] || 0) + t.dep[y]; });
            i++; bar.value = Math.round(i / st.chunks.length * 100);
            return step();
          });
        })();
      }).then(function () {
        setBusy(false); bar.hidden = true; st.checked = agg.valid > 0; st.agg = agg; bRun.disabled = !st.checked;
        renderCheck(agg, prep);
      }).catch(function (err) { setBusy(false); bar.hidden = true; say('flash err', 'تعذّر الفحص: ' + err.message); });
    });

    function renderCheck(agg, prep) {
      out.textContent = '';
      var total = st.table.rows.length;
      out.appendChild(node('div', agg.ecount ? 'flash warn' : 'flash ok',
        'نتيجة الفحص: ' + rowsWord(agg.valid) + ' صالحة من ' + total + (agg.ecount ? '، و' + rowsWord(agg.ecount) + ' فيها خطأ ستُتجاهل' : '') + '. لم يُكتب شيء بعد.'));
      if (prep.already) out.appendChild(node('div', 'flash err', 'تنبيه مهم: هذا الملف نفسه سبق استيراده بتاريخ ' + new Date(prep.already * 1000).toLocaleString('en-GB', { timeZone: 'Asia/Damascus' }) + '. استيراده مرة ثانية يكرّر كل السطور.'));
      var years = Object.keys(agg.dep).sort(), depSum = 0, rows = [];
      years.forEach(function (y) { depSum += agg.dep[y]; });
      rows.push(['عدد سطور الجرد', String(agg.valid)]);
      rows.push(['مجموع القطع', fmt(agg.pieces)]);
      rows.push(['إجمالي قيمة الشراء', fmt(agg.cost)]);
      rows.push(['القيمة الدفترية (أساس الإهلاك)', fmt(agg.base)]);
      years.forEach(function (y) { rows.push(['إهلاك ' + y, fmt(agg.dep[y])]); });
      if (years.length) rows.push(['الصافي بعد الإهلاك', fmt(agg.base - depSum)]);
      rows.push(['سطور بلا أي قيمة', String(agg.noValue)]);
      out.appendChild(node('h3', '', 'الأرقام التي سيحفظها النظام — قارنها بتقريرك في Excel'));
      out.appendChild(table(rows));

      var hs = prep.halls;
      out.appendChild(node('h3', '', 'الصالات والفئات'));
      out.appendChild(node('p', '', hs.create.length ? 'ستُنشأ ' + hs.create.length + ' صالة/مكتب جديد (والموجود منها مسبقًا: ' + hs.existing + ').' : 'كل الأماكن موجودة مسبقًا (' + hs.existing + ').'));
      if (hs.create.length) out.appendChild(details('أسماء ما سيُنشأ', hs.create.map(function (h) { return h.code + ' — ' + h.name + (h.kind === 'office' ? ' (مكتب)' : ''); })));
      if (hs.inactive.length) out.appendChild(node('div', 'flash err', 'صالات موقوفة ستُرفض سطورها: ' + hs.inactive.join('، ') + '. فعّلها من صفحة الصالات أولًا.'));
      var cs = prep.cats;
      out.appendChild(node('p', '', cs.create.length ? 'ستُنشأ فئات: ' + cs.create.map(function (k) { return k.name + (k.rate != null ? ' (إهلاك ' + Math.round(k.rate * 10000) / 100 + '%)' : ''); }).join('، ') + '.' : 'كل الفئات موجودة مسبقًا.'));

      var wk = Object.keys(agg.wcount);
      if (wk.length) {
        out.appendChild(node('h3', '', 'ملاحظات على البيانات (لا تمنع الاستيراد)'));
        wk.forEach(function (k) { out.appendChild(details(rowsWord(agg.wcount[k]) + ' — ' + (WARN_LABEL[k] || k), agg.wsamples[k] || [])); });
      }
      if (agg.errors.length) {
        out.appendChild(node('h3', '', 'سطور سيُتجاهلها الاستيراد'));
        var ul = node('ul'); agg.errors.slice(0, 200).forEach(function (e) { ul.appendChild(node('li', '', 'السطر ' + e.line + ': ' + e.msg)); });
        if (agg.ecount > 200) ul.appendChild(node('li', '', '… و' + rowsWord(agg.ecount - 200) + ' أخرى'));
        out.appendChild(ul);
      }
      if (st.checked) out.appendChild(node('p', '', 'إن كانت الأرقام تطابق ملفك فاضغط «استيراد».'));
    }

    // ----- الاستيراد الفعلي -----
    bRun.addEventListener('click', function () {
      if (!st.table || !st.checked || st.busy) return;
      if (st.next === 0) {
        if (st.already && !window.confirm('هذا الملف نفسه سبق استيراده. الاستيراد مرة ثانية يكرّر كل سطوره. هل أنت متأكد؟')) return;
        if (!window.confirm('سيُنشأ ' + st.agg.valid + ' سطر جرد فعليًا بأكواد جديدة، وتُنشأ الصالات والفئات الناقصة. متابعة الاستيراد؟')) return;
      } else if (!window.confirm('توقف الاستيراد سابقًا عند الدفعة ' + (st.next + 1) + '. المتابعة تكمل من حيث توقف ولا تكرر ما سبق. متابعة؟')) return;
      setBusy(true); bar.hidden = false; bar.value = Math.round(st.next / st.chunks.length * 100);
      var errors = [], ecount = 0;
      var go = st.next === 0 ? post(prepareUrl, preparePayload(false)) : Promise.resolve({ ok: true });
      go.then(function (p) {
        if (!p.ok) throw new Error(p.error || 'خطأ في الخادم');
        return (function step() {
          if (st.next >= st.chunks.length) return;
          return post(rowsUrl, { dry: false, chunk: st.batch + ':' + st.next, file: st.hash, cols: colsMeta(), rows: rowsOf(st.chunks[st.next]) }).then(function (d) {
            if (!d.ok) throw new Error(d.error || 'خطأ في الخادم');
            st.created += d.created || 0; ecount += d.ecount || 0;
            (d.errors || []).forEach(function (e) { if (errors.length < 200) errors.push(e); });
            if (d.firstId) st.minId = st.minId === null ? d.firstId : Math.min(st.minId, d.firstId);
            if (d.lastId) st.maxId = st.maxId === null ? d.lastId : Math.max(st.maxId, d.lastId);
            st.next++; bar.value = Math.round(st.next / st.chunks.length * 100);
            return step();
          });
        })();
      }).then(function () {
        setBusy(false); bar.hidden = true; bRun.disabled = true; bCheck.disabled = true; file.disabled = false;
        out.textContent = '';
        out.appendChild(node('div', ecount ? 'flash warn' : 'flash ok', 'اكتمل الاستيراد: أُنشئ ' + rowsWord(st.created) + ' من سجل الجرد' + (ecount ? '، وتُجوهل ' + rowsWord(ecount) + ' فيها أخطاء.' : '.')));
        var row = node('div', 'btn-row');
        if (st.minId !== null) { var a = node('a', 'btn primary', 'عرض السطور المستوردة'); a.href = '/admin/items?idfrom=' + st.minId + '&idto=' + st.maxId; row.appendChild(a); }
        var r2 = node('a', 'btn', 'تقارير القيم والإهلاك'); r2.href = '/admin/reports'; row.appendChild(r2);
        out.appendChild(row);
        if (errors.length) { var ul = node('ul'); errors.forEach(function (e) { ul.appendChild(node('li', '', 'السطر ' + e.line + ': ' + e.msg)); }); out.appendChild(ul); }
      }).catch(function (err) {
        setBusy(false); bar.hidden = true; bRun.disabled = false; bCheck.disabled = true;
        say('flash err', 'توقف الاستيراد عند الدفعة ' + (st.next + 1) + ' من ' + st.chunks.length + ': ' + err.message +
          '. أُنشئ حتى الآن ' + st.created + ' سطرًا. لا ترفع الملف من جديد؛ اضغط «استيراد» لمتابعة الباقي (لا يتكرر ما حُفظ).');
      });
    });
  }

  // للاختبار من الخارج
  window.RegisterImport = { sha256hex: sha256hex, loadTable: loadTable, makePlan: makePlan, norm: norm };

  function init(root) {
    var b = $('[data-register]', root);
    if (b && !b.__a400) { b.__a400 = true; initRegister(b); }
  }
  window.A400Pages = window.A400Pages || [];
  window.A400Pages.push(init);
  if (window.A400) init(document); // حُمّل بعد عرض الصفحة
  else document.addEventListener('DOMContentLoaded', function () { init(document); });
})();
