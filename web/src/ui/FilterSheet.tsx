import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Denemeler } from '../core/db/repos';
import {
  ERROR_TYPE_LABELS,
  ERROR_TYPE_ORDER,
  EXAM_LIST,
  INTENT_LABELS,
  INTENT_LIST,
  INTENT_TONES,
  PRIORITY_LABELS,
  PRIORITY_LIST,
  UNDERSTANDING_LABELS,
  UNDERSTANDING_LIST,
} from '../core/taxonomy/labels';
import { SUBJECTS } from '../core/taxonomy/subjects';
import { topicsOf } from '../core/taxonomy/topics';
import type { DeckFilter, Exam } from '../core/types';
import { Button } from './Button';
import { Chip } from './Chip';
import { ChipGroup } from './ChipGroup';
import { Sheet } from './Sheet';
import { Switch } from './Switch';

export type FilterSection =
  | 'exam'
  | 'subject'
  | 'topic'
  | 'intent'
  | 'errorType'
  | 'priority'
  | 'understanding'
  | 'deneme'
  | 'flags'
  | 'added';

const ALL_SECTIONS: FilterSection[] = [
  'exam',
  'subject',
  'topic',
  'intent',
  'errorType',
  'priority',
  'understanding',
  'deneme',
  'flags',
  'added',
];

export interface FilterSheetProps {
  open: boolean;
  onClose(): void;
  value: DeckFilter;
  onChange(next: DeckFilter): void;
  counts?: (f: DeckFilter) => Promise<number>;
  sections?: FilterSection[];
  title?: string;
}

