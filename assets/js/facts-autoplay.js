/* Автоперебор фактов: каждые 5 секунд активным становится следующий факт,
   под таблицей показывается его описание.
   Если пользователь наводит курсор / ставит фокус / кликает по факту —
   перебор останавливается и остаётся выбранный факт.
   Прокрутка страницы снимает паузу и запускает перебор заново. */
(function () {
  var facts = Array.prototype.slice.call(document.querySelectorAll('.facts .fact'));
  var texts = Array.prototype.slice.call(document.querySelectorAll('.facts-panel .fact-text'));
  if (!facts.length) return;

  var DELAY = 3000; // интервал автоперебора, мс
  var current = 0;
  var timer = null;
  var waitScroll = false;
  var lastY = window.pageYOffset || document.documentElement.scrollTop || 0;

  function show(i) {
    current = (i + facts.length) % facts.length;
    facts.forEach(function (f, k) {
      f.classList.toggle('is-active', k === current);
    });
    texts.forEach(function (t, k) {
      t.classList.toggle('is-active', k === current);
    });
  }

  function start() {
    stop();
    timer = setInterval(function () { show(current + 1); }, DELAY);
  }

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function select(i) {
    stop();
    show(i);
    waitScroll = true;
    lastY = window.pageYOffset || document.documentElement.scrollTop || 0;
  }

  facts.forEach(function (fact, i) {
    fact.addEventListener('mouseenter', function () { select(i); });
    fact.addEventListener('focus', function () { select(i); });
    fact.addEventListener('click', function () { select(i); });
  });

  window.addEventListener('scroll', function () {
    if (!waitScroll) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (Math.abs(y - lastY) < 10) return;

    waitScroll = false;

    // на тач-устройствах снимаем фокус, иначе :focus в CSS продолжит показывать старый текст
    if (document.activeElement && document.activeElement.classList &&
        document.activeElement.classList.contains('fact')) {
      document.activeElement.blur();
    }

    start();
  }, { passive: true });

  show(0);

  // Если в системе включено «уменьшить движение» — без автоперебора
  var reduce = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) start();
})();
