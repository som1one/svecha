# 001 — Сценография вместо слайдов: входы, связанные со скроллом

- **Status**: DONE (исполнен и проверен 24.08.2026; SPEC поднята до v2.8)
- **Commit**: no-git (проект без VCS; код от 24.08.2026, SPEC v2.7)
- **Severity**: HIGH (объединяет находки 1–6 аудита: 2×HIGH, 3×MED, 1×LOW — один файл, один паттерн болезни)
- **Category**: Cohesion / Choreography / Purpose
- **Estimated scope**: 2 файла — `main.js` (основное), `styles.css` (мелочь), правка SPEC.md §7 после исполнения

## Problem

Все входы сделаны триггерными таймлайнами с поэлементным билдом — страница ощущается презентацией:

```js
/* main.js — текущее: одинаковый вход на всех 5 дневных сценах, PowerPoint-билд */
gsap.utils.toArray('.scene .scene-body').forEach(function (sceneBody) {
  var words = splitWords(sceneBody.querySelector('h2'));
  var tl = gsap.timeline({
    scrollTrigger: { trigger: sceneBody, start: 'top 80%', toggleActions: 'play none none reverse' }
  });
  tl.fromTo(sceneBody.querySelector('.when'), { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6 })
    .fromTo(words, { yPercent: 110 }, { yPercent: 0, duration: 0.9, ease: 'power4.out', stagger: 0.05 }, '-=0.35')
    .fromTo(sceneBody.querySelectorAll('p:not(.when), .exhibits'),
      { y: 26, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: 0.8, stagger: 0.08 }, '-=0.5');
});
```

```js
/* main.js — текущее: строки перелома выезжают из маски (слайд-жест) */
gsap.utils.toArray('[data-motion-text="line"]').forEach(function (el) {
  var lines = splitLine(el);
  gsap.fromTo(lines, { yPercent: 105 }, {
    yPercent: 0, duration: 1, ease: 'power4.out', stagger: 0.11,
    scrollTrigger: { trigger: el, start: 'top 78%', toggleActions: 'play none none reverse' }
  });
});
```

```js
/* main.js — текущее: лесенка hero-foot из 4 элементов */
.fromTo('.hero-foot > *',
  { y: 22, autoAlpha: 0 },
  { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.09 }, '-=0.45');
```

```js
/* main.js — текущее: вечерние сцены «подъезжают» (y 44 → -32) */
tl.fromTo(el, { autoAlpha: 0, y: 44 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: 'none' })
  .to(el, { autoAlpha: 1, duration: 0.24, ease: 'none' });
if (!isFinal) tl.to(el, { autoAlpha: 0.08, y: -32, duration: 0.34, ease: 'none' });
```

Почему это важно: метафора спеки — «развороты проплывают мимо свечи», а триггерные твины живут отдельно от листания; одинаковый вход на каждой секции — запрещённый паттерн craft-floor; вечер должен «появляться из темноты в круге пламени», а не подъезжать.

## Target

1. **Дневные сцены** — один scrub-твин на сцену, вход со стороны своей колонки, блок целиком (словесного сплита в сценах больше нет):

```js
gsap.utils.toArray('.scene').forEach(function (scene) {
  var sceneBody = scene.querySelector('.scene-body');
  var fromX = scene.classList.contains('scene-right') ? 36 : -36;
  gsap.fromTo(sceneBody,
    { x: fromX, autoAlpha: 0 },
    {
      x: 0, autoAlpha: 1, ease: 'none',
      scrollTrigger: { trigger: scene, start: 'top 78%', end: 'top 45%', scrub: 1 }
    });
});
```

2. **Строки перелома** — «прописывание»: без масок и выезда, каждая строка проявляется целиком с ходом руки слева (x −8 → 0), стаггер между строками 0.35 s:

