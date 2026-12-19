/* منظومة جرد الثوابت — غلاف الواجهة على GitHub Pages.
 * كل صفحة يرسمها الخادم (Google Apps Script) ويعيدها نصًا؛ هذا الملف:
 *   - يقرأ عنوان الخادم من الملف server.txt (يلصق فيه المدير عنوان تطبيق الويب مرة واحدة)،
 *   - يرسل كل طلب «رسالة» JSON إلى ذلك العنوان ويعرض الرد داخل الصفحة،
 *   - يحفظ الجلسة محليًا (لا كوكيز في المتصفح، فلا يستطيع موقع آخر أن يرسل طلبًا باسمك)،
 *   - يحوّل الروابط والنماذج إلى عناوين بعد # (…/#/admin/items) فيعمل زر الرجوع وفتح رابط في لسان جديد،
 *   - ينزّل ملفات CSV وJSON التي يرسلها الخادم.
 */
(function () {
  'use strict';

  // ---------- لا تُعرض المنظومة داخل إطار موقع آخر (حماية من خداع النقرات) ----------
  if (window.top !== window.self) {
    try { window.top.location = window.self.location.href; } catch (_) { /* ignore */ }
    document.documentElement.style.display = 'none';
    throw new Error('framed');
  }

  // عنوان الخادم: يُستخرج من server.txt حتى لو كان معه كلام أو مسافات أو أسطر فارغة
  var API = '';
  var API_RE = /https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec(?![A-Za-z0-9_\/-])/;
  var LOCAL_RE = /http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/exec(?![A-Za-z0-9_\/-])/;
  var DEV_RE = /https:\/\/script\.google\.com\/[^\s'"<>]*\/dev(?![A-Za-z0-9_\/-])/;
  function pickApi(text) {
    var t = String(text || '');
    var m = API_RE.exec(t) || LOCAL_RE.exec(t);
    return m ? m[0] : '';
  }
  function loadApi() {
    var cfg = window.A400_CONFIG && window.A400_CONFIG.api; // طريقة قديمة (config.js) ما زالت مقبولة
    if (pickApi(cfg)) return Promise.resolve({ api: pickApi(cfg), text: String(cfg) });
    return fetch('server.txt', { cache: 'no-store', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.text() : ''; }, function () { return null; })
      .then(function (text) { return { api: pickApi(text), text: text }; });
  }
  var NS = 'a400:';
  var SHELL_URL = location.href.split('#')[0].split('?')[0];
  var TIMEOUT = 90000;
  var UI_V = '8'; // يطابق ASSET_V في الخادم (src/views/layout.ts)

  // ---------- تخزين محلي (مع بديل في الذاكرة إن مُنع التخزين) ----------
  var mem = {};
  var store = {
    get: function (k) { try { return window.localStorage.getItem(NS + k); } catch (_) { return mem[k] === undefined ? null : mem[k]; } },
    set: function (k, v) { try { window.localStorage.setItem(NS + k, v); } catch (_) { mem[k] = v; } },
    del: function (k) { try { window.localStorage.removeItem(NS + k); } catch (_) { delete mem[k]; } }
  };

  function randomHex(n) {
    var a = new Uint8Array(n);
    window.crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function deviceId() {
    var d = store.get('dev');
    if (!d || !/^[0-9a-f]{32}$/.test(d)) { d = randomHex(16); store.set('dev', d); }
    return d;
  }

  // «كوكيز» الخادم: الجلسة ورسالة التنبيه العابرة
  function jarLoad() {
    var j;
    try { j = JSON.parse(store.get('jar') || '{}') || {}; } catch (_) { j = {}; }
    var now = Date.now(), changed = false;
    Object.keys(j).forEach(function (k) { if (!j[k] || (j[k].e && j[k].e < now)) { delete j[k]; changed = true; } });
    if (changed) store.set('jar', JSON.stringify(j));
    return j;
  }
  function cookies() {
    var j = jarLoad(), out = {};
    Object.keys(j).forEach(function (k) { out[k] = j[k].v; });
    return out;
  }
  function applyCookies(c) {
    if (!c) return;
    var j = jarLoad();
    Object.keys(c).forEach(function (k) {
      if (c[k] === null) delete j[k];
      else j[k] = { v: String(c[k].v), e: c[k].a ? Date.now() + c[k].a * 1000 : 0 };
    });
    store.set('jar', JSON.stringify(j));
  }

  // ---------- الاتصال بالخادم ----------
  function call(env) {
    env.v = 1;
    env.c = cookies();
    env.h = Object.assign({ 'X-Device': deviceId() }, env.h || {});
    env.o = SHELL_URL;
    env.a = API;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT) : null;
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(env),
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (t) {
      var out;
      try { out = JSON.parse(t); } catch (_) { throw new Error('ردّ غير متوقع من الخادم (تأكد من العنوان في server.txt ومن أن النشر «لأي شخص» Anyone)'); }
      if (!out || out.v !== 1) throw new Error('ردّ غير متوقع من الخادم');
      applyCookies(out.c);
      return out;
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /** للسكربتات داخل الصفحات (الاستيراد، المعاينة، التصدير، عدّاد الطلبات) */
  function api(method, path, opts) {
    opts = opts || {};
    var env = { m: method, u: path, fw: false, h: {} };
    if (opts.json !== undefined) env.j = opts.json;
    if (opts.form) env.f = opts.form;
    if (opts.headers) Object.keys(opts.headers).forEach(function (k) { env.h[k] = opts.headers[k]; });
    return call(env).then(function (o) {
      var body = o.b || '';
      return {
        status: o.s, ok: o.s >= 200 && o.s < 300, url: o.u, headers: o.h || {}, text: body,
        json: function () { return JSON.parse(body); }
      };
    });
  }

  // ---------- شريط الانتظار ----------
  var bar = null, pending = 0;
  function busy(on) {
    pending += on ? 1 : -1;
    if (pending < 0) pending = 0;
    if (!bar) { bar = document.createElement('div'); bar.id = 'a400-bar'; bar.setAttribute('aria-hidden', 'true'); }
    if (!bar.parentNode && document.body) document.body.appendChild(bar);
    bar.className = pending ? 'on' : '';
    if (document.body) document.body.setAttribute('aria-busy', pending ? 'true' : 'false');
  }

  // ---------- التنزيلات ----------
  function fileName(h, fallback) {
    var cd = (h && h['content-disposition']) || '';
    var m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
    if (m) { try { return decodeURIComponent(m[1]); } catch (_) { /* ignore */ } }
    m = /filename="([^"]+)"/i.exec(cd);
    return m ? m[1] : fallback;
  }
  function saveFile(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  }

  // ---------- العرض ----------
  var SCRIPT_MAP = { '/rules.js': 'rules.js', '/register-import.js': 'register-import.js' };
  var loadedScripts = {};
  function loadScript(src) {
    if (loadedScripts[src]) return loadedScripts[src];
    loadedScripts[src] = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(); };
      s.onerror = function () { resolve(); };
      document.head.appendChild(s);
    });
    return loadedScripts[src];
  }

  function internal(href) { return typeof href === 'string' && /^\/(?!\/)/.test(href); }
  function isDownloadPath(p) { return /\.(csv|json)(\?|$)/.test(p.split('#')[0]); }

  function rewrite(root) {
    Array.prototype.forEach.call(root.querySelectorAll('a[href]'), function (a) {
      var href = a.getAttribute('href');
      if (internal(href)) {
        if (a.hasAttribute('data-download') || isDownloadPath(href)) a.setAttribute('data-dl', href);
        a.setAttribute('data-path', href);
        a.setAttribute('href', '#' + href);
      } else if (/^https?:/i.test(href)) {
        a.setAttribute('rel', 'noopener noreferrer');
        if (!a.hasAttribute('target')) a.setAttribute('target', '_blank');
      }
    });
  }

  function runPageInits() {
    (window.A400Pages || []).forEach(function (fn) {
      try { fn(document); } catch (e) { if (window.console) console.error(e); }
    });
    var af = document.querySelector('[autofocus]');
    if (af && af.focus) { try { af.focus(); } catch (_) { /* ignore */ } }
  }

  function swap(htmlText) {
    var doc = new DOMParser().parseFromString(htmlText, 'text/html');
    var needed = [];
    Array.prototype.forEach.call(doc.querySelectorAll('script[src]'), function (s) {
      var src = (s.getAttribute('src') || '').split('?')[0];
      if (SCRIPT_MAP[src]) needed.push(SCRIPT_MAP[src]);
    });
    Array.prototype.forEach.call(doc.querySelectorAll('script, link, meta, style, base, iframe, object, embed'), function (n) { n.remove(); });
    document.title = doc.title || 'جرد الثوابت';
    var b = document.body;
    Array.prototype.slice.call(b.attributes).forEach(function (a) { b.removeAttribute(a.name); });
    Array.prototype.forEach.call(doc.body.attributes, function (a) { if (!/^on/i.test(a.name)) b.setAttribute(a.name, a.value); });
    b.setAttribute('data-shell', '');
    rewrite(doc.body);
    var sv = doc.body.getAttribute('data-v');
    if (sv && sv !== UI_V && doc.body.getAttribute('data-role') === 'admin') {
      var warn = document.createElement('div');
      warn.className = 'flash warn';
      warn.textContent = 'ملفات الواجهة على GitHub (إصدار ' + UI_V + ') لا تطابق ملف الخادم Code.gs (إصدار ' + sv + '). حدّث الجزء الأقدم كما في قسم «التحديثات» في دليل النشر.';
      var content = doc.body.querySelector('.content');
      if (content) content.insertBefore(warn, content.firstChild);
    }
    var frag = document.createDocumentFragment();
    while (doc.body.firstChild) frag.appendChild(document.adoptNode(doc.body.firstChild));
    b.textContent = '';
    b.appendChild(frag);
    if (bar) b.appendChild(bar);
    window.scrollTo(0, 0);
    return Promise.all(needed.map(loadScript)).then(runPageInits);
  }

  function messagePage(title, text, retry) {
    var b = document.body;
    Array.prototype.slice.call(b.attributes).forEach(function (a) { b.removeAttribute(a.name); });
    b.className = 'auth';
    b.setAttribute('data-shell', '');
    b.textContent = '';
    var main = document.createElement('main'); main.className = 'auth-card';
    var brand = document.createElement('div'); brand.className = 'auth-brand';
    var bb = document.createElement('b'); bb.textContent = 'جرد الثوابت'; brand.appendChild(bb);
    var h = document.createElement('h2'); h.textContent = title;
    var p = document.createElement('p'); p.className = 'muted'; p.textContent = text;
    main.appendChild(brand); main.appendChild(h); main.appendChild(p);
    if (retry) {
      var btn = document.createElement('button'); btn.className = 'btn primary block'; btn.type = 'button'; btn.textContent = 'إعادة المحاولة';
      btn.addEventListener('click', retry);
      main.appendChild(btn);
    }
    var home = document.createElement('a'); home.className = 'btn ghost block'; home.href = '#/'; home.textContent = 'الصفحة الرئيسية';
    main.appendChild(home);
    b.appendChild(main);
    if (bar) b.appendChild(bar);
    document.title = title + ' — جرد الثوابت';
  }

  // ---------- التنقل ----------
  var current = null; // المسار المعروض الآن
  var silent = null; // تغيير # من صنعنا (لا يُعاد التحميل بسببه)
  var navSeq = 0;

  function pathFromHash() {
    var h = location.hash || '';
    if (h.charAt(0) === '#') h = h.slice(1);
    return internal(h) ? h : '/';
  }
  function setHash(path, replace) {
    if (pathFromHash() === path && location.hash) return;
    silent = path;
    if (replace && history.replaceState) history.replaceState(null, '', '#' + path);
    else location.hash = path;
  }

  function show(out, opts) {
    var ct = (out.h && out.h['content-type']) || '';
    var cd = (out.h && out.h['content-disposition']) || '';
    if (/attachment/i.test(cd) || /text\/csv|application\/json/i.test(ct)) {
      saveFile(fileName(out.h, 'download'), out.b || '', ct);
      return Promise.resolve(false);
    }
    if (/text\/html/i.test(ct)) {
      current = out.u;
      if (opts && opts.setHash) setHash(out.u, opts.replace);
      return swap(out.b || '');
    }
    // رسالة نصية قصيرة (مثل: هذه الصفحة غير مفعّلة لحسابك)
    messagePage(out.s >= 400 ? 'تعذّر فتح الصفحة' : 'تنبيه', out.b || '');
    current = out.u;
    return Promise.resolve(true);
  }

  function failed(err, retry) {
    var offline = window.navigator && window.navigator.onLine === false;
    var aborted = err && err.name === 'AbortError';
    messagePage(
      offline ? 'لا يوجد اتصال بالإنترنت' : aborted ? 'تأخر الخادم في الرد' : 'تعذّر الاتصال بالخادم',
      offline ? 'تحقق من اتصال هذا الجهاز بالإنترنت ثم أعد المحاولة.'
        : aborted ? 'لم يصل الرد خلال 90 ثانية. إن كنت أرسلت نموذجًا فحدّث الصفحة وتحقق أنه لم يُحفظ قبل إعادة الإرسال.'
          : 'لم يصل ردّ من خادم Google. أعد المحاولة بعد لحظات. التفاصيل: ' + (err && err.message ? err.message : err),
      retry
    );
  }

  function navigate(path, opts) {
    opts = opts || {};
    var seq = ++navSeq;
    busy(true);
    return call({ m: 'GET', u: path, fw: true })
      .then(function (out) {
        if (seq !== navSeq) return null;
        return show(out, { setHash: true, replace: true });
      })
      .catch(function (e) { if (seq === navSeq) failed(e, function () { navigate(path, opts); }); })
      .finally(function () { busy(false); });
  }

  // ---------- النماذج ----------
  function formData(form, submitter) {
    var fd;
    try { fd = new FormData(form, submitter || undefined); } catch (_) {
      fd = new FormData(form);
      if (submitter && submitter.name) fd.append(submitter.name, submitter.value || '');
    }
    var out = {};
    fd.forEach(function (v, k) {
      if (typeof v !== 'string') return; // لا ملفات عبر النماذج (الاستيراد يُقرأ في المتصفح)
      if (Object.prototype.hasOwnProperty.call(out, k)) out[k] = [].concat(out[k], v);
      else out[k] = /\[\]$/.test(k) ? [v] : v;
    });
    return out;
  }

  var posting = false;
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM' || e.defaultPrevented) return;
    e.preventDefault();
    var action = form.getAttribute('action') || current || '/';
    if (!internal(action)) return;
    var method = (form.getAttribute('method') || 'GET').toUpperCase();
    var data = formData(form, e.submitter);
    if (method === 'GET') {
      var qs = Object.keys(data).filter(function (k) { return data[k] !== '' && k !== '_csrf'; }).map(function (k) {
        return [].concat(data[k]).map(function (v) { return encodeURIComponent(k) + '=' + encodeURIComponent(v); }).join('&');
      }).join('&');
      var path = action.split('?')[0] + (qs ? '?' + qs : '');
      if (pathFromHash() === path) navigate(path); else location.hash = path;
      return;
    }
    if (posting) return; // منع الإرسال المزدوج أثناء انتظار الرد
    posting = true;
    var buttons = Array.prototype.slice.call(form.querySelectorAll('button, input[type=submit]'));
    buttons.forEach(function (b) { b.disabled = true; });
    var seq = ++navSeq;
    busy(true);
    call({ m: 'POST', u: action, f: data, fw: true })
      .then(function (out) {
        if (seq !== navSeq) return null;
        var redirected = out.u !== action;
        return show(out, { setHash: redirected, replace: false });
      })
      .catch(function (err) {
        buttons.forEach(function (b) { b.disabled = false; });
        failed(err, function () { navigate(current || pathFromHash()); });
      })
      .finally(function () { posting = false; busy(false); });
  });

  // ---------- الروابط ----------
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    // رابط داخلي أنشأه سكربت في الصفحة بعد العرض (لم يمرّ على rewrite): نحوّله الآن
    if (!a.hasAttribute('data-path') && internal(a.getAttribute('href'))) rewrite(a.parentNode || a);
    if (!a.hasAttribute('data-path') || a.target === '_blank') return;
    var path = a.getAttribute('data-path');
    if (a.hasAttribute('data-dl')) {
      e.preventDefault();
      busy(true);
      call({ m: 'GET', u: path, fw: true })
        .then(function (out) {
          var ct = (out.h && out.h['content-type']) || '';
          if (/text\/html/i.test(ct) || out.s >= 400) return show(out, { setHash: true, replace: false });
          saveFile(fileName(out.h, path.split('?')[0].split('/').pop()), out.b || '', ct);
        })
        .catch(function (err) { window.alert('تعذّر التنزيل: ' + (err && err.message ? err.message : err)); })
        .finally(function () { busy(false); });
      return;
    }
    if (pathFromHash() === path) { e.preventDefault(); navigate(path); } // الضغط على الصفحة الحالية يعيد تحميلها
  });

  window.addEventListener('hashchange', function () {
    var p = pathFromHash();
    if (silent !== null && p === silent) { silent = null; return; }
    silent = null;
    navigate(p);
  });

  // ---------- واجهة للسكربتات الأخرى ----------
  window.A400 = { api: api, saveFile: saveFile, go: function (p) { if (internal(p)) location.hash = p; }, shell: true };
  window.A400Pages = window.A400Pages || [];

  // ---------- البدء ----------
  function boot() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () { /* اختياري */ });
    }
    busy(true);
    loadApi().then(function (r) {
      busy(false);
      if (r.api) { API = r.api; navigate(pathFromHash()); return; }
      if (r.text === null) { failed(new Error('server.txt'), boot); return; }
      if (DEV_RE.test(r.text || '')) {
        messagePage('عنوان الخادم غير صحيح', 'العنوان في الملف server.txt ينتهي بـ /dev (عنوان تجربة لا يعمل للصالات). في Apps Script افتح «نشر» ← «إدارة عمليات النشر» وانسخ عنوان «تطبيق الويب» الذي ينتهي بـ /exec، ثم ضعه في server.txt بدل الموجود.');
        return;
      }
      messagePage('لم يُضبط عنوان الخادم', 'افتح الملف server.txt في مستودع GitHub والصق فيه عنوان «تطبيق الويب» من Apps Script (يبدأ بـ https://script.google.com/macros/s/ وينتهي بـ /exec)، كما في الخطوة 6 من دليل النشر، ثم حدّث هذه الصفحة بعد دقيقة.');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
