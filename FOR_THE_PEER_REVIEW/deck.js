(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var stage = document.getElementById('stage');
  var counter = document.getElementById('counter');
  var prev = document.getElementById('prev');
  var next = document.getElementById('next');
  var current = 0;

  if (!slides.length) return;

  function fitStage() {
    var scale = Math.min((window.innerWidth - 64) / 1440, (window.innerHeight - 120) / 810);
    if (stage) stage.style.setProperty('--scale', String(Math.max(scale, 0.2)));
  }

  function indexFromHash() {
    var n = parseInt(window.location.hash.replace('#', ''), 10);
    return isNaN(n) ? 0 : n - 1;
  }

  function show(index) {
    current = Math.max(0, Math.min(slides.length - 1, index));
    slides.forEach(function (slide, i) {
      slide.classList.toggle('active', i === current);
    });
    if (counter) counter.textContent = current + 1 + ' / ' + slides.length;
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === slides.length - 1;
    var hash = '#' + (current + 1);
    if (window.location.hash !== hash) {
      try {
        history.replaceState(null, '', hash);
      } catch (error) {
        window.location.hash = hash;
      }
    }
  }

  if (prev) prev.addEventListener('click', function () { show(current - 1); });
  if (next) next.addEventListener('click', function () { show(current + 1); });

  window.addEventListener('keydown', function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var key = event.key;
    if (key === 'ArrowRight' || key === ' ' || key === 'PageDown') show(current + 1);
    else if (key === 'ArrowLeft' || key === 'PageUp') show(current - 1);
    else if (key === 'Home') show(0);
    else if (key === 'End') show(slides.length - 1);
    else return;
    event.preventDefault();
  });

  window.addEventListener('hashchange', function () { show(indexFromHash()); });
  window.addEventListener('resize', fitStage);

  fitStage();
  show(indexFromHash());
})();
