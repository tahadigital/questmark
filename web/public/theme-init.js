(function () {
  try {
    var root = document.documentElement;
    var t = localStorage.getItem('qm_theme');
    var dark =
      t === 'dark' ||
      ((!t || t === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var resolved = dark ? 'dark' : 'light';

    var accent = localStorage.getItem('qm_accent') || 'teal';
    var motionPref = localStorage.getItem('qm_motion') || 'full';
    var prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var motion = motionPref === 'off' ? 'off' : motionPref === 'reduced' ? 'reduced' : prefersReduced ? 'off' : 'full';
    var colorful = localStorage.getItem('qm_colorful') !== 'false';
    var textSize = localStorage.getItem('qm_text_size') === 'l' ? 'l' : 'm';

    var rawHash = (window.location.hash || '').replace(/^#/, '');
    var path = rawHash.split('?')[0].replace(/\/+$/, '') || '/review';
    var section = 'review';
    if (path === '/account/personalize') {
      section = 'personalize';
    } else if (
      path === '/account/settings' ||
      path.indexOf('/account/settings/') === 0 ||
      path === '/settings'
    ) {
      section = 'settings';
    } else if (path === '/account' || path.indexOf('/account/') === 0) {
      section = 'account';
    } else if (
      path === '/capture' ||
      path === '/scan' ||
      path.indexOf('/scan/') === 0 ||
      path === '/scanner' ||
      path.indexOf('/scanner/') === 0
    ) {
      section = 'add';
    } else if (
      path === '/hub' ||
      path === '/curriculum' ||
      path === '/planner' ||
      path === '/play' ||
      path === '/tools' ||
      path === '/community' ||
      path === '/books' ||
      path.indexOf('/books/') === 0
    ) {
      section = 'tools';
    } else if (path === '/vault' || path.indexOf('/vault/') === 0) {
      section = 'vault';
    }

    var lightBgs = {
      review: '#E2F2EE',
      vault: '#E5E8FA',
      add: '#FAF0DC',
      tools: '#EDE5FA',
      account: '#FAE6EA',
      personalize: '#E2F1FA',
      settings: '#E6ECF2',
    };
    var darkBgs = {
      review: '#0B1918',
      vault: '#0F1224',
      add: '#1B130B',
      tools: '#151024',
      account: '#1D1015',
      personalize: '#0B1622',
      settings: '#10161E',
    };
    var bg = colorful
      ? (dark ? darkBgs[section] : lightBgs[section]) || (dark ? '#0B1918' : '#E2F2EE')
      : dark
        ? '#0D1117'
        : '#EEEBE2';

    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-section', section);
    root.setAttribute('data-accent', accent);
    root.setAttribute('data-motion', motion);
    root.setAttribute('data-colorful', String(colorful));
    root.setAttribute('data-text-size', textSize);
    if (motion === 'off') {
      root.setAttribute('data-reduce-motion', 'true');
    }
    root.style.backgroundColor = bg;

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
