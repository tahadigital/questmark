import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import {
  countActiveFilters,
  decodeFilter,
  defaultPriorityOf,
  encodeDeckOptions,
  encodeFilter,
  matchesFilter,
} from '../../core/db/query';
import { Denemeler, ErrorLog, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { useSettings } from '../../core/settings';
import {
  ERROR_TYPE_LABELS,
  INTENT_LABELS,
  PRIORITY_LABELS,
  UNDERSTANDING_LABELS,
} from '../../core/taxonomy/labels';
import { SUBJECTS, subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { DAY_MS } from '../../core/time';
import type { DeckFilter, DeckOptions, Priority, Question } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  FilterSheet,
  Icon,
  IconButton,
  Tabs,
} from '../../ui';
import { computeAnalytics } from './analytics';
import { AnalyticsView } from './AnalyticsView';
import { DenemeList } from './DenemeList';
import { QuestionDetail } from './QuestionDetail';
import { QuestionGrid } from './QuestionGrid';
import { QuestionList } from './QuestionList';
import { collectGoldenRules } from '../../core/goldenRules';
import './vault.css';

export type VaultTab = 'questions' | 'analytics' | 'denemeler';
type SortKey = 'newest' | 'most_stuck' | 'priority' | 'due' | 'subject' | 'deneme_no';

const PRIORITY_RANK: Record<Priority, number> = {
  acil: 0,
  yuksek: 1,
  normal: 2,
  dusuk: 3,
};

const SUBJECT_ORDER = new Map<string, number>(SUBJECTS.map((s) => [s.id, s.order]));

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = () => setDesktop(mq.matches);
    setDesktop(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return desktop;
}

export interface VaultScreenProps {
  initialTab?: VaultTab;
  encodedFilter?: string;
  initialView?: 'grid' | 'list';
}

export function VaultScreen({
  initialTab = 'questions',
  encodedFilter,
  initialView = 'grid',
}: VaultScreenProps) {
  const settings = useSettings();
  const isDesktop = useIsDesktop();

  const [tab, setTab] = useState<VaultTab>(initialTab);
  const [view, setView] = useState<'grid' | 'list'>(initialView);
  const [sort, setSort] = useState<SortKey>('newest');
  const [filter, setFilter] = useState<DeckFilter>(() => decodeFilter(encodedFilter));
  const [searchInput, setSearchInput] = useState<string>(() => decodeFilter(encodedFilter).text ?? '');
  const [filterOpen, setFilterOpen] = useState(false);

  // Desktop master-detail & bulk multi-select state
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Sync props when route changes
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (encodedFilter !== undefined) {
      const decoded = decodeFilter(encodedFilter);
      setFilter(decoded);
      setSearchInput(decoded.text ?? '');
    }
  }, [encodedFilter]);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  // Debounce search input 150ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilter((prev) => {
        const nextText = searchInput.trim() || undefined;
        if ((prev.text || undefined) === nextText) return prev;
        return { ...prev, text: nextText };
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Live data from IndexedDB
  const allQuestions = useLiveQuery(() => db.questions.toArray(), [], []) ?? [];
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const reviewLogs = useLiveQuery(() => db.reviewLogs.toArray(), [], []) ?? [];
  const errorLogs = useLiveQuery(() => ErrorLog.all(), [], []) ?? [];
  const aiCache = useLiveQuery(() => db.aiCache.toArray(), [], []) ?? [];

  const goldenRulesCount = useMemo(
    () => collectGoldenRules(allQuestions, aiCache).length,
    [allQuestions, aiCache],
  );

  const now = Date.now();

  const denemeNameMap = useMemo(
    () => new Map<string, string>(denemeler.map((d) => [d.id, `${d.name}${d.publisher ? ` ${d.publisher}` : ''}`])),
    [denemeler],
  );
  const denemeShortNameMap = useMemo(
    () => new Map<string, string>(denemeler.map((d) => [d.id, d.name])),
    [denemeler],
  );

  // Analytics snapshot
  const snapshot = useMemo(
    () => computeAnalytics(allQuestions, reviewLogs, errorLogs, denemeler, now),
    [allQuestions, reviewLogs, errorLogs, denemeler, now],
  );

  // Filter & Sort questions
  const filteredQuestions = useMemo(() => {
    const ctx = {
      now,
      priorityOf: (q: Question) => defaultPriorityOf(q, now),
      denemeNameById: denemeNameMap,
    };
    const matched = allQuestions.filter((q) => matchesFilter(q, filter, ctx));

    return matched.sort((a, b) => {
      switch (sort) {
        case 'most_stuck':
          return b.stuckCount - a.stuckCount || b.srs.lapses - a.srs.lapses || b.createdAt - a.createdAt;
        case 'priority': {
          const pa = PRIORITY_RANK[ctx.priorityOf(a)];
          const pb = PRIORITY_RANK[ctx.priorityOf(b)];
          return pa - pb || a.srs.due - b.srs.due;
        }
        case 'due':
          return a.srs.due - b.srs.due;
        case 'subject': {
          const oa = SUBJECT_ORDER.get(a.subjectId) ?? 999;
          const ob = SUBJECT_ORDER.get(b.subjectId) ?? 999;
          return oa - ob || (a.topicId ?? '').localeCompare(b.topicId ?? '');
        }
        case 'deneme_no': {
          const da = a.denemeId ? (denemeShortNameMap.get(a.denemeId) ?? 'ZZZ') : 'ZZZ';
          const dbName = b.denemeId ? (denemeShortNameMap.get(b.denemeId) ?? 'ZZZ') : 'ZZZ';
          return da.localeCompare(dbName, 'tr-TR') || (a.questionNo ?? 9999) - (b.questionNo ?? 9999);
        }
        case 'newest':
        default:
          return b.createdAt - a.createdAt;
      }
    });
  }, [allQuestions, filter, sort, now, denemeNameMap, denemeShortNameMap]);

  // Keep desktop master-detail activeId valid
  useEffect(() => {
    if (!activeId) return;
    if (!filteredQuestions.some((q) => q.id === activeId)) {
      setActiveId(null);
    }
  }, [filteredQuestions, activeId]);

  const countForFilterSheet = useCallback(
    async (f: DeckFilter) => {
      const ctx = {
        now: Date.now(),
        priorityOf: (q: Question) => defaultPriorityOf(q),
        denemeNameById: denemeNameMap,
      };
      return allQuestions.filter((q) => matchesFilter(q, f, ctx)).length;
    },
    [allQuestions, denemeNameMap],
  );

  const handleTabChange = (nextTab: VaultTab) => {
    setTab(nextTab);
    if (nextTab === 'questions') {
      const ef = encodeFilter(filter);
      navigate(`#/vault${ef ? `?f=${ef}&view=${view}` : `?view=${view}`}`, { replace: true });
    } else if (nextTab === 'analytics') {
      navigate('#/vault/analytics', { replace: true });
    } else {
      navigate('#/vault/denemeler', { replace: true });
    }
  };

  const applyFilter = (next: DeckFilter) => {
    setFilter(next);
    setSearchInput(next.text ?? '');
    const ef = encodeFilter(next);
    if (tab === 'questions') {
      navigate(`#/vault${ef ? `?f=${ef}&view=${view}` : `?view=${view}`}`, { replace: true });
    }
  };

  const handleOpenQuestion = (q: Question, _shiftKey: boolean) => {
    if (isDesktop) {
      setActiveId((prev) => (prev === q.id ? null : q.id));
    } else {
      navigate(`#/vault/q/${q.id}`);
    }
  };

  const handleToggleSelect = (id: string, shiftKey: boolean) => {
    setSelectMode(true);
    const idx = filteredQuestions.findIndex((q) => q.id === id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedIdx !== null && idx >= 0) {
        const start = Math.min(lastSelectedIdx, idx);
        const end = Math.max(lastSelectedIdx, idx);
        for (let i = start; i <= end; i++) {
          next.add(filteredQuestions[i].id);
        }
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    if (idx >= 0) setLastSelectedIdx(idx);
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setLastSelectedIdx(null);
  };

  // Bulk actions
  const handleBulkBookmark = async () => {
    const ids = Array.from(selectedIds);
    await Promise.all(ids.map((id) => Questions.update(id, { bookmarked: 1 })));
    toast(`${ids.length} soru kitap seçkisine eklendi`, 'success');
    exitSelectMode();
  };

  const handleBulkReview = () => {
    const selectedQs = filteredQuestions.filter((q) => selectedIds.has(q.id));
    if (selectedQs.length === 0) return;
    const subjectIds = Array.from(new Set(selectedQs.map((q) => q.subjectId)));
    const topicIds = Array.from(new Set(selectedQs.map((q) => q.topicId).filter((t): t is string => Boolean(t))));
    const opts: DeckOptions = {
      mode: 'cram',
      filter: {
        ...filter,
        subjectIds,
        ...(topicIds.length > 0 && topicIds.length <= 12 ? { topicIds } : {}),
      },
      limit: Math.max(selectedQs.length, 30),
      shuffle: false,
      blindSpotInjection: false,
      timer: 'stopwatch',
    };
    navigate(`#/review/session?o=${encodeDeckOptions(opts)}`);
  };

  const handleBulkBook = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    navigate(`#/books/new?ids=${ids.join(',')}`);
  };

  const handleBulkArchive = async () => {
    const ids = Array.from(selectedIds);
    await Promise.all(ids.map((id) => Questions.update(id, { archived: 1 })));
    toast(`${ids.length} soru arşivlendi`, 'info');
    exitSelectMode();
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    await Promise.all(ids.map((id) => Questions.softDelete(id)));
    setBulkDeleteOpen(false);
    toast(`${ids.length} soru silindi`, 'info');
    exitSelectMode();
  };

  // Build removable active filter chips
  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; remove: () => void }[] = [];
    filter.exams?.forEach((ex) =>
      chips.push({
        key: `exam-${ex}`,
        label: ex,
        remove: () =>
          applyFilter({
            ...filter,
            exams: filter.exams?.filter((e) => e !== ex),
          }),
      }),
    );
    filter.subjectIds?.forEach((sid) =>
      chips.push({
        key: `subj-${sid}`,
        label: subjectById(sid)?.short ?? sid,
        remove: () =>
          applyFilter({
            ...filter,
            subjectIds: filter.subjectIds?.filter((s) => s !== sid),
          }),
      }),
    );
    filter.topicIds?.forEach((tid) =>
      chips.push({
        key: `top-${tid}`,
        label: topicById(tid)?.name ?? tid,
        remove: () =>
          applyFilter({
            ...filter,
            topicIds: filter.topicIds?.filter((t) => t !== tid),
          }),
      }),
    );
    filter.intents?.forEach((intent) =>
      chips.push({
        key: `int-${intent}`,
        label: INTENT_LABELS[intent],
        remove: () =>
          applyFilter({
            ...filter,
            intents: filter.intents?.filter((i) => i !== intent),
          }),
      }),
    );
    filter.errorTypes?.forEach((et) =>
      chips.push({
        key: `err-${et}`,
        label: ERROR_TYPE_LABELS[et],
        remove: () =>
          applyFilter({
            ...filter,
            errorTypes: filter.errorTypes?.filter((e) => e !== et),
          }),
      }),
    );
    filter.priorities?.forEach((p) =>
      chips.push({
        key: `pri-${p}`,
        label: `Öncelik: ${PRIORITY_LABELS[p]}`,
        remove: () =>
          applyFilter({
            ...filter,
            priorities: filter.priorities?.filter((x) => x !== p),
          }),
      }),
    );
    filter.understandings?.forEach((u) =>
      chips.push({
        key: `u-${u}`,
        label: UNDERSTANDING_LABELS[u],
        remove: () =>
          applyFilter({
            ...filter,
            understandings: filter.understandings?.filter((x) => x !== u),
          }),
      }),
    );
    filter.denemeIds?.forEach((did) =>
      chips.push({
        key: `den-${did}`,
        label: denemeShortNameMap.get(did) ?? 'Deneme',
        remove: () =>
          applyFilter({
            ...filter,
            denemeIds: filter.denemeIds?.filter((x) => x !== did),
          }),
      }),
    );
    if (filter.bookmarkedOnly) {
      chips.push({
        key: 'bookmarked',
        label: 'Kitap Seçkisi',
        remove: () => applyFilter({ ...filter, bookmarkedOnly: undefined }),
      });
    }
    if (filter.favoritesOnly) {
      chips.push({
        key: 'fav',
        label: 'Favoriler',
        remove: () => applyFilter({ ...filter, favoritesOnly: undefined }),
      });
    }
    if (filter.minLapses && filter.minLapses > 0) {
      chips.push({
        key: 'leech',
        label: `Kronik Hata (≥${filter.minLapses})`,
        remove: () => applyFilter({ ...filter, minLapses: undefined }),
      });
    }
    if (filter.addedWithinDays && filter.addedWithinDays > 0) {
      chips.push({
        key: 'days',
        label: `Son ${filter.addedWithinDays} gün`,
        remove: () => applyFilter({ ...filter, addedWithinDays: undefined }),
      });
    }
    return chips;
  }, [filter, denemeShortNameMap]);

  const activeFilterCount = countActiveFilters(filter);
  const showBackupBanner =
    snapshot.totals.questions >= 5 &&
    settings.backupReminderDays > 0 &&
    (settings.lastBackupAt === null ||
      now - settings.lastBackupAt > settings.backupReminderDays * DAY_MS);

  const daysSinceBackup =
    settings.lastBackupAt !== null ? Math.floor((now - settings.lastBackupAt) / DAY_MS) : null;

  return (
    <div className="qm-page">
      <header className="qm-page-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="qm-page-title">Soru Kasası</h1>
          <p className="qm-page-subtitle">
            {snapshot.totals.questions} aktif soru · {snapshot.totals.stuckOpen} açık takılma ·{' '}
            {snapshot.denemeGroups.length} deneme
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" size="sm" icon="book" onClick={() => navigate('#/books/new')}>
            Kitap Oluştur
          </Button>
          <Button variant="primary" size="sm" icon="plus" onClick={() => navigate('#/capture')}>
            Soru Ekle
          </Button>
        </div>
      </header>

      {showBackupBanner && (
        <div className="qm-backup-banner">
          <span>
            {daysSinceBackup !== null
              ? `Son yedek ${daysSinceBackup} gün önce alındı — sorularını .qmark yedeğiyle güvenceye al.`
              : 'Soruların yalnızca bu cihazda saklanır — düzenli .qmark yedeği almayı unutma.'}
          </span>
          <Button variant="secondary" size="sm" icon="download" onClick={() => navigate('#/settings')}>
            Yedekle
          </Button>
        </div>
      )}

      <div className="qm-vault-nav-row">
        <Tabs
          value={tab}
          onChange={handleTabChange}
          items={[
            { value: 'questions', label: 'Sorular', count: snapshot.totals.questions },
            { value: 'analytics', label: 'Analiz', count: snapshot.weakTopics.length || undefined },
            { value: 'denemeler', label: 'Denemeler', count: snapshot.denemeGroups.length },
          ]}
          className="qm-vault-tabs"
        />

        <div className="qm-vault-v2-links" role="navigation" aria-label="Çalışma araçları">
          <button
            type="button"
            className="qm-vault-pill-link is-amber"
            onClick={() => navigate('#/vault/rules')}
            data-testid="vault-nav-rules"
          >
            <Icon name="award" size={15} />
            <span>Altın Kurallar</span>
            {goldenRulesCount > 0 && (
              <Badge tone="warning" className="tabular">
                {goldenRulesCount}
              </Badge>
            )}
          </button>
          <button
            type="button"
            className="qm-vault-pill-link"
            onClick={() => navigate('#/vault/map')}
            data-testid="vault-nav-map"
          >
            <Icon name="map" size={15} />
            <span>Müfredat &amp; Plan</span>
          </button>
        </div>
      </div>

      <div style={{ marginTop: 'var(--space-4)' }}>
        {tab === 'questions' && (
          <>
            {/* Search & Controls */}
            <div className="qm-vault-toolbar">
              <div className="qm-vault-search-wrap">
                <span className="qm-vault-search-icon">
                  <Icon name="search" size={18} />
                </span>
                <input
                  type="search"
                  className="qm-vault-search-input"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Konu, not, etiket, kaynak veya deneme ara..."
                  aria-label="Sorularda ara"
                />
                {searchInput && (
                  <button
                    type="button"
                    className="qm-vault-search-clear"
                    aria-label="Aramayı temizle"
                    onClick={() => setSearchInput('')}
                  >
                    <Icon name="x" size={15} />
                  </button>
                )}
              </div>

              <div className="qm-vault-controls">
                <Button
                  variant={activeFilterCount > 0 ? 'primary' : 'secondary'}
                  size="sm"
                  icon="filter"
                  onClick={() => setFilterOpen(true)}
                >
                  Filtre
                  {activeFilterCount > 0 && (
                    <Badge tone="neutral" style={{ marginLeft: 2 }}>
                      {activeFilterCount}
                    </Badge>
                  )}
                </Button>

                <select
                  aria-label="Sıralama"
                  className="qm-vault-sort-select"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                >
                  <option value="newest">Yeni → Eski</option>
                  <option value="most_stuck">En Çok Takılınan</option>
                  <option value="priority">Öncelik</option>
                  <option value="due">Tekrar Vadesi</option>
                  <option value="subject">Ders</option>
                  <option value="deneme_no">Deneme + Soru No</option>
                </select>

                <IconButton
                  surface
                  icon={view === 'grid' ? 'list' : 'grid'}
                  label={view === 'grid' ? 'Liste görünümüne geç' : 'Kart ızgarasına geç'}
                  onClick={() => setView((v) => (v === 'grid' ? 'list' : 'grid'))}
                />

                <Button
                  variant={selectMode ? 'primary' : 'secondary'}
                  size="sm"
                  icon="check"
                  onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                >
                  {selectMode ? 'Seçimi Bitir' : 'Seç'}
                </Button>
              </div>
            </div>

            {/* Active Filter Chips */}
            {activeFilterChips.length > 0 && (
              <div className="qm-active-chips">
                {activeFilterChips.map((chip) => (
                  <Chip key={chip.key} selected onRemove={chip.remove}>
                    {chip.label}
                  </Chip>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => applyFilter({})}
                >
                  Tümünü Temizle
                </Button>
              </div>
            )}

            {/* Master–Detail Layout (Desktop >= 900px) */}
            <div className={`qm-vault-split ${isDesktop && activeId ? 'has-detail' : ''}`}>
              <div>
                {filteredQuestions.length === 0 ? (
                  <Card>
                    <EmptyState
                      icon={activeFilterCount > 0 || filter.text ? 'search' : 'vault'}
                      title={
                        activeFilterCount > 0 || filter.text
                          ? 'Eşleşen soru bulunamadı'
                          : 'Kasan henüz boş'
                      }
                      description={
                        activeFilterCount > 0 || filter.text
                          ? 'Filtreleri gevşeterek veya aramayı temizleyerek tüm soruları görebilirsin.'
                          : 'İlk yanlış veya beğendiğin soruyu ekleyerek kişisel soru kasanı oluştur.'
                      }
                      action={
                        activeFilterCount > 0 || filter.text ? (
                          <Button variant="secondary" onClick={() => applyFilter({})}>
                            Filtreleri Temizle
                          </Button>
                        ) : (
                          <Button variant="primary" icon="plus" onClick={() => navigate('#/capture')}>
                            İlk Soruyu Ekle
                          </Button>
                        )
                      }
                    />
                  </Card>
                ) : view === 'grid' ? (
                  <QuestionGrid
                    questions={filteredQuestions}
                    denemeNames={denemeShortNameMap}
                    now={now}
                    selectedIds={selectedIds}
                    selectMode={selectMode}
                    activeId={isDesktop ? activeId : null}
                    compactCols={Boolean(isDesktop && activeId)}
                    onOpen={handleOpenQuestion}
                    onToggleSelect={handleToggleSelect}
                  />
                ) : (
                  <QuestionList
                    questions={filteredQuestions}
                    denemeNames={denemeShortNameMap}
                    now={now}
                    selectedIds={selectedIds}
                    selectMode={selectMode}
                    activeId={isDesktop ? activeId : null}
                    onOpen={handleOpenQuestion}
                    onToggleSelect={handleToggleSelect}
                  />
                )}

                {/* Bulk Actions Floating Bar */}
                {selectMode && (
                  <div className="qm-bulk-bar" role="region" aria-label="Toplu işlemler">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <strong className="tabular">{selectedIds.size} soru seçildi</strong>
                      <button
                        type="button"
                        className="qm-bulk-btn"
                        onClick={() => {
                          if (selectedIds.size === filteredQuestions.length) {
                            setSelectedIds(new Set());
                          } else {
                            setSelectedIds(new Set(filteredQuestions.map((q) => q.id)));
                          }
                        }}
                      >
                        {selectedIds.size === filteredQuestions.length ? 'Seçimi Kaldır' : 'Tümünü Seç'}
                      </button>
                    </div>

                    <div className="qm-bulk-actions">
                      <button
                        type="button"
                        className="qm-bulk-btn"
                        disabled={selectedIds.size === 0}
                        onClick={handleBulkBookmark}
                      >
                        <Icon name="bookmark" size={14} />
                        Kitaba Ekle
                      </button>
                      <button
                        type="button"
                        className="qm-bulk-btn primary"
                        disabled={selectedIds.size === 0}
                        onClick={handleBulkReview}
                      >
                        <Icon name="play" size={14} />
                        Seçilenlerle Tekrar Et
                      </button>
                      <button
                        type="button"
                        className="qm-bulk-btn primary"
                        disabled={selectedIds.size === 0}
                        onClick={handleBulkBook}
                      >
                        <Icon name="book" size={14} />
                        Seçilenlerden Kitap Oluştur
                      </button>
                      <button
                        type="button"
                        className="qm-bulk-btn"
                        disabled={selectedIds.size === 0}
                        onClick={handleBulkArchive}
                      >
                        <Icon name="archive" size={14} />
                        Arşivle
                      </button>
                      <button
                        type="button"
                        className="qm-bulk-btn danger"
                        disabled={selectedIds.size === 0}
                        onClick={() => setBulkDeleteOpen(true)}
                      >
                        <Icon name="trash" size={14} />
                        Sil
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop Right Master–Detail Panel */}
              {isDesktop && activeId && (
                <aside className="qm-vault-detail-pane" aria-label="Soru detayı">
                  <QuestionDetail
                    questionId={activeId}
                    embedded
                    onClose={() => setActiveId(null)}
                    onDeleted={() => setActiveId(null)}
                  />
                </aside>
              )}
            </div>
          </>
        )}

        {tab === 'analytics' && <AnalyticsView snapshot={snapshot} />}

        {tab === 'denemeler' && (
          <DenemeList groups={snapshot.denemeGroups} trends={snapshot.denemeTrends} />
        )}
      </div>

      {/* Shared FilterSheet */}
      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filter}
        onChange={applyFilter}
        counts={countForFilterSheet}
      />

      {/* Bulk Delete Confirm */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`${selectedIds.size} soruyu sil`}
        description="Seçilen sorular kasadan kaldırılacak. Devam etmek istiyor musun?"
        confirmLabel="Sil"
        danger
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
}
