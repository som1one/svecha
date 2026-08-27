/* Правки из панели на живой странице.
   Разметка index.html остаётся источником по умолчанию и работает без JS —
   этот файл лишь подставляет поверх неё то, что владелец переписал в панели
   (карта мест — content-map.js, хранилище — store.js).

   Порядок наложения от общего к частному:
     1. index.html — то, что написано в файле;
     2. content.json рядом со страницей — правки, выгруженные из панели и
        положенные на хостинг: их видят все гости;
     3. хранилище (Supabase в бою, localStorage в demo) — последние правки.
   Не нашлось ничего — страница показывает свой исходный текст, и это не сбой. */
(function () {
  'use strict';

  var Map = window.SvechaContentMap;
  var Store = window.SvechaStore;
  if (!Map || !Store) return;

  var fields = {}, photos = {};
  Map.collect(document).forEach(function (g) {
    g.fields.forEach(function (f) { fields[f.key] = f; });
    g.photos.forEach(function (p) { photos[p.key] = p; });
  });

  var ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESCAPES[c]; });
  }

  /* Типографика вместо владельца: короткое слово не остаётся висеть в конце
     строки. В разметке это набрано &nbsp; вручную, а правка из панели приходит
     обычными пробелами — без склейки страница потеряла бы качество набора.
     Считаем по словам, а не регуляркой по строке: в «и в зале» регулярка
     склеила бы только первое — совпадение съедает пробел, и второе короткое
     слово остаётся без предшествующего пробела, по которому его ищут. */
  var NB = String.fromCharCode(160);
  var SHORT = ['что', 'как', 'или', 'для', 'под', 'при', 'над', 'про', 'без', 'уже', 'ещё', 'это'];

  function isShort(w) {
    var bare = w.replace(/^[«„"(]+/, '');
    if (/[.,;:!?»)—–-]$/.test(bare)) return false; /* на знаке фраза и так дышит */
    var low = bare.toLowerCase();
    return /^[a-zа-яё]{1,2}$/.test(low) || SHORT.indexOf(low) > -1;
  }

  function glue(s) {
    return s.split('\n').map(function (line) {
      var words = line.split(/[ \t ]+/).filter(function (w) { return w !== ''; });
      var out = '';
      words.forEach(function (w, i) {
        if (i) {
          var prev = words[i - 1];
          /* «21 р», «350 г» — цена не отрывается от единицы */
          var unit = /\d$/.test(prev) && /^[a-zа-яё]{1,2}[.,;:!?)]?$/i.test(w);
          out += (isShort(prev) || unit) ? NB : ' ';
        }
        out += w;
      });
      return out;
    }).join('\n');
  }

  function applyText(key, value) {
    var f = fields[key];
    if (!f || f.rich || value == null || value === '') return;
    f.el.innerHTML = esc(glue(String(value))).replace(/\n/g, '<br>');
  }

  function applyPhoto(key, photo) {
    var p = photos[key];
    var url = photo && (photo.url || photo);
    if (!p || !url) return;
    p.el.setAttribute('src', url);
    p.el.removeAttribute('srcset');
  }

  /* Ответы FAQ продублированы в схеме FAQPage. Переписали текст на странице —
     переписываем и схему, иначе поисковик покажет снятый с продажи ответ. */
  function syncFaqSchema() {
    var rows = document.querySelectorAll('.faq-row');
    if (!rows.length) return;
    [].forEach.call(document.querySelectorAll('script[type="application/ld+json"]'), function (s) {
      var data;
      try { data = JSON.parse(s.textContent); } catch (e) { return; }
      if (!data || data['@type'] !== 'FAQPage' || !Array.isArray(data.mainEntity)) return;
      data.mainEntity = [].map.call(rows, function (row) {
        var q = row.querySelector('dt'), a = row.querySelector('dd');
        return {
          '@type': 'Question',
          name: q ? q.textContent.trim() : '',
          acceptedAnswer: { '@type': 'Answer', text: a ? a.textContent.trim() : '' }
        };
      });
      s.textContent = JSON.stringify(data, null, 2);
    });
  }

  function apply(content) {
    if (!content) return;
    var t = content.texts || {}, p = content.photos || {};
    var faqTouched = false;
    Object.keys(t).forEach(function (k) {
      applyText(k, t[k]);
      if (k.indexOf('faq') === 0) faqTouched = true;
    });
    Object.keys(p).forEach(function (k) { applyPhoto(k, p[k]); });
    if (faqTouched) syncFaqSchema();
  }

  /* demo-правки лежат в этом же браузере — накладываем до первой отрисовки,
     чтобы владелец не видел, как его текст сменяется на исходный и обратно */
  if (Store.getContentSync) apply(Store.getContentSync());

  function fromFile() {
    if (location.protocol === 'file:') return Promise.resolve(null); /* fetch там всё равно не работает */
    return fetch('content.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; }); /* файла нет — это нормальный случай */
  }

  fromFile()
    .then(function (file) {
      apply(file);
      return Store.getContent();
    })
    .then(apply)
    .catch(function () { /* тихо: страница остаётся на своём тексте */ });
})();
