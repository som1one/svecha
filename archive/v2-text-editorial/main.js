/* «Свеча» — скрипт страницы.
   Здесь сознательно нет появлений текста по скроллу. В прошлой версии абзацы висели
   на скраб-таймлайне прозрачности и застревали невидимыми; правило новой страницы —
   ни одна механика не имеет права приводить к состоянию «текста нет».
   Всё, что делает этот файл, — отрывает шапку тенью после начала скролла.
   Если скрипт не выполнится, страница остаётся полностью читаемой. */
(function () {
  'use strict';

  var topbar = document.querySelector('.topbar');
  if (!topbar) return;

  var ticking = false;

  function apply() {
    topbar.classList.toggle('is-scrolled', window.scrollY > 8);
    ticking = false;
  }

  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(apply);
  }, { passive: true });

  apply();
})();
