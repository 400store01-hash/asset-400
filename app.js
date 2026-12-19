/* منظومة جرد الثوابت — سكربت الواجهة. لا يعتمد على أي مكتبة خارجية (code128.js للباركود وqrcode.js لرمز التحقق بخطوتين، وكلاهما محلي).
 * يعمل داخل غلاف الواجهة (shell.js): الصفحات تتبدل دون إعادة تحميل، لذا تُسجَّل تهيئة كل صفحة في A400Pages. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var csrf = function () { return document.body.getAttribute('data-csrf') || ''; };
  // الاتصال بالخادم: عبر الغلاف (رسائل إلى Google Apps Script)، أو fetch عادي إن فُتحت الصفحة مباشرة
  function api(method, path, opts) {
    opts = opts || {};
    if (window.A400 && window.A400.api) return window.A400.api(method, path, opts);
    var h = Object.assign({}, opts.headers || {});
    if (opts.json !== undefined) h['Content-Type'] = 'application/json';
    return fetch(path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: h, body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, ok: r.ok, text: t, json: function () { return JSON.parse(t); } }; }); });
  }

  // ---------- تأكيد الإجراءات الحساسة ----------
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-confirm]') : null;
    if (el && !window.confirm(el.getAttribute('data-confirm'))) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // ---------- نسخ وطباعة وإظهار الرمز ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-copy],[data-print],[data-add-line]') : null;
    if (!t) return;
    if (t.hasAttribute('data-print')) { window.print(); return; }
    if (t.hasAttribute('data-add-line')) { addLine(); return; }
    var src = $(t.getAttribute('data-copy'));
    if (!src) return;
    var text = src.textContent.trim();
    var done = function () { var old = t.textContent; t.textContent = 'تم النسخ ✓'; setTimeout(function () { t.textContent = old; }, 1500); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); });
    } else { legacyCopy(text); done(); }
  });
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'sr-copy';
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (_) { /* ignore */ }
    document.body.removeChild(ta);
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches && t.matches('[data-toggle-pass]')) {
      var inp = $('input[name=code]');
      if (inp) inp.type = t.checked ? 'text' : 'password';
    }
    if (t.matches && t.matches('[data-role-select]')) syncRole(t);
  });
  function syncRole(sel) {
    $$('.only-hall').forEach(function (el) { el.hidden = sel.value === 'admin'; });
  }

  // ---------- منع الإرسال المزدوج ----------
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.matches && f.matches('form[data-once]')) {
      setTimeout(function () { $$('button', f).forEach(function (b) { b.disabled = true; }); }, 0);
    }
  });

  // ---------- أسطر المواد في طلب المواد ----------
  function addLine() {
    var body = $('[data-lines] tbody');
    if (!body || body.rows.length >= 30) return;
    var row = body.rows[body.rows.length - 1].cloneNode(true);
    $$('input', row).forEach(function (i) { i.value = i.name === 'line_qty[]' ? '1' : ''; });
    body.appendChild(row);
    var first = $('input', row); if (first) first.focus();
  }

  // ---------- رموز QR (تُولَّد في المتصفح لتوفير حصة المعالجة المجانية على الخادم) ----------
  function renderQR(el) {
    if (typeof window.qrcode !== 'function') return;
    var text = el.getAttribute('data-qr');
    if (!text) return;
    var qr = window.qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount(), m = 3, size = n + m * 2;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR');
    var bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', size); bg.setAttribute('height', size); bg.setAttribute('fill', '#fff');
    var d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + m) + ',' + (r + m) + 'h1v1h-1z';
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d); path.setAttribute('fill', '#000');
    svg.appendChild(bg); svg.appendChild(path);
    el.textContent = '';
    el.appendChild(svg);
  }

  // ---------- الباركود (Code 128) — يُولَّد في المتصفح لتوفير حصة المعالجة المجانية على الخادم ----------
  function renderBarcode(el) {
    var text = el.getAttribute('data-barcode');
    if (!text || !window.Code128) return;
    try { el.textContent = ''; el.appendChild(window.Code128.svg(text)); }
    catch (_) { el.textContent = text; }
  }

  // ---------- قارئ الباركود: أي حرف يُكتب والمؤشر خارج الحقول يذهب إلى مربع البحث السريع ----------
  document.addEventListener('keydown', function (e) {
    var quick = $('form.quick input[name=code]');
    if (!quick) return;
    if (e.ctrlKey || e.altKey || e.metaKey || !e.key || e.key.length !== 1) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if (quick.offsetParent === null) return; // المربع مخفي في الشاشات الضيقة
    quick.focus();
  });

  // ---------- شارة الطلبات المعلّقة (للمدير) ----------
  var lastPending = 0;
  var baseTitle = document.title;
  var audioCtx = null;
  document.addEventListener('click', function () {
    if (!audioCtx && window.AudioContext) { try { audioCtx = new window.AudioContext(); } catch (_) { /* ignore */ } }
  }, { once: true });
  function beep() {
    if (!audioCtx) return;
    try {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; g.gain.value = 0.06;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.18);
    } catch (_) { /* ignore */ }
  }
  function setTypes(types) {
    if (!types) return;
    $$('[data-pending-type]').forEach(function (b) {
      var n = types[b.getAttribute('data-pending-type')] || 0;
      b.textContent = n; b.hidden = !n;
    });
  }
  function setPending(n) {
    $$('[data-pending-badge]').forEach(function (b) { b.textContent = n; b.hidden = !n; });
    document.title = n ? '(' + n + ') ' + baseTitle : baseTitle;
    if (n > lastPending) beep();
    lastPending = n;
  }
  var isAdmin = function () { return document.body.getAttribute('data-role') === 'admin'; };
  function poll() {
    if (document.hidden || !isAdmin()) return;
    api('GET', '/api/pending-count')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && typeof d.pending === 'number' && isAdmin()) { setPending(d.pending); setTypes(d.types); } })
      .catch(function () { /* الشبكة غير متاحة مؤقتًا */ });
  }
  // كل دقيقة والصفحة ظاهرة (كل فحص طلبٌ إلى Google، فلا نُكثر منه)
  setInterval(poll, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  function initPending() {
    if (!isAdmin()) { document.title = document.title.replace(/^\(\d+\) /, ''); return; }
    baseTitle = document.title.replace(/^\(\d+\) /, '');
    var n = parseInt(document.body.getAttribute('data-pending') || '0', 10) || 0;
    var first = lastPending === 0 && !initPending.done;
    initPending.done = true;
    if (first) lastPending = n;
    setPending(n);
  }

  // ---------- اختصار: "/" ينقل المؤشر إلى البحث السريع ----------
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return;
    var q = $('.quick input');
    if (q) { e.preventDefault(); q.focus(); q.select(); }
  });

  // ---------- أدوات CSV ----------
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // حماية من حقن الصيغ في Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function download(name, text) {
    var blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  // ---------- التصدير: يُجلب على دفعات صغيرة ويُجمَّع الملف في المتصفح ----------
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-export]') : null;
    if (!btn) return;
    e.preventDefault();
    exportCsv(btn);
  });
  function exportCsv(btn) {
    var base = btn.getAttribute('data-export');
    var name = btn.getAttribute('data-filename') || 'export.csv';
    var label = btn.textContent;
    btn.disabled = true;
    var header = null, rows = [];
    (function next(after, guard) {
      var url = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'after=' + after + '&limit=500';
      api('GET', url)
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) {
          header = d.header; rows = rows.concat(d.rows);
          btn.textContent = 'جارٍ التصدير… ' + rows.length;
          if (d.next !== null && d.next !== undefined && guard < 400) return next(d.next, guard + 1);
          var lines = [header].concat(rows).map(function (r) { return r.map(csvCell).join(','); });
          var stamp = new Date().toISOString().slice(0, 10);
          download(name.replace(/\.csv$/, '') + '-' + stamp + '.csv', lines.join('\r\n'));
          btn.textContent = label; btn.disabled = false;
        })
        .catch(function (err) {
          window.alert('تعذّر التصدير: ' + err.message);
          btn.textContent = label; btn.disabled = false;
        });
    })(0, 0);
  }

  // ---------- الاستيراد من CSV (يُحلَّل في المتصفح ويُرسَل على دفعات صغيرة) ----------
  var COLS = {
    name: ['الاسم', 'اسم العنصر', 'العنصر', 'البيان', 'name', 'item'],
    category: ['الفئة', 'فئة', 'التصنيف', 'category', 'cat'],
    hall: ['الصالة', 'صالة', 'الفرع', 'hall', 'branch'],
    count: ['العدد', 'الكمية', 'count', 'qty', 'quantity'],
    status: ['الحالة', 'status'],
    acquired_on: ['تاريخ الشراء', 'تاريخ', 'date', 'acquired', 'acquired_on'],
    cost: ['التكلفة', 'السعر', 'القيمة', 'cost', 'price'],
    notes: ['ملاحظات', 'ملاحظة', 'notes', 'note']
  };
  var norm = function (s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  };
  var latin = function (s) {
    return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
      .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6f0; });
  };

  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (_) { return new TextDecoder('windows-1256').decode(buf); }
  }

  function detectDelimiter(text) {
    var line = text.split(/\r?\n/).find(function (l) { return l.trim(); }) || '';
    var best = ',', max = -1;
    [',', ';', '\t'].forEach(function (d) {
      var n = 0, q = false;
      for (var i = 0; i < line.length; i++) { var ch = line[i]; if (ch === '"') q = !q; else if (!q && ch === d) n++; }
      if (n > max) { max = n; best = d; }
    });
    return best;
  }

  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var d = detectDelimiter(text), rows = [], row = [], cell = '', q = false, i = 0, line = 1, start = 1;
    function endRow() {
      row.push(cell); cell = '';
      if (row.some(function (c) { return c.trim() !== ''; })) rows.push({ line: start, cells: row });
      row = []; start = line; // السطر التالي يبدأ حيث وصل العدّاد (حُسب سطر النهاية قبل الاستدعاء)
    }
    for (; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else { if (ch === '\n') line++; cell += ch; }
      } else if (ch === '"') q = true;
      else if (ch === d) { row.push(cell); cell = ''; }
      else if (ch === '\n') { line++; endRow(); }
      else if (ch === '\r') { /* تجاهل */ }
      else cell += ch;
    }
    if (cell !== '' || row.length) endRow();
    return rows;
  }

  function mapRows(parsed) {
    if (!parsed.length) throw new Error('الملف فارغ.');
    var head = parsed[0].cells.map(norm), idx = {};
    Object.keys(COLS).forEach(function (k) {
      var names = COLS[k].map(norm);
      for (var i = 0; i < head.length; i++) if (names.indexOf(head[i]) >= 0) { idx[k] = i; break; }
    });
    var missing = ['name', 'category', 'hall'].filter(function (k) { return idx[k] === undefined; });
    if (missing.length) {
      throw new Error('أعمدة مطلوبة غير موجودة في السطر الأول. الأعمدة التي وجدتُها: ' + parsed[0].cells.join(' | '));
    }
    return parsed.slice(1).map(function (r) {
      var o = { line: r.line };
      Object.keys(COLS).forEach(function (k) { o[k] = idx[k] === undefined ? '' : (r.cells[idx[k]] || '').trim(); });
      return o;
    });
  }

  function chunkRows(rows) {
    var out = [], cur = [], total = 0;
    rows.forEach(function (r) {
      var n = parseInt(latin(r.count), 10); if (!(n >= 1)) n = 1; if (n > 100) n = 100;
      if (cur.length && (cur.length >= 100 || total + n > 250)) { out.push(cur); cur = []; total = 0; }
      cur.push(r); total += n;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  function initImport(box) {
    var url = box.getAttribute('data-url');
    var file = $('[data-import-file]', box), bCheck = $('[data-import-check]', box), bRun = $('[data-import-run]', box);
    var bar = $('[data-import-bar]', box), out = $('[data-import-out]', box);
    var state = { rows: null, chunks: null, next: 0, created: 0, minId: null, maxId: null, errors: [], valid: 0, items: 0, busy: false };

    function say(cls, text) {
      out.textContent = '';
      var p = document.createElement('div'); p.className = cls; p.textContent = text; out.appendChild(p);
      return p;
    }
    function showErrors(errors) {
      if (!errors.length) return;
      var ul = document.createElement('ul');
      errors.slice(0, 200).forEach(function (e) {
        var li = document.createElement('li'); li.textContent = 'السطر ' + e.line + ': ' + e.msg; ul.appendChild(li);
      });
      if (errors.length > 200) { var li = document.createElement('li'); li.textContent = '… و' + (errors.length - 200) + ' أخطاء أخرى'; ul.appendChild(li); }
      out.appendChild(ul);
    }
    function post(rows, dry) {
      return api('POST', url, { headers: { 'X-CSRF-Token': csrf() }, json: { dry: dry, rows: rows } }).then(function (r) {
        try { return r.json(); } catch (_) { return { ok: false, error: 'HTTP ' + r.status }; }
      });
    }
    function setBusy(b) {
      state.busy = b; bCheck.disabled = b || !state.rows; bRun.disabled = b || !state.rows;
      file.disabled = b;
    }

    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      state = { rows: null, chunks: null, next: 0, created: 0, minId: null, maxId: null, errors: [], valid: 0, items: 0, busy: false };
      bar.hidden = true; out.textContent = ''; bCheck.disabled = bRun.disabled = true;
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { say('flash err', 'الملف كبير جدًا (الحد 8 ميغابايت).'); return; }
      f.arrayBuffer().then(function (buf) {
        try {
          state.rows = mapRows(parseCsv(decode(buf)));
          if (!state.rows.length) throw new Error('لا توجد صفوف بيانات تحت سطر العناوين.');
          state.chunks = chunkRows(state.rows);
          say('flash ok', 'قُرئ الملف: ' + state.rows.length + ' سطرًا. اضغط «فحص الملف» أولًا.');
          bCheck.disabled = false; bRun.disabled = false;
        } catch (err) { state.rows = null; say('flash err', err.message); }
      });
    });

    bCheck.addEventListener('click', function () {
      if (!state.rows || state.busy) return;
      setBusy(true); bar.hidden = false; bar.value = 0;
      var errors = [], valid = 0, items = 0, i = 0;
      (function step() {
        if (i >= state.chunks.length) {
          setBusy(false); bar.hidden = true; state.errors = errors; state.valid = valid; state.items = items;
          out.textContent = '';
          say(errors.length ? 'flash warn' : 'flash ok',
            'نتيجة الفحص: ' + valid + ' سطرًا صالحًا (' + items + ' عنصرًا)، و' + errors.length + ' سطرًا فيه خطأ.' +
            (errors.length ? ' سيُتجاهل المعيب عند الاستيراد.' : ' لم يُكتب شيء بعد.'));
          showErrors(errors); bRun.disabled = valid === 0;
          return;
        }
        post(state.chunks[i], true).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'خطأ في الخادم');
          valid += d.valid; items += d.items; errors = errors.concat(d.errors);
          i++; bar.value = Math.round(i / state.chunks.length * 100); step();
        }).catch(function (err) { setBusy(false); bar.hidden = true; say('flash err', 'تعذّر الفحص: ' + err.message); });
      })();
    });

    bRun.addEventListener('click', function () {
      if (!state.rows || state.busy) return;
      if (state.next === 0) {
        if (!window.confirm('سيُنشأ العناصر فعليًا بأكواد جديدة. متابعة الاستيراد؟')) return;
      } else if (!window.confirm('توقف الاستيراد سابقًا عند الدفعة ' + (state.next + 1) + '. تأكد من آخر العناصر في القائمة ثم تابع. متابعة؟')) return;
      setBusy(true); bar.hidden = false;
      var errors = [];
      (function step() {
        if (state.next >= state.chunks.length) {
          setBusy(false); bar.hidden = true; bRun.disabled = true; bCheck.disabled = true;
          out.textContent = '';
          say(errors.length ? 'flash warn' : 'flash ok', 'اكتمل الاستيراد: أُنشئ ' + state.created + ' عنصرًا' + (errors.length ? '، وتُجوهل ' + errors.length + ' سطرًا فيه أخطاء.' : '.'));
          if (state.minId !== null) {
            var a = document.createElement('a'); a.className = 'btn primary';
            var target = '/admin/items?idfrom=' + state.minId + '&idto=' + state.maxId;
            a.href = window.A400 ? '#' + target : target;
            a.textContent = 'عرض العناصر المستوردة'; out.appendChild(a);
          }
          showErrors(errors);
          return;
        }
        post(state.chunks[state.next], false).then(function (d) {
          if (!d.ok) throw new Error(d.error || 'خطأ في الخادم');
          state.created += d.created; errors = errors.concat(d.errors);
          if (d.firstId) { state.minId = state.minId === null ? d.firstId : Math.min(state.minId, d.firstId); }
          if (d.lastId) { state.maxId = state.maxId === null ? d.lastId : Math.max(state.maxId, d.lastId); }
          state.next++; bar.value = Math.round(state.next / state.chunks.length * 100); step();
        }).catch(function (err) {
          setBusy(false); bar.hidden = true; bRun.disabled = false; bCheck.disabled = true;
          say('flash err', 'توقف الاستيراد عند الدفعة ' + (state.next + 1) + ' من ' + state.chunks.length + ': ' + err.message +
            '. أُنشئ حتى الآن ' + state.created + ' عنصرًا. لا ترفع الملف من جديد؛ اضغط «استيراد» لمتابعة الباقي.');
        });
      })();
    });
  }

  // نموذج إضافة صنف: القيمة الإجمالية = السعر × العدد، ما لم يكتبها المدير بنفسه
  function initCalc(box) {
    var q = $('[data-calc-qty]', box), p = $('[data-calc-price]', box), t = $('[data-calc-total]', box);
    if (!q || !p || !t) return;
    var manual = false;
    t.addEventListener('input', function () { manual = t.value !== ''; });
    function upd() {
      if (manual) return;
      var qv = Number(q.value), pv = Number(p.value);
      t.value = p.value !== '' && isFinite(qv) && isFinite(pv) && qv > 0 ? String(Math.round(qv * pv * 100) / 100) : '';
    }
    q.addEventListener('input', upd); p.addEventListener('input', upd);
  }

  // تهيئة الصفحة المعروضة (تُستدعى بعد كل تبديل صفحة)
  function initPage(root) {
    $$('[data-calc]', root).forEach(initCalc);
    $$('[data-qr]', root).forEach(renderQR);
    $$('[data-barcode]', root).forEach(renderBarcode);
    $$('[data-import]', root).forEach(initImport);
    var rs = $('[data-role-select]', root); if (rs) syncRole(rs);
    initPending();
  }
  window.A400Pages = window.A400Pages || [];
  window.A400Pages.push(initPage);
  if (!window.A400) document.addEventListener('DOMContentLoaded', function () { initPage(document); });
})();
