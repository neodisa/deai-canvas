/*!
 * Local file storage adapter for comment-layer (Design Canvas «Локальні · мені»).
 * НЕ Supabase: коментарі-фідбек Claude живуть у локальному файлі задачі через
 * ендпоінт сервера канваса (GET/POST /api/local-comments). Реалізує той самий
 * контракт сховища, що й supabase-adapter: { ready, load, subscribe, save, remove, uploadShot }.
 * `uploadShot(id, dataUrl)` (0.35.1): повний знімок піна → POST /api/local-shots → файл поруч із задачею → абсолютна адреса
 * (`meta.shotUrl`); не кидає, невдача — null.
 * Attaches window.CommentLayerLocal. Serializable fields only (drops _el/_pending).
 */
(function () {
  /* Відповіді піна (0.35). Запис зі строковим `id` зводиться до відомих полів;
     запис БЕЗ `id` — спадок від попередника (формат невідомий) — лишається
     дослівно, його ні губити, ні переписувати не можна. Не-обʼєкти відкидаємо. */
  function cleanReplies(rs) {
    if (!Array.isArray(rs)) return null;
    var out = [];
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      if (typeof r.id !== 'string') { out.push(JSON.parse(JSON.stringify(r))); continue; }
      var o = { id: r.id };
      if (r.author !== undefined) o.author = r.author;
      if (r.text !== undefined) o.text = r.text;
      if (r.ts !== undefined) o.ts = r.ts;
      if (r.editedTs !== undefined) o.editedTs = r.editedTs;
      if (r.agent === true) o.agent = true;
      out.push(o);
    }
    return out.length ? out : null;
  }
  function clean(list) {
    return (list || []).map(function (c) {
      var o = {
        id: c.id, author: c.author, text: c.text, status: c.status, fp: c.fp,
        htmlSnapshot: c.htmlSnapshot || null, meta: c.meta || null,
        bornV: c.bornV, resolvedV: c.resolvedV || null,
        resolveReason: c.resolveReason || null, ts: c.ts || null,
      };
      var rs = cleanReplies(c.replies);
      if (rs) o.replies = rs;
      return o;
    });
  }
  /* `ДД.ММ.РРРР ГГ:ХХ` → `РРРРММДДГГХХ`; не розібралось — null. */
  function tsKey(ts) {
    var m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(String(ts));
    return m ? m[3] + m[2] + m[1] + m[4] + m[5] : null;
  }
  function replyList(v) { return Array.isArray(v) ? v : []; }
  /* ⛔ ЗЛИТТЯ ВІДПОВІДЕЙ ПО id (0.35, спека §1). `S` — на сервері (там міг дописати
     агент), `W` — що вкладка знала, `M` — що вкладка шле. Узагальнене «поле
     змінила вкладка → бери її» тут не годиться: воно б стерло відповідь агента. */
  function mergeReplies(S, W, M) {
    S = replyList(S); W = replyList(W); M = replyList(M);
    var legacy = [], sById = {}, wById = {}, mById = {}, order = [], seen = {}, i, r;
    function isId(x) { return x && typeof x.id === 'string'; }
    for (i = 0; i < S.length; i++) {
      r = S[i];
      if (!r || typeof r !== 'object') continue;
      /* Спадок (без id) беремо лише з S: вкладка тримає його тільки те, що сама отримала з диска. */
      if (!isId(r)) { legacy.push(r); continue; }
      sById[r.id] = r;
      if (!seen[r.id]) { seen[r.id] = 1; order.push(r.id); }
    }
    for (i = 0; i < W.length; i++) if (isId(W[i])) wById[W[i].id] = W[i];
    for (i = 0; i < M.length; i++) {
      if (!isId(M[i])) continue;
      mById[M[i].id] = M[i];
      if (!seen[M[i].id]) { seen[M[i].id] = 1; order.push(M[i].id); }
    }
    var kept = [];
    for (i = 0; i < order.length; i++) {
      var id = order[i], mine = mById[id], was = wById[id], srv = sById[id], pick;
      if (mine) pick = (!was || !same(was, mine)) ? mine : srv;                   // знала й не міняла: бере серверну; на диску нема — видалили там
      else if (was) pick = null;                              // вкладка прибрала
      else pick = srv;                                        // чужа, вкладка не знала
      if (pick) kept.push(pick);
    }
    var keys = kept.map(function (x) { return tsKey(x.ts); });
    if (keys.every(function (k) { return k !== null; })) {
      var idx = kept.map(function (x, n) { return { x: x, k: keys[n], n: n }; });
      idx.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : a.n - b.n; });
      kept = idx.map(function (e) { return e.x; });
    }
    return legacy.concat(kept);
  }
  /* ⛔ ЗНІМОК — окремі обʼєкти, яких шар не торкався і не торкнеться.
     Шар кладе отримане від адаптера у `this.comments` і вішає на піни `c._el`
     (DOM-вузол якоря), а на React-сторінці вузол через `__reactFiber$…` →
     `stateNode` замикається в кільце. Тому все, що адаптер серіалізує або
     тримає як базу злиття, — лише знімок, а шару йдуть окремі копії
     (fb 05.11.2026, `portfolio`: `JSON.stringify` падав, POST не йшов). */
  function snap(list) { return JSON.parse(JSON.stringify(clean(list))); }
  function byId(list) {
    var m = {};
    for (var i = 0; i < (list || []).length; i++) m[list[i].id] = list[i];
    return m;
  }
  /* Поля, що міняються РАЗОМ: закриття — це статус + ітерація + причина (+ мітка
     `meta.resolvedAt`). Узяти статус з одного боку, а причину з іншого означало б
     «відкритий пін із причиною закриття». */
  var STATUS_GROUP = ['status', 'resolvedV', 'resolveReason'];
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  /* ⛔ ЗЛИТТЯ ПО ПОЛЯХ (fb-30092026-423d00). `s` — серверний пін у СИРІЙ формі,
     `w` — що вкладка знала (`clean`), `m` — що вкладка шле (`clean`). Поле, якого
     вкладка не міняла, береться з сервера. Злиття цілим піном програвало
     переякоренню: коментатор після правки макета перераховує `fp` усім своїм
     відкритим пінам, і пін, закритий з диска, повертався відкритим. */
  function mergePin(s, w, m) {
    var out = {}, k;
    for (k in s) out[k] = s[k];
    var group = STATUS_GROUP.some(function (f) { return !same(w[f], m[f]); });
    for (k in m) {
      if (k === 'meta' || k === 'replies') continue;
      var mine = STATUS_GROUP.indexOf(k) >= 0 ? group : !same(w[k], m[k]);
      if (mine) out[k] = m[k];
    }
    if (!same(w.replies, m.replies)) {            // не міняла — лишаються серверні сирі
      var rs = mergeReplies(s.replies, w.replies, m.replies);
      if (rs.length) out.replies = rs; else delete out.replies;
    }
    if (!same(w.meta, m.meta) || group) out.meta = mergeMeta(s.meta, w.meta, m.meta, group);
    return out;
  }
  function mergeMeta(sm, wm, mm, group) {
    if (mm == null && wm != null) return null;            // вкладка прибрала meta цілком
    var out = {}, k;
    sm = sm || {}; wm = wm || {}; mm = mm || {};
    for (k in sm) out[k] = sm[k];
    var keys = {};
    for (k in wm) keys[k] = 1;
    for (k in mm) keys[k] = 1;
    for (k in keys) {
      var mine = k === 'resolvedAt' ? group : !same(wm[k], mm[k]);
      if (!mine) continue;
      if (k in mm) out[k] = mm[k]; else delete out[k];
    }
    return out;
  }

  var TRIES = 5;
  function LocalStore(opts) {
    var endpoint = (opts && opts.endpoint) || '/api/local-comments';
    /* Файли повних знімків: `opts.shotsEndpoint` або `endpoint` із хвостом `/api/local-comments` (і query) → `/api/local-shots`. */
    var shotsEndpoint = (opts && opts.shotsEndpoint) || (/\/api\/local-comments(\?.*)?$/.test(endpoint)
      ? endpoint.replace(/\/api\/local-comments(\?.*)?$/, '/api/local-shots') : '/api/local-shots');
    var cache = [];
    /* БАЗА злиття: що ця вкладка ЗНАЛА на момент останнього узгодження з
       сервером. Саме вона дає різницю між «клієнт змінив пін» і «клієнт про
       пін не в курсі» — сервер із повного масиву цього не бачить. */
    var base = [];
    /* Позначки відновлень (`broken` у GET), за яких складено базу. Зʼявилась нова — хтось писав поверх зіпсованого файла й міг мати не все:
       «вкладка пін знала, не міняла, а у файлі його нема» тоді НЕ означає «видалили», і рядок повертається у файл. Врахована позначка
       запамʼятовується — повернення одне на відновлення. Свідома ціна: пін, справді видалений іншою вкладкою між відновленням і цим
       читанням, може один раз повернутись. */
    var baseMarks = [];
    function recovered(now, known) { return now.some(function (m) { return known.indexOf(m) < 0; }); }
    var subs = [];
    /* ⛔ ЗАПИСИ ПО ЧЕРЗІ. Коментатор у `removeComment` кличе `remove([id])` і
       одразу `save(list)`, не чекаючи першого. Обидва GET приходили ДО обох
       POST: злиття `save` бачило пін на сервері, не бачило у вкладці — «не
       чіпала» — і повертало видалений. Виграв той POST, що ліг останнім
       (fb 05.11.2026). Кожен запис тепер стартує після попереднього, тож його
       GET бачить уже записане. Невдача одного черги не зупиняє. */
    var queue = Promise.resolve();
    function serial(job) {
      var p = queue.then(job);
      queue = p.catch(function () {});
      return p;
    }
    function notify() { for (var i = 0; i < subs.length; i++) { try { subs[i](cache); } catch (e) {} } }
    var seen = false;                                        // чи ця вкладка хоч раз прочитала файл
    function fetchServer() {
      return fetch(endpoint)
        .then(function (r) {
          if (r.ok) return r.json();
          var fail = new Error('local read failed');           // тіло відмови — не «пінів нема»
          /* `unreadable` — файл зіпсований: запис поверх сервер приймає, бо перед ним відкладає байти (`rev` — того, зіпсованого). */
          return Promise.resolve().then(function () { return r.json(); }).then(function (d) {
            if (d && d.error === 'unreadable') { fail.unreadable = true; fail.rev = d.rev; }
            throw fail;
          }, function () { throw fail; });
        })
        .then(function (d) {
          seen = true;
          /* Не-обʼєкт (`null`, число) — не коментар: інакше на ньому падав би кожен запис. */
          var rows = ((d && d.comments) || []).filter(function (c) { return c && typeof c === 'object' && !Array.isArray(c); });
          return { rows: rows, rev: d && d.rev, marks: (d && d.broken) || [] };
        });
    }
    /* `rev` — відбиток файла, який читали: якщо його відтоді змінив хтось інший, сервер відповідає 409 і не пише (`stale`). */
    function write(list, rev, marks) {
      return fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comments: list, rev: rev }),
      }).then(function (r) {
        if (!r.ok) { var e = new Error('local save failed'); e.stale = r.status === 409 && rev !== undefined; throw e; }
        /* Шару — копія без `clean`: чужі поля піна (`replies` від Клода) він
           має бачити, як бачив до цього; базі — знімок у формі `clean`. */
        base = snap(list); cache = JSON.parse(JSON.stringify(list));
        if (marks) baseMarks = marks;                       // запис без читання позначок не враховував
        notify();
      });
    }
    /* ⛔ ТРЬОХСТОРОННЄ ЗЛИТТЯ ПЕРЕД ЗАПИСОМ.
       Шар тримає весь список у памʼяті і POSTить його ЦІЛКОМ, а ендпоінт
       замінює файл. Через це закриття пінів із боку Клода відкочувалось:
       дизайнер додавав пін зі сторінки, відкритої ДО закриття, і всі закриті
       ставали відкритими знову (фідбек 08.09.2026). Тепер серверний список
       береться за основу, а накладається на нього тільки те, що вкладка
       СПРАВДІ змінила відносно своєї бази. Ні `updated_at`, ні ревізій у пінах
       немає — і вигадувати їх не довелось. З 1.47 — по полях, а не цілим піном
       (fb-30092026-423d00, `mergePin`). */
    /* ⛔ ЧИТАННЯ Й ЗАПИС — НЕ ОДНА ДІЯ. Між ними пише інша вкладка, `cards/say` чи агент, і повний список перетирав їхні репліки.
       `change(файл)` — злиття; відмова за `rev` — читаємо й зливаємо наново проти тієї самої бази, до `TRIES` разів, останній — без `rev`
       (не гірше, ніж без нього). Читання не вдалось — `fallback()` пишемо лише на першому кроці й лише коли файл уже колись читали: на повторі
       він стер би саме ту чужу зміну, а без жодного читання — весь файл. Інакше запис невдалий, як відмова `POST`.
       Виняток — `unreadable`: пише й вкладка без читання, коли це новий коментар (`fresh`), і з `rev`, щоб не перетерти полагоджене.
       Без `fallback` (повернення рядків із `refresh`) наосліп не пишемо ніколи. */
    function apply(change, fallback, fresh, n) {
      var turn = n || 1;
      return fetchServer().then(function (got) {
        return write(change(got.rows, got.marks), turn < TRIES ? got.rev : undefined, got.marks).catch(function (e) {
          if (e && e.stale) return apply(change, fallback, fresh, turn + 1);
          throw e;
        });
      }, function (e) {
        if (!fallback) throw e;
        if (e.unreadable && (seen || fresh) && turn < TRIES) {
          return write(fallback(), e.rev).catch(function (w) {
            if (w && w.stale) return apply(change, fallback, fresh, turn + 1);
            throw w;
          });
        }
        if (turn > 1 || !seen) throw e;
        return write(fallback());
      });
    }
    function mergeThenWrite(list, known, knownMarks, fallback) {
      return apply(function (server, marks) {
        var lost = recovered(marks, knownMarks);
        /* База й знімок вкладки — в ОДНІЙ формі (`clean`): файл міг записати
           не цей адаптер (інша форма, інший порядок ключів), і тоді кожен пін
           здавався б «зміненим вкладкою» — повертались і воскресіння, і відкат
           закриття Клодом (повторне ревʼю T-45, D2). */
        var was = byId(clean(known));
        var mine = byId(list);
        var out = [];
        for (var i = 0; i < server.length; i++) {
          var s = server[i];
          var m = mine[s.id];
          if (!m) { out.push(s); continue; }          // вкладка цього не чіпала
          var changed = JSON.stringify(was[s.id]) !== JSON.stringify(m);
          out.push(changed ? mergePin(s, was[s.id] || {}, m) : s);   // виграють лише ЇЇ поля
        }
        var have = byId(out);
        for (var j = 0; j < list.length; j++) {
          var c = list[j];
          if (have[c.id]) continue;
          /* Сервер цього піна не має. Новий він лише тоді, коли його не було й
             у БАЗІ вкладки. Був і не змінений — його видалила ІНША вкладка
             («Огляд» і живий вид пишуть в один файл): не воскрешаємо
             (ревʼю T-45, D2). Був і змінений тут — правка вкладки виграє. */
          var old = was[c.id];
          if (lost || !old || JSON.stringify(old) !== JSON.stringify(c)) out.push(c);
        }
        return out;
      }, fallback, true);
    }
    /* `cache` і `base` — РІЗНІ масиви: шар дописує новий пін прямо в масив
       із `load()`, і коли це був масив бази, новий пін вважався «видаленим
       іншою вкладкою» (рятував його досі лише `_el`, що робив рядки різними). */
    var ready = fetchServer()
      .then(function (got) { base = snap(got.rows); baseMarks = got.marks; cache = got.rows; notify(); })
      .catch(function () { cache = []; base = []; });
    return {
      /* Черга записів цієї миті дописана: оболонка чекає на це, перш ніж сервер сам змінить той самий файл. */
      settled: function () { return queue.then(function () {}); },
      ready: ready,
      load: function () { return cache; },
      /* Перечитати файл зараз. Цей адаптер не опитує сервер сам, тож без цього
         вкладка «Огляду» не бачила пінів, лишених у живому виді (ревʼю T-45, D2). */
      refresh: function () {
        return fetchServer().then(function (got) {
          var rows = got.rows;
          var have = byId(rows);
          if (recovered(got.marks, baseMarks) && base.some(function (c) { return !have[c.id]; })) {
            /* Після відновлення бракує своїх рядків: не `cache = rows`, а та сама черга й те саме злиття, що в `save`. */
            return serial(function () { return mergeThenWrite(snap(base), base, baseMarks, null); });
          }
          baseMarks = got.marks;
          /* Нічого не змінилось — нікого не будимо: шар перемальовував би піни й панель щоразу, а дизайнер губив би виділення й фокус. */
          var fresh = snap(rows);
          if (same(fresh, base) && same(snap(cache), base)) return;
          base = fresh; cache = rows; notify();
        });
      },
      /* Повний знімок локального піна → `POST <shotsEndpoint>` `{id, dataUrl}` → сервер кладе файл поруч із задачею й дає `url`.
         Повертає АБСОЛЮТНУ адресу (оболонка приймає лише data:image чи http(s)). Не кидає: будь-яка невдача — `null`. */
      uploadShot: function (id, dataUrl) {
        try {
          return fetch(shotsEndpoint, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id, dataUrl: dataUrl }),
          }).then(function (r) {
            if (!r || !r.ok) return null;
            return r.json().then(function (d) {
              if (!d || d.ok === false || typeof d.url !== 'string' || !d.url) return null;
              var base = typeof location !== 'undefined' && location && location.href ? location.href : undefined;
              try { return new URL(d.url, new URL(shotsEndpoint, base)).href; } catch (e) { return null; }
            });
          }).catch(function () { return null; });
        } catch (e) { return Promise.resolve(null); }
      },
      close: function () { subs.length = 0; },   // інстанс знищено — сповіщати нікого
      subscribe: function (f) { if (typeof f === 'function') subs.push(f); },
      save: function (list) {
        var next = clean(list);
        /* База — та, яку вкладка ЗНАЛА, коли породила цей список, а не та, що
           буде на момент відповіді сервера. Два save() внахлест: GET другого
           приходить уже ПІСЛЯ запису першого, база «закрито», а список вкладки
           ще «відкрито» — і злиття проти свіжої бази прочитало б це як «вкладка
           відкрила пін» (ревʼю батча 1.47, D2). */
        var known = base, knownMarks = baseMarks;
        var sent = snap(next);                        // шар зараз обвішає `next` якорями
        cache = next; notify();                       // UI не мусить чекати мережі
        return serial(function () { return mergeThenWrite(sent, known, knownMarks, function () { return sent; }); });
      },
      /* `remove` — ЯВНИЙ намір, на відміну від «пін просто відсутній у моєму
         знімку». Тому тут злиття не потрібне: беремо серверний список і
         викидаємо саме названі id. */
      remove: function (ids) {
        var known = base, knownMarks = baseMarks;
        cache = cache.filter(function (c) { return ids.indexOf(c.id) < 0; });
        notify();
        return serial(function () {
          return apply(function (server, marks) {
            function stays(c) { return ids.indexOf(c.id) < 0; }
            var out = server.filter(stays);
            if (!recovered(marks, knownMarks)) return out;
            var have = byId(server);                     // після відновлення свої рядки, яких у файлі нема, повертаються й тут
            return out.concat(known.filter(function (c) { return !have[c.id] && stays(c); }));
          }, function () { return snap(cache); });
        });
      },
    };
  }
  if (typeof window !== 'undefined') window.CommentLayerLocal = LocalStore;
})();
