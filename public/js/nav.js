/**
 * Mobilnavigation: hamburger + panel.
 * Bez tego skryptu menu pozostaje widoczne (progressive enhancement: panel
 * jest ukrywany tylko przez CSS, gdy .nav-toggle jest dostępny — patrz <html class="no-js">).
 */
(function () {
  'use strict';

  var toggle = document.getElementById('nav-toggle');
  var panel = document.getElementById('site-menu');
  if (!toggle || !panel) return;

  var body = document.body;
  var mq = window.matchMedia('(max-width: 980px)');

  function isOpen() {
    return toggle.getAttribute('aria-expanded') === 'true';
  }

  function setOpen(open, returnFocus) {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Luk menu' : 'Åbn menu');
    body.classList.toggle('menu-open', open);
    if (!open && returnFocus) toggle.focus();
  }

  toggle.addEventListener('click', function () {
    setOpen(!isOpen());
  });

  // Zamknij po kliknięciu w link (nawigacja) — bez przeszkadzania w otwieraniu w nowej karcie.
  panel.addEventListener('click', function (event) {
    var link = event.target.closest ? event.target.closest('a') : null;
    if (link) setOpen(false);
  });

  // Escape zamyka i wraca fokus na przycisk.
  document.addEventListener('keydown', function (event) {
    if ((event.key === 'Escape' || event.key === 'Esc') && isOpen()) {
      setOpen(false, true);
    }
  });

  // Klik poza panelem zamyka menu.
  document.addEventListener('click', function (event) {
    if (!isOpen()) return;
    if (panel.contains(event.target) || toggle.contains(event.target)) return;
    setOpen(false);
  });

  // Powrót do desktopu: zawsze zamknięte, żeby nie zostawał stan "menu-open".
  function syncViewport() {
    if (!mq.matches && isOpen()) setOpen(false);
    if (!mq.matches) body.classList.remove('menu-open');
  }

  if (mq.addEventListener) mq.addEventListener('change', syncViewport);
  else if (mq.addListener) mq.addListener(syncViewport);

  window.addEventListener('resize', syncViewport, { passive: true });
  syncViewport();
})();