export function FilterSheet({
  open,
  onClose,
  value,
  onChange,
  counts,
  sections = ALL_SECTIONS,
  title = 'Filtrele',
}: FilterSheetProps) {
  const [draft, setDraft] = useState<DeckFilter>(value);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  useEffect(() => {
    if (!open || !counts) {
      setMatchCount(null);
      return;
    }
    let active = true;
    counts(draft)
      .then((n) => {
        if (active) setMatchCount(n);
      })
      .catch(() => {
        if (active) setMatchCount(null);
      });
    return () => {
      active = false;
    };
  }, [open, draft, counts]);

  const visibleSubjects = useMemo(() => {
    if (!draft.exams || draft.exams.length === 0) return SUBJECTS;
    return SUBJECTS.filter((s) => draft.exams!.includes(s.exam));
  }, [draft.exams]);

  const visibleTopics = useMemo(() => {
    if (!draft.subjectIds || draft.subjectIds.length === 0) return [];
    return draft.subjectIds.flatMap((sid) => topicsOf(sid));
  }, [draft.subjectIds]);

  const has = (sec: FilterSection) => sections.includes(sec);

  const setField = <K extends keyof DeckFilter>(key: K, val: DeckFilter[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleExamsChange = (nextExams: Exam[]) => {
    const allowedSubjIds = new Set(
      (nextExams.length ? SUBJECTS.filter((s) => nextExams.includes(s.exam)) : SUBJECTS).map((s) => s.id),
    );
    const nextSubjectIds = (draft.subjectIds ?? []).filter((id) => allowedSubjIds.has(id));
    setDraft((prev) => ({
      ...prev,
      exams: nextExams.length ? nextExams : undefined,
      subjectIds: nextSubjectIds.length ? nextSubjectIds : undefined,
      topicIds: nextSubjectIds.length ? prev.topicIds : undefined,
    }));
  };

  const handleReset = () => {
    setDraft({});
  };

  const handleApply = () => {
    onChange(draft);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      snap="full"
      footer={
        <>
          <Button variant="ghost" onClick={handleReset}>
            Temizle
          </Button>
          <Button variant="primary" onClick={handleApply}>
            {matchCount != null ? `Uygula (${matchCount} soru)` : 'Uygula'}
          </Button>
        </>
      }
    >
      {has('exam') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Sınav Türü</h3>
          <ChipGroup
            options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
            value={draft.exams ?? []}
            onChange={handleExamsChange}
          />
        </div>
      )}

      {has('subject') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Ders</h3>
          <ChipGroup
            options={visibleSubjects.map((s) => ({
              value: s.id,
              label: `${s.exam} ${s.short}`,
            }))}
            value={draft.subjectIds ?? []}
            onChange={(ids) => {
              const allowedTopics = new Set(ids.flatMap((sid) => topicsOf(sid).map((t) => t.id)));
              setDraft((prev) => ({
                ...prev,
                subjectIds: ids.length ? ids : undefined,
                topicIds: (prev.topicIds ?? []).filter((tid) => allowedTopics.has(tid)),
              }));
            }}
          />
        </div>
      )}

      {has('topic') && visibleTopics.length > 0 && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Konu</h3>
          <ChipGroup
            options={visibleTopics.map((t) => ({ value: t.id, label: t.name }))}
            value={draft.topicIds ?? []}
            onChange={(ids) => setField('topicIds', ids.length ? ids : undefined)}
          />
        </div>
      )}

      {has('intent') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Kayıt Niyeti</h3>
          <ChipGroup
            options={INTENT_LIST.map((i) => ({
              value: i,
              label: INTENT_LABELS[i],
              tone: INTENT_TONES[i],
            }))}
            value={draft.intents ?? []}
            onChange={(vals) => setField('intents', vals.length ? vals : undefined)}
          />
        </div>
      )}

      {has('errorType') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Hata Tipi</h3>
          <ChipGroup
            options={ERROR_TYPE_ORDER.map((e) => ({
              value: e,
              label: ERROR_TYPE_LABELS[e],
              tone: 'danger',
            }))}
            value={draft.errorTypes ?? []}
            onChange={(vals) => setField('errorTypes', vals.length ? vals : undefined)}
          />
        </div>
      )}

      {has('priority') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Tekrar Önceliği</h3>
          <ChipGroup
            options={PRIORITY_LIST.map((p) => ({
              value: p,
              label: PRIORITY_LABELS[p],
              tone: p === 'acil' ? 'danger' : p === 'yuksek' ? 'warning' : 'neutral',
            }))}
            value={draft.priorities ?? []}
            onChange={(vals) => setField('priorities', vals.length ? vals : undefined)}
          />
        </div>
      )}

      {has('understanding') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Kavrama Düzeyi</h3>
          <ChipGroup
            options={UNDERSTANDING_LIST.map((u) => ({
              value: u,
              label: UNDERSTANDING_LABELS[u],
              tone: u === 'tam' ? 'success' : u === 'kismen' ? 'warning' : 'violet',
            }))}
            value={draft.understandings ?? []}
            onChange={(vals) => setField('understandings', vals.length ? vals : undefined)}
          />
        </div>
      )}

      {has('deneme') && denemeler.length > 0 && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Deneme</h3>
          <ChipGroup
            options={denemeler.map((d) => ({ value: d.id, label: d.name }))}
            value={draft.denemeIds ?? []}
            onChange={(vals) => setField('denemeIds', vals.length ? vals : undefined)}
          />
        </div>
      )}

      {has('flags') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Özel Filtreler</h3>
          <Switch
            label="Yalnızca Kitap Seçkisi"
            checked={Boolean(draft.bookmarkedOnly)}
            onChange={(c) => setField('bookmarkedOnly', c || undefined)}
          />
          <Switch
            label="Yalnızca Favoriler"
            checked={Boolean(draft.favoritesOnly)}
            onChange={(c) => setField('favoritesOnly', c || undefined)}
          />
          <Switch
            label="Kronik Hatalar (≥ 3 takılma)"
            checked={(draft.minLapses ?? 0) >= 3}
            onChange={(c) => setField('minLapses', c ? 3 : undefined)}
          />
        </div>
      )}

      {has('added') && (
        <div className="qm-filter-section">
          <h3 className="qm-filter-heading">Eklenme Zamanı</h3>
          <div className="qm-chip-group">
            {[
              { days: undefined, label: 'Tümü' },
              { days: 2, label: 'Son 48 saat' },
              { days: 7, label: 'Son 7 gün' },
              { days: 30, label: 'Son 30 gün' },
            ].map((opt) => (
              <Chip
                key={opt.label}
                selected={draft.addedWithinDays === opt.days}
                onClick={() => setField('addedWithinDays', opt.days)}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
