/* منشئ قواعد الباركود: أجزاء تُضاف وتُرتَّب وتُحذف، مع معاينة فورية يحسبها الخادم (لتبقى المصدر الوحيد للحقيقة). */
(function () {
  'use strict';
  function api(method, path, opts) {
    if (window.A400 && window.A400.api) return window.A400.api(method, path, opts);
    return fetch(path, { method: method, credentials: 'same-origin', headers: Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {}), body: JSON.stringify(opts.json) })
      .then(function (r) { return r.text().then(function (t) { return { ok: r.ok, status: r.status, json: function () { return JSON.parse(t); } }; }); });
  }
  function init(root) {
  var form = root.querySelector('[data-rule-builder]');
  if (!form || form.__a400) return;
  form.__a400 = true;

  var TYPES = [
    ['cat', 'رمز الفئة', 'يؤخذ من صفحة الفئات'],
    ['hall', 'رمز الصالة', 'الصالة المسجَّل فيها العنصر عند إنشائه (لا يتغير لو نُقل لاحقًا)'],
    ['year', 'السنة', 'سنة إنشاء العنصر بتوقيت دمشق'],
    ['month', 'الشهر', 'شهر إنشاء العنصر (01 إلى 12)'],
    ['serial', 'الرقم التسلسلي', 'يتزايد تلقائيًا ولا يتكرر أبدًا'],
    ['text', 'نص ثابت', 'مثل - أو حرف تعريف'],
    ['check', 'خانة التحقق', 'رقم يُحسب من بقية الكود لكشف أخطاء الكتابة اليدوية (اختيارية، وتكون الأخيرة)']
  ];
  var rule, presets;
  try {
    rule = JSON.parse(form.getAttribute('data-rule'));
    presets = JSON.parse(form.getAttribute('data-presets') || '[]');
  } catch (_) { return; }

  var list = form.querySelector('[data-parts]');
  var hidden = form.querySelector('input[name=rule]');
  var saveBtn = form.querySelector('[data-save]');
  var box = form.querySelector('[data-preview]');
  var scope = form.elements.scope, reset = form.elements.reset, start = form.elements.start;
  var csrf = document.body.getAttribute('data-csrf') || '';
  var timer = null, ticket = 0;

  function khana(n) { // مطابقة العدد والمعدود بالعربية: 1 خانة واحدة، 2 خانتان، 3–10 خانات، 11 فأكثر خانة
    return n === 1 ? 'خانة واحدة' : n === 2 ? 'خانتان' : n <= 10 ? n + ' خانات' : n + ' خانة';
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function fresh(t) {
    if (t === 'text') return { t: 'text', v: '-' };
    if (t === 'year') return { t: 'year', n: 2 };
    if (t === 'serial') return { t: 'serial', n: 5 };
    return { t: t };
  }
  function option(value, label, selected) {
    var o = el('option', '', label);
    o.value = value; o.selected = !!selected;
    return o;
  }
  function iconBtn(label, title, disabled, fn) {
    var b = el('button', '', label);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.disabled = disabled;
    b.addEventListener('click', fn);
    return b;
  }
  function move(i, d) {
    var j = i + d, t = rule.parts[i];
    if (j < 0 || j >= rule.parts.length) return;
    rule.parts[i] = rule.parts[j]; rule.parts[j] = t;
    render();
  }

  function param(p) {
    var i, s;
    if (p.t === 'text') {
      var inp = el('input', 'mono');
      inp.value = p.v; inp.maxLength = 8; inp.placeholder = '-'; inp.setAttribute('aria-label', 'النص الثابت');
      inp.addEventListener('input', function () {
        var v = inp.value.toUpperCase().replace(/[^A-Z0-9._-]/g, '');
        if (v !== inp.value) inp.value = v;
        p.v = v; changed();
      });
      return inp;
    }
    if (p.t === 'year') {
      s = el('select'); s.setAttribute('aria-label', 'عدد خانات السنة');
      s.appendChild(option('2', 'خانتان (26)', p.n === 2)); s.appendChild(option('4', 'أربع خانات (2026)', p.n === 4));
      s.addEventListener('change', function () { p.n = parseInt(s.value, 10); changed(); });
      return s;
    }
    if (p.t === 'serial') {
      s = el('select'); s.setAttribute('aria-label', 'عدد خانات الرقم التسلسلي');
      for (i = 3; i <= 9; i++) s.appendChild(option(String(i), i + ' خانات (مثل ' + '00000000'.slice(0, i - 1) + '1)', p.n === i));
      s.addEventListener('change', function () { p.n = parseInt(s.value, 10); changed(); });
      return s;
    }
    var note = '';
    TYPES.forEach(function (t) { if (t[0] === p.t) note = t[2]; });
    return el('span', 'rule-note', note);
  }

  function row(p, i) {
    var li = el('li', 'rule-row');
    li.appendChild(el('span', 'rule-n', String(i + 1)));
    var sel = el('select', 'rule-type');
    sel.setAttribute('aria-label', 'نوع الجزء رقم ' + (i + 1));
    TYPES.forEach(function (t) { sel.appendChild(option(t[0], t[1], t[0] === p.t)); });
    sel.addEventListener('change', function () { rule.parts[i] = fresh(sel.value); render(); });
    li.appendChild(sel);
    li.appendChild(param(p));
    var btns = el('span', 'rule-btns');
    btns.appendChild(iconBtn('↑', 'نقل الجزء إلى الأعلى (أبكر في الكود)', i === 0, function () { move(i, -1); }));
    btns.appendChild(iconBtn('↓', 'نقل الجزء إلى الأسفل', i === rule.parts.length - 1, function () { move(i, 1); }));
    btns.appendChild(iconBtn('✕', 'حذف الجزء', false, function () { rule.parts.splice(i, 1); render(); }));
    li.appendChild(btns);
    return li;
  }

  function render() {
    list.textContent = '';
    rule.parts.forEach(function (p, i) { list.appendChild(row(p, i)); });
    changed();
  }

  function readControls() {
    rule.scope = scope.value;
    rule.reset = reset.value;
    var n = parseInt(start.value, 10);
    rule.start = isFinite(n) ? n : 0;
  }

  function changed() {
    readControls();
    hidden.value = JSON.stringify(rule);
    clearTimeout(timer);
    timer = setTimeout(preview, 250);
  }

  function showPreview(d) {
    var ul = box.querySelector('[data-pv-list]'), bc = box.querySelector('[data-pv-barcode]');
    var info = box.querySelector('[data-pv-info]'), msgs = box.querySelector('[data-pv-msgs]');
    ul.textContent = ''; bc.textContent = ''; info.textContent = ''; msgs.textContent = '';
    (d.samples || []).forEach(function (s) { ul.appendChild(el('li', 'mono', s)); });
    if (d.samples && d.samples.length && window.Code128) {
      try {
        var s0 = d.samples[0], g = window.Code128.geometry(s0);
        bc.appendChild(window.Code128.svg(s0));
        info.textContent = 'الكود الأول ' + khana(s0.length) + '، وعرض باركوده المطبوع ≈ ' + Math.round(g.width * 0.3) +
          ' مم بوحدة 0.30 مم (يحتاج الملصق عرضًا أكبر من ذلك بقليل).';
      } catch (e) { info.textContent = 'تعذّر رسم الباركود: ' + e.message; }
    }
    (d.errors || []).forEach(function (m) { msgs.appendChild(el('li', 'pv-err', m)); });
    (d.warnings || []).forEach(function (m) { msgs.appendChild(el('li', '', m)); });
    saveBtn.disabled = d.ok === false;
  }

  function preview() {
    var mine = ++ticket;
    api('POST', '/admin/code-rules/preview', { headers: { 'X-CSRF-Token': csrf }, json: { rule: rule } }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      if (mine === ticket) showPreview(d);
    }).catch(function () {
      if (mine !== ticket) return;
      box.querySelector('[data-pv-msgs]').textContent = '';
      box.querySelector('[data-pv-msgs]').appendChild(el('li', '', 'تعذّر تحديث المعاينة الآن. يمكنك الحفظ وسيتحقق الخادم من القاعدة.'));
      saveBtn.disabled = false;
    });
  }

  form.querySelector('[data-add-part]').addEventListener('click', function () {
    if (rule.parts.length >= 12) return;
    // يُقترح أول نوع غير مستخدم
    var used = {};
    rule.parts.forEach(function (p) { used[p.t] = true; });
    var pick = 'text';
    ['cat', 'hall', 'year', 'month', 'serial', 'check'].some(function (t) { if (!used[t]) { pick = t; return true; } return false; });
    var np = fresh(pick), ci = -1;
    rule.parts.forEach(function (p, i) { if (p.t === 'check') ci = i; });
    if (ci >= 0) rule.parts.splice(ci, 0, np); else rule.parts.push(np); // خانة التحقق تبقى أخيرة
    render();
  });
  Array.prototype.forEach.call(form.querySelectorAll('[data-preset]'), function (b) {
    b.addEventListener('click', function () {
      var id = b.getAttribute('data-preset');
      presets.forEach(function (p) {
        if (p.id !== id) return;
        rule = JSON.parse(JSON.stringify(p.rule));
        scope.value = rule.scope; reset.value = rule.reset; start.value = rule.start;
        render();
      });
    });
  });
  [scope, reset, start].forEach(function (c) { c.addEventListener('input', changed); c.addEventListener('change', changed); });
  form.addEventListener('submit', function () { readControls(); hidden.value = JSON.stringify(rule); });

  render();
  }
  window.A400Pages = window.A400Pages || [];
  window.A400Pages.push(init);
  if (!window.A400) init(document);
  else init(document); // حُمّل السكربت بعد عرض الصفحة أول مرة
})();
