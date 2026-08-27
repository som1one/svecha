/* «Свеча» v5 — скрипт страницы. Печатная философия: без JS страница полная и
   видимая; скрипт добавляет только три вещи:
   1) шапка набирает пергаментный грунт после тёмного форзаца;
   2) сдержанные одноразовые проявления по скроллу (только под html.reveal-on);
   3) строки поводов открывают бронь с уже выбранным поводом (модалка — booking.js). */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('js');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;

  /* ── шапка: прозрачна только на первом кадре, при скролле сразу берёт грунт,
        чтобы контент не проезжал под прозрачной панелью ── */
  var topbar = document.querySelector('[data-topbar]');
  if (topbar) {
    var ticking = false;
    var applyBar = function () {
      topbar.classList.toggle('is-solid', window.scrollY > 40);
      ticking = false;
    };
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(applyBar);
    }, { passive: true });
    applyBar();
  }

  /* ── проявления: финальное состояние — состояние по умолчанию,
        прячем только когда точно сможем показать ── */
  if (!reduced && hasIO) {
    var items = [].slice.call(document.querySelectorAll('[data-reveal]'));
    if (items.length) {
      root.classList.add('reveal-on');
      /* верх корня растянут: элемент, оставшийся выше вьюпорта после якорного
         прыжка или мгновенного скролла, тоже считается показанным — иначе он
         навсегда застревает в opacity:0 (IO не видит пересечения между кадрами) */
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        });
      }, { rootMargin: '10000px 0px -8% 0px', threshold: 0.08 });
      items.forEach(function (el) {
        var d = Number(el.getAttribute('data-reveal-delay') || 0);
        if (d) el.style.setProperty('--rd', (d * 90) + 'ms');
        io.observe(el);
      });
    }
  }

  /* ── повод из строки → селект формы; не мешает обработчику booking.js ── */
  var occasionSelect = document.getElementById('bk-occasion');
  if (occasionSelect) {
    document.addEventListener('click', function (e) {
      var source = e.target && e.target.closest ? e.target.closest('[data-occasion]') : null;
      if (source) occasionSelect.value = source.getAttribute('data-occasion') || '';
    });
  }
})();
