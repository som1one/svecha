/* Карта редактируемых мест страницы: что именно панель даёт править и как это
   называется по-человечески. Один файл на двоих — по нему `cms.js` подставляет
   правки на сайте, а `admin.js` строит редактор, разбирая настоящий index.html.

   Правило выбора: сюда попадает то, что владелец меняет сам (цены, состав,
   заголовки, фото блюд), и не попадает то, что живёт в разметке по замыслу —
   телефон, адрес, ссылки, служебные подписи.

   Ключ у повторяющихся блоков собирается из ИСХОДНОГО текста (слаг названия),
   а не из порядкового номера: переставят позиции в меню — правки останутся на
   своих блюдах; перепишут название в разметке — правка просто отвалится, и
   страница честно покажет то, что написано в index.html. */
(function () {
  'use strict';

  var MAP = [
    {
      group: 'Первый экран',
      fields: [
        { key: 'hero.title', sel: '.hero-title', label: 'Заголовок', multiline: true },
        { key: 'hero.lede', sel: '.hero-lede', label: 'Подзаголовок', multiline: true }
      ],
      photos: [{ sel: '.hero-photo', label: 'Фон первого экрана' }]
    },
    {
      group: 'Вечер · поводы',
      fields: [
        { key: 'evening.label', sel: '#evening .sect-head .label', label: 'Метка секции' },
        { key: 'evening.title', sel: '#evening h2', label: 'Заголовок', multiline: true },
        { key: 'evening.lede', sel: '#evening .sect-lede', label: 'Текст', multiline: true }
      ],
      repeat: {
        sel: '#evening .occasion', key: 'evening.oc', keyFrom: '.oc-title',
        fields: [
          { sub: 'title', sel: '.oc-title', label: 'Название' },
          { sub: 'note', sel: '.oc-note', label: 'Подпись', multiline: true }
        ]
      }
    },
    {
      group: 'Меню · шапка и разделы',
      fields: [
        { key: 'menu.label', sel: '.section-menu .sect-head .label', label: 'Метка секции' },
        { key: 'menu.title', sel: '#menu-title', label: 'Заголовок', multiline: true },
        { key: 'menu.lede', sel: '.section-menu .sect-lede', label: 'Текст', multiline: true }
      ],
      repeat: {
        sel: '.section-menu .menu-group', key: 'menu.group', keyFrom: 'h3',
        fields: [
          { sub: 'title', sel: 'h3', label: 'Раздел' },
          { sub: 'note', sel: '.mg-note', label: 'Подпись' }
        ]
      }
    },
    {
      group: 'Меню · позиции',
      note: 'Цены зала. В доставке дороже примерно на треть — это сказано отдельной строкой в тексте меню.',
      repeat: {
        sel: '.section-menu .mi', key: 'menu.item', keyFrom: '.mi-name',
        fields: [
          { sub: 'name', sel: '.mi-name', label: 'Название' },
          { sub: 'price', sel: '.mi-price', label: 'Цена' },
          { sub: 'desc', sel: '.mi-desc', label: 'Состав', multiline: true }
        ],
        photo: { sel: '.mi-photo img', label: 'Фото' }
      }
    },
    {
      group: 'День',
      fields: [
        { key: 'day.label', sel: '.day-content .label', label: 'Метка секции' },
        { key: 'day.title', sel: '#day-title', label: 'Заголовок', multiline: true },
        { key: 'day.lede', sel: '.section-day .sect-lede', label: 'Текст', multiline: true },
        { key: 'day.caption', sel: '.day-caption', label: 'Подпись под кадром' }
      ],
      repeat: {
        sel: '.day-feat', key: 'day.feat', keyFrom: 'h3',
        fields: [
          { sub: 'title', sel: 'h3', label: 'Заголовок' },
          { sub: 'text', sel: 'p', label: 'Текст', multiline: true }
        ]
      },
      photos: [{ sel: '.day-media img', label: 'Кадр дня' }]
    },
    {
      group: 'Контакты',
      note: 'Телефон, часы, адрес и ссылки остаются в разметке: номер стоит в нескольких местах сразу, менять его надо всюду.',
      fields: [
        { key: 'contacts.label', sel: '.section-contacts .sect-head .label', label: 'Метка секции' },
        { key: 'contacts.title', sel: '#contacts-title', label: 'Заголовок', multiline: true }
      ]
    },
    {
      group: 'Вопросы',
      note: 'Ответы продублированы в схеме FAQPage — cms.js переписывает её вместе с текстом.',
      fields: [{ key: 'faq.title', sel: '#faq-title', label: 'Заголовок' }],
      repeat: {
        sel: '.faq-row', key: 'faq', keyFrom: 'dt',
        fields: [
          { sub: 'q', sel: 'dt', label: 'Вопрос', multiline: true },
          { sub: 'a', sel: 'dd', label: 'Ответ', multiline: true }
        ]
      }
    },
    {
      group: 'Форма брони',
      fields: [{ key: 'booking.title', sel: '#booking-title', label: 'Заголовок формы', multiline: true }]
    }
  ];

  /* ключ из текста: «Крок-мадам» → «крок-мадам» */
  function slug(text) {
    return String(text || '').toLowerCase()
      .replace(/ /g, ' ')
      .replace(/[^0-9a-zа-яё]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  }

  /* адрес файла без ?v= — он и есть ключ фотографии */
  function photoKey(img) {
    return String(img.getAttribute('src') || '').split('?')[0];
  }

  function plain(el) {
    return String(el.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Текст элемента таким, каким его вводят в панели: неразрывные пробелы —
     обычными (типографику вернёт cms.js), <br> — переводом строки. */
  function textOf(el) {
    var box = el.ownerDocument.createElement('div');
    box.innerHTML = el.innerHTML.replace(/<br\s*\/?>/gi, '\n');
    return String(box.textContent || '')
      .replace(/ /g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
  }

  /* внутри ссылка или <span>? такой текст правится только в index.html:
     подменив его целиком, мы потеряли бы разметку вместе со ссылкой */
  function isRich(el) {
    return [].some.call(el.children, function (c) { return c.tagName !== 'BR'; });
  }

  function field(el, key, label, multiline) {
    return {
      key: key,
      label: label,
      el: el,
      original: textOf(el),
      html: el.innerHTML,
      rich: isRich(el),
      multiline: !!multiline
    };
  }

  /* Обход карты по документу: и живому (cms.js), и разобранному из файла (панель).
     Возвращает группы с полями и фотографиями — без единой правки самого документа. */
  function collect(root) {
    var out = [];

    MAP.forEach(function (g) {
      var group = { group: g.group, note: g.note || '', fields: [], photos: [] };

      (g.fields || []).forEach(function (f) {
        var el = root.querySelector(f.sel);
        if (el) group.fields.push(field(el, f.key, f.label, f.multiline));
      });

      (g.photos || []).forEach(function (p) {
        var img = root.querySelector(p.sel);
        if (img) group.photos.push({ key: photoKey(img), label: p.label, el: img, original: photoKey(img) });
      });

      if (g.repeat) {
        var r = g.repeat;
        [].forEach.call(root.querySelectorAll(r.sel), function (node) {
          var head = node.querySelector(r.keyFrom);
          if (!head) return;
          var id = r.key + '.' + slug(plain(head));

          r.fields.forEach(function (f) {
            var el = node.querySelector(f.sel);
            if (el) group.fields.push(field(el, id + '.' + f.sub, f.label + ' · ' + plain(head), f.multiline));
          });

          if (r.photo) {
            var img = node.querySelector(r.photo.sel);
            if (img) group.photos.push({
              key: photoKey(img), label: r.photo.label + ' · ' + plain(head),
              el: img, original: photoKey(img)
            });
          }
        });
      }

      if (group.fields.length || group.photos.length) out.push(group);
    });

    return out;
  }

  window.SvechaContentMap = { MAP: MAP, collect: collect, slug: slug, photoKey: photoKey };
})();
