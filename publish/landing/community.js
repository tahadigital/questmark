/* Questmark Açık Beta Topluluk — Account-Free Live Client (CSP-Strict & XSS-Safe DOM Only) */
(function () {
  'use strict';

  var CATEGORY_META = {
    blog: { label: 'Blog / Deneyim', chipClass: 'chip-emerald' },
    soru: { label: 'Soru Paylaşımı', chipClass: 'chip-amber' },
    pdf: { label: 'PDF / Not', chipClass: 'chip-amber' },
    strateji: { label: 'Strateji', chipClass: 'chip-emerald' },
  };

  var MAX_PDF_BYTES = 5 * 1024 * 1024;
  var MAX_IMG_BYTES = 3 * 1024 * 1024;
  var TOKEN_STORAGE_KEY = 'qm_community_delete_tokens_v1';
  var LIKED_STORAGE_KEY = 'qm_community_liked_v1';
  var SAFE_FILE_PATH_RE = /^\/api\/files\/att_[a-zA-Z0-9_-]{1,80}\.(pdf|png|jpg|webp)$/;

  var API_BASE = (function () {
    if (window.QM_COMMUNITY_API_BASE) return window.QM_COMMUNITY_API_BASE.replace(/\/$/, '');
    if (window.location.protocol === 'file:') return 'https://questmark.pages.dev';
    return '';
  })();

  var state = {
    category: '',
    exam: '',
    q: '',
    limit: 15,
    offset: 0,
    total: 0,
    posts: [],
    loading: false,
    selectedCategory: 'blog',
    selectedExam: 'TYT',
    selectedFile: null,
    selectedPreviewUrl: null,
    openComments: {},
    commentsCache: {},
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function readJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  function getDeleteToken(postId) {
    var map = readJsonStorage(TOKEN_STORAGE_KEY, {});
    return typeof map[postId] === 'string' ? map[postId] : null;
  }

  function saveDeleteToken(postId, token) {
    var map = readJsonStorage(TOKEN_STORAGE_KEY, {});
    map[postId] = token;
    writeJsonStorage(TOKEN_STORAGE_KEY, map);
  }

  function removeDeleteToken(postId) {
    var map = readJsonStorage(TOKEN_STORAGE_KEY, {});
    delete map[postId];
    writeJsonStorage(TOKEN_STORAGE_KEY, map);
  }

  function isLiked(postId) {
    var map = readJsonStorage(LIKED_STORAGE_KEY, {});
    return Boolean(map[postId]);
  }

  function markLiked(postId) {
    var map = readJsonStorage(LIKED_STORAGE_KEY, {});
    map[postId] = true;
    writeJsonStorage(LIKED_STORAGE_KEY, map);
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatRelativeTime(ts) {
    var diffSec = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 1000));
    if (diffSec < 45) return 'Az önce';
    var mins = Math.floor(diffSec / 60);
    if (mins < 60) return mins + ' dk önce';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + ' sa önce';
    var days = Math.floor(hours / 24);
    if (days < 7) return days + ' gün önce';
    try {
      return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
    } catch (e) {
      return new Date(ts).toLocaleDateString();
    }
  }

  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById('qmToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('visible');
    }, 3400);
  }

  function apiUrl(path) {
    return API_BASE + path;
  }

  /**
   * Strict origin & path allowlist for attachment URLs.
   * Rejects javascript:, data:, protocol-relative, or arbitrary external URLs.
   */
  function resolveFileUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return '';
    if (SAFE_FILE_PATH_RE.test(rawUrl)) {
      return API_BASE + rawUrl;
    }
    try {
      var parsed = new URL(rawUrl, window.location.origin);
      var allowedOrigin =
        parsed.origin === window.location.origin ||
        parsed.origin === 'https://questmark.pages.dev' ||
        parsed.origin === 'https://questmark.mavie.workers.dev';
      if (allowedOrigin && SAFE_FILE_PATH_RE.test(parsed.pathname)) {
        return parsed.origin + parsed.pathname;
      }
    } catch (e) {}
    return '';
  }

  /* Lightbox */
  function openLightbox(imgSrc, caption) {
    if (!imgSrc) return;
    var backdrop = document.getElementById('qmLightbox');
    var img = document.getElementById('qmLightboxImg');
    var cap = document.getElementById('qmLightboxCaption');
    var dl = document.getElementById('qmLightboxDownload');
    if (!backdrop || !img) return;
    img.src = imgSrc;
    img.alt = caption || 'Paylaşılan soru görseli';
    if (cap) cap.textContent = caption || 'Görsel önizleme';
    if (dl) dl.href = imgSrc;
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    var backdrop = document.getElementById('qmLightbox');
    var img = document.getElementById('qmLightboxImg');
    if (!backdrop) return;
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
    if (img) img.removeAttribute('src');
  }

  function bindLightbox() {
    var backdrop = document.getElementById('qmLightbox');
    var closeBtn = document.getElementById('qmLightboxClose');
    if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
    if (backdrop) {
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) closeLightbox();
      });
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeLightbox();
    });
  }

  /* File Picker & Drag-Drop */
  function clearSelectedFile() {
    if (state.selectedPreviewUrl) {
      URL.revokeObjectURL(state.selectedPreviewUrl);
      state.selectedPreviewUrl = null;
    }
    state.selectedFile = null;
    var input = document.getElementById('postFile');
    if (input) input.value = '';
    renderFilePreview();
  }

  function handleFileSelection(file) {
    setFormStatus('', '');
    if (!file) {
      clearSelectedFile();
      return;
    }
    var nameLower = (file.name || '').toLowerCase();
    var isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');
    var isImg = /^image\/(png|jpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(nameLower);

    if (!isPdf && !isImg) {
      setFormStatus('error', 'Yalnızca PDF (≤5 MB) veya PNG/JPEG/WebP görsel (≤3 MB) ekleyebilirsin.');
      clearSelectedFile();
      return;
    }
    if (isPdf && file.size > MAX_PDF_BYTES) {
      setFormStatus('error', 'PDF dosyası 5 MB sınırını aşıyor (' + formatBytes(file.size) + ').');
      clearSelectedFile();
      return;
    }
    if (isImg && file.size > MAX_IMG_BYTES) {
      setFormStatus('error', 'Görsel dosyası 3 MB sınırını aşıyor (' + formatBytes(file.size) + ').');
      clearSelectedFile();
      return;
    }
    if (state.selectedPreviewUrl) {
      URL.revokeObjectURL(state.selectedPreviewUrl);
      state.selectedPreviewUrl = null;
    }
    state.selectedFile = file;
    if (isImg) {
      state.selectedPreviewUrl = URL.createObjectURL(file);
    }
    renderFilePreview();
  }

  function renderFilePreview() {
    var box = document.getElementById('filePreviewBox');
    if (!box) return;
    box.textContent = '';
    if (!state.selectedFile) {
      box.classList.add('is-hidden');
      return;
    }
    box.classList.remove('is-hidden');
    var f = state.selectedFile;
    if (state.selectedPreviewUrl) {
      var img = el('img', 'file-preview-thumb');
      img.src = state.selectedPreviewUrl;
      img.alt = f.name;
      box.appendChild(img);
    } else {
      box.appendChild(el('div', 'file-preview-pdf', 'PDF'));
    }
    var meta = el('div', 'file-preview-meta');
    meta.appendChild(el('div', 'file-preview-name', f.name));
    meta.appendChild(el('div', 'file-preview-size', formatBytes(f.size) + ' · Hazır'));
    box.appendChild(meta);

    var rmBtn = el('button', 'btn ghost xs', 'Kaldır');
    rmBtn.type = 'button';
    rmBtn.addEventListener('click', clearSelectedFile);
    box.appendChild(rmBtn);
  }

  function setFormStatus(type, msg) {
    var box = document.getElementById('composerStatus');
    if (!box) return;
    box.className = 'form-status' + (type ? ' ' + type : '');
    box.textContent = msg || '';
  }

  function setUploadProgress(visible, pct, label) {
    var wrap = document.getElementById('uploadProgressWrap');
    var bar = document.getElementById('uploadProgressBar');
    var text = document.getElementById('uploadProgressText');
    if (!wrap || !bar || !text) return;
    wrap.classList.toggle('visible', Boolean(visible));
    bar.value = Math.max(0, Math.min(100, pct || 0));
    text.textContent = label || '';
  }

  /* Post Submission (XHR for real upload progress) */
  function submitPost(ev) {
    ev.preventDefault();
    setFormStatus('', '');

    var authorEl = document.getElementById('postAuthor');
    var subjectEl = document.getElementById('postSubject');
    var titleEl = document.getElementById('postTitle');
    var bodyEl = document.getElementById('postBody');
    var submitBtn = document.getElementById('postSubmitBtn');

    var author = authorEl ? authorEl.value.trim() : '';
    var subject = subjectEl ? subjectEl.value : 'Genel';
    var title = titleEl ? titleEl.value.trim() : '';
    var body = bodyEl ? bodyEl.value.trim() : '';

    if (title.length < 3) {
      setFormStatus('error', 'Lütfen en az 3 karakterlik açıklayıcı bir başlık yaz.');
      if (titleEl) titleEl.focus();
      return;
    }
    if (body.length < 5) {
      setFormStatus('error', 'Lütfen paylaşım içeriğini en az 5 karakter olacak şekilde doldur.');
      if (bodyEl) bodyEl.focus();
      return;
    }

    var formData = new FormData();
    formData.append('author_name', author || 'Anonim Öğrenci');
    formData.append('category', state.selectedCategory);
    formData.append('exam_type', state.selectedExam);
    formData.append('subject', subject);
    formData.append('title', title);
    formData.append('body', body);
    if (state.selectedFile) {
      formData.append('file', state.selectedFile, state.selectedFile.name);
    }

    if (submitBtn) submitBtn.disabled = true;
    setUploadProgress(true, 10, state.selectedFile ? 'Dosya ve paylaşım yükleniyor...' : 'Paylaşım gönderiliyor...');

    var xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/api/posts'), true);
    xhr.upload.onprogress = function (pEv) {
      if (pEv.lengthComputable) {
        var pct = Math.round((pEv.loaded / pEv.total) * 90);
        setUploadProgress(true, pct, 'Yükleniyor... %' + pct);
      }
    };
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (submitBtn) submitBtn.disabled = false;
      var data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch (e) {}

      if (xhr.status >= 200 && xhr.status < 300 && data && data.post) {
        setUploadProgress(true, 100, 'Yayınlandı!');
        if (data.deleteToken) {
          saveDeleteToken(data.post.id, data.deleteToken);
        }
        if (titleEl) titleEl.value = '';
        if (bodyEl) bodyEl.value = '';
        updateCounters();
        clearSelectedFile();
        setFormStatus('success', 'Paylaşımın canlı yayında! Bu tarayıcıdan dilediğin zaman silebilirsin.');
        showToast('Paylaşım herkese açık olarak yayınlandı.');
        setTimeout(function () { setUploadProgress(false, 0, ''); }, 900);

        state.offset = 0;
        loadPosts(false);
      } else {
        setUploadProgress(false, 0, '');
        var errMsg = (data && data.error) ? data.error : 'Paylaşım gönderilemedi (HTTP ' + xhr.status + '). Lütfen tekrar dene.';
        setFormStatus('error', errMsg);
      }
    };
    xhr.onerror = function () {
      if (submitBtn) submitBtn.disabled = false;
      setUploadProgress(false, 0, '');
      setFormStatus('error', 'Sunucuya bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.');
    };
    xhr.send(formData);
  }

  /* Feed Fetching */
  function loadPosts(append) {
    if (state.loading) return;
    state.loading = true;
    var listEl = document.getElementById('postList');
    var loadMoreBtn = document.getElementById('loadMoreBtn');

    if (!append && listEl) {
      listEl.textContent = '';
      listEl.appendChild(el('div', 'feed-loading', 'Paylaşımlar yükleniyor...'));
    }
    if (loadMoreBtn) loadMoreBtn.disabled = true;

    var params = new URLSearchParams();
    if (state.category) params.set('category', state.category);
    if (state.exam) params.set('exam', state.exam);
    if (state.q) params.set('q', state.q);
    params.set('limit', String(state.limit));
    params.set('offset', String(state.offset));

    fetch(apiUrl('/api/posts?' + params.toString()))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        state.loading = false;
        var incoming = Array.isArray(data.posts) ? data.posts : [];
        state.total = Number(data.total || 0);
        if (append) {
          state.posts = state.posts.concat(incoming);
        } else {
          state.posts = incoming;
        }
        renderFeed();
        updateStats();
      })
      .catch(function () {
        state.loading = false;
        if (listEl) {
          listEl.textContent = '';
          var box = el('div', 'feed-empty');
          box.appendChild(el('p', '', 'Topluluk akışı yüklenirken geçici bir bağlantı sorunu oluştu.'));
          var retryBtn = el('button', 'btn secondary small', 'Tekrar Dene');
          retryBtn.type = 'button';
          retryBtn.addEventListener('click', function () { loadPosts(false); });
          box.appendChild(retryBtn);
          listEl.appendChild(box);
        }
      });
  }

  function updateStats() {
    var totalEl = document.getElementById('statTotalPosts');
    if (totalEl) totalEl.textContent = String(state.total);
    var countBadge = document.getElementById('feedCountBadge');
    if (countBadge) countBadge.textContent = state.total + ' paylaşım';
  }

  /* XSS-Safe Post Card Builder */
  function buildPostCard(post) {
    var card = el('article', 'post-card');
    card.dataset.postId = post.id;

    var metaTop = el('div', 'post-meta-top');
    var badges = el('div', 'post-badges');
    var catInfo = CATEGORY_META[post.category] || { label: post.category, chipClass: 'chip-neutral' };
    badges.appendChild(el('span', 'chip ' + catInfo.chipClass, catInfo.label));
    if (post.examType && post.examType !== 'Genel') {
      badges.appendChild(el('span', 'chip chip-neutral', post.examType));
    }
    if (post.subject && post.subject !== 'Genel') {
      badges.appendChild(el('span', 'chip chip-neutral', post.subject));
    }
    if (post.id === 'seed-welcome-beta') {
      badges.appendChild(el('span', 'chip chip-emerald', 'Geliştirici Notu'));
    }
    metaTop.appendChild(badges);

    var authorRow = el('div', 'post-author-row');
    authorRow.appendChild(el('span', 'post-author-name', post.authorName || post.author_name || 'Anonim Öğrenci'));
    authorRow.appendChild(el('span', '', '·'));
    authorRow.appendChild(el('span', '', formatRelativeTime(post.createdAt || post.created_at)));
    metaTop.appendChild(authorRow);
    card.appendChild(metaTop);

    card.appendChild(el('h3', 'post-title', post.title));
    card.appendChild(el('p', 'post-body', post.body));

    var att = post.attachment;
    if (att && att.url) {
      var fullUrl = resolveFileUrl(att.url);
      if (fullUrl && att.mime && att.mime.indexOf('image/') === 0) {
        var imgWrap = el('div', 'post-image-wrap');
        var img = el('img');
        img.src = fullUrl;
        img.alt = att.name || post.title;
        img.loading = 'lazy';
        imgWrap.appendChild(img);
        imgWrap.addEventListener('click', function () {
          openLightbox(fullUrl, (att.name || 'Görsel') + ' (' + formatBytes(att.size) + ')');
        });
        card.appendChild(imgWrap);
      } else if (fullUrl && att.mime === 'application/pdf') {
        var pdfCard = el('div', 'post-pdf-card');
        var pdfLeft = el('div', 'post-pdf-left');
        pdfLeft.appendChild(el('div', 'post-pdf-icon', 'PDF'));
        var pdfInfo = el('div', 'file-preview-meta');
        pdfInfo.appendChild(el('div', 'post-pdf-name', att.name || 'belge.pdf'));
        pdfInfo.appendChild(el('div', 'post-pdf-sub', 'PDF Belgesi · ' + formatBytes(att.size)));
        pdfLeft.appendChild(pdfInfo);
        pdfCard.appendChild(pdfLeft);

        var dlLink = el('a', 'btn secondary xs', 'PDF İndir');
        dlLink.href = fullUrl;
        dlLink.target = '_blank';
        dlLink.rel = 'noopener noreferrer';
        pdfCard.appendChild(dlLink);
        card.appendChild(pdfCard);
      }
    }

    var actions = el('div', 'post-actions');
    var leftActions = el('div', 'post-actions-left');
    var rightActions = el('div', 'post-actions-right');

    var liked = isLiked(post.id);
    var likeBtn = el('button', 'action-pill' + (liked ? ' liked' : ''));
    likeBtn.type = 'button';
    var likeCountSpan = el('span', '', '♥ ' + (post.likes || 0));
    likeBtn.appendChild(likeCountSpan);
    likeBtn.addEventListener('click', function () {
      likeBtn.disabled = true;
      fetch(apiUrl('/api/posts/' + encodeURIComponent(post.id) + '/like'), { method: 'POST' })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          likeBtn.disabled = false;
          if (typeof res.likes === 'number') {
            post.likes = res.likes;
            likeCountSpan.textContent = '♥ ' + res.likes;
            markLiked(post.id);
            likeBtn.classList.add('liked');
          }
        })
        .catch(function () { likeBtn.disabled = false; });
    });
    leftActions.appendChild(likeBtn);

    var isOpen = Boolean(state.openComments[post.id]);
    var commentBtn = el('button', 'action-pill' + (isOpen ? ' active' : ''));
    commentBtn.type = 'button';
    var commentCountSpan = el('span', '', 'Yorumlar (' + (post.commentCount || 0) + ')');
    commentBtn.appendChild(commentCountSpan);
    leftActions.appendChild(commentBtn);

    var deleteToken = getDeleteToken(post.id);
    if (deleteToken) {
      var delBtn = el('button', 'btn danger-soft xs', 'Sil');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        if (!window.confirm('Bu paylaşımı ve varsa ek dosyasını kalıcı olarak silmek istiyor musun?')) return;
        delBtn.disabled = true;
        fetch(apiUrl('/api/posts/' + encodeURIComponent(post.id)), {
          method: 'DELETE',
          headers: { 'X-Delete-Token': deleteToken },
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (res.ok) {
              removeDeleteToken(post.id);
              state.posts = state.posts.filter(function (p) { return p.id !== post.id; });
              state.total = Math.max(0, state.total - 1);
              renderFeed();
              updateStats();
              showToast('Paylaşım kalıcı olarak silindi.');
            } else {
              delBtn.disabled = false;
              showToast((res.d && res.d.error) || 'Paylaşım silinemedi.');
            }
          })
          .catch(function () {
            delBtn.disabled = false;
            showToast('Silme isteği sırasında bağlantı hatası oluştu.');
          });
      });
      rightActions.appendChild(delBtn);
    }

    var reportBtn = el('button', 'action-pill subtle', 'Bildir');
    reportBtn.type = 'button';
    reportBtn.addEventListener('click', function () {
      if (!window.confirm('Uygunsuz veya spam içerik olarak bildirmek istiyor musun?')) return;
      reportBtn.disabled = true;
      fetch(apiUrl('/api/posts/' + encodeURIComponent(post.id) + '/report'), { method: 'POST' })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (res.ok) {
            showToast(res.d && res.d.hidden ? 'Paylaşım inceleme için gizlendi.' : 'Bildirimin alındı. Teşekkürler.');
            if (res.d && res.d.hidden) {
              state.posts = state.posts.filter(function (p) { return p.id !== post.id; });
              renderFeed();
            }
          } else {
            showToast((res.d && res.d.error) || 'Bildirim gönderilemedi.');
          }
        })
        .catch(function () {
          reportBtn.disabled = false;
          showToast('Bildirim sırasında bağlantı hatası oluştu.');
        });
    });
    rightActions.appendChild(reportBtn);

    actions.appendChild(leftActions);
    actions.appendChild(rightActions);
    card.appendChild(actions);

    var drawer = el('div', 'comments-drawer' + (isOpen ? ' open' : ''));
    var commentsContainer = el('div', 'comment-list');
    drawer.appendChild(commentsContainer);

    var commentForm = el('form', 'comment-form');
    var formRow = el('div', 'comment-form-row');
    var nameInput = el('input', 'qm-input');
    nameInput.type = 'text';
    nameInput.maxLength = 48;
    nameInput.placeholder = 'Adın (isteğe bağlı)';
    var bodyInput = el('input', 'qm-input');
    bodyInput.type = 'text';
    bodyInput.maxLength = 2000;
    bodyInput.required = true;
    bodyInput.placeholder = 'Çözümünü veya yorumunu yaz...';
    var sendBtn = el('button', 'btn small', 'Gönder');
    sendBtn.type = 'submit';
    formRow.appendChild(nameInput);
    formRow.appendChild(bodyInput);
    formRow.appendChild(sendBtn);
    commentForm.appendChild(formRow);

    function renderCommentsIntoDrawer(comments) {
      commentsContainer.textContent = '';
      if (!comments || comments.length === 0) {
        commentsContainer.appendChild(el('div', 'comment-item', 'Henüz yorum yok. İlk çözümü sen yazabilirsin.'));
        return;
      }
      comments.forEach(function (c) {
        var item = el('div', 'comment-item');
        var head = el('div', 'comment-head');
        head.appendChild(el('strong', '', c.authorName || c.author_name || 'Anonim Öğrenci'));
        head.appendChild(el('span', '', formatRelativeTime(c.createdAt || c.created_at)));
        item.appendChild(head);
        item.appendChild(el('p', 'comment-body', c.body));
        commentsContainer.appendChild(item);
      });
    }

    function fetchComments() {
      commentsContainer.textContent = '';
      commentsContainer.appendChild(el('div', 'comment-item', 'Yorumlar yükleniyor...'));
      fetch(apiUrl('/api/posts/' + encodeURIComponent(post.id)))
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var list = Array.isArray(data.comments) ? data.comments : [];
          state.commentsCache[post.id] = list;
          post.commentCount = list.length;
          commentCountSpan.textContent = 'Yorumlar (' + list.length + ')';
          renderCommentsIntoDrawer(list);
        })
        .catch(function () {
          commentsContainer.textContent = '';
          commentsContainer.appendChild(el('div', 'comment-item', 'Yorumlar yüklenemedi.'));
        });
    }

    commentBtn.addEventListener('click', function () {
      var nowOpen = !drawer.classList.contains('open');
      state.openComments[post.id] = nowOpen;
      drawer.classList.toggle('open', nowOpen);
      commentBtn.classList.toggle('active', nowOpen);
      if (nowOpen) {
        if (state.commentsCache[post.id]) {
          renderCommentsIntoDrawer(state.commentsCache[post.id]);
        } else {
          fetchComments();
        }
      }
    });

    if (isOpen) {
      if (state.commentsCache[post.id]) {
        renderCommentsIntoDrawer(state.commentsCache[post.id]);
      } else {
        fetchComments();
      }
    }

    commentForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = bodyInput.value.trim();
      if (text.length < 2) return;
      sendBtn.disabled = true;
      fetch(apiUrl('/api/posts/' + encodeURIComponent(post.id) + '/comments'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author_name: nameInput.value.trim() || 'Anonim Öğrenci',
          body: text,
        }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          sendBtn.disabled = false;
          if (res.ok && res.d && res.d.comment) {
            bodyInput.value = '';
            var list = (state.commentsCache[post.id] || []).concat([res.d.comment]);
            state.commentsCache[post.id] = list;
            post.commentCount = list.length;
            commentCountSpan.textContent = 'Yorumlar (' + list.length + ')';
            renderCommentsIntoDrawer(list);
            showToast('Yorumun eklendi.');
          } else {
            showToast((res.d && res.d.error) || 'Yorum gönderilemedi.');
          }
        })
        .catch(function () {
          sendBtn.disabled = false;
          showToast('Yorum gönderilirken bağlantı hatası oluştu.');
        });
    });

    drawer.appendChild(commentForm);
    card.appendChild(drawer);
    return card;
  }

  function renderFeed() {
    var listEl = document.getElementById('postList');
    var loadMoreWrap = document.getElementById('loadMoreWrap');
    var loadMoreBtn = document.getElementById('loadMoreBtn');
    if (!listEl) return;

    listEl.textContent = '';
    if (!state.posts.length) {
      var empty = el('div', 'feed-empty');
      empty.appendChild(el('p', '', 'Bu filtreye uygun paylaşım bulunamadı. İlk paylaşımı formdan hemen ekleyebilirsin.'));
      listEl.appendChild(empty);
    } else {
      state.posts.forEach(function (post) {
        listEl.appendChild(buildPostCard(post));
      });
    }

    if (loadMoreWrap && loadMoreBtn) {
      var hasMore = state.posts.length < state.total;
      loadMoreWrap.classList.toggle('is-hidden', !hasMore);
      loadMoreBtn.disabled = false;
    }
  }

  function updateCounters() {
    var titleEl = document.getElementById('postTitle');
    var titleCnt = document.getElementById('titleCounter');
    var bodyEl = document.getElementById('postBody');
    var bodyCnt = document.getElementById('bodyCounter');
    if (titleEl && titleCnt) titleCnt.textContent = titleEl.value.length + ' / 140';
    if (bodyEl && bodyCnt) bodyCnt.textContent = bodyEl.value.length + ' / 6000';
  }

  function init() {
    bindLightbox();

    document.querySelectorAll('[data-composer-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedCategory = btn.getAttribute('data-composer-cat') || 'blog';
        document.querySelectorAll('[data-composer-cat]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    document.querySelectorAll('[data-composer-exam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedExam = btn.getAttribute('data-composer-exam') || 'Genel';
        document.querySelectorAll('[data-composer-exam]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    var titleEl = document.getElementById('postTitle');
    var bodyEl = document.getElementById('postBody');
    if (titleEl) titleEl.addEventListener('input', updateCounters);
    if (bodyEl) bodyEl.addEventListener('input', updateCounters);
    updateCounters();

    var fileInput = document.getElementById('postFile');
    var dropzone = document.getElementById('fileDropzone');
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        handleFileSelection(fileInput.files && fileInput.files[0]);
      });
    }
    if (dropzone) {
      ['dragenter', 'dragover'].forEach(function (evt) {
        dropzone.addEventListener(evt, function (e) {
          e.preventDefault();
          dropzone.classList.add('drag-over');
        });
      });
      ['dragleave', 'drop'].forEach(function (evt) {
        dropzone.addEventListener(evt, function (e) {
          e.preventDefault();
          dropzone.classList.remove('drag-over');
        });
      });
      dropzone.addEventListener('drop', function (e) {
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) handleFileSelection(files[0]);
      });
    }

    var form = document.getElementById('composerForm');
    if (form) form.addEventListener('submit', submitPost);

    document.querySelectorAll('[data-filter-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.category = btn.getAttribute('data-filter-cat') || '';
        state.offset = 0;
        document.querySelectorAll('[data-filter-cat]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        loadPosts(false);
      });
    });

    document.querySelectorAll('[data-filter-exam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.exam = btn.getAttribute('data-filter-exam') || '';
        state.offset = 0;
        document.querySelectorAll('[data-filter-exam]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        loadPosts(false);
      });
    });

    var searchInput = document.getElementById('feedSearch');
    var searchTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          state.q = searchInput.value.trim();
          state.offset = 0;
          loadPosts(false);
        }, 260);
      });
    }

    var refreshBtn = document.getElementById('feedRefreshBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        state.offset = 0;
        loadPosts(false);
      });
    }
    var loadMoreBtn = document.getElementById('loadMoreBtn');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        state.offset = state.posts.length;
        loadPosts(true);
      });
    }

    loadPosts(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
