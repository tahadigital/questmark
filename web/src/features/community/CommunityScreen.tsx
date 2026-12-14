import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type MouseEvent,
} from 'react';
import { navigate } from '../../app/router';
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_EXAMS,
  COMMUNITY_WEB_URL,
  type CommunityCategory,
  type CommunityComment,
  type CommunityExam,
  type CommunityPost,
} from '../../core/communityConfig';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { updateSettings, useSettings } from '../../core/settings';
import { SUBJECTS, subjectsByExam } from '../../core/taxonomy/subjects';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  InfoTip,
  Modal,
  NavTile,
  PageHeader,
  Select,
  TextArea,
  TextField,
  TileGrid,
  type BadgeTone,
  type SelectOption,
} from '../../ui';
import {
  COMMUNITY_AUTHOR_MAX,
  COMMUNITY_BODY_MAX,
  COMMUNITY_BODY_MIN,
  COMMUNITY_COMMENT_MAX,
  COMMUNITY_COMMENT_MIN,
  COMMUNITY_TITLE_MAX,
  COMMUNITY_TITLE_MIN,
  CommunityApiError,
  addComment,
  createPost,
  deletePost,
  formatFileSize,
  formatRelativeTimeTr,
  getDeleteToken,
  getLikedPostIds,
  getOwnedPostIds,
  getPostDetail,
  isAbortError,
  isImageAttachment,
  isPdfAttachment,
  likePost,
  listPosts,
  markPostLikedLocally,
  removeDeleteToken,
  reportPost,
  saveDeleteToken,
  validateCommunityFile,
} from './communityClient';
import './community.css';

export interface CommunityScreenProps {
  initialCategory?: CommunityCategory | 'all';
}

const PAGE_LIMIT = 20;
const BODY_COLLAPSE_THRESHOLD = 520;

const CATEGORY_BADGE_TONE: Record<CommunityCategory, BadgeTone> = {
  blog: 'primary',
  soru: 'info',
  pdf: 'warning',
  strateji: 'violet',
};

const BODY_PLACEHOLDERS: Record<CommunityCategory, string> = {
  blog: 'Çalışma deneyimini, net artışını veya diğer YKS öğrencilerine faydalı olacak notlarını yaz…',
  soru: 'Takıldığın soruyu, kendi çözüm denemeni veya çeldirici noktasını açıkla; istersen sorunun fotoğrafını da ekle…',
  pdf: 'Paylaştığın PDF notunun kapsadığı konuları ve kimler için faydalı olduğunu kısaca özetle…',
  strateji: 'Süre yönetimi, turlama taktiği veya deneme analizi yöntemini adım adım paylaş…',
};

interface CommentSectionState {
  open: boolean;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  comments: CommunityComment[];
  draftNick: string;
  draftBody: string;
  submitting: boolean;
  formError: string | null;
}

function getAuthorInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'A';
  return trimmed[0].toLocaleUpperCase('tr-TR');
}

function buildSubjectOptions(examType: CommunityExam): SelectOption[] {
  const list: SelectOption[] = [{ value: 'Genel', label: 'Genel' }];
  if (examType === 'Genel') {
    for (const s of SUBJECTS) {
      list.push({ value: s.name, label: `${s.exam} · ${s.name}` });
    }
    return list;
  }
  const filtered = subjectsByExam(examType);
  for (const s of filtered) {
    list.push({ value: s.name, label: s.name });
  }
  return list;
}

