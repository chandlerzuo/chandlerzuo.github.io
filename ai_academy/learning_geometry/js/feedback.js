/* feedback.js: the "✉️ Send feedback" button (site footer, the grown-ups page, the privacy page and the teachers' index).
 * Fills every empty [data-feedback] element with a button that opens the reader's own mail app (a mailto: link
 * built at click time) and an "or write to …" line for browsers without one. Nothing is sent from the page, and
 * the address never appears in the HTML source (it is put together here from parts).
 * Strings go through js/i18n/<code>.js `ui` (keyed by the English text) when that file is loaded.
 * In the iOS app (window.GEO_APP) there is no button: the app has its own, behind the parental gate.
 * Empty [data-feedback-address] elements (the privacy page) get the address as plain text, also in the app.
 * js/game.js loads this file for its footer; GeoFeedback.mount() fills elements added later.
 */
(function () {
  'use strict';
  if (window.GeoFeedback) { window.GeoFeedback.mount(); return; }
  const IN_APP = !!(window.GEO_APP && typeof window.GEO_APP === 'object');
  const address = () => ['learning.geometry.feedback', 'gmail.com'].join('@');
  const t = (en, vars) => {
    const u = window.GEO_I18N && window.GEO_I18N.ui; let s = (u && u[en]) || en;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  };
  const lang = () => (window.GEO_I18N && window.GEO_I18N.lang) || document.documentElement.lang || 'en';

  /** The mailto: URL: a translated subject, a short outline to fill in, and the page, language and browser. */
  function url() {
    const body = [t('What happened, or what would you like?'), '', '', '---',
      'Page: ' + location.pathname, 'Language: ' + lang(), 'Browser: ' + navigator.userAgent].join('\n');
    return 'mailto:' + address() + '?subject=' + encodeURIComponent(t('Learning Geometry feedback')) + '&body=' + encodeURIComponent(body);
  }
  // Tests replace GeoFeedback.navigate to record the URL, so a headless browser never hands mailto: to the OS.
  function open() { window.GeoFeedback.navigate(url()); }

  /** Fills `el` (or every empty [data-feedback] element) once. data-feedback="big" is the larger button. */
  function mount(el) {
    for (const e of document.querySelectorAll('[data-feedback-address]')) if (!e.textContent) e.textContent = address();
    if (IN_APP) return;
    const els = el ? [el] : [...document.querySelectorAll('[data-feedback]')];
    for (const e of els) {
      if (e.dataset.fbDone) continue;
      e.dataset.fbDone = '1'; e.classList.add('fb', e.dataset.feedback === 'big' ? 'fb-big' : 'fb-small');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fb-btn'; b.textContent = t('✉️ Send feedback');
      b.onclick = open;
      const or = document.createElement('span'); or.className = 'fb-or';
      const [before, after] = t('or write to {email}').split('{email}');
      const a = document.createElement('span'); a.className = 'fb-addr'; a.textContent = address();
      or.append(before || '', a, after || '');
      e.append(b, ' ', or);
    }
  }
  window.GeoFeedback = { mount, open, url, address, navigate: (u) => { location.href = u; } };
  mount();
})();