```js
gsap.utils.toArray('[data-motion-text="line"]').forEach(function (el) {
  var lines = splitLine(el); // возвращает span.l без масок
  gsap.fromTo(lines, { autoAlpha: 0, x: -8 }, {
    autoAlpha: 1, x: 0, duration: 1.4, ease: 'power3.out', stagger: 0.35,
    scrollTrigger: { trigger: el, start: 'top 75%', toggleActions: 'play none none reverse' }
  });
});
```

`splitLine` упрощается: создаёт `span.l` (display:inline-block) без `span.l-mask`, `aria-label` на элементе и `aria-hidden` на спанах сохраняются.

3. **Hero-foot** — единым блоком: `fromTo('.hero-foot', { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.7 }, '-=0.35')` (без `> *`, без stagger).

4. **Вечерние сцены** — проявление, не движение: `fromTo(el, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: 'none' })`; выход `to(el, { autoAlpha: 0.08, y: -10, duration: 0.34, ease: 'none' })`; финал — без выхода (как сейчас).

5. **styles.css**: правило `.w-mask,.l-mask{...}` сузить до `.w-mask{...}` (маски строк больше не создаются); `.w,.l{display:inline-block; will-change:transform}` оставить.

6. Словесный сплит `splitWords` остаётся ТОЛЬКО для hero `h1`.

## Repo conventions to follow

- Изинги и длительности — только из SPEC.md §7 «Токены движения»: `power3.out` база, `power4.out` — текст hero, скраб 1.0–1.2, порог `top 78–82%`. Пружины запрещены.
- Реверсивность обязательна: скрабы обратимы сами; для триггерных твинов — `toggleActions: 'play none none reverse'` (см. существующий блок строк перелома).
- Только `transform`/`opacity`. Стартовые состояния — только из JS (`fromTo`), CSS ничего не прячет (SPEC §7, железные правила).
- Экзе́мпляр верного скраба в этом же файле — блок `[data-evening]`.

## Steps

1. `main.js`: заменить блок «дневные развороты» на scrub-версию из Target-1; убрать из него `splitWords`.
2. `main.js`: заменить блок «строки перелома» на Target-2; упростить `splitLine` (спаны `.l` без масок).
3. `main.js`: в intro-таймлайне hero заменить `'.hero-foot > *'`-fromTo на Target-3.
4. `main.js`: в блоке `[data-evening]` заменить значения `y: 44/-32` на `y: 16/-10` (Target-4).
5. `styles.css`: `.w-mask,.l-mask{...}` → `.w-mask{...}`.
6. После исполнения синхронизировать SPEC.md §7 (см. Boundaries).

## Boundaries

- НЕ трогать: зажигание, сгорание, дыхание/наклон пламени, поклон экспонатов, ветку reduced-motion, Lenis-конфиг, halo/candle-ground.
- НЕ менять разметку index.html (motion-атрибуты уже стоят).
- НЕ добавлять зависимостей и новых анимируемых свойств.
- SPEC.md §7 после исполнения: «стаггер строк 0.11» заменить на «строки перелома прописываются (x −8→0, 1.4 s, стаггер 0.35)»; в «Хореография» добавить «дневные сцены — scrub-вход со стороны своей колонки, блоком»; историю поднять до v2.8.

## Verification

- **Механика**: страница на `http://127.0.0.1:8741` без ошибок консоли; `ScrollTrigger.getAll().length` ≈ 17±2; в тихом режиме (`prefers-reduced-motion`) — статика без Lenis.
- **Feel check** (медленный скролл колёсиком):
  - дневная сцена ползёт из своей стороны ВМЕСТЕ с колесом и замирает при остановке руки (не «доигрывает» сама);
  - никакой поэлементной очереди метка→заголовок→абзац — блок единый;
  - листание вверх обращает всё без прыжков;
  - строки перелома не «выезжают» — проявляются, вторая строка позже первой;
  - вечерние сцены именно проявляются в круге света (вертикального «подъезда» почти нет).
- **Done when**: все пять пунктов feel-check подтверждены на десктоп-кадрах в 3 точках (день/перелом/вечер) + консоль чиста.
