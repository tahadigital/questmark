import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { norm } from '../../core/db/query';
import { toast } from '../../core/events';
import {
  CHOICE_LIST,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_ORDER,
  EXAM_LIST,
  INTENT_LABELS,
  INTENT_LIST,
  INTENT_TONES,
} from '../../core/taxonomy/labels';
import { subjectById, subjectsByExam } from '../../core/taxonomy/subjects';
import { addCustomTopic, loadCustomTopics, topicById, topicsOf } from '../../core/taxonomy/topics';
import type { Choice, ErrorType, Exam, Intent, Question, Topic } from '../../core/types';
import { Badge, Button, Chip, Icon, SegmentedControl, Switch, TextArea } from '../../ui';
import { DenemePicker } from './DenemePicker';
import { PublisherCombo } from './PublisherCombo';
import './capture.css';

export interface QuestionMeta {
  exam: Exam;
  subjectId: string;
  topicId: string | null;
  intent: Intent;
  denemeId: string | null;
  questionNo: number | null;
  source: string | null;
  correctAnswer: Choice | null;
  userAnswer: Choice | null;
  note: string;
  goldenRule?: string;
  tags: string[];
  difficulty: Question['difficulty'];
}

const STICKY_KEY = 'qm.stickyMeta.v1';
const RECENT_SUBJECTS_KEY = 'qm.recentSubjects.v1';

export const DEFAULT_META: QuestionMeta = {
  exam: 'TYT',
  subjectId: 'tyt-mat',
  topicId: null,
  intent: 'yanlis',
  denemeId: null,
  questionNo: null,
  source: null,
  correctAnswer: null,
  userAnswer: null,
  note: '',
  goldenRule: '',
  tags: [],
  difficulty: null,
};

interface StickySnapshot {
  exam: Exam;
  subjectId: string;
  topicId: string | null;
  intent: Intent;
  denemeId: string | null;
  questionNo: number | null;
  source: string | null;
}

function readSticky(): QuestionMeta {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_META };
    const raw = localStorage.getItem(STICKY_KEY);
    if (!raw) return { ...DEFAULT_META };
    const parsed = JSON.parse(raw) as Partial<StickySnapshot>;
    const exam: Exam =
      parsed.exam === 'TYT' || parsed.exam === 'AYT' || parsed.exam === 'YDT'
        ? parsed.exam
        : 'TYT';
    const validSubj =
      parsed.subjectId && subjectById(parsed.subjectId)?.exam === exam
        ? parsed.subjectId
        : (subjectsByExam(exam)[0]?.id ?? 'tyt-mat');
    const intent: Intent =
      parsed.intent && INTENT_LIST.includes(parsed.intent) ? parsed.intent : 'yanlis';
    return {
      ...DEFAULT_META,
      exam,
      subjectId: validSubj,
      topicId: typeof parsed.topicId === 'string' ? parsed.topicId : null,
      intent,
      denemeId: typeof parsed.denemeId === 'string' ? parsed.denemeId : null,
      questionNo:
        typeof parsed.questionNo === 'number' && Number.isFinite(parsed.questionNo)
          ? parsed.questionNo
          : null,
      source: typeof parsed.source === 'string' ? parsed.source : null,
    };
  } catch {
    return { ...DEFAULT_META };
  }
}

