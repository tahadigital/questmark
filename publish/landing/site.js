/* Questmark Landing Interactivity — CSP-strict, XSS-safe (textContent only) */
(function () {
  'use strict';

  var SAFE_FILE_PATH_RE = /^\/api\/files\/att_[a-zA-Z0-9_-]{1,80}\.(pdf|png|jpg|webp)$/;

  function detectPlatform() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var platform = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '').toLowerCase();
    if (ua.indexOf('android') !== -1) return 'android';
    if (ua.indexOf('iphone') !== -1 || ua.indexOf('ipad') !== -1 || (platform === 'macintel' && navigator.maxTouchPoints > 1)) {
      return 'ios';
    }
    if (platform.indexOf('mac') !== -1 || ua.indexOf('mac os') !== -1) return 'macos';
    return 'web';
  }

  function applyPlatformHints() {
    var detected = detectPlatform();
    var dlBtn = document.getElementById('primaryDownloadBtn');
    var hint = document.getElementById('platformHint');
    var cards = document.querySelectorAll('[data-platform-card]');

    if (dlBtn) {
      if (detected === 'macos') dlBtn.textContent = 'macOS için İndir';
      else if (detected === 'android') dlBtn.textContent = 'Android için İndir';
      else dlBtn.textContent = 'İndir';
    }

    if (hint) {
      if (detected === 'macos') {
        hint.textContent = 'macOS algılandı · Apple Silicon DMG, Android APK ve Web hazır · v4.0';
      } else if (detected === 'android') {
        hint.textContent = 'Android algılandı · Doğrudan APK, macOS ve Web hazır · v4.0';
      } else if (detected === 'ios') {
        hint.textContent = 'iOS / iPadOS algılandı · Safari ile Web / PWA olarak Ana Ekrana Ekle · v4.0';
      } else {
        hint.textContent = 'macOS, Android ve Web için hazır · Ücretsiz & Hesapsız · v4.0';
      }
    }

    var recommendedCard = detected === 'ios' ? 'web' : detected;
    cards.forEach(function (card) {
      var match = card.getAttribute('data-platform-card') === recommendedCard;
      card.classList.toggle('is-recommended', match);
    });
  }

  function bindStageTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-stage-tab]'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('[data-stage-panel]'));
    if (!tabs.length) return;

    function activate(targetTab) {
      var key = targetTab.getAttribute('data-stage-tab');
      tabs.forEach(function (t) {
        var active = t === targetTab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.setAttribute('tabindex', active ? '0' : '-1');
      });
      panels.forEach(function (p) {
        p.classList.toggle('active', p.getAttribute('data-stage-panel') === key);
      });
    }

    tabs.forEach(function (tab, idx) {
      tab.addEventListener('click', function () {
        activate(tab);
      });
      tab.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          var next = tabs[(idx + 1) % tabs.length];
          activate(next);
          next.focus();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          var prev = tabs[(idx - 1 + tabs.length) % tabs.length];
          activate(prev);
          prev.focus();
        }
      });
    });
  }

  function bindDemoChoices() {
    var choices = document.querySelectorAll('[data-demo-choice]');
    choices.forEach(function (btn) {
      btn.addEventListener('click', function () {
        choices.forEach(function (other) {
          var isSelected = other === btn;
          other.classList.toggle('active', isSelected);
          other.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        });
      });
    });
  }

  function bindInstantsQuiz() {
    var fb = document.getElementById('instantsFeedback');
    var buttons = document.querySelectorAll('[data-instant-pick]');
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!fb) return;
        buttons.forEach(function (other) {
          other.classList.toggle('is-selected', other === btn);
        });
        var pick = btn.getAttribute('data-instant-pick');
        fb.classList.remove('is-correct', 'is-trap');
        if (pick === 'false') {
          fb.classList.add('is-correct');
          fb.textContent = "Doğru! f(x) = x³ için f'(0) = 0 olsa da işaret değişmediğinden ekstremum yoktur.";
        } else {
          fb.classList.add('is-trap');
          fb.textContent = "ÖSYM tuzağı: f'(x₀) = 0 tek başına yetmez, türevin işaret değiştirmesi gerekir.";
        }
      });
    });
  }

  function bindMiniCalculator() {
    var netIn = document.getElementById('miniTytNet');
    var obpIn = document.getElementById('miniObp');
    var out = document.getElementById('miniTytScore');
    if (!netIn || !obpIn || !out) return;

    function update() {
      var net = Math.max(0, Math.min(120, parseFloat(netIn.value) || 0));
      var diploma = Math.max(50, Math.min(100, parseFloat(obpIn.value) || 85));
      var placed = 100 + net * 3.333 + diploma * 0.6;
      out.textContent = placed.toFixed(1).replace('.', ',') + ' puan';
    }

    netIn.addEventListener('input', update);
    obpIn.addEventListener('input', update);
    update();
  }

  function loadStageCommunity() {
    var rails = document.getElementById('stageCommunityRails');
    if (!rails) return;

    var apiBase = window.location.protocol === 'file:' ? 'https://questmark.pages.dev' : '';
    var catNames = { blog: 'Blog', soru: 'Soru', pdf: 'PDF Not', strateji: 'Strateji' };

    fetch(apiBase + '/api/posts?limit=3')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !Array.isArray(data.posts) || !data.posts.length) return;
        rails.textContent = '';

        data.posts.slice(0, 3).forEach(function (post) {
          var tile = document.createElement('a');
          tile.className = 'stage-tile';
          tile.href = '/topluluk';

          var tag = document.createElement('span');
          var isAmber = post.category === 'soru' || post.category === 'pdf';
          tag.className = 'stage-tile-tag' + (isAmber ? ' amber' : '');
          var examLabel = post.examType && post.examType !== 'Genel' ? ' · ' + post.examType : '';
          tag.textContent = (catNames[post.category] || 'Paylaşım') + examLabel;

          var title = document.createElement('strong');
          title.textContent = post.title || 'Topluluk paylaşımı';

          var meta = document.createElement('span');
          meta.className = 'tile-meta';
          var hasSafeAtt = post.attachment && typeof post.attachment.url === 'string' && SAFE_FILE_PATH_RE.test(post.attachment.url);
          var attSuffix = hasSafeAtt ? ' · Ekli' : '';
          meta.textContent = (post.authorName || 'Anonim') + ' · ♥ ' + (post.likes || 0) + attSuffix;

          tile.appendChild(tag);
          tile.appendChild(title);
          tile.appendChild(meta);
          rails.appendChild(tile);
        });
      })
      .catch(function () {});
  }

  function init() {
    applyPlatformHints();
    bindStageTabs();
    bindDemoChoices();
    bindInstantsQuiz();
    bindMiniCalculator();
    loadStageCommunity();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
