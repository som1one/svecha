/* Бронь: секция #booking живёт в разметке как обычный блок (это фолбэк без JS),
   а здесь поднимается в модальное окно. Отправка — через SvechaStore. */
(function () {
  'use strict';

  var section = document.querySelector('[data-booking]');
  if (!section) return;

  var card = section.querySelector('[data-booking-card]');
  var form = section.querySelector('[data-booking-form]');
  var done = section.querySelector('[data-booking-done]');
  var intro = section.querySelector('[data-booking-intro]');
  var doneRows = section.querySelector('[data-booking-rows]');
  var errBox = section.querySelector('[data-booking-error]');
  var submit = section.querySelector('[data-booking-submit]');
  var slots = section.querySelector('[data-time-slots]');
  var dateInput = form.querySelector('#bk-date');
  var lastFocus = null;

  /* с этого момента секция — модалка, а не блок в потоке */
  document.documentElement.classList.add('has-booking');

  var guestsSel = form.querySelector('#bk-guests');
  var Store = window.SvechaStore;

  /* ── слоты времени и гости ──
     Окно посадки и максимум гостей задаются в панели (admin.html → «Настройки»);
     до ответа хранилища работают значения по умолчанию — те же 9:00–22:30 и 8. */

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toMin(t) { var p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }

  function fillSlots(from, to, step) {
    var keep = slots.value;
    var html = '';
    for (var m = toMin(from); m <= toMin(to); m += step) {
      var v = pad(Math.floor(m / 60)) + ':' + pad(m % 60);
      html += '<option value="' + v + '">' + v + '</option>';
    }
    slots.innerHTML = html;
    /* вечер — то, за чем сюда приходят: держим 19:00, пока оно в окне */
    var want = keep || '19:00';
    slots.value = slots.querySelector('option[value="' + want + '"]') ? want
      : (slots.querySelector('option[value="19:00"]') ? '19:00' : (slots.options[0] || {}).value);
  }

  function fillGuests(max) {
    var keep = guestsSel.value;
    var html = '';
    for (var i = 1; i <= max; i++) html += '<option value="' + i + '">' + i + '</option>';
    html += '<option value="' + (max + 4) + '">больше ' + max + ' — зал целиком</option>';
    guestsSel.innerHTML = html;
    var want = keep || '2';
    guestsSel.value = guestsSel.querySelector('option[value="' + want + '"]') ? want : '1';
  }

  fillSlots(Store.DEFAULTS.slot_from, Store.DEFAULTS.slot_to, Store.DEFAULTS.slot_step);
  fillGuests(Store.DEFAULTS.max_guests);

  /* ── дата: сегодня и вперёд ── */
  var todayISO = (function initDate() {
    var d = new Date();
    var iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    dateInput.min = iso;
    if (!dateInput.value) dateInput.value = iso;
    return iso;
  })();

  /* ── свой пикер вместо системного списка ──
     раскрытый <select> рисует ОС: белая плашка, чужой шрифт и системная полоса
     прокрутки поверх пергамента. Нативный остаётся источником значения и уходит
     с формой (display:none этому не мешает) — без JS работает именно он. */

  var CHEV = '<svg class="pick-chev" width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden="true">' +
    '<path d="M1 1.5 6 6.5 11 1.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var pickSeq = 0;
  var picks = [];

  function buildPick(select) {
    var id = 'pick-' + (++pickSeq);
    var label = select.closest('.field').querySelector('label');

    /* пикер строится по опциям нативного списка, а список пересобирается,
       когда приходят настройки, — значит старую копию надо снять */
    if (select.pickRoot) {
      select.pickRoot.remove();
      picks = picks.filter(function (fn) { return fn !== select.pickSync; });
    }
    var root = document.createElement('div');
    var btn = document.createElement('button');
    var text = document.createElement('span');
    var panel = document.createElement('div');
    var opts = [];
    var active = -1;

    root.className = 'pick';
    text.className = 'pick-value';

    btn.type = 'button';
    btn.className = 'pick-btn';
    btn.id = id + '-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', id + '-list');
    btn.appendChild(text);
    btn.insertAdjacentHTML('beforeend', CHEV);

    panel.className = 'pick-panel';
    panel.id = id + '-list';
    panel.setAttribute('role', 'listbox');
    panel.tabIndex = -1;
    panel.hidden = true;

    /* подпись поля озвучивает кнопку вместе с её значением: «Время, 19:00».
       for= сняли — у <button> он подменил бы значение текстом подписи */
    if (label) {
      if (!label.id) label.id = id + '-label';
      label.removeAttribute('for');
      if (!label.pickBound) {
        label.pickBound = true;
        label.addEventListener('click', function () {
          if (select.pickRoot) select.pickRoot.querySelector('.pick-btn').focus();
        });
      }
      btn.setAttribute('aria-labelledby', label.id + ' ' + btn.id);
      panel.setAttribute('aria-labelledby', label.id);
    }

    [].forEach.call(select.options, function (o, i) {
      var el = document.createElement('div');
      el.className = 'pick-opt';
      el.id = id + '-o' + i;
      el.setAttribute('role', 'option');
      el.dataset.index = i;
      el.textContent = o.textContent;
      panel.appendChild(el);
      opts.push(el);
    });

    function sync() {
      var i = select.selectedIndex;
      text.textContent = i > -1 ? select.options[i].textContent : '';
      opts.forEach(function (el, n) { el.setAttribute('aria-selected', n === i ? 'true' : 'false'); });
    }

    function setActive(i) {
      if (i < 0 || i >= opts.length) return;
      if (active > -1) opts[active].classList.remove('is-active');
      active = i;
      opts[i].classList.add('is-active');
      panel.setAttribute('aria-activedescendant', opts[i].id);
      var o = opts[i], top = o.offsetTop, bottom = top + o.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }

    function openPanel() {
      if (!panel.hidden) return;
      panel.hidden = false;
      root.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      /* вниз, если внизу есть место; иначе разворачиваем вверх */
      var r = btn.getBoundingClientRect();
      var h = panel.offsetHeight;
      root.classList.toggle('is-up', r.bottom + 6 + h > innerHeight - 12 && r.top - 6 - h > 12);
      setActive(select.selectedIndex > -1 ? select.selectedIndex : 0);
      panel.focus();
    }

    function closePanel(refocus) {
      if (panel.hidden) return;
      panel.hidden = true;
      root.classList.remove('is-open', 'is-up');
      btn.setAttribute('aria-expanded', 'false');
      if (refocus) btn.focus();
    }

    function commit(i) {
      select.selectedIndex = i;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
      closePanel(true);
    }

    btn.addEventListener('click', function () {
      if (panel.hidden) openPanel(); else closePanel(true);
    });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); openPanel();
      }
    });

    panel.addEventListener('mousedown', function (e) {
      var o = e.target.closest('.pick-opt');
      if (!o) return;
      e.preventDefault();          /* иначе focusout закроет панель раньше клика */
      commit(Number(o.dataset.index));
    });
    panel.addEventListener('mousemove', function (e) {
      var o = e.target.closest('.pick-opt');
      if (o) setActive(Number(o.dataset.index));
    });
    panel.addEventListener('keydown', function (e) {
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); setActive(Math.min(active + 1, opts.length - 1)); break;
        case 'ArrowUp': e.preventDefault(); setActive(Math.max(active - 1, 0)); break;
        case 'Home': e.preventDefault(); setActive(0); break;
        case 'End': e.preventDefault(); setActive(opts.length - 1); break;
        case 'Enter':
        case ' ': e.preventDefault(); commit(active); break;
        case 'Escape': e.preventDefault(); e.stopPropagation(); closePanel(true); break;
        /* фокус возвращаем на кнопку: со скрытой панели он ушёл бы в body и Tab начал бы обход заново */
        case 'Tab': closePanel(true); break;
      }
    });
    root.addEventListener('focusout', function (e) {
      if (!root.contains(e.relatedTarget)) closePanel(false);
    });

    root.appendChild(btn);
    root.appendChild(panel);
    select.classList.add('pick-native');
    select.parentNode.insertBefore(root, select.nextSibling);
    sync();
    picks.push(sync);
    select.pickRoot = root;
    select.pickSync = sync;
  }

  function buildPicks() { form.querySelectorAll('select').forEach(buildPick); }
  buildPicks();

  /* ── настройки из панели ──
     Приём заявок, окно посадки, максимум гостей и закрытые дни живут в
     хранилище и правятся в admin.html. Читаем их после отрисовки формы:
     если хранилище не ответит, гость останется с рабочими значениями
     по умолчанию — терять заявку из-за настроек нельзя. */

  var settings = null;

  function phoneTail() {
    var p = window.SVECHA_CONFIG && window.SVECHA_CONFIG.phone;
    return p ? ' Позвоните, пожалуйста: ' + p : '';
  }

  function closedToday() {
    return !!(settings && dateInput.value && settings.closed_dates.indexOf(dateInput.value) > -1);
  }

  /* единственное место, где форма запирается: и при открытии, и при смене даты */
  function guard() {
    if (!settings) return;
    if (!settings.accepts) {
      showError(settings.closed_message + phoneTail());
      submit.disabled = true;
      return;
    }
    submit.disabled = false;
    if (closedToday()) showError('В этот день бронь через сайт закрыта — выберите другой.' + phoneTail());
    else clearError();
  }

  Store.getSettings().then(function (s) {
    settings = s;
    fillSlots(s.slot_from, s.slot_to, s.slot_step);
    fillGuests(s.max_guests);
    buildPicks();
    if (section.classList.contains('is-open')) guard();
  }).catch(function () { /* тихо: форма остаётся на значениях по умолчанию */ });

  dateInput.addEventListener('change', guard);

  /* ── открытие и закрытие ── */

  function focusables() {
    return [].slice.call(card.querySelectorAll(
      'a[href], button:not([disabled]), input, select, textarea'
    )).filter(function (el) { return el.offsetParent !== null; });
  }

  function open(e) {
    if (e) e.preventDefault();
    /* второй заход — это новая заявка: показывать «Заявка принята» от прошлой
       брони значило бы отвечать на вопрос, которого человек не задавал */
    if (form.hidden) resetToForm();
    lastFocus = document.activeElement;
    section.classList.add('is-open');
    document.body.classList.add('booking-open');
    if (window.SvechaLenis) window.SvechaLenis.stop();
    guard(); /* приём мог быть выключен в панели, пока страница была открыта */
    /* фокус — на первое поле, а не на крестик: иначе первый Tab уводит из формы */
    dateInput.focus();
    document.addEventListener('keydown', onKey);
  }

  function close() {
    section.classList.remove('is-open');
    document.body.classList.remove('booking-open');
    if (window.SvechaLenis) window.SvechaLenis.start();
    document.removeEventListener('keydown', onKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function onKey(e) {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  document.querySelectorAll('[data-booking-open]').forEach(function (el) {
    el.addEventListener('click', open);
  });
  section.querySelectorAll('[data-booking-close]').forEach(function (el) {
    el.addEventListener('click', close);
  });
  section.addEventListener('mousedown', function (e) {
    if (e.target === section) close(); /* клик по фону, но не по карточке */
  });

  /* ── проверка полей ── */

  function showError(msg, field) {
    errBox.textContent = msg;
    errBox.hidden = false;
    if (field) field.focus();
  }

  function clearError() { errBox.hidden = true; errBox.textContent = ''; }

  function validate(data, els) {
    if (!data.date) return ['Выберите дату.', els.date];
    if (data.date < dateInput.min) return ['Эта дата уже прошла.', els.date];
    if (settings && settings.closed_dates.indexOf(data.date) > -1) {
      return ['В этот день бронь через сайт закрыта — выберите другой.', els.date];
    }
    if (!data.name) return ['Как к вам обращаться?', els.name];
    if (data.phone.replace(/\D/g, '').length < 7) return ['Проверьте номер телефона.', els.phone];
    return null;
  }

  /* ── человеческая сводка для экрана «принято» ── */

  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  function guestWord(n) {
    if (n > 8) return 'зал целиком';
    var d10 = n % 10, d100 = n % 100;
    var w = (d10 === 1 && d100 !== 11) ? 'гость'
      : (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) ? 'гостя' : 'гостей';
    return n + ' ' + w;
  }

  function humanize(data) {
    var parts = data.date.split('-');
    return Number(parts[2]) + ' ' + MONTHS[Number(parts[1]) - 1] + ', ' + data.time;
  }

  /* ── экраны карточки: анкета ↔ «принято» ──
     экран «принято» подменяет шапку целиком, иначе «Оставьте столик за собой»
     и «Заявка — ещё не бронь» стояли над сообщением, что заявка уже принята */

  function addRow(dt, dd, lead) {
    if (!dd) return;
    var row = document.createElement('div');
    var t = document.createElement('dt');
    var d = document.createElement('dd');
    row.className = 'done-row';
    t.textContent = dt;
    d.textContent = dd;
    if (lead) d.className = 'done-lead';
    row.appendChild(t); row.appendChild(d);
    doneRows.appendChild(row);
  }

  function showDone(data) {
    var occ = form.querySelector('#bk-occasion');
    doneRows.textContent = '';
    addRow('Когда', humanize(data), true);
    addRow('Гостей', guestWord(Number(data.guests)));
    if (data.occasion) addRow('Повод', occ.options[occ.selectedIndex].textContent);
    addRow('Имя', data.name);
    addRow('Телефон', data.phone);
    if (data.comment.trim()) addRow('Просьба', data.comment.trim());

    intro.hidden = true;
    form.hidden = true;
    done.hidden = false;
    card.classList.add('is-done');
    card.setAttribute('aria-labelledby', 'booking-done-title');
    section.scrollTop = 0;
    var b = done.querySelector('button');
    if (b) b.focus();
  }

  function resetToForm() {
    form.reset();
    dateInput.value = todayISO;           /* reset() стирает значение, выставленное скриптом */
    picks.forEach(function (sync) { sync(); });
    clearError();
    intro.hidden = false;
    form.hidden = false;
    done.hidden = true;
    card.classList.remove('is-done');
    card.setAttribute('aria-labelledby', 'booking-title');
  }

  /* ── отправка ── */

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearError();

    var els = {
      date: dateInput,
      name: form.querySelector('#bk-name'),
      phone: form.querySelector('#bk-phone')
    };
    var data = {
      date: dateInput.value,
      time: slots.value,
      guests: form.querySelector('#bk-guests').value,
      occasion: form.querySelector('#bk-occasion').value,
      name: els.name.value.trim(),
      phone: els.phone.value.trim(),
      comment: form.querySelector('#bk-comment').value
    };

    var bad = validate(data, els);
    if (bad) { showError(bad[0], bad[1]); return; }

    submit.disabled = true;
    var label = submit.textContent;
    submit.textContent = 'Отправляем…';

    window.SvechaStore.createBooking(data)
      .then(function () { showDone(data); })
      .catch(function (err) {
        showError('Заявка не ушла: ' + err.message + ' Позвоните, пожалуйста: ' +
          (window.SVECHA_CONFIG && window.SVECHA_CONFIG.phone || ''));
      })
      .then(function () {
        submit.disabled = false;
        submit.textContent = label;
      });
  });
})();
