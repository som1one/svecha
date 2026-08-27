/* «Свеча» — скрипт страницы.
   Появлений текста по скроллу нет: единственная авторская анимация (розжиг при
   загрузке) живёт в CSS и при отказе оставляет конечное состояние. Здесь только:
   1) шапка набирает грунт после первого экрана;
   2) строки поводов открывают бронь с уже выбранным поводом (сама модалка — booking.js). */
(function () {
  'use strict';

  var topbar = document.querySelector('[data-topbar]');
  if (topbar) {
    var ticking = false;
    var apply = function () {
      topbar.classList.toggle('is-scrolled', window.scrollY > 24);
      ticking = false;
    };
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(apply);
    }, { passive: true });
    apply();
  }

  /* повод из строки → селект формы; слушатель не мешает обработчику booking.js */
  var occasionSelect = document.getElementById('bk-occasion');
  if (occasionSelect) {
    document.addEventListener('click', function (e) {
      var source = e.target && e.target.closest ? e.target.closest('[data-occasion]') : null;
      if (source) occasionSelect.value = source.getAttribute('data-occasion') || '';
    });
  }
})();
