/* Охоронець прихованого кадру знімка (C2). Сервер вставляє його ПЕРШИМ (лише на `bare=1&shot=1`), тож скрипти сторінки бачать уже його.
 * Два завдання. Не чіпати рамку на екрані: вона того самого походження, тож запис у сховище чи повідомлення каналу дійшли б туди подією, — тому
 * сховища й cookie тут копії в памʼяті, канали німі, звук вимкнений. І щоб два завантаження давали ту саму картинку: `Math.random` із зерном пари, годинник
 * стартує з часу пари й далі йде (обидва значення канвас кладе на сам елемент кадру). Ще памʼятає час останньої зміни DOM (своїм, справжнім годинником). */
(function (w) {
  var Real = w.Date, realNow = Real.now.bind(Real), clock = realNow;              // `clock` — годинник, який бачить сторінка
  /** Сховища: копія кожного на його ж обʼєкті з прототипом `Storage` цього вікна; методи прототипу працюють із копією за `this`, тож допоміжні
   *  методи сторінки, `Storage.prototype.setItem.call(localStorage, …)` і підмінений `setItem` поводяться як у браузері. */
  var copies = new WeakMap();
  var shimStorage = function () {
    var proto = w.Storage.prototype;
    var on = function (name, mine) {
      var original = proto[name];
      Object.defineProperty(proto, name, { configurable: true, enumerable: true, writable: true, value: function () {
        var map = copies.get(this);
        return map ? mine(map, arguments) : original.apply(this, arguments);
      } });
    };
    on('getItem', function (m, a) { var k = String(a[0]); return m.has(k) ? m.get(k) : null; });
    on('setItem', function (m, a) { m.set(String(a[0]), String(a[1])); });
    on('removeItem', function (m, a) { m.delete(String(a[0])); });
    on('clear', function (m) { m.clear(); });
    on('key', function (m, a) { var all = Array.from(m.keys()); return a[0] >= 0 && a[0] < all.length ? all[a[0]] : null; });
    var length = Object.getOwnPropertyDescriptor(proto, 'length');
    Object.defineProperty(proto, 'length', { configurable: true, enumerable: true, get: function () {
      var map = copies.get(this);
      return map ? map.size : length.get.call(this);
    } });
  };
  var copy = function (entries) {
    var map = new Map();
    for (var i = 0; entries && i < entries.length; i++) map.set(entries[i][0], entries[i][1]);
    var store = new Proxy(Object.create(w.Storage.prototype), {
      get: function (t, p, self) {
        if (typeof p === 'symbol' || p in t) return Reflect.get(t, p, self);       // методи прототипу (і додані сторінкою) мають перевагу, як у браузера
        return map.has(p) ? map.get(p) : undefined;
      },
      set: function (t, p, v) { if (typeof p !== 'symbol') map.set(p, String(v)); return true; },
      defineProperty: function (t, p, d) { if (typeof p !== 'symbol') map.set(p, String(d.value)); return true; },
      deleteProperty: function (t, p) { map.delete(p); return true; },
      has: function (t, p) { return p in t || map.has(p); },
      ownKeys: function () { return Array.from(map.keys()); },
      getOwnPropertyDescriptor: function (t, p) {
        return map.has(p) ? { value: map.get(p), writable: true, enumerable: true, configurable: true } : undefined;
      },
    });
    copies.set(store, map);
    return store;
  };
  /** `document.cookie` — теж копія (банка спільна з рамкою на екрані): читання з того, що сторінка бачила б, запис, строк, шлях і вилучення міняють лише
   *  її. Підмінено на прототипі цього вікна, тож і позичений сетер пише в копію. `cookieStore` сховано. Не вдалося — кадр не позначається. */
  var shimCookies = function () {
    var proto = w.Document.prototype;
    var real = Object.getOwnPropertyDescriptor(proto, 'cookie');
    var jar = new Map();
    String(snapshot.cookie || '').split(';').forEach(function (part) {
      var at = part.indexOf('='), name = at < 0 ? '' : part.slice(0, at).trim(), value = part.slice(at + 1).trim();
      if (at >= 0 || value) jar.set(name, value);
    });
    var write = function (text) {
      var parts = String(text).split(';'), first = parts.shift(), at = first.indexOf('=');
      var name = at < 0 ? '' : first.slice(0, at).trim(), value = first.slice(at + 1).trim(), attrs = {};
      parts.forEach(function (p) {
        var i = p.indexOf('=');
        attrs[(i < 0 ? p : p.slice(0, i)).trim().toLowerCase()] = i < 0 ? '' : p.slice(i + 1).trim();
      });
      var path = attrs.path, here = String((w.location && w.location.pathname) || '/').replace(/^\/t\/[^/]+/, '');     // шлях рамки на екрані — без префікса задачі
      if (path && path.charAt(0) === '/' && here !== path && here.indexOf(path.replace(/\/?$/, '/')) !== 0) return;  // такого сторінка тут не прочитала б
      var age = attrs['max-age'], gone = age !== undefined && age !== '' ? Number(age) <= 0 : Real.parse(attrs.expires || '') <= clock();
      if (gone) jar.delete(name); else jar.set(name, value);
    };
    Object.defineProperty(proto, 'cookie', { configurable: true, enumerable: true,
      get: function () {
        if (this !== w.document) return real.get.call(this);
        return Array.from(jar, function (c) { return c[0] ? c[0] + '=' + c[1] : c[1]; }).join('; ');
      },
      set: function (v) { if (this !== w.document) real.set.call(this, v); else write(v); } });
    if ('cookieStore' in w) {
      Object.defineProperty(w, 'cookieStore', { configurable: true, get: function () { return undefined; } });
    }
  };
  /* Знімок сховищ і cookie знято ОДИН раз, на відправці, і дано обом кадрам: те, що дизайнер змінив між завантаженнями (позначене завдання, лічильник),
   * не стане «роботою ходу». Справжні сховища кадр не читає взагалі. */
  var snapshot = (w.frameElement && w.frameElement.dcSnapshot) || {};
  try {
    var fakes = [['localStorage', copy(snapshot.local)], ['sessionStorage', copy(snapshot.session)]];
    shimStorage();
    shimCookies();
    fakes.forEach(function (f) { Object.defineProperty(w, f[0], { configurable: true, get: function () { return f[1]; } }); });
    w.BroadcastChannel = function (n) {
      var nothing = function () {};
      return { name: String(n), onmessage: null, onmessageerror: null, postMessage: nothing, close: nothing, addEventListener: nothing, removeEventListener: nothing,
        dispatchEvent: function () { return false; } };
    };
  } catch (e) {
    /* Сховище чи cookie не підмінились: жоден скрипт сторінки не сміє дійти до справжніх. Завантаження спинене, документ порожній, а без
     * `__dcChanged` канвас цей кадр не візьме. */
    try { w.stop(); w.document.documentElement.replaceChildren(); } catch (e2) { /* вікна без цього нема; кадр однаково не візьмуть */ }
    return;
  }

  var pair = (w.frameElement && w.frameElement.dataset) || {};
  if (pair.seed) {
    var state = Number(pair.seed) >>> 0;                   // mulberry32
    w.Math.random = function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  if (pair.at) {
    var shift = Number(pair.at) - realNow();
    var now = function () { return realNow() + shift; };
    clock = now;
    var Shifted = function Date() {
      if (!new.target) return new Real(now()).toString();
      return Reflect.construct(Real, arguments.length ? Array.prototype.slice.call(arguments) : [now()], new.target);
    };
    Shifted.prototype = Real.prototype;                    // `instanceof Date` і нащадки лишаються справними
    Shifted.now = now;
    Shifted.parse = Real.parse;
    Shifted.UTC = Real.UTC;
    Object.defineProperty(Real.prototype, 'constructor', { configurable: true, writable: true, value: Shifted });
    w.Date = Shifted;
    var intl = w.Intl && w.Intl.DateTimeFormat && w.Intl.DateTimeFormat.prototype;   // «сьогодні» без аргументу — теж із годинника пари
    if (intl) {
      var format = Object.getOwnPropertyDescriptor(intl, 'format'), parts = intl.formatToParts;
      Object.defineProperty(intl, 'format', { configurable: true, get: function () {
        var f = format.get.call(this);
        return function (d) { return f(d === undefined ? now() : d); };
      } });
      intl.formatToParts = function (d) { return parts.call(this, d === undefined ? now() : d); };
    }
  }

  /* Що завантажилось, а що ні (картинки, стилі, скрипти, шрифти): адреса, що впала лише в одному з двох завантажень, — не робота ходу. */
  var loaded = new Map();
  var note = function (address, ok) { if (address && loaded.get(address) !== false) loaded.set(address, ok); };
  var heard = function (ok) {
    return function (e) {
      var t = e.target;
      if (t && /^(IMG|SCRIPT|LINK)$/.test(t.tagName || '')) note(t.currentSrc || t.src || t.href, ok);
    };
  };
  w.document.addEventListener('load', heard(true), true);
  w.document.addEventListener('error', heard(false), true);
  var faces = function (ok) {
    return function (e) { (e.fontfaces || []).forEach(function (f) { note('font:' + f.family + '|' + f.weight + '|' + f.style, ok); }); };
  };
  if (w.document.fonts && w.document.fonts.addEventListener) {
    w.document.fonts.addEventListener('loadingdone', faces(true));
    w.document.fonts.addEventListener('loadingerror', faces(false));
  }
  w.__dcResources = function () {
    var out = {};
    var entries = w.performance && w.performance.getEntriesByType ? w.performance.getEntriesByType('resource') : [];
    var own = ((w.location && w.location.origin) || '') + '/';
    entries.forEach(function (r) {                                                   // тла з CSS подій не мають
      if (r.initiatorType !== 'css') return;
      if (r.responseStatus !== 0) out[r.name] = !(r.responseStatus >= 400);
      else if (r.name.indexOf(own) === 0) out[r.name] = false;                       // статус 0 в чужої адреси — невідомо, у власної — не завантажилась
    });
    loaded.forEach(function (ok, address) { out[address] = ok; });
    return out;
  };

  /* Вид першого контексту кожного полотна: спитати пізніше, не створивши контекст, не можна, а створений зламав би сторінці пізніший WebGL. */
  var kinds = new WeakMap(), C = w.HTMLCanvasElement && w.HTMLCanvasElement.prototype, context = C && C.getContext;
  if (context) C.getContext = function (kind) {
    var made = context.apply(this, arguments);
    if (made && !kinds.has(this)) kinds.set(this, String(kind));
    return made;
  };
  var away = C && C.transferControlToOffscreen;                  // віддане воркеру: що на ньому, не знати
  if (away) C.transferControlToOffscreen = function () {
    var made = away.apply(this, arguments);
    kinds.set(this, 'offscreen');
    return made;
  };
  w.__dcCanvas = function (canvas) { return kinds.get(canvas) || ''; };

  var mark = function () { w.__dcChanged = realNow(); };
  mark();
  var watcher = new w.MutationObserver(mark);
  var watch = function () { watcher.observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true }); };
  watch();
  /* Знімок сам додає й прибирає вузли (html2canvas): на його час спостереження вимкнене. Зміни сторінки під час знімка ловить другий знімок. */
  w.__dcPause = function () { if (watcher.takeRecords().length) mark(); watcher.disconnect(); };
  w.__dcResume = watch;
  var P = w.HTMLMediaElement && w.HTMLMediaElement.prototype, play = P && P.play;
  if (play) P.play = function () { this.muted = true; return play.apply(this, arguments); };
  w.document.addEventListener('play', function (e) { e.target.muted = true; }, true);
  var A = w.AudioContext || w.webkitAudioContext;
  if (A) A.prototype.resume = function () { return Promise.resolve(); };
  if (w.speechSynthesis) w.speechSynthesis.speak = function () {};
})(window);
