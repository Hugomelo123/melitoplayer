// Página inicial: a TV que cresce com o scroll e o movimento do resto da página. Sem dependências.
/* A TV que cresce com o scroll. Sem dependências.
   A fotografia da sala parte do sítio onde está hoje (ao lado do texto) e aproxima-se até o ecrã
   da televisão ficar grande; a partir daí o scroll percorre capturas reais da app (lista de demonstração).
   Com as animações desligadas no sistema não faz nada: fica o topo parado. */
(function () {
  'use strict';
  var story = document.getElementById('story');
  if (!story || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var stage = story.querySelector('.stage');
  var slot = story.querySelector('.room-slot');
  var room = story.querySelector('.room');
  var dim = story.querySelector('.room-dim');
  var shots = story.querySelectorAll('.room-screen img');          // 0 = Início, 1..4 = capítulos
  var chapters = story.querySelectorAll('.chapter');
  var tabs = story.querySelectorAll('.rail button');
  var head = document.querySelector('.site-head');
  var wrap = story.querySelector('.wrap');

  var TV = { x: 0.149438, y: 0.130516, w: 0.70175 };       // ecrã dentro da fotografia (fração)
  var RATIO = 852 / 1600;
  var ZOOM = 0.9, STEP = 0.8;                               // em alturas de palco
  var TOTAL = ZOOM + STEP * chapters.length;                // = 4.1 (a secção mede 5.1 palcos)
  var Z = ZOOM / TOTAL, C = STEP / TOTAL;
  var g = null, shown = -1, ticking = false;

  story.classList.add('is-live');

  function measure() {
    // As alturas vêm do CSS (100svh menos o cabeçalho já encolhido): não mudam quando a barra do navegador
    // do telemóvel aparece ou desaparece, nem quando o cabeçalho encolhe. Se mudassem, a página saltava mais abaixo.
    var sh = stage.offsetHeight;
    room.style.transform = 'none'; room.style.width = '';
    var st = stage.getBoundingClientRect(), sl = slot.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    var sw = st.width, mobile = sw < 768, rtl = getComputedStyle(story).direction === 'rtl';
    var tvW, tvX, tvY, capX, capY, capW;
    if (mobile) {
      tvW = sw - 16; tvX = 8; tvY = 18;
      capX = wr.left - st.left; capW = wr.width; capY = tvY + tvW * 9 / 16 + 26;
    } else {
      capW = Math.min(380, Math.max(250, wr.width * 0.27));
      tvW = Math.min(wr.width - capW - 48, (sh - 110) * 16 / 9);
      tvY = (sh - tvW * 9 / 16) / 2 - 6;
      capW = Math.min(capW, wr.width - tvW - 40);
      if (rtl) { tvX = wr.left - st.left; capX = wr.right - st.left - capW; }      // árabe: texto à direita, TV à esquerda
      else { tvX = wr.right - st.left - tvW; capX = wr.left - st.left; }
      capY = Math.max(24, sh / 2 - 110);
    }
    var endW = tvW / TV.w, endH = endW * RATIO;
    g = {
      s0: sl.width / endW,
      dx: (tvX - TV.x * endW) - (sl.left - st.left),
      dy: (tvY - TV.y * endH) - (sl.top - st.top)
    };
    room.style.width = endW + 'px';
    story.style.setProperty('--cap-x', capX + 'px');
    story.style.setProperty('--cap-y', capY + 'px');
    story.style.setProperty('--cap-w', capW + 'px');
    paint();
  }

  function progress() {
    var span = story.offsetHeight - stage.offsetHeight;
    var top = parseFloat(getComputedStyle(stage).top) || 0;
    return span > 0 ? Math.min(1, Math.max(0, (top - story.getBoundingClientRect().top) / span)) : 0;
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function paint() {
    ticking = false;
    if (!g) return;
    var p = progress();
    var z = ease(Math.min(1, p / Z));
    var s = g.s0 + (1 - g.s0) * z;
    room.style.transform = 'translate3d(' + (g.dx * z) + 'px,' + (g.dy * z) + 'px,0) scale(' + s + ')';
    dim.style.opacity = (0.8 * z).toFixed(3);
    var fade = Math.min(1, p / (Z * 0.45));
    story.style.setProperty('--copy-o', (1 - fade).toFixed(3));
    story.style.setProperty('--copy-y', (-24 * fade).toFixed(1) + 'px');
    var zoomed = p >= Z * 0.8;
    story.classList.toggle('is-zoomed', zoomed);
    var local = (p - Z) / C;                                 // 0..4 ao longo dos capítulos
    var idx = zoomed ? Math.min(chapters.length - 1, Math.max(0, Math.floor(local))) : -1;
    for (var i = 0; i < tabs.length; i++) tabs[i].style.setProperty('--f', Math.min(1, Math.max(0, local - i)).toFixed(3));
    if (idx === shown) return;
    shown = idx;
    for (i = 0; i < shots.length; i++) shots[i].classList.toggle('is-on', i === idx + 1);
    for (i = 0; i < chapters.length; i++) {
      chapters[i].classList.toggle('is-on', i === idx);
      tabs[i].setAttribute('aria-current', i === idx ? 'true' : 'false');
    }
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(paint); } }

  for (var t = 0; t < tabs.length; t++) (function (i) {
    tabs[i].addEventListener('click', function () {
      var span = story.offsetHeight - stage.offsetHeight;
      var top = story.getBoundingClientRect().top + window.pageYOffset - (parseFloat(getComputedStyle(stage).top) || 0);
      window.scrollTo({ top: top + span * (Z + C * (i + 0.35)), behavior: 'smooth' });
    });
  })(t);

  window.addEventListener('scroll', onScroll, { passive: true });
  var lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    var w = window.innerWidth, h = window.innerHeight;
    if (w === lastW && Math.abs(h - lastH) < 120) return;
    lastW = w; lastH = h; measure();
  });
  window.addEventListener('load', measure);
  measure();
})();

/* Movimento no resto da página: cabeçalho que encolhe, realce do preço, níveis de parceiro em sequência. */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var head = document.querySelector('.site-head');
  if (head) {
    var compact = false;
    var onScroll = function () {
      var c = window.pageYOffset > (compact ? 20 : 60);       // folga para não oscilar
      if (c !== compact) { compact = c; head.classList.toggle('is-compact', c); }
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }
  if (!('IntersectionObserver' in window)) return;
  var once = function (el, ratio) {
    if (!el) return;
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { el.classList.add('is-in'); io.disconnect(); }
    }, { threshold: ratio });
    io.observe(el);
  };
  once(document.querySelector('.price.featured'), 0.6);
  var grid = document.querySelector('.partner-grid');
  if (grid) {
    // Os níveis chegam da base de dados: só sobem em sequência quando já são cartões verdadeiros.
    var arm = function () { grid.classList.add('will-rise'); once(grid, 0.25); };
    if (!grid.querySelector('.skel')) arm();
    else new MutationObserver(function (m, o) { if (grid.querySelector('.tier:not(.skel)')) { o.disconnect(); arm(); } }).observe(grid, { childList: true });
  }
})();
