(function () {
  try {
    var t = localStorage.getItem('qm_theme');
    var dark =
      t === 'dark' ||
      ((!t || t === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var resolved = dark ? 'dark' : 'light';
    var bg = dark ? '#111315' : '#F6F5F1';
    document.documentElement.setAttribute('data-theme', resolved);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    if (window.QuestmarkNative && typeof window.QuestmarkNative.setTheme === 'function') {
      window.QuestmarkNative.setTheme(resolved);
    }
    if (
      window.webkit &&
      window.webkit.messageHandlers &&
      window.webkit.messageHandlers.questmark
    ) {
      window.webkit.messageHandlers.questmark.postMessage({
        type: 'theme',
        theme: resolved,
        bg: bg,
      });
    }
  } catch (e) {
    // Ignore storage/bridge init errors
  }
})();
