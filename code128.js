/*
  مولّد باركود Code 128 — بلا أي اعتماديات، يعمل في المتصفح ويُختبر في Node.
  يستخدم المجموعتين B (كل الحروف والأرقام والرموز المطبوعة) وC (أزواج الأرقام) مع تبديل تلقائي
  يعطي أقل عدد ممكن من الرموز، فيخرج الباركود أقصر ما يمكن لنفس الكود.
  الواجهة: Code128.encode(text) · Code128.svg(text, opts) · Code128.svgMarkup(text, opts)
*/
(function (root) {
  'use strict';

  // عروض العناصر (شريط، فراغ، شريط، فراغ، شريط، فراغ) لكل قيمة 0..105، ثم رمز التوقف (7 عناصر)
  var PAT = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
  ];
  var CODE_C = 99, CODE_B = 100, START_B = 104, START_C = 105, STOP = 106;

  function isDigit(c) { return c >= 48 && c <= 57; }

  /** يتحقق أن النص كله حروف ASCII مطبوعة (32..126) */
  function supports(text) {
    text = String(text);
    if (!text) return false;
    for (var i = 0; i < text.length; i++) { var c = text.charCodeAt(i); if (c < 32 || c > 126) return false; }
    return true;
  }

  /**
   * يختار أقل عدد من الرموز بالبرمجة الديناميكية:
   * fB[i] / fC[i] = أقل عدد رموز لترميز text[i..] ونحن الآن في المجموعة B / C.
   * التبديل إلى C لا يكون إلا لزوج أرقام، والعودة إلى B لا تكون إلا حين لا يوجد زوج.
   */
  function plan(text) {
    var n = text.length, i;
    var fB = new Array(n + 1), fC = new Array(n + 1), tB = new Array(n + 1), tC = new Array(n + 1);
    fB[n] = 0; fC[n] = 0;
    for (i = n - 1; i >= 0; i--) {
      var pair = i + 1 < n && isDigit(text.charCodeAt(i)) && isDigit(text.charCodeAt(i + 1));
      var b = 1 + fB[i + 1]; tB[i] = 'b';
      if (pair && 2 + fC[i + 2] < b) { b = 2 + fC[i + 2]; tB[i] = 'c'; }
      fB[i] = b;
      if (pair) { fC[i] = 1 + fC[i + 2]; tC[i] = 'p'; } else { fC[i] = 1 + fB[i]; tC[i] = 'b'; }
    }
    var startC = n >= 2 && isDigit(text.charCodeAt(0)) && isDigit(text.charCodeAt(1)) && fC[0] < fB[0];
    var out = [startC ? START_C : START_B], mode = startC ? 'C' : 'B';
    i = 0;
    while (i < n) {
      if (mode === 'B') {
        if (tB[i] === 'c') { out.push(CODE_C); mode = 'C'; }
        else { out.push(text.charCodeAt(i) - 32); i++; }
      } else if (tC[i] === 'p') {
        out.push(parseInt(text.substr(i, 2), 10)); i += 2;
      } else { out.push(CODE_B); mode = 'B'; }
    }
    return out;
  }

  /** يعيد { text, symbols, modules, bits } — bits سلسلة من 0/1 (1 = شريط) بعرض وحدة واحدة لكل خانة */
  function encode(text) {
    text = String(text);
    if (!supports(text)) throw new Error('Code 128: النص فارغ أو فيه حرف غير مدعوم');
    var sym = plan(text), sum = sym[0], k;
    for (k = 1; k < sym.length; k++) sum += k * sym[k];
    sym.push(sum % 103, STOP);
    var bits = '';
    for (k = 0; k < sym.length; k++) {
      var w = PAT[sym[k]], bar = true;
      for (var j = 0; j < w.length; j++) {
        var n = w.charCodeAt(j) - 48, one = bar ? '1' : '0';
        for (var m = 0; m < n; m++) bits += one;
        bar = !bar;
      }
    }
    return { text: text, symbols: sym, modules: bits.length, bits: bits };
  }

  /** مسار SVG للأشرطة (وحدة الطول = عرض أضيق شريط) مع منطقة هادئة على الجانبين */
  function geometry(text, opts) {
    opts = opts || {};
    var e = encode(text), quiet = opts.quiet == null ? 10 : opts.quiet, h = opts.height || 40;
    var d = '', x = 0, bits = e.bits;
    while (x < bits.length) {
      if (bits.charAt(x) === '1') {
        var s = x;
        while (x < bits.length && bits.charAt(x) === '1') x++;
        d += 'M' + (s + quiet) + ',0h' + (x - s) + 'v' + h + 'h-' + (x - s) + 'z';
      } else { x++; }
    }
    return { d: d, width: e.modules + quiet * 2, height: h, modules: e.modules, text: e.text };
  }

  /** عنصر SVG جاهز: العرض = عدد الوحدات × المتغير --mod (الافتراضي 0.3 مم)، والارتفاع يملأ الحاوية */
  function svg(text, opts) {
    var g = geometry(text, opts), NS = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 ' + g.width + ' ' + g.height);
    s.setAttribute('preserveAspectRatio', 'none');
    s.setAttribute('shape-rendering', 'crispEdges');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', 'باركود ' + g.text);
    s.style.width = 'calc(' + g.width + ' * var(--mod, 0.3mm))';
    var bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', g.width); bg.setAttribute('height', g.height); bg.setAttribute('fill', '#fff');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', g.d); p.setAttribute('fill', '#000');
    s.appendChild(bg); s.appendChild(p);
    return s;
  }

  /** نص SVG مستقل (للاختبار والتصدير): moduleMm = عرض الوحدة بالمليمتر */
  function svgMarkup(text, opts) {
    opts = opts || {};
    var g = geometry(text, opts), mm = opts.moduleMm || 0.3, hmm = opts.heightMm || 12;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + g.width + ' ' + g.height + '" preserveAspectRatio="none" ' +
      'shape-rendering="crispEdges" width="' + (g.width * mm).toFixed(3) + 'mm" height="' + hmm + 'mm">' +
      '<rect width="' + g.width + '" height="' + g.height + '" fill="#fff"/><path d="' + g.d + '" fill="#000"/></svg>';
  }

  var api = { encode: encode, supports: supports, geometry: geometry, svg: svg, svgMarkup: svgMarkup, PAT: PAT };
  root.Code128 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
