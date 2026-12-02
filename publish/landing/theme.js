/* Questmark Theme Controller — Synchronous init to prevent FOUC (CSP-strict external script) */
(function () {
  'use strict';

  var STORAGE_KEY = 'qm_site_theme';

  function applyTheme(theme) {
    var mode = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', mode === 'light' ? '#fbfbfd' : '#000000');
    }
    var btn = document.getElementById('themeToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', mode === 'light' ? 'true' : 'false');
      btn.setAttribute('title', mode === 'light' ? 'Karanlık temaya geç' : 'Aydınlık temaya geç');
    }
  }

  var initial = 'dark';
  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      initial = saved;
    }
  } catch (e) {}

  applyTheme(initial);

  function bindToggle() {
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    applyTheme(document.documentElement.getAttribute('data-theme') || initial);
    btn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      var next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (e) {}
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindToggle);
  } else {
    bindToggle();
  }
})();
