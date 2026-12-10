/*
  FX SLIDER — полноэкранная галерея из мульти-имедж поля CMS.

  Разметка (Webflow Designer):
    .fx-marquee > .fx-track > .fx-list (Collection List, источник — мульти-имедж)
                                > .fx-item > img
  CSS лежит в Head страницы шаблона (.fx-marquee … object-fit: contain).

  Поведение: один слайд на ширину .fx-marquee, автопереключение по кругу,
  перетаскивание с доводкой до ближайшего слайда, клик по левой/правой
  половине — назад/вперёд, стрелки клавиатуры. Всё движение идёт через одну
  экспоненциальную доводку pos → target, поэтому любой переход одинаково плавный.

  Кольцо: список клонируется (столько раз, чтобы справа и слева всегда был
  сосед), позиция считается в слайдах и заворачивается по модулю N — стыка нет
  ни вперёд, ни назад.

  Ширина слайда — доля ширины .fx-marquee: атрибут data-fx-slide на .fx-marquee
  (0.7 = текущий слайд 70%, по 15% с краёв видны соседи; 1 = слайд во всю
  ширину, как раньше). Без атрибута — SLIDE.

  Промежуток между картинками — атрибут data-fx-gap (в px) на .fx-marquee,
  без атрибута — GAP. Делается внутренним отступом слайда, картинка (contain)
  просто отступает от соседей; геометрия ленты не меняется.

  Файл хостится на GitHub Pages, потому что длинный скрипт, вставленный руками
  в Custom Code, дважды доезжал до сайта с вырезанными кусками.
*/
(function () {
  var DELAY = 5;   // секунд до автопереключения
  var EASE = 6;    // скорость доводки: больше — быстрее
  var SLIDE = 0.7; // доля ширины блока под текущий слайд, остаток — края соседей
  var GAP = 20;    // промежуток между картинками, px

  function init(box) {
    var track = box.querySelector('.fx-track');
    var list = track && track.querySelector('.fx-list');
    if (!list) return;
    var N = list.querySelectorAll('.fx-item').length;
    if (!N) return;

    var frac = parseFloat(box.getAttribute('data-fx-slide'));
    if (!(frac > 0 && frac <= 1)) frac = SLIDE;

    // текущий слайд стоит на индексе 1..N, слева от него — сосед, справа — ещё
    // один: нужно не меньше N + 2 слайдов в ленте
    do {
      var copy = list.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      track.appendChild(copy);
    } while (track.querySelectorAll('.fx-item').length < N + 2);
    var items = track.querySelectorAll('.fx-item');

    var gap = parseFloat(box.getAttribute('data-fx-gap'));
    if (!(gap >= 0)) gap = GAP;
    for (var g = 0; g < items.length; g++) {
      items[g].style.boxSizing = 'border-box';
      items[g].style.padding = '0 ' + gap / 2 + 'px';
    }

    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ease = reduce ? 1000 : EASE;

    box.tabIndex = 0;

    // ширина слайда = доля ширины блока; off — отступ, центрирующий текущий
    var w, off;
    function resize() {
      var bw = box.clientWidth;
      w = bw * frac;
      off = (bw - w) / 2;
      box.style.setProperty('--fx-w', w + 'px');
    }
    resize();
    new ResizeObserver(resize).observe(box);

    var pos = 0, target = 0, idle = 0, last = null;
    var drag = null, moved = false;

    function wrap(i) { return ((i % N) + N) % N; }

    function go(i) {
      target = i;
      idle = 0;
      // заранее грузим текущий слайд и по два соседа с каждой стороны во всех копиях
      for (var k = -2; k <= 2; k++) {
        for (var j = wrap(i + k); j < items.length; j += N) {
          var img = items[j].querySelector('img');
          if (img) img.loading = 'eager';
        }
      }
    }
    go(0);

    function side(e) {
      var r = box.getBoundingClientRect();
      return e.clientX < r.left + r.width / 2 ? -1 : 1;
    }

    box.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x0: e.clientX, pos0: pos, lx: e.clientX, lt: e.timeStamp, vel: 0 };
      moved = false;
    });

    box.addEventListener('pointermove', function (e) {
      if (!drag) {
        var s = side(e);
        box.classList.toggle('is-left', s < 0);
        box.classList.toggle('is-right', s > 0);
        return;
      }
      if (e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0;
      if (!moved) {
        if (Math.abs(dx) < 5) return;   // мелкое дрожание — ещё клик
        moved = true;
        box.setPointerCapture(e.pointerId);
        box.classList.add('is-dragging');
      }
      pos = drag.pos0 - dx / w;
      var dt = (e.timeStamp - drag.lt) / 1000;
      if (dt > 0) drag.vel = -(e.clientX - drag.lx) / w / dt;   // слайдов в секунду
      drag.lx = e.clientX;
      drag.lt = e.timeStamp;
    });

    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (moved) {
        var vel = e.timeStamp - drag.lt < 100 ? drag.vel : 0;
        var from = Math.round(drag.pos0);
        var to = Math.round(pos + vel * 0.2);
        if (to === from && Math.abs(vel) > 0.5) to = from + (vel > 0 ? 1 : -1);
        go(to);
      } else if (e.type === 'pointerup') {
        go(target + side(e));   // клик: левая половина — назад, правая — вперёд
      }
      drag = null;
      box.classList.remove('is-dragging');
    }
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);

    // клики внутри слайдера только листают
    box.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
    }, true);
    box.addEventListener('dragstart', function (e) { e.preventDefault(); });

    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft')  { e.preventDefault(); go(target - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(target + 1); }
    });

    function tick(t) {
      // меню шрифтов (fx-menu.js) открыто — галерея стоит; время паузы не копится в idle
      if (document.documentElement.hasAttribute('data-fx-paused')) {
        last = t;
        requestAnimationFrame(tick);
        return;
      }
      if (last !== null) {
        var dt = Math.min((t - last) / 1000, 0.1);
        if (!(drag && moved)) {
          pos += (target - pos) * (1 - Math.exp(-dt * ease));
          if (Math.abs(target - pos) < 0.0005) pos = target;
          if (!reduce) {
            idle += dt;
            if (idle >= DELAY) go(target + 1);
          }
        }
        // wrap(pos - 1) + 1 ∈ [1, N + 1): слева от текущего всегда есть сосед
        track.style.transform = 'translate3d(' + (off - (wrap(pos - 1) + 1) * w) + 'px, 0, 0)';
      }
      last = t;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function boot() {
    document.querySelectorAll('.fx-marquee').forEach(init);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