function writeSticky(meta: QuestionMeta): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const snap: StickySnapshot = {
      exam: meta.exam,
      subjectId: meta.subjectId,
      topicId: meta.topicId,
      intent: meta.intent,
      denemeId: meta.denemeId,
      questionNo: meta.questionNo,
      source: meta.source,
    };
    localStorage.setItem(STICKY_KEY, JSON.stringify(snap));
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export function loadRecentSubjects(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENT_SUBJECTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentSubject(subjectId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = loadRecentSubjects().filter((id) => id !== subjectId);
    const next = [subjectId, ...prev].slice(0, 12);
    localStorage.setItem(RECENT_SUBJECTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function advanceStickyMeta(current: QuestionMeta, count = 1): QuestionMeta {
  const nextNo =
    current.questionNo != null
      ? current.questionNo + count
      : current.denemeId
        ? 1 + count
        : null;
  return {
    ...current,
    questionNo: nextNo,
    correctAnswer: null,
    userAnswer: null,
    note: '',
    goldenRule: '',
    tags: [],
    difficulty: null,
  };
}

export function useStickyMeta(): [QuestionMeta, (v: QuestionMeta) => void] {
  const [meta, setMetaState] = useState<QuestionMeta>(() => readSticky());

  const setMeta = useCallback((next: QuestionMeta) => {
    setMetaState(next);
    writeSticky(next);
  }, []);

  return [meta, setMeta];
}

export interface MetaFormProps {
  value: QuestionMeta;
  onChange(v: QuestionMeta): void;
  compact?: boolean;
  batch?: boolean;
  errorTypes?: ErrorType[];
  onErrorTypesChange?(v: ErrorType[]): void;
  bookmarked?: boolean;
  onBookmarkedChange?(v: boolean): void;
  extraDetails?: ReactNode;
  extraDetailsCount?: number;
}

const DIFFICULTY_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '1',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
};

export function MetaForm({
  value,
  onChange,
  compact = false,
  batch = false,
  errorTypes,
  onErrorTypesChange,
  bookmarked,
  onBookmarkedChange,
  extraDetails,
  extraDetailsCount = 0,
}: MetaFormProps): JSX.Element {
  const [topicQuery, setTopicQuery] = useState('');
  const [topicOpen, setTopicOpen] = useState(false);
  const [topicsRevision, setTopicsRevision] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentSubjects());
  const [tagDraft, setTagDraft] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const topicBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    loadCustomTopics().then(() => setTopicsRevision((n) => n + 1));
  }, []);

  const filledDetailsCount = useMemo(() => {
    let n = extraDetailsCount;
    if (value.topicId) n++;
    if (value.denemeId) n++;
    if (value.questionNo != null) n++;
    if (value.correctAnswer) n++;
    if (value.userAnswer) n++;
    if (value.source) n++;
    if (value.goldenRule?.trim()) n++;
    if (value.note.trim()) n++;
    if (value.tags.length > 0) n++;
    if (value.difficulty !== null) n++;
    if (errorTypes && errorTypes.length > 0) n++;
    if (bookmarked) n++;
    return n;
  }, [value, errorTypes, bookmarked, extraDetailsCount]);

  const subjects = useMemo(() => {
    const list = subjectsByExam(value.exam);
    if (recentIds.length === 0) return list;
    const rank = new Map(recentIds.map((id, idx) => [id, idx]));
    return [...list].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : 999;
      const rb = rank.has(b.id) ? rank.get(b.id)! : 999;
      if (ra !== rb) return ra - rb;
      return a.order - b.order;
    });
  }, [value.exam, recentIds]);

  const subjectTopics: Topic[] = useMemo(
    () => topicsOf(value.subjectId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value.subjectId, topicsRevision],
  );

  const selectedTopic = useMemo(
    () => (value.topicId ? topicById(value.topicId) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value.topicId, topicsRevision],
  );

  const filteredTopics = useMemo(() => {
    const q = norm(topicQuery);
    if (!q) return subjectTopics;
    return subjectTopics.filter((t) => {
      if (norm(t.name).includes(q)) return true;
      return (t.aliases ?? []).some((a) => norm(a).includes(q));
    });
  }, [subjectTopics, topicQuery]);

  const exactTopicExists = useMemo(() => {
    const q = norm(topicQuery);
    if (!q) return true;
    return subjectTopics.some((t) => norm(t.name) === q);
  }, [subjectTopics, topicQuery]);

  const handleExamChange = (exam: Exam) => {
    const examSubjects = subjectsByExam(exam);
    const preferred =
      examSubjects.find((s) => recentIds.includes(s.id)) ?? examSubjects[0];
    onChange({
      ...value,
      exam,
      subjectId: preferred?.id ?? value.subjectId,
      topicId: null,
    });
    setTopicQuery('');
  };

  const handleSubjectSelect = (subjectId: string) => {
    recordRecentSubject(subjectId);
    setRecentIds(loadRecentSubjects());
    onChange({
      ...value,
      subjectId,
      topicId: subjectId === value.subjectId ? value.topicId : null,
    });
    setTopicQuery('');
  };

  const handleAddCustomTopic = async () => {
    const clean = topicQuery.trim();
    if (!clean) return;
    const added = await addCustomTopic(value.subjectId, clean);
    setTopicsRevision((n) => n + 1);
    onChange({ ...value, topicId: added.id });
    setTopicQuery('');
    setTopicOpen(false);
    toast(`Konu eklendi: ${added.name}`, 'success');
  };

  const handleAddTag = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const merged = Array.from(new Set([...value.tags, ...parts]));
    onChange({ ...value, tags: merged });
    setTagDraft('');
  };

  const toggleErrorType = (et: ErrorType) => {
    if (!onErrorTypesChange) return;
    const cur = errorTypes ?? [];
    if (cur.includes(et)) {
      onErrorTypesChange(cur.filter((x) => x !== et));
    } else {
      onErrorTypesChange([et, ...cur]);
    }
  };

  const renderTopicField = () => (
    <div
      className="qm-field qm-topic-combo"
      ref={topicBoxRef}
      onBlur={(e) => {
        if (!topicBoxRef.current?.contains(e.relatedTarget as Node | null)) {
          setTopicOpen(false);
        }
      }}
    >
      <span className="qm-field-label">Konu</span>
      <div className="qm-combo-input-wrap">
        <input
          type="text"
          className="qm-input qm-combo-input"
          value={topicOpen ? topicQuery : (selectedTopic?.name ?? topicQuery)}
          placeholder="Konu ara…"
          aria-label="Konu ara"
          autoComplete="off"
          onFocus={() => {
            setTopicOpen(true);
            setTopicQuery('');
          }}
          onChange={(e) => {
            setTopicQuery(e.target.value);
            setTopicOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setTopicOpen(false);
            } else if (e.key === 'Enter' && topicOpen) {
              e.preventDefault();
              if (filteredTopics.length === 1) {
                onChange({ ...value, topicId: filteredTopics[0].id });
                setTopicQuery('');
                setTopicOpen(false);
              } else if (!exactTopicExists && topicQuery.trim().length > 1) {
                void handleAddCustomTopic();
              }
            }
          }}
        />
        {value.topicId ? (
          <button
            type="button"
            className="qm-combo-clear"
            aria-label="Konu seçimini temizle"
            onClick={() => {
              onChange({ ...value, topicId: null });
              setTopicQuery('');
            }}
          >
            <Icon name="x" size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="qm-combo-clear"
            aria-label="Konuları aç"
            onClick={() => setTopicOpen((p) => !p)}
          >
            <Icon name="chevron-down" size={16} />
          </button>
        )}
      </div>

      {topicOpen && (
        <div className="qm-combo-panel qm-topic-panel" role="listbox" aria-label="Konular">
          <div className="qm-combo-scroll">
            {filteredTopics.map((topic) => {
              const active = topic.id === value.topicId;
              return (
                <button
                  key={topic.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`qm-topic-option ${active ? 'selected' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange({ ...value, topicId: topic.id });
                    setTopicQuery('');
                    setTopicOpen(false);
                  }}
                >
                  <span>{topic.name}</span>
                  {active && <Icon name="check" size={15} />}
                </button>
              );
            })}

            {topicQuery.trim().length >= 2 && !exactTopicExists && (
              <button
                type="button"
                className="qm-topic-add-custom"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleAddCustomTopic()}
              >
                <Icon name="plus" size={15} />
                <span>+ &ldquo;{topicQuery.trim()}&rdquo;</span>
              </button>
            )}

            {filteredTopics.length === 0 && topicQuery.trim().length < 2 && (
              <div className="qm-combo-empty">Konu yok</div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderDenemeField = () => (
    <div className="qm-deneme-and-no">
      <div className="qm-deneme-col">
        <DenemePicker
          exam={value.exam}
          denemeId={value.denemeId}
          compact={compact}
          onSelect={(deneme, suggestedNo) => {
            onChange({
              ...value,
              denemeId: deneme ? deneme.id : null,
              source: deneme?.publisher && !value.source ? deneme.publisher : value.source,
              questionNo:
                !batch && deneme
                  ? (value.questionNo ?? suggestedNo ?? 1)
                  : value.questionNo,
            });
          }}
        />
      </div>

      {!batch && (
        <div className="qm-field qm-qno-field">
          <label htmlFor="qm-qno-input" className="qm-field-label">
            Soru No
          </label>
          <div className="qm-qno-stepper">
            <button
              type="button"
              className="qm-qno-step-btn"
              aria-label="Soru numarasını azalt"
              onClick={() =>
                onChange({
                  ...value,
                  questionNo:
                    value.questionNo != null && value.questionNo > 1
                      ? value.questionNo - 1
                      : null,
                })
              }
            >
              −
            </button>
            <input
              id="qm-qno-input"
              type="number"
              min={1}
              max={200}
              inputMode="numeric"
              className="qm-input qm-qno-input tabular"
              value={value.questionNo ?? ''}
              placeholder="—"
              onChange={(e) => {
                const raw = e.target.value.trim();
                const num = raw === '' ? null : Math.max(1, parseInt(raw, 10) || 1);
                onChange({ ...value, questionNo: num });
              }}
            />
            <button
              type="button"
              className="qm-qno-step-btn"
              aria-label="Soru numarasını artır"
              onClick={() =>
                onChange({
                  ...value,
                  questionNo: (value.questionNo ?? 0) + 1,
                })
              }
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="qm-meta-form">
      {/* Essential 1: Sınav */}
      <div className="qm-field">
        <span className="qm-field-label">Sınav</span>
        <SegmentedControl
          fullWidth
          value={value.exam}
          options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
          onChange={handleExamChange}
          ariaLabel="Sınav türü"
        />
      </div>

      {/* Essential 2: Ders */}
      <div className="qm-field">
        <span className="qm-field-label">Ders</span>
        <div className="qm-subject-chips" role="radiogroup" aria-label="Ders seçimi">
          {subjects.map((subj) => {
            const active = subj.id === value.subjectId;
            return (
              <button
                key={subj.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`qm-chip qm-subject-chip qm-press ${active ? 'selected' : ''}`}
                onClick={() => handleSubjectSelect(subj.id)}
              >
                <span
                  className="qm-subject-dot"
                  style={{ backgroundColor: subj.color }}
                  aria-hidden="true"
                />
                <span>{subj.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Essential 3: Niyet */}
      <div className="qm-field">
        <span className="qm-field-label">Niyet</span>
        <div className="qm-chip-group" role="radiogroup" aria-label="Kayıt niyeti">
          {INTENT_LIST.map((intent) => (
            <Chip
              key={intent}
              selected={value.intent === intent}
              tone={INTENT_TONES[intent]}
              onClick={() => onChange({ ...value, intent })}
            >
              {INTENT_LABELS[intent]}
            </Chip>
          ))}
        </div>
      </div>

      {/* In batch mode (SplitEditor), DenemePicker is also directly useful */}
      {batch && renderDenemeField()}

      {/* Everything else behind "Detay" */}
      {!compact && (
        <div className="qm-more-section">
          <button
            type="button"
            className="qm-more-toggle qm-press"
            aria-expanded={detailsOpen}
            data-testid="meta-details-toggle"
            onClick={() => setDetailsOpen((prev) => !prev)}
          >
            <span className="qm-more-toggle-left">
              <span>Detay</span>
              {filledDetailsCount > 0 && (
                <Badge tone="primary" className="tabular">
                  {filledDetailsCount}
                </Badge>
              )}
            </span>
            <Icon
              name="chevron-down"
              size={18}
              className={`qm-more-chevron ${detailsOpen ? 'open' : ''}`}
            />
          </button>

          {detailsOpen && (
            <div className="qm-more-body qm-fade-in">
              {renderTopicField()}

              {!batch && renderDenemeField()}

              {!batch && (
                <div className="qm-field">
                  <div className="qm-field-label-row">
                    <span className="qm-field-label">Doğru Cevap</span>
                    {value.correctAnswer && (
                      <button
                        type="button"
                        className="qm-link-btn"
                        onClick={() => onChange({ ...value, correctAnswer: null })}
                      >
                        Temizle
                      </button>
                    )}
                  </div>
                  <div className="qm-choice-strip" role="radiogroup" aria-label="Doğru cevap">
                    {CHOICE_LIST.map((ch) => {
                      const active = value.correctAnswer === ch;
                      return (
                        <button
                          key={ch}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`qm-choice-btn qm-press ${active ? 'active' : ''}`}
                          onClick={() => onChange({ ...value, correctAnswer: active ? null : ch })}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!batch && (
                <div className="qm-field">
                  <label htmlFor="qm-golden-rule-input" className="qm-field-label">
                    Altın Kural
                  </label>
                  <input
                    id="qm-golden-rule-input"
                    type="text"
                    className="qm-input"
                    value={value.goldenRule ?? ''}
                    onChange={(e) => onChange({ ...value, goldenRule: e.target.value })}
                    placeholder="Kilit formül veya tuzak…"
                    data-testid="capture-golden-rule-input"
                  />
                </div>
              )}

              {!batch && onErrorTypesChange && (
                <div className="qm-field">
                  <span className="qm-field-label">Hata Tipi</span>
                  <div className="qm-chip-group">
                    {ERROR_TYPE_ORDER.map((et) => (
                      <Chip
                        key={et}
                        selected={(errorTypes ?? []).includes(et)}
                        tone="warning"
                        onClick={() => toggleErrorType(et)}
                      >
                        {ERROR_TYPE_LABELS[et]}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}

              {!batch && (
                <div className="qm-field">
                  <span className="qm-field-label">Cevabım</span>
                  <div className="qm-choice-strip" role="radiogroup" aria-label="İşaretlediğim şık">
                    {CHOICE_LIST.map((ch) => {
                      const active = value.userAnswer === ch;
                      return (
                        <button
                          key={ch}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`qm-choice-btn qm-choice-user qm-press ${active ? 'active' : ''}`}
                          onClick={() => onChange({ ...value, userAnswer: active ? null : ch })}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!batch && (
                <PublisherCombo
                  label="Kaynak"
                  value={value.source ?? ''}
                  onChange={(src) => onChange({ ...value, source: src.trim() ? src : null })}
                />
              )}

              {!batch && (
                <div className="qm-field">
                  <span className="qm-field-label">Zorluk</span>
                  <div className="qm-chip-group">
                    {([1, 2, 3, 4, 5] as const).map((lvl) => (
                      <Chip
                        key={lvl}
                        selected={value.difficulty === lvl}
                        tone="violet"
                        onClick={() =>
                          onChange({ ...value, difficulty: value.difficulty === lvl ? null : lvl })
                        }
                      >
                        {DIFFICULTY_LABELS[lvl]}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}

              {!batch && (
                <div className="qm-field">
                  <span className="qm-field-label">Etiket</span>
                  <div className="qm-tag-input-row">
                    <input
                      type="text"
                      className="qm-input"
                      value={tagDraft}
                      placeholder="Etiket yaz…"
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          handleAddTag(tagDraft);
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!tagDraft.trim()}
                      onClick={() => handleAddTag(tagDraft)}
                    >
                      Ekle
                    </Button>
                  </div>
                  {value.tags.length > 0 && (
                    <div className="qm-chip-group">
                      {value.tags.map((tag) => (
                        <Chip
                          key={tag}
                          selected
                          onRemove={() =>
                            onChange({ ...value, tags: value.tags.filter((t) => t !== tag) })
                          }
                        >
                          #{tag}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!batch && (
                <TextArea
                  label="Not"
                  value={value.note}
                  onChange={(e) => onChange({ ...value, note: e.target.value })}
                  placeholder="Çözüm notu…"
                />
              )}

              {!batch && extraDetails}

              {!batch && onBookmarkedChange && (
                <Switch
                  label="Kitap Seçkisi"
                  checked={Boolean(bookmarked)}
                  onChange={onBookmarkedChange}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
