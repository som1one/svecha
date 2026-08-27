/* «Один день „Свечи“» — движение по SPEC v2.6 §7.
   Железные правила: стартовые состояния только отсюда (fromTo/set), CSS ничего не прячет;
   сплит текста только здесь; один smooth-scroll — Lenis. */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var body = document.body;

  /* Тихий режим (и отсутствие GSAP): два статичных состояния, только смена классов */
  if (reduce || !window.gsap || !window.Lenis) {
    var darkZone = document.querySelector('.act-dark');
    if (darkZone && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) body.classList.add('lit');
          else if (e.boundingClientRect.top > 0) body.classList.remove('lit');
        });
      }, { rootMargin: '0px 0px -35% 0px' }).observe(darkZone);
    }
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  gsap.defaults({ ease: 'power3.out', duration: 0.85 });

  /* ── Lenis: единственный smooth-scroll движок ── */
  var lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, anchors: true });
  window.SvechaLenis = lenis; /* модалка брони останавливает скролл на время открытия */
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
  gsap.ticker.lagSmoothing(0);

  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
  }

  /* ── сплиты: только в JS, скринридеру — цельный текст ── */
  function splitWords(el) {
    if (!el || el.dataset.split) return el ? el.querySelectorAll('.w') : [];
    var text = el.textContent;
    el.setAttribute('aria-label', text.replace(/\s+/g, ' ').trim());
    var tokens = text.split(/([ \t\n]+)/); //   остаётся внутри слова — неразрывность сохраняется
    el.textContent = '';
    tokens.forEach(function (tok) {
      if (!tok) return;
      if (/^[ \t\n]+$/.test(tok)) { el.appendChild(document.createTextNode(' ')); return; }
      var w = document.createElement('span');
      w.className = 'w';
      w.setAttribute('aria-hidden', 'true');
      w.textContent = tok;
      el.appendChild(w);
    });
    el.dataset.split = '1';
    return el.querySelectorAll('.w');
  }

  function splitLine(el) {
    if (el.dataset.split) return el.querySelectorAll('.l');
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    var parts = el.innerHTML.split(/<br\s*\/?>/i);
    el.innerHTML = parts.map(function (p) {
      return '<span class="l" aria-hidden="true">' + p.trim() + '</span>';
    }).join('<br>');
    el.dataset.split = '1';
    return el.querySelectorAll('.l');
  }

  /* ── intro hero: заголовок → подпись → CTA; CTA кликабелен с первого кадра ── */
  var heroWords = splitWords(document.querySelector('.hero h1'));
  gsap.timeline()
    .fromTo(heroWords, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9, ease: 'power4.out', stagger: 0.055 })
    .fromTo('.hero-foot', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7 }, '-=0.35');

  /* ── дневные развороты: текст не ездит — проявляется по ходу листания ── */
  gsap.utils.toArray('.scene').forEach(function (scene) {
    var sceneBody = scene.querySelector('.scene-body');
    gsap.fromTo(sceneBody,
      { autoAlpha: 0 },
      {
        autoAlpha: 1, ease: 'none',
        scrollTrigger: { trigger: scene, start: 'top 92%', end: 'top 68%', scrub: 0.5 }
      });
  });

  /* ── музей: экспонаты кланяются свече ── */
  gsap.utils.toArray('[data-exhibit]').forEach(function (el, i) {
    gsap.timeline({
      scrollTrigger: { trigger: '[data-scene="museum"]', start: 'top 70%', end: 'bottom 30%', scrub: 0.8 }
    })
      .to(el, { rotation: [7, 10, 5][i % 3], duration: 0.5, ease: 'none' })
      .to(el, { rotation: 0, duration: 0.5, ease: 'none' });
  });

  /* ── строки перелома прописываются: проявление с ходом руки, без выезда ── */
  gsap.utils.toArray('[data-motion-text="line"]').forEach(function (el) {
    var lines = splitLine(el);
    gsap.fromTo(lines, { autoAlpha: 0 }, {
      autoAlpha: 1, duration: 1.0, ease: 'power3.out', stagger: 0.22,
      scrollTrigger: { trigger: el, start: 'top 82%', toggleActions: 'play none none reverse' }
    });
  });

  /* ── свеча: слои ── */
  var wrap = document.querySelector('[data-candle]');
  var rig = document.querySelector('[data-flame-rig]');
  var sway = document.querySelector('[data-flame-sway]');
  var halo = document.querySelector('[data-halo]');
  var bodyImg = document.querySelector('[data-candle-body]');

  gsap.set(rig, { transformOrigin: '49.62% 2.12%' });
  gsap.set(halo, { xPercent: -50, yPercent: -50 });

  /* ── фликер ──
     Кадры пламени — стопка, горит РОВНО один: новый проявляется ПОВЕРХ прежнего
     (кромки кадров сшиты, так что во время кроссфейда кромка остаётся плотной),
     прежний гасится уже под ним. Складывать кадры нельзя: два огня разом торчат
     из свечи «звездой». Рваный ритм назначает планировщик — random() в позиции
     тайм-лайна GSAP не разбирает: все твины сядут в 0 и кадры слипнутся навсегда. */
  var flameEls = {
    a: document.querySelector('[data-flame-a]'),
    b: document.querySelector('[data-flame-b]'),
    c: document.querySelector('[data-flame-c]')
  };
  var frameNow = 'a';
  var frameZ = 1;

  function showFrame(key, fade) {
    if (key === frameNow) return;
    var next = flameEls[key];
    frameNow = key;
    gsap.set(next, { zIndex: ++frameZ });
    gsap.to(next, {
      autoAlpha: 1, duration: fade, ease: 'sine.inOut', overwrite: 'auto',
      onComplete: function () { /* после кроссфейда виден ровно один кадр */
        Object.keys(flameEls).forEach(function (k) {
          if (k !== frameNow) gsap.set(flameEls[k], { autoAlpha: 0 });
        });
      }
    });
  }

  /* Спокойная фаза → быстрый двойной перескок → снова покой; hold — пауза перед сменой.
     Кадры разошлись далеко (B клонится влево, C вытянут вправо), поэтому смена короткая:
     на длинном кроссфейде два силуэта успевают прочитаться как двойное пламя. */
  var BEATS = [
    { to: 'b', hold: [0.45, 1.10], fade: 0.10 },
    { to: 'a', hold: [0.22, 0.60], fade: 0.14 },
    { to: 'c', hold: [0.05, 0.20], fade: 0.08 },
    { to: 'a', hold: [0.03, 0.09], fade: 0.09 },
    { to: 'b', hold: [0.03, 0.10], fade: 0.08 },
    { to: 'a', hold: [0.06, 0.16], fade: 0.12 },
    { to: 'c', hold: [0.40, 0.90], fade: 0.10 },
    { to: 'a', hold: [0.18, 0.55], fade: 0.14 }
  ];
  var beat = 0;
  var flickCall = null;

  function flickStep() {
    var b = BEATS[beat++ % BEATS.length];
    var nextBeat = BEATS[beat % BEATS.length];
    showFrame(b.to, b.fade);
    flickCall = gsap.delayedCall(b.fade + gsap.utils.random(nextBeat.hold[0], nextBeat.hold[1]), flickStep);
  }
  function flickStart() {
    if (flickCall) return;
    beat = 0;
    flickCall = gsap.delayedCall(gsap.utils.random(BEATS[0].hold[0], BEATS[0].hold[1]), flickStep);
  }
  function flickStop() {
    if (flickCall) { flickCall.kill(); flickCall = null; }
  }
  /* гаснем — возвращаемся к спокойному кадру A */
  function flameRest(dur) {
    frameNow = 'a';
    gsap.set(flameEls.a, { zIndex: ++frameZ });
    gsap.to(flameEls.a, { autoAlpha: 1, duration: dur, overwrite: 'auto' });
    gsap.to([flameEls.b, flameEls.c], { autoAlpha: 0, duration: dur, overwrite: 'auto' });
  }

  /* свет свечи дышит яркостью — мягко, не стробоскопом; редкий глубокий провал.
     Каждый вдох назначается на лету — по той же причине, что и ритм фликера. */
  var glowTween = null;
  function glowStep() {
    var deep = Math.random() < 0.22;
    glowTween = gsap.to(halo, {
      opacity:  deep ? gsap.utils.random(0.86, 0.93) : gsap.utils.random(0.93, 1),
      duration: deep ? gsap.utils.random(0.25, 0.5)  : gsap.utils.random(0.3, 0.8),
      ease: 'sine.inOut',
      onComplete: glowStep
    });
  }
  function glowStart() { if (!glowTween) glowStep(); }
  function glowStop() { if (glowTween) { glowTween.kill(); glowTween = null; } }

  /* ── зажигание: единственное событие страницы, обратимое ── */
  var frames = document.querySelector('[data-flame-frames]');
  var ignition = gsap.timeline({
    paused: true,
    onComplete: function () { gsap.set(frames, { clipPath: 'none' }); glowStart(); }
  });
  ignition
    /* кромку нельзя скейлить/вращать — свет РАЗЛИВАЕТСЯ от фитиля расширяющимся кругом */
    .fromTo(rig, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.22, ease: 'power1.out' })
    .fromTo(frames,
      { clipPath: 'circle(4% at 49.62% 12%)' },
      { clipPath: 'circle(95% at 49.62% 12%)', duration: 0.9, ease: 'expo.out' }, '<')
    .fromTo(halo, { autoAlpha: 0, scale: 0.65 }, { autoAlpha: 0.95, scale: 1, duration: 1.2, ease: 'power2.out' }, '<0.1');

  ScrollTrigger.create({
    trigger: '#ignition', start: 'top 62%',
    onEnter: function () {
      body.classList.add('lit');
      gsap.killTweensOf([rig, bodyImg], 'y'); /* обрыв только твина-восстановления (не зажигания!) */
      flickStart();
      ignition.timeScale(1).play();
    },
    onLeaveBack: function () {
      body.classList.remove('lit');
      glowStop();
      ignition.timeScale(1.8).reverse();
      flickStop();
      flameRest(0.3);
      /* день начинается заново — свеча снова целая («приходите — зажжём новую») */
      burnPeak = 0;
      gsap.to([rig, bodyImg], { y: 0, duration: 0.9, ease: 'power2.inOut', overwrite: 'auto' });
    }
  });

  /* ── сгорание: верхушка едет вниз в статичном окне (только transform) ── */
  var BURN = 0.82;
  var wrapH = 0;
  var burnPeak = 0; /* храповик: воск не отрастает — сгорание необратимо в пределах вечера */
  function measure() { wrapH = wrap.clientHeight; }
  measure();
  ScrollTrigger.addEventListener('refresh', measure);
  var setRigY = gsap.quickSetter(rig, 'y', 'px');
  var setBodyY = gsap.quickSetter(bodyImg, 'y', 'px');
  ScrollTrigger.create({
    trigger: '[data-burn-track]', start: 'top 75%',
    endTrigger: '.final', end: 'top 55%', scrub: 0.45,
    onUpdate: function (self) {
      burnPeak = Math.max(burnPeak, self.progress * BURN * wrapH);
      setRigY(burnPeak);
      setBodyY(burnPeak);
    }
  });

  /* ── вечерние сцены: видно только у огня ── */
  gsap.utils.toArray('[data-evening]').forEach(function (sec) {
    var el = sec.querySelector('.evening-body');
    var isFinal = sec.classList.contains('final');
    var tl = gsap.timeline({
      scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: 1 }
    });
    tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.28, ease: 'none' })
      .to(el, { autoAlpha: 1, duration: 0.44, ease: 'none' });
    if (!isFinal) tl.to(el, { autoAlpha: 0.15, duration: 0.28, ease: 'none' });
  });

  /* ── финал: огарок виден у телефона, затем рассказчица растворяется — строки читаются чисто ── */
  gsap.to('.candle-stage', {
    autoAlpha: 0, ease: 'none',
    scrollTrigger: { trigger: '.final', start: 'top -12%', end: 'top -62%', scrub: true }
  });

  /* ── желание у пламени: разгорается СВЕТ (кадры с кромкой не трогаем) ── */
  ScrollTrigger.create({
    trigger: '#wish-line', start: 'top 72%', end: 'bottom 20%',
    onToggle: function (self) {
      /* только scale: непрозрачностью ореола владеет дыхание света (glowStep) */
      gsap.to(halo, { scale: self.isActive ? 1.14 : 1, duration: 0.9, ease: 'sine.inOut', overwrite: 'auto' });
    }
  });

  /* ── к курсору тянется свет (ореол), не пламя: кромку в кадрах нельзя вращать ── */
  if (window.matchMedia('(pointer: fine)').matches) {
    var haloX = gsap.quickTo(halo, 'x', { duration: 0.8, ease: 'power3.out' });
    var haloY = gsap.quickTo(halo, 'y', { duration: 0.9, ease: 'power3.out' });
    window.addEventListener('mousemove', function (e) {
      haloX(gsap.utils.clamp(-14, 14, (e.clientX / window.innerWidth - 0.5) * 36));
      haloY(gsap.utils.clamp(-10, 10, (e.clientY / window.innerHeight - 0.5) * 24));
    }, { passive: true });
  } else {
    gsap.to(halo, { x: 7, duration: 3.6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
  }

  ScrollTrigger.refresh();
})();
