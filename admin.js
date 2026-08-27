/* Панель «Свечи»: записи и настройки единственной страницы.
   Данные берутся только через SvechaStore (demo-localStorage или Supabase) —
   здесь живут состояние экрана и рендер, о бэкенде этот файл ничего не знает.
   Разметка — admin.html, стиль — admin.css (референс: Apple España). */
(function () {
  'use strict';

  var S = window.SvechaStore;
  var cfg = window.SVECHA_CONFIG || {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); }

  var gate = $('[data-gate]');
  var app = $('[data-app]');
  var rowsBox = $('[data-rows]');
  var listCard = $('[data-list]');
  var loading = $('[data-loading]');
  var emptyBox = $('[data-empty]');
  var errBox = $('[data-board-error]');

  var state = {
    view: 'bookings',
    filter: 'all',
    query: '',
    upcoming: true,
    bookings: [],
    settings: null,   /* то, что лежит в хранилище */
    draft: null,      /* то, что сейчас в форме настроек */
    loaded: false
  };

  /* ─────────────────────────  словари и мелкие помощники  ───────────────────────── */

  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var WEEK = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

  var OCCASIONS = {
    birthday: 'День рождения',
    date: 'Свидание, столик при свечах',
    company: 'Компанией, изолированный зал',
    quest: 'Квест «Пропавшая картина»',
    workshop: 'Мастер-класс по свечам'
  };
  var STATUS = { 'new': 'Новая', confirmed: 'Подтверждена', declined: 'Отклонена', done: 'Пришли' };

  var ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESCAPES[c]; });
  }

  function isoOf(d) {
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function today() { return isoOf(new Date()); }
  function inDays(n) { return isoOf(new Date(Date.now() + n * 86400000)); }

  function hhmm(t) { return String(t || '').slice(0, 5); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toMin(t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }

  function dateLabel(iso) {
    var p = String(iso || '').split('-');
    if (p.length < 3) return iso || '—';
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
  }
  function weekday(iso) {
    var p = String(iso || '').split('-');
    if (p.length < 3) return '';
    return WEEK[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()];
  }

  /* русский счёт: 1 гость / 2 гостя / 5 гостей */
  function plural(n, one, few, many) {
    var d10 = n % 10, d100 = n % 100;
    if (d10 === 1 && d100 !== 11) return one;
    if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return few;
    return many;
  }
  function guestWord(n) { return plural(n, 'гость', 'гостя', 'гостей'); }

  function telHref(phone) { return 'tel:' + String(phone || '').replace(/[^\d+]/g, ''); }

  function stamp(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function showError(msg) {
    errBox.textContent = msg;
    errBox.hidden = !msg;
  }

  function byId(id) {
    var found = null;
    state.bookings.forEach(function (r) { if (r.id === id) found = r; });
    return found;
  }

  /* ─────────────────────────  вход  ───────────────────────── */

  function showGate() {
    gate.hidden = false;
    app.hidden = true;
    var f = $('#a-pass');
    if (f) f.focus();
  }

  function showApp() {
    gate.hidden = true;
    app.hidden = false;
    var s = S.session();
    $('[data-user]').textContent = (s && s.email) || '';
    $('[data-demo]').hidden = S.isLive();
    $('[data-cfg-phone]').textContent = cfg.phone || 'не задан в config.js';
    $('[data-cfg-mode]').textContent = S.isLive() ? 'Supabase' : 'localStorage этого браузера (demo)';
    load();
  }

  $('[data-login-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('[data-login-error]');
    var btn = $('[data-login-submit]');
    var label = btn.textContent;
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Входим…';

    S.signIn($('#a-email').value.trim(), $('#a-pass').value)
      .then(showApp)
      .catch(function (e2) { err.textContent = e2.message; err.hidden = false; })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  });

  $('[data-signout]').addEventListener('click', function () {
    S.signOut();
    state.bookings = [];
    state.loaded = false;
    $('#a-pass').value = '';
    showGate();
  });

  /* ─────────────────────────  загрузка  ───────────────────────── */

  function load() {
    showError('');
    if (!state.loaded) { loading.hidden = false; listCard.hidden = true; emptyBox.hidden = true; }

    /* настройки не должны утянуть за собой записи: если их таблица недоступна,
       панель работает на значениях по умолчанию и говорит об этом вслух */
    var settingsFail = null;
    return Promise.all([
      S.getSettings().catch(function (e) { settingsFail = e; return null; }),
      S.listBookings()
    ])
      .then(function (res) {
        state.settings = res[0] || S.DEFAULTS;
        state.bookings = res[1] || [];
        state.loaded = true;
        fillSettingsForm(state.settings);
        fillSheetOptions();
        renderStats();
        renderRows();
        loading.hidden = true;
        if (settingsFail) showError('Настройки читаются не полностью: ' + settingsFail.message +
          ' Записи показаны, форма брони работает на значениях по умолчанию.');
      })
      .catch(function (e) {
        loading.hidden = true;
        showError('Не удалось прочитать данные: ' + e.message);
      });
  }

  /* ─────────────────────────  выборка записей  ───────────────────────── */

  /* всё, кроме статуса: на этом наборе считаются цифры у кнопок фильтра */
  function pool() {
    var t = today();
    var q = state.query.trim().toLowerCase();
    return state.bookings.filter(function (r) {
      if (state.upcoming && r.booking_date < t) return false;
      if (q && ((r.name || '') + ' ' + (r.phone || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function visible() {
    return pool()
      .filter(function (r) { return state.filter === 'all' || r.status === state.filter; })
      .sort(function (a, b) {
        var ka = a.booking_date + ' ' + hhmm(a.booking_time);
        var kb = b.booking_date + ' ' + hhmm(b.booking_time);
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
  }

  /* ─────────────────────────  цифры сверху  ───────────────────────── */

  function renderStats() {
    var t = today(), week = inDays(7);
    var alive = state.bookings.filter(function (r) { return r.status !== 'declined'; });

    var fresh = state.bookings.filter(function (r) { return r.status === 'new' && r.booking_date >= t; }).length;
    var todayRows = alive.filter(function (r) { return r.booking_date === t; });
    var guests = todayRows.reduce(function (n, r) { return n + (Number(r.guests) || 0); }, 0);
    var soon = alive.filter(function (r) { return r.booking_date >= t && r.booking_date <= week; }).length;

    var cards = [
      { n: fresh, s: plural(fresh, 'ждёт ответа', 'ждут ответа', 'ждут ответа'), hot: fresh > 0 },
      { n: todayRows.length, s: plural(todayRows.length, 'запись', 'записи', 'записей') + ' на сегодня' },
      { n: guests, s: guestWord(guests) + ' сегодня' },
      { n: soon, s: 'на ближайшие 7 дней' }
    ];

    $('[data-stats]').innerHTML = cards.map(function (c) {
      return '<div class="stat' + (c.hot ? ' is-hot' : '') + '"><b>' + c.n + '</b><span>' + esc(c.s) + '</span></div>';
    }).join('');

    /* выключенный приём — не мелочь в настройках: он виден там, где работают */
    var banner = $('[data-closed-banner]');
    var closed = state.settings && !state.settings.accepts;
    banner.hidden = !closed;
    if (closed) {
      banner.innerHTML = 'Приём заявок с сайта выключен — гость видит: «' + esc(state.settings.closed_message) +
        '» <button class="arrow" type="button" data-goto-settings>Включить</button>';
    }
  }

  /* ─────────────────────────  список записей  ───────────────────────── */

  function actionsFor(row) {
    if (row.status === 'new') {
      return '<button class="pill pill-quiet pill-sm" type="button" data-act="confirmed">Подтвердить</button>' +
             '<button class="pill pill-ghost pill-sm" type="button" data-act="declined">Отклонить</button>';
    }
    if (row.status === 'confirmed') {
      return '<button class="pill pill-quiet pill-sm" type="button" data-act="done">Пришли</button>' +
             '<button class="pill pill-ghost pill-sm" type="button" data-act="declined">Отклонить</button>';
    }
    return '<button class="pill pill-ghost pill-sm" type="button" data-act="new">Вернуть в новые</button>';
  }

  function rowHtml(r) {
    var guests = Number(r.guests) || 0;
    var occasion = r.occasion ? (OCCASIONS[r.occasion] || r.occasion) : 'Просто посидеть';

    return '<li data-id="' + esc(r.id) + '">' +
      '<div class="row">' +
        '<div class="when">' + esc(dateLabel(r.booking_date)) +
          '<small>' + esc(hhmm(r.booking_time)) + ' · ' + esc(weekday(r.booking_date)) + '</small></div>' +
        '<div class="who"><b>' + esc(r.name || 'без имени') + '</b>' +
          (r.phone ? '<a href="' + esc(telHref(r.phone)) + '">' + esc(r.phone) + '</a>' : '') + '</div>' +
        '<div class="what">' + esc(occasion) + '</div>' +
        '<div class="guests">' + guests + '<span class="cell-label"> ' + guestWord(guests) + '</span></div>' +
        '<span class="badge" data-s="' + esc(r.status) + '">' + esc(STATUS[r.status] || r.status) + '</span>' +
        '<div class="acts">' + actionsFor(r) +
          '<button class="more" type="button" data-more aria-expanded="false" aria-label="Подробнее о записи">' +
            '<svg width="14" height="9" viewBox="0 0 12 8" fill="none" aria-hidden="true">' +
            '<path d="M1 1.5 6 6.5 11 1.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<dl class="detail" hidden>' +
        '<div><dt>Телефон</dt><dd>' + (r.phone ? '<a href="' + esc(telHref(r.phone)) + '">' + esc(r.phone) + '</a>' : '—') + '</dd></div>' +
        '<div><dt>Просьбы гостя</dt><dd>' + (r.comment ? esc(r.comment) : '—') + '</dd></div>' +
        '<div><dt>Заявка оставлена</dt><dd>' + esc(stamp(r.created_at)) + '</dd></div>' +
        '<div class="detail-acts">' +
          '<button class="pill pill-ghost pill-sm" type="button" data-edit>Изменить запись</button>' +
          '<button class="arrow danger" type="button" data-del>Удалить</button>' +
        '</div>' +
      '</dl>' +
    '</li>';
  }

  function renderRows() {
    var rows = visible();
    var counts = { all: 0, 'new': 0, confirmed: 0, declined: 0, done: 0 };
    pool().forEach(function (r) { counts.all++; if (counts[r.status] != null) counts[r.status]++; });

    $$('[data-filter]').forEach(function (b) {
      var n = counts[b.dataset.filter] || 0;
      var label = b.dataset.label || (b.dataset.label = b.textContent.trim());
      b.innerHTML = esc(label) + (n ? ' <b>' + n + '</b>' : '');
      b.setAttribute('aria-pressed', String(state.filter === b.dataset.filter));
    });

    var demo = !S.isLive();
    $('[data-clear]').hidden = !(demo && state.bookings.length);

    if (!rows.length) {
      listCard.hidden = true;
      emptyBox.hidden = false;
      var blank = !state.bookings.length;
      $('[data-empty-title]').textContent = blank ? 'Записей ещё нет' : 'Ничего не нашлось';
      $('[data-empty-text]').textContent = blank
        ? 'Заявки с сайта появятся здесь сразу после отправки формы. Бронь по телефону заводится кнопкой «Добавить запись».'
        : 'Под этот фильтр не попала ни одна запись. Снимите фильтр или поищите иначе.';
      $('[data-seed]').hidden = !(demo && blank);
      $('[data-count]').textContent = '';
      return;
    }

    emptyBox.hidden = true;
    listCard.hidden = false;
    rowsBox.innerHTML = rows.map(rowHtml).join('');

    $('[data-count]').textContent = rows.length + ' ' + plural(rows.length, 'запись', 'записи', 'записей') +
      (state.upcoming ? ' · сегодня и дальше' : ' · вся история');
  }

  /* ─────────────────────────  действия над записью  ───────────────────────── */

  rowsBox.addEventListener('click', function (e) {
    var li = e.target.closest('li[data-id]');
    if (!li) return;
    var id = li.dataset.id;

    var more = e.target.closest('[data-more]');
    if (more) {
      var open = more.getAttribute('aria-expanded') === 'true';
      more.setAttribute('aria-expanded', String(!open));
      $('.detail', li).hidden = open;
      li.classList.toggle('is-open', !open);
      return;
    }

    if (e.target.closest('[data-edit]')) { openBookingSheet(byId(id)); return; }

    var act = e.target.closest('[data-act]');
    if (act) {
      var status = act.dataset.act;
      $$('button', li).forEach(function (b) { b.disabled = true; });
      S.setStatus(id, status)
        .then(function () {
          var row = byId(id);
          if (row) row.status = status;
          renderStats();
          renderRows();
        })
        .catch(function (err) {
          showError('Статус не сохранился: ' + err.message);
          $$('button', li).forEach(function (b) { b.disabled = false; });
        });
      return;
    }

    if (e.target.closest('[data-del]')) removeBooking(id);
  });

  function removeBooking(id) {
    var row = byId(id);
    var who = row ? (row.name || 'без имени') + ', ' + dateLabel(row.booking_date) + ' в ' + hhmm(row.booking_time) : 'запись';
    if (!window.confirm('Удалить запись насовсем?\n\n' + who +
      '\n\nОтменённую бронь лучше отклонить — она останется в истории.')) return Promise.resolve(false);

    return S.removeBooking(id)
      .then(function () {
        state.bookings = state.bookings.filter(function (r) { return r.id !== id; });
        renderStats();
        renderRows();
        return true;
      })
      .catch(function (err) { showError('Не удалось удалить: ' + err.message); return false; });
  }

  /* ─────────────────────────  панель управления списком  ───────────────────────── */

  $$('[data-filter]').forEach(function (b) {
    b.addEventListener('click', function () { state.filter = b.dataset.filter; renderRows(); });
  });

  var searchTimer = null;
  $('[data-search]').addEventListener('input', function (e) {
    var v = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { state.query = v; renderRows(); }, 120);
  });

  $('[data-upcoming]').addEventListener('change', function (e) {
    state.upcoming = e.target.checked;
    renderRows();
  });

  $('[data-refresh]').addEventListener('click', function (e) {
    var b = e.currentTarget;
    b.disabled = true;
    load().then(function () { b.disabled = false; });
  });

  $('[data-seed]').addEventListener('click', function (e) {
    var b = e.currentTarget; /* после обработчика currentTarget обнуляется — держим ссылку */
    b.disabled = true;
    S.seedDemo()
      .then(load)
      .catch(function (err) { showError(err.message); })
      .then(function () { b.disabled = false; });
  });

  $('[data-clear]').addEventListener('click', function () {
    if (!window.confirm('Убрать все записи из этого браузера? Демо-хранилище очистится полностью.')) return;
    S.clearDemo().then(load).catch(function (err) { showError(err.message); });
  });

  $('[data-closed-banner]').addEventListener('click', function (e) {
    if (e.target.closest('[data-goto-settings]')) switchView('settings');
  });

  /* ─────────────────────────  переключение разделов  ───────────────────────── */

  function switchView(view) {
    state.view = view;
    $$('[data-view]').forEach(function (b) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== view; });
    window.scrollTo(0, 0);
    /* index.html качаем только когда он правда понадобился */
    if (view === 'texts' || view === 'photos') ensureContent();
  }

  $$('[data-view]').forEach(function (b) {
    b.addEventListener('click', function () { switchView(b.dataset.view); });
  });

  /* ─────────────────────────  настройки страницы  ───────────────────────── */

  var setForm = $('[data-settings-form]');
  var saveBtn = $('[data-settings-save]');
  var resetBtn = $('[data-settings-reset]');
  var savedMark = $('[data-saved]');
  var savedTimer = null;

  function slotList(from, to, step) {
    var out = [];
    for (var m = toMin(from); m <= toMin(to); m += step) out.push(pad(Math.floor(m / 60)) + ':' + pad(m % 60));
    return out;
  }

  function fillSettingsForm(s) {
    state.draft = {
      accepts: s.accepts,
      closed_message: s.closed_message,
      slot_from: s.slot_from,
      slot_to: s.slot_to,
      slot_step: s.slot_step,
      max_guests: s.max_guests,
      closed_dates: s.closed_dates.slice()
    };
    $('#st-accepts').checked = s.accepts;
    $('#st-message').value = s.closed_message;
    $('#st-from').value = s.slot_from;
    $('#st-to').value = s.slot_to;
    $('#st-step').value = String(s.slot_step);
    $('#st-guests').value = String(s.max_guests);
    renderClosedDates();
    refreshSettings();
  }

  /* форма — единственный источник правды для черновика: читаем её целиком */
  function readForm() {
    return {
      accepts: $('#st-accepts').checked,
      closed_message: $('#st-message').value.trim() || S.DEFAULTS.closed_message,
      slot_from: $('#st-from').value || S.DEFAULTS.slot_from,
      slot_to: $('#st-to').value || S.DEFAULTS.slot_to,
      slot_step: Number($('#st-step').value),
      max_guests: Number($('#st-guests').value),
      closed_dates: state.draft ? state.draft.closed_dates.slice() : []
    };
  }

  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function refreshSettings() {
    var d = readForm();
    state.draft = d;

    $('[data-accepts-label]').textContent = d.accepts
      ? 'Принимаем заявки с сайта'
      : 'Заявки с сайта не принимаем';

    var preview = $('[data-slots-preview]');
    if (toMin(d.slot_to) < toMin(d.slot_from)) {
      preview.textContent = 'Последняя посадка раньше первой — гость не увидит ни одного времени.';
      preview.classList.add('is-warn');
    } else {
      var list = slotList(d.slot_from, d.slot_to, d.slot_step);
      preview.classList.remove('is-warn');
      preview.textContent = list.length + ' ' + plural(list.length, 'слот', 'слота', 'слотов') + ' в форме: ' +
        list.slice(0, 3).join(', ') + (list.length > 4 ? ' … ' + list[list.length - 1] : '');
    }

    var dirty = state.settings && !same(d, {
      accepts: state.settings.accepts,
      closed_message: state.settings.closed_message,
      slot_from: state.settings.slot_from,
      slot_to: state.settings.slot_to,
      slot_step: state.settings.slot_step,
      max_guests: state.settings.max_guests,
      closed_dates: state.settings.closed_dates.slice()
    });
    saveBtn.disabled = !dirty;
    resetBtn.disabled = !dirty;
    if (dirty) savedMark.hidden = true;
  }

  function renderClosedDates() {
    var list = $('[data-closed-list]');
    var dates = state.draft.closed_dates;
    list.innerHTML = dates.map(function (d) {
      return '<li><span class="chip">' + esc(dateLabel(d)) + ' ' + esc(d.slice(0, 4)) +
        '<button type="button" data-drop-date="' + esc(d) + '" aria-label="Открыть ' + esc(d) + '">' +
        '<svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true">' +
        '<path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
        '</button></span></li>';
    }).join('');
    $('[data-closed-empty]').hidden = dates.length > 0;
  }

  setForm.addEventListener('input', refreshSettings);
  setForm.addEventListener('change', refreshSettings);

  $('[data-add-date]').addEventListener('click', function () {
    var input = $('#st-closed');
    var d = input.value;
    if (!d) { input.focus(); return; }
    if (state.draft.closed_dates.indexOf(d) < 0) {
      state.draft.closed_dates.push(d);
      state.draft.closed_dates.sort();
      renderClosedDates();
      refreshSettings();
    }
    input.value = '';
  });

  $('[data-closed-list]').addEventListener('click', function (e) {
    var b = e.target.closest('[data-drop-date]');
    if (!b) return;
    var d = b.dataset.dropDate;
    state.draft.closed_dates = state.draft.closed_dates.filter(function (x) { return x !== d; });
    renderClosedDates();
    refreshSettings();
  });

  resetBtn.addEventListener('click', function () {
    if (state.settings) fillSettingsForm(state.settings);
  });

  setForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('[data-settings-error]');
    var d = readForm();

    if (toMin(d.slot_to) < toMin(d.slot_from)) {
      err.textContent = 'Последняя посадка раньше первой — поправьте окно.';
      err.hidden = false;
      $('#st-to').focus();
      return;
    }
    if (!(d.max_guests >= 1 && d.max_guests <= 40)) {
      err.textContent = 'Максимум гостей — от 1 до 40.';
      err.hidden = false;
      $('#st-guests').focus();
      return;
    }

    err.hidden = true;
    saveBtn.disabled = true;
    var label = saveBtn.textContent;
    saveBtn.textContent = 'Сохраняем…';

    S.saveSettings(d)
      .then(function (s) {
        state.settings = s;
        fillSettingsForm(s);
        fillSheetOptions();
        renderStats();
        savedMark.hidden = false;
        clearTimeout(savedTimer);
        savedTimer = setTimeout(function () { savedMark.hidden = true; }, 4000);
      })
      .catch(function (e2) { err.textContent = 'Не сохранилось: ' + e2.message; err.hidden = false; })
      .then(function () { saveBtn.textContent = label; refreshSettings(); });
  });

  /* ─────────────────────────  модальный лист  ───────────────────────── */

  var sheetEl = $('[data-sheet="booking"]');
  var lastFocus = null;
  var editing = null;

  function sheetFocusables() {
    return $$('a[href], button:not([disabled]), input, select, textarea', sheetEl)
      .filter(function (el) { return !el.hidden && el.offsetParent !== null; });
  }

  function onSheetKey(e) {
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key !== 'Tab') return;
    var f = sheetFocusables();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function openSheet() {
    lastFocus = document.activeElement;
    sheetEl.hidden = false;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onSheetKey);
    $('#nb-date').focus();
  }

  function closeSheet() {
    if (sheetEl.hidden) return;
    sheetEl.hidden = true;
    editing = null;
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onSheetKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  sheetEl.addEventListener('mousedown', function (e) { if (e.target === sheetEl) closeSheet(); });
  $$('[data-sheet-close]').forEach(function (b) { b.addEventListener('click', closeSheet); });

  /* время и гости в панели строятся по тем же настройкам, что и форма на сайте:
     иначе администратор предложил бы гостю слот, которого на странице нет */
  function fillSheetOptions() {
    var s = state.settings || S.DEFAULTS;
    var slots = $('[data-time-slots]');
    var keepTime = slots.value;
    slots.innerHTML = slotList(s.slot_from, s.slot_to, s.slot_step).map(function (v) {
      return '<option value="' + v + '">' + v + '</option>';
    }).join('');
    slots.value = slots.querySelector('option[value="' + (keepTime || '19:00') + '"]')
      ? (keepTime || '19:00') : (slots.options[0] || {}).value;

    var guests = $('[data-guest-slots]');
    var keepGuests = guests.value;
    var html = '';
    for (var i = 1; i <= s.max_guests; i++) html += '<option value="' + i + '">' + i + '</option>';
    html += '<option value="' + (s.max_guests + 4) + '">больше ' + s.max_guests + ' — зал целиком</option>';
    guests.innerHTML = html;
    guests.value = guests.querySelector('option[value="' + (keepGuests || '2') + '"]') ? (keepGuests || '2') : '1';
  }

  function openBookingSheet(row) {
    editing = row || null;
    var form = $('[data-booking-form]');
    form.reset();
    fillSheetOptions();

    $('[data-booking-title]').textContent = row ? 'Запись' : 'Новая запись';
    $('[data-booking-sub]').textContent = row
      ? 'Заявка оставлена ' + stamp(row.created_at) + '. Гость перезвонил и перенёс вечер — правьте здесь.'
      : 'Бронь по телефону: заводите её здесь, чтобы стол не ушёл дважды.';
    $('[data-status-field]').hidden = !row;
    $('[data-booking-delete]').hidden = !row;

    $('#nb-date').value = row ? row.booking_date : today();
    $('#nb-time').value = row ? hhmm(row.booking_time) : '19:00';
    $('#nb-name').value = row ? (row.name || '') : '';
    $('#nb-phone').value = row ? (row.phone || '') : '';
    $('#nb-comment').value = row ? (row.comment || '') : '';
    $('#nb-occasion').value = row ? (row.occasion || '') : '';
    $('#nb-status').value = row ? row.status : 'confirmed';

    var g = $('#nb-guests');
    var want = row ? String(row.guests) : '2';
    /* компания больше нынешнего максимума — не теряем её при правке */
    if (!g.querySelector('option[value="' + want + '"]')) {
      g.insertAdjacentHTML('beforeend', '<option value="' + esc(want) + '">' + esc(want) + '</option>');
    }
    g.value = want;

    $('[data-booking-error]').hidden = true;
    openSheet();
  }

  $('[data-new-booking]').addEventListener('click', function () { openBookingSheet(null); });

  $('[data-booking-delete]').addEventListener('click', function () {
    if (!editing) return;
    removeBooking(editing.id).then(function (gone) { if (gone) closeSheet(); });
  });

  $('[data-booking-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('[data-booking-error]');
    var btn = $('[data-booking-save]');
    var data = {
      date: $('#nb-date').value,
      time: $('#nb-time').value,
      guests: $('#nb-guests').value,
      occasion: $('#nb-occasion').value,
      name: $('#nb-name').value.trim(),
      phone: $('#nb-phone').value.trim(),
      comment: $('#nb-comment').value,
      status: editing ? $('#nb-status').value : 'confirmed', /* бронь голосом уже подтверждена */
      fromAdmin: true                                        /* и проходит даже при выключенном приёме */
    };

    var bad = !data.date ? ['Выберите дату.', '#nb-date']
      : !data.name ? ['Как зовут гостя?', '#nb-name']
      : data.phone.replace(/\D/g, '').length < 7 ? ['Проверьте номер телефона.', '#nb-phone'] : null;
    if (bad) {
      err.textContent = bad[0];
      err.hidden = false;
      $(bad[1]).focus();
      return;
    }

    err.hidden = true;
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = 'Сохраняем…';

    var done = editing ? S.updateBooking(editing.id, data) : S.createBooking(data);
    done
      .then(function () {
        closeSheet();
        return load();
      })
      .catch(function (e2) { err.textContent = 'Не сохранилось: ' + e2.message; err.hidden = false; })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  });

  /* ─────────────────────  тексты и фотографии страницы  ─────────────────────
     Редактор не знает заранее ни одного заголовка: панель скачивает настоящий
     index.html, разбирает его по карте content-map.js и строит поля из того,
     что там написано. Добавили на странице новое место в карту — оно появится
     здесь само, без правки этого файла. */

  var CMap = window.SvechaContentMap;
  var groups = null;                        /* разобранная страница */
  var content = { texts: {}, photos: {} };  /* то, что лежит в хранилище */
  var draft = { texts: {}, photos: {} };    /* то, что сейчас в редакторе */
  var pending = {};                         /* key → Blob, ждут отправки в Storage */
  var contentTimer = null;

  function copy(o) { return JSON.parse(JSON.stringify(o || {})); }

  function allFields() {
    var out = [];
    (groups || []).forEach(function (g) { g.fields.forEach(function (f) { out.push(f); }); });
    return out;
  }
  function allPhotos() {
    var out = [];
    (groups || []).forEach(function (g) { g.photos.forEach(function (p) { out.push(p); }); });
    return out;
  }
  function fieldByKey(k) {
    var f = null;
    allFields().forEach(function (x) { if (x.key === k) f = x; });
    return f;
  }
  function photoByKey(k) {
    var p = null;
    allPhotos().forEach(function (x) { if (x.key === k) p = x; });
    return p;
  }

  function contentError(msg) {
    $$('[data-content-error], [data-photo-error]').forEach(function (el) {
      el.textContent = msg;
      el.hidden = !msg;
    });
  }

  function ensureContent() {
    if (groups) return Promise.resolve();
    return Promise.all([
      fetch('index.html', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('страница не открылась (HTTP ' + r.status + ')');
        return r.text();
      }),
      S.getContent()
    ]).then(function (res) {
      /* разбираем копию страницы: живой DOM панели при этом не трогается */
      groups = CMap.collect(new DOMParser().parseFromString(res[0], 'text/html'));
      content = res[1] || { texts: {}, photos: {} };
      draft = copy(content);
      renderTexts();
      renderPhotos();
      refreshContentBar();
    }).catch(function (e) {
      contentError('Не удалось прочитать index.html: ' + e.message +
        ' Панель открывают с того же адреса, что и сайт — с file:// это не работает.');
    });
  }

  /* ── тексты ── */

  function rowsFor(text) {
    return Math.min(6, Math.max(2, Math.ceil(String(text).length / 60) + String(text).split('\n').length - 1));
  }

  function fieldHtml(f, i) {
    var id = 'cf-' + i;
    var val = draft.texts[f.key] != null ? draft.texts[f.key] : f.original;
    var changed = draft.texts[f.key] != null;
    var input;

    if (f.rich) {
      input = '<textarea class="area" id="' + id + '" rows="2" disabled>' + esc(f.original) + '</textarea>';
    } else if (f.multiline || f.original.length > 60) {
      input = '<textarea class="area" id="' + id + '" rows="' + rowsFor(val) + '" data-text-key="' + esc(f.key) + '">' + esc(val) + '</textarea>';
    } else {
      input = '<input class="input" id="' + id + '" type="text" data-text-key="' + esc(f.key) + '" value="' + esc(val) + '">';
    }

    return '<div class="field' + (changed ? ' is-changed' : '') + (f.rich ? ' is-locked' : '') + '" data-field="' + esc(f.key) + '">' +
      '<label for="' + id + '">' + esc(f.label) + '</label>' + input +
      '<p class="field-foot">' + (f.rich
        ? '<span class="field-lock">внутри ссылка — правится в index.html</span>'
        : '<span class="field-mark">изменено</span>' +
          '<button class="arrow" type="button" data-revert="' + esc(f.key) + '">Вернуть исходный</button>') +
      '</p></div>';
  }

  function renderTexts() {
    var n = 0;
    $('[data-texts]').innerHTML = (groups || []).filter(function (g) { return g.fields.length; })
      .map(function (g) {
        return '<section class="card setup-card">' +
          '<h2>' + esc(g.group) + '</h2>' +
          (g.note ? '<p class="setup-note">' + esc(g.note) + '</p>' : '') +
          g.fields.map(function (f) { return fieldHtml(f, n++); }).join('') +
          '</section>';
      }).join('');
  }

  function markField(key) {
    var box = $('[data-field="' + key + '"]');
    if (box) box.classList.toggle('is-changed', draft.texts[key] != null);
  }

  $('[data-texts]').addEventListener('input', function (e) {
    var el = e.target.closest('[data-text-key]');
    if (!el) return;
    var key = el.dataset.textKey;
    var f = fieldByKey(key);
    if (!f) return;
    var v = el.value.replace(/\r\n/g, '\n');
    /* пустое поле — это не «стереть текст со страницы», а «вернуть как в файле»:
       пустого заголовка на странице быть не должно */
    if (!v.trim() || v.trim() === f.original) delete draft.texts[key];
    else draft.texts[key] = v;
    markField(key);
    refreshContentBar();
  });

  $('[data-texts]').addEventListener('change', function (e) {
    var el = e.target.closest('[data-text-key]');
    if (!el) return;
    var f = fieldByKey(el.dataset.textKey);
    if (f && !el.value.trim()) el.value = f.original;
  });

  $('[data-texts]').addEventListener('click', function (e) {
    var b = e.target.closest('[data-revert]');
    if (!b) return;
    var key = b.dataset.revert;
    var f = fieldByKey(key);
    delete draft.texts[key];
    var input = $('[data-text-key="' + key + '"]');
    if (input && f) input.value = f.original;
    markField(key);
    refreshContentBar();
  });

  /* ── фотографии ── */

  function kb(n) { return Math.round(n / 1024) + ' КБ'; }

  function photoHtml(p) {
    var over = draft.photos[p.key];
    var file = p.original.split('/').pop();
    return '<article class="photo' + (over ? ' is-changed' : '') + '" data-photo="' + esc(p.key) + '">' +
      '<div class="photo-frame"><img src="' + esc(over ? over.url : p.original) + '" alt="" loading="lazy"></div>' +
      '<div class="photo-body">' +
        '<h3>' + esc(p.label) + '</h3>' +
        '<p class="photo-meta">' + esc(file) + (over ? ' · новое, ' + kb(over.size || 0) : ' · из репозитория') + '</p>' +
        '<div class="photo-acts">' +
          '<label class="pill pill-quiet pill-sm">' + (over ? 'Другое' : 'Заменить') +
            '<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-photo-input></label>' +
          (over ? '<button class="arrow" type="button" data-photo-save>Скачать файл</button>' +
                  '<button class="arrow danger" type="button" data-photo-revert>Вернуть исходное</button>' : '') +
        '</div>' +
      '</div></article>';
  }

  function renderPhotos() {
    $('[data-photos]').innerHTML = allPhotos().map(photoHtml).join('');
  }

  /* Кадр подгоняется под место в вёрстке: пропорции берём из width/height самой
     страницы, ширину — вдвое от вёрстки (ретина), но не больше 1920. Иначе
     снимок с телефона на 4 МБ уехал бы на страницу как есть. */
  function processPhoto(file, slot) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error('это не изображение'));
      var url = URL.createObjectURL(file);
      var img = new Image();

      img.onload = function () {
        var aw = Number(slot.el.getAttribute('width')) || img.naturalWidth;
        var ah = Number(slot.el.getAttribute('height')) || img.naturalHeight;
        var w = Math.min(Math.min(aw * 2, 1920), img.naturalWidth);
        var h = Math.round(w * ah / aw);

        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);

        /* кадрируем по центру, без растяжения: пропорция снимка своя */
        var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        var dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

        c.toBlob(function (blob) {
          URL.revokeObjectURL(url);
          if (!blob) return reject(new Error('браузер не отдал готовый файл'));
          var fr = new FileReader();
          fr.onload = function () { resolve({ url: fr.result, blob: blob, size: blob.size }); };
          fr.onerror = function () { reject(new Error('файл не прочитался')); };
          fr.readAsDataURL(blob);
        }, 'image/jpeg', 0.82);
      };

      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('файл не открылся как изображение')); };
      img.src = url;
    });
  }

  $('[data-photos]').addEventListener('change', function (e) {
    var input = e.target.closest('[data-photo-input]');
    var card = e.target.closest('[data-photo]');
    if (!input || !card) return;
    var key = card.dataset.photo;
    var slot = photoByKey(key);
    var file = input.files && input.files[0];
    if (!file || !slot) return;

    contentError('');
    processPhoto(file, slot)
      .then(function (out) {
        draft.photos[key] = { url: out.url, name: key.split('/').pop(), size: out.size };
        pending[key] = out.blob;
        renderPhotos();
        refreshContentBar();
      })
      .catch(function (err) { contentError('Фото не подошло: ' + err.message + '.'); });
  });

  $('[data-photos]').addEventListener('click', function (e) {
    var card = e.target.closest('[data-photo]');
    if (!card) return;
    var key = card.dataset.photo;

    if (e.target.closest('[data-photo-revert]')) {
      delete draft.photos[key];
      delete pending[key];
      renderPhotos();
      refreshContentBar();
      return;
    }
    if (e.target.closest('[data-photo-save]') && draft.photos[key]) {
      /* готовый файл владелец кладёт в assets/ под тем же именем — так правка
         переживёт и панель, и браузер */
      save(key.split('/').pop(), draft.photos[key].url);
    }
  });

  /* ── сохранение, откат, выгрузка ── */

  function save(name, href) {
    var a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function refreshContentBar() {
    var dirty = JSON.stringify(draft) !== JSON.stringify(content);
    $$('[data-content-save], [data-content-reset]').forEach(function (b) { b.disabled = !dirty; });
    if (dirty) $$('[data-content-saved]').forEach(function (el) { el.hidden = true; });
  }

  function flashSaved() {
    $$('[data-content-saved]').forEach(function (el) { el.hidden = false; });
    clearTimeout(contentTimer);
    contentTimer = setTimeout(function () {
      $$('[data-content-saved]').forEach(function (el) { el.hidden = true; });
    }, 4000);
  }

  $$('[data-content-save]').forEach(function (b) {
    b.addEventListener('click', function () {
      contentError('');
      $$('[data-content-save]').forEach(function (x) { x.disabled = true; });

      /* в боевом режиме фотографии сперва уезжают в Storage, и в правках
         остаётся уже её адрес, а не мегабайт base64 */
      var jobs = Object.keys(pending).map(function (key) {
        return S.uploadPhoto(key.split('/').pop(), pending[key], draft.photos[key].url)
          .then(function (url) { draft.photos[key].url = url; delete pending[key]; });
      });

      Promise.all(jobs)
        .then(function () { return S.saveContent(draft); })
        .then(function (saved) {
          content = saved;
          draft = copy(saved);
          renderTexts();
          renderPhotos();
          flashSaved();
        })
        .catch(function (e) { contentError('Не сохранилось: ' + e.message); })
        .then(refreshContentBar);
    });
  });

  $$('[data-content-reset]').forEach(function (b) {
    b.addEventListener('click', function () {
      draft = copy(content);
      pending = {};
      renderTexts();
      renderPhotos();
      refreshContentBar();
    });
  });

  $('[data-content-export]').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    save('content.json', URL.createObjectURL(blob));
  });

  /* ─────────────────────────  пояснение про demo  ───────────────────────── */

  $('[data-demo-help]').addEventListener('click', function (e) {
    e.preventDefault();
    $('[data-demo]').innerHTML = 'Записи и настройки сейчас лежат в localStorage этого браузера и никуда не уходят. ' +
      'Чтобы панель читала настоящую базу, выполните <code>db/schema.sql</code> в Supabase и заполните ' +
      '<code>supabaseUrl</code> и <code>supabaseAnonKey</code> в <code>config.js</code>.';
  });

  /* ─────────────────────────  старт  ───────────────────────── */

  if (S.session()) showApp(); else showGate();
})();
