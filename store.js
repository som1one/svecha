/* Слой данных «Свечи»: одна точка входа для формы брони и для админ-панели.
   Боевой режим — Supabase REST через обычный fetch (без SDK и вендоров, как и весь проект).
   Пока ключи в config.js пустые — demo-режим на localStorage: поведение то же,
   хранилище другое. Ничего, кроме этого файла, о бэкенде не знает.

   Заведение одно, страница одна — никаких площадок и мультисайта здесь нет:
   есть записи и есть настройки этой самой страницы. */
(function () {
  'use strict';

  var cfg = window.SVECHA_CONFIG || {};
  var live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  var REST = live ? cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1' : '';
  var AUTH = live ? cfg.supabaseUrl.replace(/\/+$/, '') + '/auth/v1' : '';
  var LS_ROWS = 'svecha.demo.bookings';
  var LS_SETTINGS = 'svecha.settings';
  var LS_CONTENT = 'svecha.content';
  var LS_SESSION = 'svecha.session';

  var STATUSES = ['new', 'confirmed', 'declined', 'done'];

  /* Настройки страницы. Меняются в панели, читаются формой брони — и только те,
     что действительно на что-то влияют: выдуманных тумблеров здесь нет. */
  var DEFAULTS = {
    accepts: true,
    closed_message: 'Бронь через сайт сейчас закрыта — позвоните, пожалуйста, мы всё решим голосом.',
    slot_from: '09:00',   /* первая посадка */
    slot_to: '22:30',     /* последняя посадка */
    slot_step: 30,        /* шаг слотов, мин */
    max_guests: 8,        /* больше — только «зал целиком» */
    closed_dates: []      /* дни, когда бронь через сайт не принимается */
  };

  /* ── общее ── */

  function readSession() {
    try { return JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); }
    catch (e) { return null; }
  }

  function writeSession(s) {
    if (s) localStorage.setItem(LS_SESSION, JSON.stringify(s));
    else localStorage.removeItem(LS_SESSION);
  }

  function fail(res) {
    return res.text().then(function (t) {
      var msg = t;
      try { var j = JSON.parse(t); msg = j.message || j.error_description || j.msg || t; }
      catch (e) { /* оставляем как есть */ }
      throw new Error(msg || ('HTTP ' + res.status));
    });
  }

  function rest(path, opts) {
    var s = readSession();
    var o = opts || {};
    var h = {
      apikey: cfg.supabaseAnonKey,
      Authorization: 'Bearer ' + ((s && s.access_token) || cfg.supabaseAnonKey),
      'Content-Type': 'application/json'
    };
    if (o.headers) Object.keys(o.headers).forEach(function (k) { h[k] = o.headers[k]; });
    return fetch(REST + path, { method: o.method || 'GET', headers: h, body: o.body })
      .then(function (res) { return res.ok ? (res.status === 204 ? null : res.json()) : fail(res); });
  }

  function later(value, ms) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(value); }, ms); });
  }

  /* ── demo-хранилище ── */

  function demoRows() {
    try { return JSON.parse(localStorage.getItem(LS_ROWS) || '[]'); }
    catch (e) { return []; }
  }

  function demoWrite(rows) { localStorage.setItem(LS_ROWS, JSON.stringify(rows)); }

  function demoId() {
    return 'demo-' + Math.random().toString(36).slice(2, 10) + '-' + demoRows().length;
  }

  /* ── настройки ── */

  var TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* Приходящее снаружи (хоть из localStorage, хоть из базы) причёсываем здесь:
     форма брони обязана получить осмысленные значения, а не то, что записали. */
  function clean(raw) {
    var s = {}, r = raw || {};
    Object.keys(DEFAULTS).forEach(function (k) { s[k] = DEFAULTS[k]; });

    if (typeof r.accepts === 'boolean') s.accepts = r.accepts;
    if (typeof r.closed_message === 'string' && r.closed_message.trim()) s.closed_message = r.closed_message.trim();
    if (TIME_RE.test(r.slot_from)) s.slot_from = r.slot_from;
    if (TIME_RE.test(r.slot_to)) s.slot_to = r.slot_to;
    if ([15, 30, 60].indexOf(Number(r.slot_step)) > -1) s.slot_step = Number(r.slot_step);
    if (Number(r.max_guests) >= 1 && Number(r.max_guests) <= 40) s.max_guests = Math.round(Number(r.max_guests));

    var dates = r.closed_dates;
    if (typeof dates === 'string') { try { dates = JSON.parse(dates); } catch (e) { dates = null; } }
    if (Array.isArray(dates)) {
      s.closed_dates = dates.filter(function (d) { return DATE_RE.test(d); }).sort();
    }
    /* последняя посадка раньше первой — окна нет; чиним, а не молчим */
    if (s.slot_to < s.slot_from) s.slot_to = s.slot_from;
    return s;
  }

  /* ── правки текстов и фотографий ── */

  var BUCKET = cfg.storageBucket || 'site';

  /* Хранятся только переписанные места: тексты строками, фотографии как {url}.
     Всё непонятное отбрасываем — ключи собирает карта content-map.js, а лежать
     в базе может что угодно, вплоть до правки от прошлой версии страницы. */
  function cleanContent(raw) {
    var r = raw || {};
    var out = { texts: {}, photos: {} };
    var t = r.texts, p = r.photos;
    if (typeof t === 'string') { try { t = JSON.parse(t); } catch (e) { t = null; } }
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = null; } }

    if (t && typeof t === 'object') {
      Object.keys(t).forEach(function (k) {
        if (typeof t[k] === 'string' && t[k].trim()) out.texts[k] = t[k].replace(/\r\n/g, '\n').trim();
      });
    }
    if (p && typeof p === 'object') {
      Object.keys(p).forEach(function (k) {
        var v = p[k];
        var url = typeof v === 'string' ? v : (v && v.url);
        if (url) out.photos[k] = { url: String(url), name: (v && v.name) || '', size: Number(v && v.size) || 0 };
      });
    }
    return out;
  }

  function demoSettings() {
    try { return clean(JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}')); }
    catch (e) { return clean(null); }
  }

  /* ── публичное API ── */

  var Store = {

    isLive: function () { return live; },

    DEFAULTS: DEFAULTS,
    STATUSES: STATUSES,

    /* ── настройки страницы ──
       Читает и гость (форме нужно знать окно посадки и открыт ли приём),
       и панель. Пишет только вошедший. */

    getSettings: function () {
      if (!live) return later(demoSettings(), 80);
      return rest('/settings?id=eq.main&select=*')
        .then(function (rows) { return clean(rows && rows[0]); });
    },

    saveSettings: function (patch) {
      var s = clean(patch);
      if (!live) {
        localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
        return later(s, 220);
      }
      return rest('/settings?id=eq.main', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(s)
      }).then(function (rows) { return clean(rows && rows[0]); });
    },

    /* ── заявка с сайта ──
       Гость не аутентифицирован: в боевом режиме его пропускает политика RLS
       «anon может только INSERT» (db/schema.sql). */

    createBooking: function (data) {
      var row = {
        name: String(data.name || '').trim(),
        phone: String(data.phone || '').trim(),
        booking_date: data.date,
        booking_time: data.time,
        guests: Number(data.guests),
        occasion: data.occasion || null,
        comment: String(data.comment || '').trim() || null
      };
      /* панель заводит бронь по телефону и сразу ставит статус; форма гостя
         этого поля не шлёт — её запрос остаётся ровно прежним */
      if (data.status && STATUSES.indexOf(data.status) > -1) row.status = data.status;

      if (!live) {
        /* выключенный в панели приём — не украшение: заявка гостя не заводится,
           booking.js покажет причину и телефон. Бронь из панели (fromAdmin)
           проходит всегда: администратор берёт её голосом.
           В боевом режиме тот же запрет стоит триггером в базе — клиенту тут
           верить нечему. */
        var s = demoSettings();
        if (!data.fromAdmin) {
          if (!s.accepts) return Promise.reject(new Error(s.closed_message));
          if (s.closed_dates.indexOf(row.booking_date) > -1) {
            return Promise.reject(new Error('В этот день бронь через сайт закрыта.'));
          }
        }
        return new Promise(function (resolve) {
          setTimeout(function () {
            var rows = demoRows();
            row.id = demoId();
            row.status = row.status || 'new';
            row.created_at = new Date().toISOString();
            rows.unshift(row);
            demoWrite(rows);
            resolve(row);
          }, 550); /* пауза, чтобы состояние «отправляем» было видно и в demo */
        });
      }

      return rest('/bookings', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(row)
      }).then(function (rows) { return rows && rows[0]; });
    },

    /* ── вход в панель ── */

    signIn: function (email, password) {
      if (!live) {
        return new Promise(function (resolve, reject) {
          setTimeout(function () {
            if (password === cfg.demoPassword) {
              var s = { demo: true, email: email || 'demo@svecha' };
              writeSession(s);
              resolve(s);
            } else {
              reject(new Error('Неверный пароль demo-режима.'));
            }
          }, 400);
        });
      }

      return fetch(AUTH + '/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password })
      }).then(function (res) { return res.ok ? res.json() : fail(res); })
        .then(function (s) {
          writeSession({ access_token: s.access_token, refresh_token: s.refresh_token, email: email });
          return s;
        });
    },

    signOut: function () { writeSession(null); },

    session: readSession,

    /* ── записи: чтение и правка только для вошедшего ── */

    listBookings: function () {
      if (!live) return later(demoRows(), 250);
      return rest('/bookings?select=*&order=booking_date.asc,booking_time.asc');
    },

    setStatus: function (id, status) {
      if (STATUSES.indexOf(status) < 0) return Promise.reject(new Error('Неизвестный статус: ' + status));
      return Store.updateBooking(id, { status: status });
    },

    /* Правка записи целиком: гость перезвонил и перенёс вечер — это норма,
       а не повод заводить вторую бронь. */
    updateBooking: function (id, data) {
      var patch = {};
      if (data.name != null) patch.name = String(data.name).trim();
      if (data.phone != null) patch.phone = String(data.phone).trim();
      if (data.date != null) patch.booking_date = data.date;
      if (data.time != null) patch.booking_time = data.time;
      if (data.guests != null) patch.guests = Number(data.guests);
      if (data.occasion !== undefined) patch.occasion = data.occasion || null;
      if (data.comment !== undefined) patch.comment = String(data.comment || '').trim() || null;
      if (data.status && STATUSES.indexOf(data.status) > -1) patch.status = data.status;

      if (!live) {
        var rows = demoRows();
        rows.forEach(function (r) {
          if (r.id === id) Object.keys(patch).forEach(function (k) { r[k] = patch[k]; });
        });
        demoWrite(rows);
        return later(null, 180);
      }

      return rest('/bookings?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(patch)
      });
    },

    /* Удаление — для ошибок и спама; обычная отмена это статус «отклонена». */
    removeBooking: function (id) {
      if (!live) {
        demoWrite(demoRows().filter(function (r) { return r.id !== id; }));
        return later(null, 150);
      }
      return rest('/bookings?id=eq.' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
    },

    /* ── demo: чем наполнить пустую панель ──
       Только по явной кнопке и только в demo-режиме: боевую базу выдуманные
       гости не касаются никогда. */

    seedDemo: function () {
      if (live) return Promise.reject(new Error('Демо-записи заводятся только в demo-режиме.'));

      var base = new Date(); base.setHours(0, 0, 0, 0);
      var iso = function (shift) {
        var d = new Date(base.getTime() + shift * 86400000);
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      };
      var seed = [
        ['Анна', '+375 29 555-14-02', 0, '19:00', 2, 'date', 'Свечи на стол, годовщина', 'new'],
        ['Дмитрий', '+375 33 671-90-15', 0, '20:30', 4, '', '', 'confirmed'],
        ['Марина', '+375 29 340-77-81', 1, '18:00', 8, 'company', 'Девичник, зал целиком, придём с тортом', 'new'],
        ['Ольга', '+375 44 712-33-06', 2, '12:30', 3, 'birthday', 'Детский стул', 'confirmed'],
        ['Павел', '+375 29 118-45-73', 3, '19:30', 6, 'quest', 'Квест на компанию', 'new'],
        ['Ирина', '+375 33 902-56-40', -1, '11:00', 2, '', 'Завтрак', 'done'],
        ['Сергей', '+375 29 604-28-19', -2, '21:00', 5, 'birthday', '', 'declined']
      ];

      var rows = demoRows();
      var mark = Math.random().toString(36).slice(2, 8); /* свой хвост у каждого посева: id не должны совпасть */
      seed.forEach(function (s, i) {
        rows.push({
          id: 'demo-seed-' + mark + '-' + i,
          name: s[0], phone: s[1],
          booking_date: iso(s[2]), booking_time: s[3],
          guests: s[4], occasion: s[5] || null, comment: s[6] || null,
          status: s[7],
          created_at: new Date(Date.now() - (seed.length - i) * 3600000).toISOString()
        });
      });
      demoWrite(rows);
      return later(null, 250);
    },

    /* ── тексты и фотографии страницы ──
       Хранится только то, что переписали: ключей нет — страница показывает
       свой текст из index.html. Читает и гость (cms.js), пишет только панель. */

    /* быстрый синхронный путь для demo: cms.js накладывает правки до первой
       отрисовки, без мигания исходным текстом. В бою возвращает null. */
    getContentSync: function () {
      if (live) return null;
      try { return cleanContent(JSON.parse(localStorage.getItem(LS_CONTENT) || '{}')); }
      catch (e) { return null; }
    },

    getContent: function () {
      if (!live) return later(Store.getContentSync() || cleanContent(null), 60);
      return rest('/content?id=eq.main&select=*')
        .then(function (rows) { return cleanContent(rows && rows[0]); });
    },

    saveContent: function (content) {
      var c = cleanContent(content);
      if (!live) {
        try { localStorage.setItem(LS_CONTENT, JSON.stringify(c)); }
        catch (e) {
          /* в localStorage лежат и фотографии — квота кончается быстро */
          return Promise.reject(new Error('В этом браузере кончилось место: снимите лишние фотографии или включите Supabase.'));
        }
        return later(c, 200);
      }
      return rest('/content?id=eq.main', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(c)
      }).then(function (rows) { return cleanContent(rows && rows[0]); });
    },

    /* Фотография. В demo она и остаётся data-URL внутри правок — это превью для
       владельца; настоящий файл он скачивает из панели и кладёт в assets/.
       В бою файл уходит в Supabase Storage, и на него ссылается уже вся страница. */
    uploadPhoto: function (name, blob, dataUrl) {
      if (!live) return later(dataUrl, 120);

      var s = readSession();
      var path = 'photos/' + String(name).replace(/[^0-9a-zA-Z._-]+/g, '-');
      var base = cfg.supabaseUrl.replace(/\/+$/, '');
      return fetch(base + '/storage/v1/object/' + BUCKET + '/' + path, {
        method: 'POST',
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: 'Bearer ' + ((s && s.access_token) || cfg.supabaseAnonKey),
          'Content-Type': blob.type || 'image/jpeg',
          'x-upsert': 'true'
        },
        body: blob
      }).then(function (res) {
        if (!res.ok) return fail(res);
        return base + '/storage/v1/object/public/' + BUCKET + '/' + path + '?v=' + Date.now();
      });
    },

    clearDemo: function () {
      if (live) return Promise.reject(new Error('Очистка доступна только в demo-режиме.'));
      demoWrite([]);
      return later(null, 150);
    }
  };

  window.SvechaStore = Store;
})();
