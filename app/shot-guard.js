/* Охоронець прихованого кадру знімка (C2). Сервер вставляє його ПЕРШИМ (лише на `bare=1&shot=1`), тож скрипти сторінки бачать уже його.
 * Кадр живе під іншим імʼям того самого сервера (`127.0.0.1`, а оболонка на `localhost`): для браузера це інший сайт, і до сховищ, каналів, воркерів і
 * рамки на екрані він не дістає сам собою. Тут лишилось те, чого інший сайт не дає: копія `document.cookie` (cookie в чужій рамці не працюють),
 * однакові в обох завантаженнях `Math.random` і годинник, нотатки для знімка (що не завантажилось, вид полотен, час останньої зміни DOM, невдалий
 * виклик на `localhost`), вимкнений звук, жодного нового запису в історії. Фокус: корінь інертний, модальний діалог теж, `window.focus` порожній — звичайними
 * викликами сторінка набір не забирає. Це не повна гарантія: вкладена рамка чи скрипт, що знімає `inert`, можуть це обійти, тож остання сітка — в оболонці.
 * Збій тут коштує картки й нічого більше: без `__dcChanged` кадр не знімають.
 * Зерно, годинник і cookie пари канвас кладе в імʼя рамки; охоронець читає його й стирає раніше за будь-який скрипт сторінки. */
(function (w) {
  var Real = w.Date, realNow = Real.now.bind(Real), clock = realNow;              // `clock` — годинник, який бачить сторінка
  var boot = {};
  try { boot = JSON.parse(w.name) || {}; } catch (e) { /* рамка без імені: значень пари нема */ }
  var named = w.name;
  w.name = '';
  /* Сторінка, що переходить сама на себе (маршрутизатор, `location.replace`), дістає ті самі значення пари: імʼя вертається на час переходу. */
  if (w.addEventListener) w.addEventListener('pagehide', function () { w.name = named; });

  /* Прихована сторінка не забирає набір у видимої (`focus()` з неї діяв і в полі коментатора на екрані; `inert` на самій рамці цього не спиняє):
     корінь інертний ще до її першого скрипта. Модальний діалог виходить з-під інертного кореня, тож стає інертним сам. На малюнок це не впливає. */
  var root = w.document.documentElement;
  if (root) root.inert = true;
  w.focus = function () {};                                                           // `inert` на вікно не діє
  var dialog = w.HTMLDialogElement && w.HTMLDialogElement.prototype;
  if (dialog && dialog.showModal) {
    var show = dialog.showModal;
    dialog.showModal = function () { this.inert = true; return show.apply(this, arguments); };
  }

  /* `document.cookie` — копія: читання, запис, строк, шлях і вилучення міняють лише її. Підмінено на прототипі цього вікна, тож і позичений сетер пише
   * в копію. */
  var proto = w.Document.prototype, real = Object.getOwnPropertyDescriptor(proto, 'cookie'), jar = new Map();
  String(boot.cookie || '').split(';').forEach(function (part) {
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

  if (boot.seed !== undefined) {
    var state = Number(boot.seed) >>> 0;                   // mulberry32
    w.Math.random = function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  if (boot.at) {
    var shift = Number(boot.at) - realNow();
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

  /* Записи історії цього кадру спільні з оболонкою й лишаються після нього: кожен — зайве натискання «Назад». `pushState` діє як `replaceState`, а
   * перехід, що додав би запис, замінюється таким самим без запису. */
  var H = w.History && w.History.prototype;
  if (H && H.replaceState) H.pushState = H.replaceState;
  if (w.navigation) w.navigation.addEventListener('navigate', function (e) {
    if (e.navigationType !== 'push' || !e.cancelable) return;
    e.preventDefault();
    w.location.replace(e.destination.url);
  });

  /* Під іншим імʼям міняється походження сторінки: виклик її власного бекенду на `localhost` тут не проходить, і обидві картинки показали б помилку,
   * якої дизайнер не бачить. Такий кадр картки не дає. */
  var onLocal = function (url) {
    try { return new w.URL(url, w.document.baseURI).hostname === 'localhost'; } catch (e) { return false; }
  };
  var failed = function () { w.__dcForeign = true; };
  var fetchReal = w.fetch;
  if (fetchReal) w.fetch = function (input) {
    var out = fetchReal.apply(this, arguments);
    if (onLocal(input && input.url !== undefined ? input.url : input)) out.then(null, failed);
    return out;
  };
  var X = w.XMLHttpRequest && w.XMLHttpRequest.prototype, open = X && X.open;
  if (open) X.open = function (method, url) {
    if (onLocal(url)) this.addEventListener('error', failed);
    return open.apply(this, arguments);
  };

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

  var P = w.HTMLMediaElement && w.HTMLMediaElement.prototype, play = P && P.play;
  if (play) P.play = function () { this.muted = true; return play.apply(this, arguments); };
  w.document.addEventListener('play', function (e) { e.target.muted = true; }, true);
  var A = w.AudioContext || w.webkitAudioContext;
  if (A) A.prototype.resume = function () { return Promise.resolve(); };
  if (w.speechSynthesis) w.speechSynthesis.speak = function () {};

  w.__dcNow = realNow;                                                                // водій міряє тишу сторінки тим самим годинником
  var mark = function () { w.__dcChanged = realNow(); };
  mark();                                                                             // останнім: кадр із наполовину поставленим охоронцем не знімають
  var watcher = new w.MutationObserver(mark);
  var watch = function () { watcher.observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true }); };
  watch();
  /* Знімок сам додає й прибирає вузли (html2canvas): на його час спостереження вимкнене. Та сторінка тим часом живе (ремонт знімка пускає її
     між картинками), тож після знімка весь документ порівнюється з тим, яким був (клас на `html`, стиль у `head` — теж): свої вузли знімок уже прибрав,
     різниця — зміна сторінки. */
  var held = null;
  var html = function () { return w.document.documentElement ? w.document.documentElement.outerHTML : ''; };
  w.__dcPause = function () { if (watcher.takeRecords().length) mark(); watcher.disconnect(); held = html(); };
  w.__dcResume = function () { if (held !== null && html() !== held) mark(); held = null; watch(); };
})(window);