export function CommunityScreen({ initialCategory }: CommunityScreenProps) {
  const settings = useSettings();

  // Filter & search state: null = big-tile category menu
  const [activeCategory, setActiveCategory] = useState<CommunityCategory | 'all' | null>(
    initialCategory ?? null,
  );
  const categoryFilter: CommunityCategory | 'all' = activeCategory ?? 'all';
  const [examFilter, setExamFilter] = useState<CommunityExam | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Feed state
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [expandedBodies, setExpandedBodies] = useState<Set<string>>(() => new Set());

  // Local ownership & likes
  const [ownedIds, setOwnedIds] = useState<Set<string>>(() => getOwnedPostIds());
  const [likedIds, setLikedIds] = useState<Set<string>>(() => getLikedPostIds());
  const [likingIds, setLikingIds] = useState<Set<string>>(() => new Set());

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [authorName, setAuthorName] = useState(settings.communityNickname ?? '');
  const [authorTouched, setAuthorTouched] = useState(false);
  const [postCategory, setPostCategory] = useState<CommunityCategory>(
    initialCategory && initialCategory !== 'all' ? initialCategory : 'blog',
  );
  const [postExam, setPostExam] = useState<CommunityExam>('Genel');
  const [postSubject, setPostSubject] = useState('Genel');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Per-post comments state
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommentSectionState>>({});

  // Lightbox & confirmation dialogs
  const [lightboxPost, setLightboxPost] = useState<CommunityPost | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommunityPost | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);
  const [reporting, setReporting] = useState(false);

  // Track latest request to avoid race conditions
  const activeAbortRef = useRef<AbortController | null>(null);
  const skipNextInitialLoadRef = useRef(false);

  // Sync initialCategory prop & hash changes when navigating between menu and category views
  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(initialCategory);
      if (initialCategory !== 'all') {
        setPostCategory(initialCategory);
      }
    } else if (typeof window !== 'undefined' && !window.location.hash.includes('view=all')) {
      setActiveCategory(null);
    }
  }, [initialCategory]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHash = () => {
      const h = window.location.hash;
      if (h === '#/community' || h === '#/community/') {
        setActiveCategory(null);
      } else if (h.startsWith('#/community') && h.includes('view=all')) {
        setActiveCategory('all');
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openCategory = useCallback((cat: CommunityCategory | 'all') => {
    setActiveCategory(cat);
    if (cat === 'all') {
      navigate('#/community?view=all');
    } else {
      setPostCategory(cat);
      navigate(`#/community?category=${cat}`);
    }
  }, []);

  // Sync saved nickname into composer before user edits
  useEffect(() => {
    if (!authorTouched && settings.communityNickname) {
      setAuthorName(settings.communityNickname);
    }
  }, [settings.communityNickname, authorTouched]);

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Manage object URL for selected image preview
  useEffect(() => {
    if (!selectedFile) {
      setFilePreviewUrl(null);
      return;
    }
    const validation = validateCommunityFile(selectedFile);
    if (validation.ok && validation.kind === 'image' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(selectedFile);
      setFilePreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setFilePreviewUrl(null);
    return undefined;
  }, [selectedFile]);

  const subjectOptions = useMemo(() => buildSubjectOptions(postExam), [postExam]);

  useEffect(() => {
    if (!subjectOptions.some((opt) => opt.value === postSubject)) {
      setPostSubject('Genel');
    }
  }, [subjectOptions, postSubject]);

  const loadFeed = useCallback(
    async (mode: 'initial' | 'refresh' | 'more' = 'initial', currentOffset = 0) => {
      if (mode !== 'more') {
        activeAbortRef.current?.abort();
      }
      const controller = new AbortController();
      if (mode !== 'more') {
        activeAbortRef.current = controller;
      }

      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      if (mode !== 'more') setFeedError(null);

      try {
        const res = await listPosts({
          category: categoryFilter,
          exam: examFilter,
          q: debouncedSearch,
          limit: PAGE_LIMIT,
          offset: mode === 'more' ? currentOffset : 0,
          signal: controller.signal,
        });

        if (mode === 'more') {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const merged = [...prev];
            for (const item of res.posts) {
              if (!seen.has(item.id)) merged.push(item);
            }
            return merged;
          });
        } else {
          setPosts(res.posts);
        }
        setTotal(res.total);
        setOwnedIds(getOwnedPostIds());
        setFeedError(null);
      } catch (err) {
        if (isAbortError(err)) return;
        const msg =
          err instanceof CommunityApiError
            ? err.message
            : 'Topluluk akışına şu an ulaşılamıyor. İnternet bağlantını kontrol edip tekrar dene.';
        setFeedError(msg);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [categoryFilter, examFilter, debouncedSearch],
  );

  useEffect(() => {
    if (activeCategory === null) return;
    if (skipNextInitialLoadRef.current) {
      skipNextInitialLoadRef.current = false;
      setLoading(false);
      return;
    }
    void loadFeed('initial', 0);
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadFeed, activeCategory]);

  const hasActiveFilters = examFilter !== 'all' || searchInput.trim().length > 0;

  const handleClearFilters = () => {
    setExamFilter('all');
    setSearchInput('');
    setDebouncedSearch('');
  };

  const handleOpenComposer = () => {
    setComposerOpen((prev) => {
      const next = !prev;
      if (next) {
        if (activeCategory && activeCategory !== 'all') setPostCategory(activeCategory);
        if (examFilter !== 'all') setPostExam(examFilter);
        setComposerError(null);
      }
      return next;
    });
  };

  const handlePickFile = (file: File | null) => {
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const validation = validateCommunityFile(file);
    if (!validation.ok) {
      setSelectedFile(null);
      setFileError(validation.error ?? 'Dosya yüklenemedi.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setSelectedFile(file);
    if (validation.kind === 'pdf' && postCategory === 'blog') {
      setPostCategory('pdf');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer?.files?.[0] ?? null;
    if (dropped) {
      handlePickFile(dropped);
    }
  };

  const handleExternalLinkClick = (e: MouseEvent<HTMLAnchorElement>, url: string) => {
    if (platform.kind !== 'web') {
      e.preventDefault();
      void platform.openExternal(url);
    }
  };

  const handleSubmitPost = async (e: FormEvent) => {
    e.preventDefault();
    setComposerError(null);

    const trimmedTitle = postTitle.trim();
    const trimmedBody = postBody.trim();
    const trimmedNick = authorName.trim();

    if (trimmedTitle.length < COMMUNITY_TITLE_MIN || trimmedTitle.length > COMMUNITY_TITLE_MAX) {
      setComposerError(
        `Başlık ${COMMUNITY_TITLE_MIN} ile ${COMMUNITY_TITLE_MAX} karakter arasında olmalıdır.`,
      );
      return;
    }
    if (trimmedBody.length < COMMUNITY_BODY_MIN || trimmedBody.length > COMMUNITY_BODY_MAX) {
      setComposerError(
        `İçerik ${COMMUNITY_BODY_MIN} ile ${COMMUNITY_BODY_MAX} karakter arasında olmalıdır.`,
      );
      return;
    }
    if (selectedFile) {
      const check = validateCommunityFile(selectedFile);
      if (!check.ok) {
        setFileError(check.error ?? 'Dosya doğrulanamadı.');
        return;
      }
    }

    setSubmittingPost(true);
    try {
      const created = await createPost({
        authorName: trimmedNick || 'Anonim Öğrenci',
        category: postCategory,
        examType: postExam,
        subject: postSubject || 'Genel',
        title: trimmedTitle,
        body: trimmedBody,
        file: selectedFile,
      });

      if (created.deleteToken) {
        saveDeleteToken(created.post.id, created.deleteToken);
        setOwnedIds((prev) => {
          const next = new Set(prev);
          next.add(created.post.id);
          return next;
        });
      }

      if (trimmedNick && trimmedNick !== settings.communityNickname) {
        try {
          await updateSettings({ communityNickname: trimmedNick });
        } catch {
          // non-fatal settings persistence failure
        }
      }

      setPosts((prev) => [created.post, ...prev.filter((p) => p.id !== created.post.id)]);
      setTotal((prev) => prev + 1);
      setFeedError(null);
      if (activeCategory === null) {
        skipNextInitialLoadRef.current = true;
        openCategory(postCategory);
      }

      // Reset composer fields
      setPostTitle('');
      setPostBody('');
      setSelectedFile(null);
      setFileError(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setComposerOpen(false);

      platform.haptic('success');
      toast('Paylaşımın toplulukta yayınlandı!', 'success');
    } catch (err) {
      const msg =
        err instanceof CommunityApiError
          ? err.message
          : 'Paylaşım gönderilemedi. Bağlantını kontrol edip tekrar dene.';
      setComposerError(msg);
      platform.haptic('warning');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleLike = async (post: CommunityPost) => {
    if (likingIds.has(post.id)) return;
    const prevLikes = post.likes;
    const wasLiked = likedIds.has(post.id);

    setLikingIds((prev) => new Set(prev).add(post.id));
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, likes: p.likes + 1 } : p)),
    );
    setLikedIds((prev) => new Set(prev).add(post.id));
    platform.haptic('light');

    try {
      const res = await likePost(post.id);
      markPostLikedLocally(post.id);
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likes: res.likes } : p)),
      );
    } catch (err) {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likes: prevLikes } : p)),
      );
      if (!wasLiked) {
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
      }
      const msg = err instanceof CommunityApiError ? err.message : 'Beğeni gönderilemedi.';
      toast(msg, 'error');
    } finally {
      setLikingIds((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  };

  const loadCommentsForPost = async (postId: string) => {
    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: {
        open: true,
        loading: true,
        loaded: prev[postId]?.loaded ?? false,
        error: null,
        comments: prev[postId]?.comments ?? [],
        draftNick: prev[postId]?.draftNick ?? settings.communityNickname ?? '',
        draftBody: prev[postId]?.draftBody ?? '',
        submitting: false,
        formError: null,
      },
    }));

    try {
      const detail = await getPostDetail(postId);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: {
          ...(prev[postId] ?? {
            open: true,
            draftNick: settings.communityNickname ?? '',
            draftBody: '',
            submitting: false,
            formError: null,
          }),
          loading: false,
          loaded: true,
          error: null,
          comments: detail.comments,
        },
      }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, likes: detail.post.likes, commentCount: detail.comments.length }
            : p,
        ),
      );
    } catch (err) {
      const msg =
        err instanceof CommunityApiError ? err.message : 'Yorumlar yüklenemedi.';
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: {
          ...(prev[postId] ?? {
            open: true,
            comments: [],
            draftNick: settings.communityNickname ?? '',
            draftBody: '',
            submitting: false,
            formError: null,
          }),
          loading: false,
          loaded: false,
          error: msg,
        },
      }));
    }
  };

  const handleToggleComments = (postId: string) => {
    const existing = commentsByPost[postId];
    if (existing?.open) {
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: { ...prev[postId], open: false },
      }));
      return;
    }
    if (existing?.loaded) {
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: { ...prev[postId], open: true },
      }));
      return;
    }
    void loadCommentsForPost(postId);
  };

  const handleSubmitComment = async (e: FormEvent, postId: string) => {
    e.preventDefault();
    const state = commentsByPost[postId];
    if (!state || state.submitting) return;

    const trimmedBody = state.draftBody.trim();
    const trimmedNick = state.draftNick.trim();

    if (trimmedBody.length < COMMUNITY_COMMENT_MIN || trimmedBody.length > COMMUNITY_COMMENT_MAX) {
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: {
          ...prev[postId],
          formError: `Yorum ${COMMUNITY_COMMENT_MIN} ile ${COMMUNITY_COMMENT_MAX} karakter arasında olmalıdır.`,
        },
      }));
      return;
    }

    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: { ...prev[postId], submitting: true, formError: null },
    }));

    try {
      const created = await addComment(postId, {
        authorName: trimmedNick || 'Anonim Öğrenci',
        body: trimmedBody,
      });

      if (trimmedNick && trimmedNick !== settings.communityNickname) {
        try {
          await updateSettings({ communityNickname: trimmedNick });
        } catch {
          // ignore
        }
      }

      setCommentsByPost((prev) => {
        const cur = prev[postId];
        if (!cur) return prev;
        return {
          ...prev,
          [postId]: {
            ...cur,
            submitting: false,
            loaded: true,
            formError: null,
            draftBody: '',
            comments: [...cur.comments, created],
          },
        };
      });

      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p)),
      );
      platform.haptic('success');
      toast('Yorumun eklendi.', 'success');
    } catch (err) {
      const msg =
        err instanceof CommunityApiError ? err.message : 'Yorum gönderilemedi.';
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: { ...prev[postId], submitting: false, formError: msg },
      }));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const token = getDeleteToken(deleteTarget.id);
    if (!token) {
      setDeleteTarget(null);
      toast('Bu paylaşım için silme anahtarı bulunamadı.', 'error');
      return;
    }

    setDeleting(true);
    try {
      await deletePost(deleteTarget.id, token);
      removeDeleteToken(deleteTarget.id);
      setOwnedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      setPosts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setTotal((prev) => Math.max(0, prev - 1));
      setDeleteTarget(null);
      platform.haptic('success');
      toast('Paylaşım silindi.', 'success');
    } catch (err) {
      const msg =
        err instanceof CommunityApiError ? err.message : 'Paylaşım silinemedi.';
      toast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmReport = async () => {
    if (!reportTarget) return;
    setReporting(true);
    try {
      const res = await reportPost(reportTarget.id);
      if (res.hidden) {
        setPosts((prev) => prev.filter((p) => p.id !== reportTarget.id));
        setTotal((prev) => Math.max(0, prev - 1));
        toast('Paylaşım inceleme eşiğine ulaştığı için gizlendi.', 'info');
      } else {
        toast('Bildirimin alındı, teşekkürler.', 'success');
      }
      setReportTarget(null);
    } catch (err) {
      if (err instanceof CommunityApiError && err.isConflict) {
        toast(err.message || 'Bu paylaşımı zaten bildirdin.', 'info');
        setReportTarget(null);
      } else {
        const msg =
          err instanceof CommunityApiError ? err.message : 'Bildirim gönderilemedi.';
        toast(msg, 'error');
      }
    } finally {
      setReporting(false);
    }
  };

  const toggleExpandBody = (postId: string) => {
    setExpandedBodies((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const canLoadMore = posts.length < total && !loading;
  const activeTitle =
    activeCategory === null
      ? 'Topluluk'
      : activeCategory === 'all'
        ? 'Tüm Paylaşımlar'
        : COMMUNITY_CATEGORY_LABELS[activeCategory];

  const composerSection = composerOpen ? (
    <Card glass className="qm-comm-composer qm-fade-in" data-testid="community-composer">
      <div className="qm-comm-composer-head">
        <div className="qm-comm-title-inline">
          <h2 className="qm-comm-composer-title">Yeni Paylaşım</h2>
          <InfoTip text="Hesap gerekmez. Silme anahtarı yalnızca bu cihazda saklanır." />
        </div>
        <IconButton
          icon="x"
          label="Paylaşım formunu kapat"
          onClick={() => setComposerOpen(false)}
        />
      </div>

      <form className="qm-comm-form" onSubmit={handleSubmitPost} noValidate>
        <div className="qm-comm-field-block">
          <span className="qm-field-label">Kategori</span>
          <div className="qm-chip-group" role="group" aria-label="Paylaşım kategorisi">
            {COMMUNITY_CATEGORIES.map((cat) => (
              <Chip
                key={cat}
                selected={postCategory === cat}
                onClick={() => setPostCategory(cat)}
              >
                {COMMUNITY_CATEGORY_LABELS[cat]}
              </Chip>
            ))}
          </div>
        </div>

        <div className="qm-comm-field-block">
          <span className="qm-field-label">Sınav</span>
          <div className="qm-chip-group" role="group" aria-label="Sınav türü">
            {COMMUNITY_EXAMS.map((exam) => (
              <Chip
                key={exam}
                selected={postExam === exam}
                onClick={() => setPostExam(exam)}
              >
                {exam}
              </Chip>
            ))}
          </div>
        </div>

        <div className="qm-comm-form-row">
          <TextField
            label="Takma Ad"
            placeholder="Anonim Öğrenci"
            value={authorName}
            maxLength={COMMUNITY_AUTHOR_MAX}
            onChange={(e) => {
              setAuthorTouched(true);
              setAuthorName(e.target.value);
            }}
          />
          <Select
            label="Ders"
            options={subjectOptions}
            value={postSubject}
            onChange={setPostSubject}
          />
        </div>

        <div className="qm-comm-field-block">
          <div className="qm-comm-field-head">
            <label htmlFor="qm-comm-title-input" className="qm-field-label">
              Başlık
            </label>
            <span
              className={`qm-comm-char-count tabular ${
                postTitle.trim().length > COMMUNITY_TITLE_MAX ? 'is-over' : ''
              }`}
            >
              {postTitle.trim().length}/{COMMUNITY_TITLE_MAX}
            </span>
          </div>
          <TextField
            id="qm-comm-title-input"
            placeholder="Başlık yaz"
            value={postTitle}
            maxLength={COMMUNITY_TITLE_MAX}
            required
            onChange={(e) => setPostTitle(e.target.value)}
          />
        </div>

        <div className="qm-comm-field-block">
          <div className="qm-comm-field-head">
            <label htmlFor="qm-comm-body-input" className="qm-field-label">
              İçerik
            </label>
            <span
              className={`qm-comm-char-count tabular ${
                postBody.trim().length > COMMUNITY_BODY_MAX ? 'is-over' : ''
              }`}
            >
              {postBody.trim().length}/{COMMUNITY_BODY_MAX}
            </span>
          </div>
          <TextArea
            id="qm-comm-body-input"
            rows={5}
            placeholder={BODY_PLACEHOLDERS[postCategory]}
            value={postBody}
            maxLength={COMMUNITY_BODY_MAX}
            required
            onChange={(e) => setPostBody(e.target.value)}
          />
        </div>

        {/* File Picker & Dropzone */}
        <div className="qm-comm-field-block">
          <div className="qm-comm-field-head">
            <span className="qm-field-label">Dosya</span>
            <InfoTip text="PDF en fazla 5 MB · PNG, JPEG veya WebP görsel en fazla 3 MB." />
          </div>
          {!selectedFile ? (
            <div
              className={`qm-comm-dropzone ${isDragging ? 'is-dragging' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="qm-comm-file-input"
                onChange={(e) => handlePickFile(e.target.files?.[0] ?? null)}
                aria-label="PDF veya görsel seç"
              />
              <span className="qm-comm-dropzone-icon">
                <Icon name="paperclip" size={18} />
              </span>
              <span className="qm-comm-dropzone-title">PDF veya görsel seç</span>
            </div>
          ) : (
            <div className="qm-comm-file-preview" data-testid="community-file-preview">
              <div className="qm-comm-file-preview-main">
                {filePreviewUrl ? (
                  <img
                    src={filePreviewUrl}
                    alt={selectedFile.name}
                    className="qm-comm-file-thumb"
                  />
                ) : (
                  <span className="qm-comm-file-badge">PDF</span>
                )}
                <div className="qm-comm-file-meta">
                  <span className="qm-comm-file-name">{selectedFile.name}</span>
                  <span className="qm-comm-file-size tabular">
                    {formatFileSize(selectedFile.size)}
                  </span>
                </div>
              </div>
              <IconButton
                icon="x"
                label="Dosyayı kaldır"
                onClick={() => handlePickFile(null)}
              />
            </div>
          )}
          {fileError && (
            <span className="qm-field-error" role="alert">
              {fileError}
            </span>
          )}
        </div>

        {composerError && (
          <div className="qm-comm-error-banner" role="alert">
            <span>{composerError}</span>
          </div>
        )}

        <div className="qm-comm-composer-footer">
          <Button
            variant="ghost"
            onClick={() => setComposerOpen(false)}
            disabled={submittingPost}
          >
            Vazgeç
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            loading={submittingPost}
            data-testid="community-submit-post"
          >
            {submittingPost ? 'Gönderiliyor…' : 'Paylaş'}
          </Button>
        </div>
      </form>
    </Card>
  ) : null;

  if (activeCategory === null) {
    return (
      <div className="qm-page qm-community-page" data-testid="community-screen">
        <PageHeader
          title="Topluluk"
          info="Hesap açmadan not, soru, PDF ve strateji paylaş. Silme anahtarı yalnızca bu cihazda saklanır."
          back="#/hub"
          actions={
            <div className="qm-comm-hero-actions">
              <Button
                variant="primary"
                size="sm"
                icon={composerOpen ? 'x' : 'plus'}
                onClick={handleOpenComposer}
                data-testid="community-new-post-btn"
              >
                {composerOpen ? 'Kapat' : 'Paylaş'}
              </Button>
              <a
                href={COMMUNITY_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="qm-comm-web-link qm-press"
                onClick={(e) => handleExternalLinkClick(e, COMMUNITY_WEB_URL)}
              >
                <Icon name="external-link" size={14} />
                <span>Web</span>
              </a>
            </div>
          }
        />

        {composerSection}

        <TileGrid columns={2}>
          <NavTile
            icon="globe"
            label="Tümü"
            tone="violet"
            info="Tüm topluluk paylaşımlarını tek akışta gör."
            onClick={() => openCategory('all')}
            data-testid="community-tile-all"
          />
          <NavTile
            icon="book-open"
            label="Blog"
            tone="teal"
            info="Çalışma deneyimleri ve öğrenci yazıları."
            onClick={() => openCategory('blog')}
            data-testid="community-tile-blog"
          />
          <NavTile
            icon="help-circle"
            label="Soru"
            tone="sky"
            info="Takıldığın soruları paylaş, çözüm tartış."
            onClick={() => openCategory('soru')}
            data-testid="community-tile-soru"
          />
          <NavTile
            icon="file-text"
            label="PDF Not"
            tone="amber"
            info="Ücretsiz özet PDF ve ders notları."
            onClick={() => openCategory('pdf')}
            data-testid="community-tile-pdf"
          />
          <NavTile
            icon="compass"
            label="Strateji"
            tone="rose"
            info="Süre yönetimi, turlama ve deneme taktikleri."
            onClick={() => openCategory('strateji')}
            data-testid="community-tile-strateji"
          />
        </TileGrid>
      </div>
    );
  }

  return (
    <div className="qm-page qm-community-page" data-testid="community-screen">
      <PageHeader
        title={activeTitle}
        info="Hesap açmadan not, soru ve PDF paylaş."
        back="#/community"
        actions={
          <div className="qm-comm-hero-actions">
            <Button
              variant="primary"
              size="sm"
              icon={composerOpen ? 'x' : 'plus'}
              onClick={handleOpenComposer}
              data-testid="community-new-post-btn"
            >
              {composerOpen ? 'Kapat' : 'Paylaş'}
            </Button>
            <Button
              variant="glass"
              size="sm"
              icon="refresh"
              loading={refreshing}
              onClick={() => void loadFeed('refresh', 0)}
              data-testid="community-refresh-btn"
            >
              Yenile
            </Button>
          </div>
        }
      />

      {composerSection}

      {/* Filter Bar */}
      <section className="qm-comm-filters" aria-label="Topluluk filtreleri">
        <div className="qm-comm-filter-row">
          <div className="qm-chip-group" role="group" aria-label="Sınav filtresi">
            <Chip selected={examFilter === 'all'} onClick={() => setExamFilter('all')}>
              Tümü
            </Chip>
            {COMMUNITY_EXAMS.map((exam) => (
              <Chip key={exam} selected={examFilter === exam} onClick={() => setExamFilter(exam)}>
                {exam}
              </Chip>
            ))}
          </div>

          <div className="qm-comm-search-wrap">
            <span className="qm-comm-search-icon">
              <Icon name="search" size={16} />
            </span>
            <input
              type="search"
              className="qm-comm-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Ara…"
              aria-label="Toplulukta ara"
              data-testid="community-search-input"
            />
            {searchInput.length > 0 && (
              <button
                type="button"
                className="qm-comm-search-clear"
                aria-label="Aramayı temizle"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
              >
                <Icon name="x" size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="qm-comm-filter-meta">
          <span className="tabular">
            {loading ? 'Yükleniyor…' : `${total} paylaşım`}
          </span>
          {hasActiveFilters && (
            <button type="button" className="qm-comm-clear-btn" onClick={handleClearFilters}>
              Temizle
            </button>
          )}
        </div>
      </section>

      {/* Non-blocking error banner if feed already has items */}
      {feedError && posts.length > 0 && (
        <div className="qm-comm-error-banner" role="alert">
          <span>{feedError}</span>
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onClick={() => void loadFeed('refresh', 0)}
          >
            Tekrar Dene
          </Button>
        </div>
      )}

      {/* Initial Loading Skeletons */}
      {loading && posts.length === 0 ? (
        <div className="qm-comm-feed" aria-busy="true" aria-label="Paylaşımlar yükleniyor">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="qm-comm-skeleton-card">
              <div className="qm-comm-skel-line w-35" />
              <div className="qm-comm-skel-line w-70" />
              <div className="qm-comm-skel-line w-100" />
              <div className="qm-comm-skel-line w-85" />
            </div>
          ))}
        </div>
      ) : feedError && posts.length === 0 ? (
        /* Calm Offline / Error Empty State */
        <Card data-testid="community-offline-state">
          <EmptyState
            icon="globe"
            title="Bağlantı yok"
            action={
              <Button
                variant="primary"
                icon="refresh"
                onClick={() => void loadFeed('initial', 0)}
              >
                Tekrar Dene
              </Button>
            }
          />
        </Card>
      ) : posts.length === 0 ? (
        /* No Matching Posts */
        <Card>
          <EmptyState
            icon="message"
            title={hasActiveFilters ? 'Sonuç yok' : 'Henüz paylaşım yok'}
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={handleClearFilters}>
                  Temizle
                </Button>
              ) : (
                <Button variant="primary" icon="plus" onClick={handleOpenComposer}>
                  Paylaş
                </Button>
              )
            }
          />
        </Card>
      ) : (
        /* Feed Cards */
        <div className="qm-comm-feed qm-stagger">
          {posts.map((post) => {
            const isOwned = ownedIds.has(post.id);
            const isLiked = likedIds.has(post.id);
            const isExpanded = expandedBodies.has(post.id);
            const isLongBody = post.body.length > BODY_COLLAPSE_THRESHOLD;
            const visibleBody =
              isLongBody && !isExpanded
                ? `${post.body.slice(0, BODY_COLLAPSE_THRESHOLD).trimEnd()}…`
                : post.body;
            const commentState = commentsByPost[post.id];
            const showImage = isImageAttachment(post);
            const showPdf = !showImage && isPdfAttachment(post);

            return (
              <Card
                key={post.id}
                padded={false}
                className="qm-comm-card"
                data-testid="community-post-card"
              >
                <div className="qm-comm-card-head">
                  <div className="qm-comm-author">
                    <span className="qm-comm-avatar" aria-hidden="true">
                      {getAuthorInitial(post.authorName)}
                    </span>
                    <div className="qm-comm-author-meta">
                      <span className="qm-comm-author-name">{post.authorName}</span>
                      <span className="qm-comm-timestamp">
                        {formatRelativeTimeTr(post.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="qm-comm-badges">
                    <Badge tone={CATEGORY_BADGE_TONE[post.category]}>
                      {COMMUNITY_CATEGORY_LABELS[post.category]}
                    </Badge>
                    <Badge tone="neutral">{post.examType}</Badge>
                    {post.subject && post.subject !== 'Genel' && (
                      <Badge tone="neutral">{post.subject}</Badge>
                    )}
                  </div>
                </div>

                <h3 className="qm-comm-card-title">{post.title}</h3>
                <p className="qm-comm-card-body">{visibleBody}</p>
                {isLongBody && (
                  <button
                    type="button"
                    className="qm-comm-expand-body"
                    onClick={() => toggleExpandBody(post.id)}
                  >
                    {isExpanded ? 'Daha az göster' : 'Devamını gör'}
                  </button>
                )}

                {/* Inline Image Preview with Click-to-Zoom Lightbox */}
                {showImage && post.attachmentUrl && (
                  <button
                    type="button"
                    className="qm-comm-img-btn"
                    onClick={() => setLightboxPost(post)}
                    data-testid="community-image-thumb"
                    aria-label={`${post.attachmentName ?? post.title} görselini büyüt`}
                  >
                    <div className="qm-question-img-frame">
                      <img
                        src={post.attachmentUrl}
                        alt={post.attachmentName ?? post.title}
                        loading="lazy"
                      />
                    </div>
                    <span className="qm-comm-img-zoom-pill">
                      <Icon name="zoom-in" size={13} />
                      <span>Büyüt</span>
                    </span>
                  </button>
                )}

                {/* Crisp PDF Attachment Card */}
                {showPdf && post.attachmentUrl && (
                  <div className="qm-comm-pdf-card" data-testid="community-pdf-card">
                    <div className="qm-comm-pdf-left">
                      <span className="qm-comm-pdf-icon" aria-hidden="true">
                        PDF
                      </span>
                      <div className="qm-comm-pdf-info">
                        <span className="qm-comm-pdf-name">
                          {post.attachmentName ?? 'ders-notu.pdf'}
                        </span>
                        <span className="qm-comm-pdf-meta tabular">
                          PDF Belgesi
                          {post.attachmentSize != null
                            ? ` · ${formatFileSize(post.attachmentSize)}`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <a
                      href={post.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="qm-comm-pdf-action"
                      onClick={(e) => handleExternalLinkClick(e, post.attachmentUrl!)}
                    >
                      <Icon name="download" size={14} />
                      <span>PDF Aç / İndir</span>
                    </a>
                  </div>
                )}

                {/* Card Action Bar */}
                <div className="qm-comm-card-footer">
                  <div className="qm-comm-actions-left">
                    <button
                      type="button"
                      className={`qm-comm-action-btn ${isLiked ? 'is-liked' : ''}`}
                      onClick={() => void handleLike(post)}
                      disabled={likingIds.has(post.id)}
                      aria-label={`Beğen (${post.likes})`}
                      data-testid="community-like-btn"
                    >
                      <Icon
                        name="heart"
                        size={15}
                        fill={isLiked ? 'currentColor' : 'none'}
                      />
                      <span className="tabular">{post.likes}</span>
                    </button>

                    <button
                      type="button"
                      className={`qm-comm-action-btn qm-press ${commentState?.open ? 'is-active' : ''}`}
                      onClick={() => handleToggleComments(post.id)}
                      aria-expanded={Boolean(commentState?.open)}
                      data-testid="community-comments-toggle"
                    >
                      <Icon name="message" size={15} />
                      <span>{post.category === 'soru' ? 'Çözüm' : 'Yorum'}</span>
                      <span className="tabular">({post.commentCount})</span>
                    </button>
                  </div>

                  <div className="qm-comm-actions-right">
                    <button
                      type="button"
                      className="qm-comm-action-subtle"
                      onClick={() => setReportTarget(post)}
                      data-testid="community-report-btn"
                    >
                      <Icon name="alert" size={14} />
                      <span>Bildir</span>
                    </button>

                    {isOwned && (
                      <button
                        type="button"
                        className="qm-comm-action-subtle is-danger"
                        onClick={() => setDeleteTarget(post)}
                        data-testid="community-delete-btn"
                      >
                        <Icon name="trash" size={14} />
                        <span>Sil</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Comments / Solution Discussion Drawer */}
                {commentState?.open && (
                  <div className="qm-comm-comments" data-testid="community-comments-panel">
                    {commentState.loading ? (
                      <p className="qm-comm-comment-empty">Yorumlar yükleniyor…</p>
                    ) : commentState.error ? (
                      <div className="qm-comm-error-banner" role="alert">
                        <span>{commentState.error}</span>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void loadCommentsForPost(post.id)}
                        >
                          Tekrar Dene
                        </Button>
                      </div>
                    ) : commentState.comments.length === 0 ? (
                      <p className="qm-comm-comment-empty">
                        Henüz yorum yok. İlk yanıtı veya çözüm önerisini sen yaz!
                      </p>
                    ) : (
                      <div className="qm-comm-comment-list">
                        {commentState.comments.map((cmt) => (
                          <div key={cmt.id} className="qm-comm-comment-item">
                            <div className="qm-comm-comment-head">
                              <span className="qm-comm-comment-author">{cmt.authorName}</span>
                              <span className="qm-comm-timestamp">
                                {formatRelativeTimeTr(cmt.createdAt)}
                              </span>
                            </div>
                            <p className="qm-comm-comment-body">{cmt.body}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      className="qm-comm-comment-form"
                      onSubmit={(e) => void handleSubmitComment(e, post.id)}
                      data-testid="community-comment-form"
                      noValidate
                    >
                      <TextArea
                        rows={2}
                        placeholder="Yorumunu veya çözüm yolunu yaz (hesap gerekmez)…"
                        value={commentState.draftBody}
                        maxLength={COMMUNITY_COMMENT_MAX}
                        aria-label="Yorum yaz"
                        onChange={(e) =>
                          setCommentsByPost((prev) => ({
                            ...prev,
                            [post.id]: {
                              ...prev[post.id],
                              draftBody: e.target.value,
                              formError: null,
                            },
                          }))
                        }
                      />
                      {commentState.formError && (
                        <span className="qm-field-error" role="alert">
                          {commentState.formError}
                        </span>
                      )}
                      <div className="qm-comm-comment-form-row">
                        <input
                          type="text"
                          className="qm-comm-comment-nick"
                          placeholder="Takma ad (isteğe bağlı)"
                          value={commentState.draftNick}
                          maxLength={COMMUNITY_AUTHOR_MAX}
                          aria-label="Yorum takma adı"
                          onChange={(e) =>
                            setCommentsByPost((prev) => ({
                              ...prev,
                              [post.id]: { ...prev[post.id], draftNick: e.target.value },
                            }))
                          }
                        />
                        <Button
                          type="submit"
                          size="sm"
                          variant="primary"
                          icon="send"
                          loading={commentState.submitting}
                        >
                          Gönder
                        </Button>
                      </div>
                    </form>
                  </div>
                )}
              </Card>
            );
          })}

          {canLoadMore && (
            <div className="qm-comm-load-more">
              <Button
                variant="glass"
                loading={loadingMore}
                onClick={() => void loadFeed('more', posts.length)}
              >
                Daha Fazla Yükle ({posts.length}/{total})
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Image Lightbox Modal */}
      <Modal
        open={Boolean(lightboxPost?.attachmentUrl)}
        onClose={() => setLightboxPost(null)}
        title={lightboxPost?.attachmentName ?? lightboxPost?.title ?? 'Görsel Önizleme'}
        footer={
          lightboxPost?.attachmentUrl ? (
            <>
              <Button variant="ghost" onClick={() => setLightboxPost(null)}>
                Kapat
              </Button>
              <a
                href={lightboxPost.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="qm-btn qm-btn-primary qm-btn-sm"
                onClick={(e) => handleExternalLinkClick(e, lightboxPost.attachmentUrl!)}
              >
                <Icon name="external-link" size={14} />
                <span>Yeni Sekmede Aç</span>
              </a>
            </>
          ) : undefined
        }
      >
        {lightboxPost?.attachmentUrl && (
          <div className="qm-comm-lightbox-wrap">
            <img
              src={lightboxPost.attachmentUrl}
              alt={lightboxPost.attachmentName ?? lightboxPost.title}
              className="qm-comm-lightbox-img"
            />
            {lightboxPost.attachmentSize != null && (
              <span className="qm-field-hint tabular">
                {lightboxPost.attachmentName} · {formatFileSize(lightboxPost.attachmentSize)}
              </span>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Paylaşımı Sil"
        description={`"${deleteTarget?.title ?? ''}" başlıklı paylaşım ve altındaki yorumlar kalıcı olarak silinecek.`}
        confirmLabel="Kalıcı Olarak Sil"
        cancelLabel="Vazgeç"
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      {/* Report Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(reportTarget)}
        title="Paylaşımı Bildir"
        description="Uygunsuz, kişisel bilgi içeren veya topluluk kurallarına aykırı bir içerik mi? Bildirimin inceleme sayacına eklenir."
        confirmLabel="Bildir"
        cancelLabel="Vazgeç"
        loading={reporting}
        onConfirm={() => void handleConfirmReport()}
        onCancel={() => {
          if (!reporting) setReportTarget(null);
        }}
      />
    </div>
  );
}

export default CommunityScreen;
