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
  NavTile,
  PageHeader,
  Sheet,
  TileGrid,
} from '../../ui';
import { computeAnalytics } from './analytics';
import { AnalyticsView } from './AnalyticsView';
import { DenemeList } from './DenemeList';
import { QuestionDetail } from './QuestionDetail';
import { QuestionGrid } from './QuestionGrid';
import { QuestionList } from './QuestionList';
import './vault.css';

export type VaultTab = 'questions' | 'analytics' | 'denemeler';
type SortKey = 'newest' | 'most_stuck' | 'priority' | 'due' | 'subject' | 'deneme_no';

const SORT_LABELS: Record<SortKey, string> = {
  newest: 'En Yeni',
  most_stuck: 'En Çok Takılınan',
  priority: 'Öncelik',
  due: 'Tekrar Vadesi',
  subject: 'Ders',
  deneme_no: 'Deneme No',
};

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

  const [view, setView] = useState<'grid' | 'list'>(initialView);
  const [sort, setSort] = useState<SortKey>('newest');
  const [filter, setFilter] = useState<DeckFilter>(() => decodeFilter(encodedFilter));
  const [searchInput, setSearchInput] = useState<string>(() => decodeFilter(encodedFilter).text ?? '');
  const [filterOpen, setFilterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [createDenemeOpen, setCreateDenemeOpen] = useState(false);

  // Desktop master-detail & bulk multi-select state
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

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

  const applyFilter = (next: DeckFilter) => {
    setFilter(next);
    setSearchInput(next.text ?? '');
    const ef = encodeFilter(next);
    if (initialTab === 'questions') {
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
    toast(`${ids.length} soru seçkiye eklendi`, 'success');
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
        remove: () => applyFilter({ ...filter, exams: filter.exams?.filter((e) => e !== ex) }),
      }),
    );
    filter.subjectIds?.forEach((sid) =>
      chips.push({
        key: `subj-${sid}`,
        label: subjectById(sid)?.short ?? sid,
        remove: () =>
          applyFilter({ ...filter, subjectIds: filter.subjectIds?.filter((s) => s !== sid) }),
      }),
    );
    filter.topicIds?.forEach((tid) =>
      chips.push({
        key: `top-${tid}`,
        label: topicById(tid)?.name ?? tid,
        remove: () =>
          applyFilter({ ...filter, topicIds: filter.topicIds?.filter((t) => t !== tid) }),
      }),
    );
    filter.intents?.forEach((intent) =>
      chips.push({
        key: `int-${intent}`,
        label: INTENT_LABELS[intent],
        remove: () =>
          applyFilter({ ...filter, intents: filter.intents?.filter((i) => i !== intent) }),
      }),
    );
    filter.errorTypes?.forEach((et) =>
      chips.push({
        key: `err-${et}`,
        label: ERROR_TYPE_LABELS[et],
        remove: () =>
          applyFilter({ ...filter, errorTypes: filter.errorTypes?.filter((e) => e !== et) }),
      }),
    );
    filter.priorities?.forEach((p) =>
      chips.push({
        key: `pri-${p}`,
        label: PRIORITY_LABELS[p],
        remove: () =>
          applyFilter({ ...filter, priorities: filter.priorities?.filter((x) => x !== p) }),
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
          applyFilter({ ...filter, denemeIds: filter.denemeIds?.filter((x) => x !== did) }),
      }),
    );
    if (filter.bookmarkedOnly) {
      chips.push({
        key: 'bookmarked',
        label: 'Seçki',
        remove: () => applyFilter({ ...filter, bookmarkedOnly: undefined }),
      });
    }
    if (filter.favoritesOnly) {
      chips.push({
        key: 'fav',
        label: 'Favori',
        remove: () => applyFilter({ ...filter, favoritesOnly: undefined }),
      });
    }
    if (filter.minLapses && filter.minLapses > 0) {
      chips.push({
        key: 'leech',
        label: `Kronik ≥${filter.minLapses}`,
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

  // Separate dedicated pages for /vault/analytics and /vault/denemeler
  if (initialTab === 'analytics') {
    return (
      <div className="qm-page qm-vault-page">
        <PageHeader
          title="Analitik"
          back="#/vault"
          info="Zayıf konuların, ders bazında takılmaların, hata türleri ve 120 günlük tekrar aktiviten."
        />
        <AnalyticsView snapshot={snapshot} />
      </div>
    );
  }

  if (initialTab === 'denemeler') {
    return (
      <div className="qm-page qm-vault-page">
        <PageHeader
          title="Denemeler"
          back="#/vault"
          info="Deneme netlerini kaydet, trendini izle ve her denemenin hatalarını tek dokunuşla çalış."
          actions={
            <Button
              variant="primary"
              size="sm"
              icon="plus"
              onClick={() => setCreateDenemeOpen(true)}
            >
              Yeni
            </Button>
          }
        />
        <DenemeList
          groups={snapshot.denemeGroups}
          trends={snapshot.denemeTrends}
          createOpen={createDenemeOpen}
          onCreateOpenChange={setCreateDenemeOpen}
        />
      </div>
    );
  }

  return (
    <div className="qm-page qm-vault-page">
      <PageHeader
        title="Kasa"
        info={`${snapshot.totals.questions} soru, ${snapshot.totals.stuckOpen} açık takılma, ${snapshot.denemeGroups.length} deneme.`}
        actions={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {selectMode ? (
              <Button variant="primary" size="sm" icon="x" onClick={exitSelectMode}>
                Bitir
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                aria-label="Diğer seçenekler"
                onClick={() => setMoreOpen(true)}
                className="qm-overflow-btn qm-press"
              >
                ⋯
              </Button>
            )}
          </div>
        }
      />

      {showBackupBanner && (
        <div className="qm-backup-banner qm-fade-in">
          <span>Yedek önerilir</span>
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            onClick={() => navigate('#/account/settings/backup')}
          >
            Yedekle
          </Button>
        </div>
      )}

      {/* Two compact entry tiles to Analitik and Denemeler */}
      <div className="qm-vault-entry-tiles">
        <TileGrid columns={2}>
          <NavTile
            icon="bar-chart"
            label="Analitik"
            href="#/vault/analytics"
            tone="indigo"
            badge={snapshot.weakTopics.length || undefined}
          />
          <NavTile
            icon="clipboard"
            label="Denemeler"
            href="#/vault/denemeler"
            tone="violet"
            badge={snapshot.denemeGroups.length || undefined}
          />
        </TileGrid>
      </div>

      {/* Single Search + ONE Filter Button */}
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
            placeholder="Soru ara..."
            aria-label="Sorularda ara"
          />
          {searchInput && (
            <button
              type="button"
              className="qm-vault-search-clear"
              aria-label="Temizle"
              onClick={() => setSearchInput('')}
            >
              <Icon name="x" size={15} />
            </button>
          )}
        </div>

        <Button
          variant={activeFilterCount > 0 ? 'primary' : 'secondary'}
          size="md"
          icon="filter"
          onClick={() => setFilterOpen(true)}
          className="qm-press"
          data-testid="vault-filter-btn"
        >
          Filtre
          {activeFilterCount > 0 && (
            <Badge tone="neutral" style={{ marginLeft: 2 }}>
              {activeFilterCount}
            </Badge>
          )}
        </Button>
      </div>

      {/* Active Filter Chips */}
      {activeFilterChips.length > 0 && (
        <div className="qm-active-chips qm-fade-in">
          {activeFilterChips.map((chip) => (
            <Chip key={chip.key} selected onRemove={chip.remove}>
              {chip.label}
            </Chip>
          ))}
          <Button variant="ghost" size="sm" onClick={() => applyFilter({})}>
            Temizle
          </Button>
        </div>
      )}

      {/* Master–Detail Layout (Desktop >= 900px) */}
      <div className={`qm-vault-split ${isDesktop && activeId ? 'has-detail' : ''}`}>
        <div>
          {filteredQuestions.length === 0 ? (
            <Card className="qm-section-card">
              <EmptyState
                icon={activeFilterCount > 0 || filter.text ? 'search' : 'vault'}
                title={activeFilterCount > 0 || filter.text ? 'Soru bulunamadı' : 'Kasa boş'}
                action={
                  activeFilterCount > 0 || filter.text ? (
                    <Button variant="secondary" onClick={() => applyFilter({})}>
                      Temizle
                    </Button>
                  ) : (
                    <Button variant="primary" icon="plus" onClick={() => navigate('#/capture')}>
                      Soru Ekle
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
            <div className="qm-bulk-bar qm-slide-up" role="region" aria-label="Toplu işlemler">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong className="tabular">{selectedIds.size} seçili</strong>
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
                  {selectedIds.size === filteredQuestions.length ? 'Kaldır' : 'Tümü'}
                </button>
              </div>

              <div className="qm-bulk-actions">
                <button
                  type="button"
                  className="qm-bulk-btn primary"
                  disabled={selectedIds.size === 0}
                  onClick={handleBulkReview}
                >
                  <Icon name="play" size={14} />
                  Tekrar
                </button>
                <button
                  type="button"
                  className="qm-bulk-btn primary"
                  disabled={selectedIds.size === 0}
                  onClick={handleBulkBook}
                >
                  <Icon name="book" size={14} />
                  Fasikül
                </button>
                <button
                  type="button"
                  className="qm-bulk-btn"
                  disabled={selectedIds.size === 0}
                  onClick={handleBulkBookmark}
                >
                  <Icon name="bookmark" size={14} />
                  Seçki
                </button>
                <button
                  type="button"
                  className="qm-bulk-btn"
                  disabled={selectedIds.size === 0}
                  onClick={handleBulkArchive}
                >
                  <Icon name="archive" size={14} />
                  Arşiv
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
          <aside className="qm-vault-detail-pane qm-fade-in" aria-label="Soru detayı">
            <QuestionDetail
              questionId={activeId}
              embedded
              onClose={() => setActiveId(null)}
              onDeleted={() => setActiveId(null)}
            />
          </aside>
        )}
      </div>

      {/* Overflow Options Sheet (View, Sort, Multi-select, New Book) */}
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Görünüm & Sırala">
        <div className="qm-sheet-stack">
          <div className="qm-sheet-section">
            <div className="qm-field-label">Görünüm</div>
            <div className="qm-chip-group">
              <Chip
                selected={view === 'grid'}
                onClick={() => {
                  setView('grid');
                  setMoreOpen(false);
                }}
              >
                <Icon name="grid" size={14} />
                Izgara
              </Chip>
              <Chip
                selected={view === 'list'}
                onClick={() => {
                  setView('list');
                  setMoreOpen(false);
                }}
              >
                <Icon name="list" size={14} />
                Liste
              </Chip>
            </div>
          </div>

          <div className="qm-sheet-section">
            <div className="qm-field-label">Sırala</div>
            <div className="qm-chip-group">
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <Chip
                  key={key}
                  selected={sort === key}
                  onClick={() => {
                    setSort(key);
                    setMoreOpen(false);
                  }}
                >
                  {SORT_LABELS[key]}
                </Chip>
              ))}
            </div>
          </div>

          <div className="qm-sheet-actions-list">
            <Button
              variant="secondary"
              icon="check"
              onClick={() => {
                setSelectMode(true);
                setMoreOpen(false);
              }}
            >
              Toplu Seç
            </Button>
            <Button
              variant="secondary"
              icon="book"
              onClick={() => {
                setMoreOpen(false);
                navigate('#/books/new');
              }}
            >
              Kitap Oluştur
            </Button>
          </div>
        </div>
      </Sheet>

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
        description="Seçilen sorular kasadan kaldırılacak."
        confirmLabel="Sil"
        danger
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
}
