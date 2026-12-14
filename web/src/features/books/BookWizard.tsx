import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { putBlob } from '../../core/db/blobs';
import { db } from '../../core/db/db';
import {
  countActiveFilters,
  defaultPriorityOf,
  matchesFilter,
} from '../../core/db/query';
import { Books } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { INTENT_LABELS } from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import type { Book, BookConfig, DeckFilter, Deneme, Question } from '../../core/types';
import {
  DEFAULT_BOOK_CONFIG,
  planBookLayout,
  type LayoutQuestionInput,
} from '../../pdf/layout';
import type { PdfRenderProgress } from '../../pdf/render';
import {
  Badge,
  Button,
  Card,
  FilterSheet,
  FocusExit,
  Icon,
  IconButton,
  InfoTip,
  ProgressBar,
  QuestionThumb,
  SegmentedControl,
  Select,
  Switch,
  TextField,
} from '../../ui';
import { BookPreview, MiniCoverThumb } from './BookPreview';
import { BOOK_RECIPES, slugifyFilename, type BookRecipe } from './recipes';

type WizardStep = 'select' | 'design' | 'preview';

const ACCENT_PALETTE = [
  { hex: '#2F7A6B', name: 'Yeşil' },
  { hex: '#4F74CF', name: 'Mavi' },
  { hex: '#CC5546', name: 'Kiremit' },
  { hex: '#C98A1E', name: 'Kehribar' },
  { hex: '#9A5EB8', name: 'Mor' },
  { hex: '#1E2227', name: 'Grafit' },
];

const COVER_OPTIONS: { value: BookConfig['cover']; label: string }[] = [
  { value: 'minimal', label: 'Minimal' },
  { value: 'band', label: 'Şerit' },
  { value: 'osym', label: 'ÖSYM' },
  { value: 'grid', label: 'Koyu' },
  { value: 'none', label: 'Kapaksız' },
];

const STEPS: { id: WizardStep; num: number; label: string }[] = [
  { id: 'select', num: 1, label: 'Seç' },
  { id: 'design', num: 2, label: 'Tasarla' },
  { id: 'preview', num: 3, label: 'Üret' },
];

export interface BookWizardProps {
  allQuestions: Question[];
  denemeler: Deneme[];
  existingBook?: Book | null;
  initialFilter?: DeckFilter;
  initialIds?: string[];
  initialRecipe?: BookRecipe | null;
  onCancel: () => void;
  onSaved: (book: Book) => void;
}

export function BookWizard({
  allQuestions,
  denemeler,
  existingBook,
  initialFilter,
  initialIds,
  initialRecipe,
  onCancel,
  onSaved,
}: BookWizardProps) {
  const settings = useSettings();
  const [step, setStep] = useState<WizardStep>(initialRecipe ? 'preview' : 'select');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [config, setConfig] = useState<BookConfig>(() => {
    if (existingBook) return { ...existingBook.config };
    return {
      ...DEFAULT_BOOK_CONFIG,
      author: settings.deviceName || '',
      ...(initialRecipe?.configPatch ?? {}),
    };
  });

  const [tonerSaver, setTonerSaver] = useState<boolean>(Boolean(initialRecipe?.tonerSaver));
  const [answerUnderQuestion, setAnswerUnderQuestion] = useState<boolean>(false);

  const [filter, setFilter] = useState<DeckFilter>(() => initialFilter ?? {});
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (existingBook) return [...existingBook.questionIds];
    if (initialIds && initialIds.length > 0) return [...initialIds];
    if (initialRecipe) return initialRecipe.selectQuestions(allQuestions).map((q) => q.id);
    if (initialFilter && countActiveFilters(initialFilter) > 0) {
      const now = Date.now();
      return allQuestions
        .filter((q) => matchesFilter(q, initialFilter, { now, priorityOf: (x) => defaultPriorityOf(x, now) }))
        .map((q) => q.id);
    }
    const bookmarked = allQuestions.filter((q) => q.bookmarked === 1);
    return (bookmarked.length > 0 ? bookmarked : allQuestions.slice(0, 12)).map((q) => q.id);
  });

  const [initializedFromData, setInitializedFromData] = useState(
    () => Boolean(existingBook) || Boolean(initialIds?.length) || allQuestions.length > 0,
  );
  useEffect(() => {
    if (initializedFromData || allQuestions.length === 0) return;
    setInitializedFromData(true);
    if (initialRecipe) {
      setSelectedIds(initialRecipe.selectQuestions(allQuestions).map((q) => q.id));
    } else if (initialFilter && countActiveFilters(initialFilter) > 0) {
      const now = Date.now();
      setSelectedIds(
        allQuestions
          .filter((q) => matchesFilter(q, initialFilter, { now, priorityOf: (x) => defaultPriorityOf(x, now) }))
          .map((q) => q.id),
      );
    } else {
      const bookmarked = allQuestions.filter((q) => q.bookmarked === 1);
      setSelectedIds((bookmarked.length > 0 ? bookmarked : allQuestions.slice(0, 12)).map((q) => q.id));
    }
  }, [allQuestions, initializedFromData, initialFilter, initialRecipe]);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<PdfRenderProgress | null>(null);
  const [generatedResult, setGeneratedResult] = useState<{
    book: Book;
    blob: Blob;
    filename: string;
    pageCount: number;
  } | null>(null);

  const denemeNameMap = useMemo(
    () => new Map<string, string>(denemeler.map((d) => [d.id, d.name])),
    [denemeler],
  );

  const questionById = useMemo(
    () => new Map<string, Question>(allQuestions.map((q) => [q.id, q])),
    [allQuestions],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedQuestions = useMemo(
    () =>
      selectedIds
        .map((id) => questionById.get(id))
        .filter((q): q is Question => Boolean(q && q.deletedAt === null)),
    [selectedIds, questionById],
  );

  const pickerList = useMemo(() => {
    const now = Date.now();
    const activeFilter: DeckFilter = { ...filter, text: search.trim() || undefined };
    return allQuestions
      .filter((q) =>
        matchesFilter(q, activeFilter, {
          now,
          priorityOf: (x) => defaultPriorityOf(x, now),
          denemeNameById: denemeNameMap,
        }),
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [allQuestions, filter, search, denemeNameMap]);

  const countForFilterSheet = useCallback(
    async (f: DeckFilter) => {
      const now = Date.now();
      return allQuestions.filter((q) =>
        matchesFilter(q, f, {
          now,
          priorityOf: (x) => defaultPriorityOf(x, now),
          denemeNameById: denemeNameMap,
        }),
      ).length;
    },
    [allQuestions, denemeNameMap],
  );

  const aiPacks = useLiveQuery(() => db.aiCache.toArray(), [], []) ?? [];

  const aiTakeawayMap = useMemo(() => {
    const map = new Map<string, { createdAt: number; takeaway: string }>();
    for (const pack of aiPacks) {
      const t = pack.takeaway?.trim();
      if (!t) continue;
      const prev = map.get(pack.questionId);
      if (!prev || pack.createdAt > prev.createdAt) {
        map.set(pack.questionId, { createdAt: pack.createdAt, takeaway: t });
      }
    }
    return new Map<string, string>(Array.from(map.entries()).map(([k, v]) => [k, v.takeaway]));
  }, [aiPacks]);

  const previewPlan = useMemo(() => {
    const inputs: LayoutQuestionInput[] = selectedQuestions.map((q) => ({
      question: q,
      imageDims: q.imageIds.map(() => ({ width: 840, height: 500 })),
      solutionDims: q.solutionImageIds.map(() => ({ width: 840, height: 380 })),
      denemeName: q.denemeId ? (denemeNameMap.get(q.denemeId) ?? null) : null,
      aiTakeaway: aiTakeawayMap.get(q.id) ?? null,
    }));
    return planBookLayout(inputs, config, {
      tonerSaver,
      answerUnderQuestion,
    });
  }, [selectedQuestions, config, denemeNameMap, aiTakeawayMap, tonerSaver, answerUnderQuestion]);

  const applyRecipe = (recipe: BookRecipe) => {
    const picked = recipe.selectQuestions(allQuestions);
    setSelectedIds(picked.map((q) => q.id));
    setConfig((prev) => ({
      ...DEFAULT_BOOK_CONFIG,
      ...recipe.configPatch,
      author: prev.author || settings.deviceName || '',
    }));
    setTonerSaver(Boolean(recipe.tonerSaver));
    setGeneratedResult(null);
    toast(`${recipe.title} (${picked.length})`, 'info');
  };

  const toggleQuestion = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    setGeneratedResult(null);
  };

  const moveSelected = (id: string, delta: -1 | 1) => {
    setSelectedIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx < 0) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const patchConfig = <K extends keyof BookConfig>(key: K, val: BookConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: val }));
    setGeneratedResult(null);
  };

  const handleGenerateAndSave = async () => {
    if (selectedQuestions.length === 0) {
      toast('En az 1 soru seç', 'error');
      return;
    }
    setGenerating(true);
    setProgress({ phase: 'images', done: 0, total: selectedQuestions.length });
    try {
      const { generateBookPdf } = await import('../../pdf/client');
      const res = await generateBookPdf(
        selectedQuestions,
        config,
        (p) => setProgress(p),
        { tonerSaver, answerUnderQuestion },
      );

      const storedBlob = await putBlob(res.blob, 'book_pdf');
      const title = config.title.trim() || 'Questmark Kitabı';
      let savedBook: Book;

      if (existingBook) {
        await Books.update(existingBook.id, {
          title,
          config,
          questionIds: selectedQuestions.map((q) => q.id),
          pdfBlobId: storedBlob.id,
          pageCount: res.pageCount,
        });
        savedBook = {
          ...existingBook,
          title,
          config,
          questionIds: selectedQuestions.map((q) => q.id),
          pdfBlobId: storedBlob.id,
          pageCount: res.pageCount,
          updatedAt: Date.now(),
        };
      } else {
        savedBook = await Books.create({
          title,
          config,
          questionIds: selectedQuestions.map((q) => q.id),
          pdfBlobId: storedBlob.id,
          pageCount: res.pageCount,
        });
      }

      const filename = slugifyFilename(title);
      setGeneratedResult({ book: savedBook, blob: res.blob, filename, pageCount: res.pageCount });
      await platform.saveFile(filename, res.blob, 'application/pdf');
      toast(`PDF hazır (${res.pageCount} sayfa)`, 'success');
    } catch (err) {
      toast(
        `PDF hatası: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      setGenerating(false);
    }
  };

  const progressPct = useMemo(() => {
    if (!progress) return 0;
    const base = progress.phase === 'images' ? 0 : progress.phase === 'layout' ? 40 : 50;
    const weight = progress.phase === 'images' ? 40 : progress.phase === 'layout' ? 10 : 50;
    const frac = progress.total > 0 ? progress.done / progress.total : 1;
    return Math.round(base + frac * weight);
  }, [progress]);

  const progressLabel =
    progress?.phase === 'images'
      ? `Görseller (${progress.done}/${progress.total})`
      : progress?.phase === 'layout'
        ? 'Düzen hesaplanıyor'
        : progress?.phase === 'render'
          ? `Sayfalar (${progress.done}/${progress.total})`
          : 'Hazırlanıyor';

  return (
    <div className="qm-wizard-root">
      {/* Focus Top Bar */}
      <header className="qm-wizard-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <FocusExit to="#/books" onExit={onCancel} label="Kapat" />
          <h1 className="qm-wizard-title">
            {existingBook ? 'Kitabı Düzenle' : 'Yeni Kitap'}
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Badge tone="primary" className="tabular">
            {selectedQuestions.length} soru
          </Badge>
          <Badge tone="neutral" className="tabular">
            {previewPlan.pageCount} s.
          </Badge>
        </div>
      </header>

      {/* Clean 3-Step Indicator */}
      <div className="qm-wizard-stepper" role="tablist" aria-label="Kitap adımları">
        {STEPS.map((s) => {
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`qm-wizard-step-btn qm-press ${active ? 'active' : ''}`}
              onClick={() => setStep(s.id)}
              data-testid={`book-step-${s.id}`}
            >
              <span className="qm-wizard-step-num tabular">{s.num}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* ONE STEP PER SCREEN with animated step transitions */}
      <div key={step} className="qm-wizard-step-pane qm-slide-up">
        {/* STEP 1: SELECT QUESTIONS */}
        {step === 'select' && (
          <div className="qm-wizard-stack">
            <div className="qm-recipe-pills">
              {BOOK_RECIPES.map((r) => {
                const cnt = r.selectQuestions(allQuestions).length;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className="qm-recipe-pill qm-press"
                    onClick={() => applyRecipe(r)}
                  >
                    <Icon name={r.icon} size={14} />
                    <span>{r.title}</span>
                    <Badge tone="neutral" className="tabular">
                      {cnt}
                    </Badge>
                  </button>
                );
              })}
            </div>

            <Card className="qm-section-card">
              <div className="qm-wizard-picker-bar">
                <div style={{ flex: 1, minWidth: 160 }}>
                  <TextField
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Soru ara..."
                    aria-label="Kitap sorusu ara"
                  />
                </div>
                <Button
                  variant={countActiveFilters(filter) > 0 ? 'primary' : 'secondary'}
                  size="sm"
                  icon="filter"
                  onClick={() => setFilterOpen(true)}
                >
                  Filtre{countActiveFilters(filter) > 0 ? ` (${countActiveFilters(filter)})` : ''}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === pickerList.length ? [] : pickerList.map((q) => q.id),
                    )
                  }
                >
                  {selectedIds.length === pickerList.length ? 'Temizle' : 'Tümü'}
                </Button>
              </div>

              {pickerList.length === 0 ? (
                <p className="qm-vault-muted">Soru bulunamadı</p>
              ) : (
                <div className="qm-picker-list qm-stagger">
                  {pickerList.map((q) => {
                    const checked = selectedSet.has(q.id);
                    const subj = subjectById(q.subjectId);
                    const top = topicById(q.topicId);
                    const denemeName = q.denemeId ? denemeNameMap.get(q.denemeId) : null;
                    const selIdx = selectedIds.indexOf(q.id);

                    return (
                      <div
                        key={q.id}
                        className={`qm-picker-row qm-press ${checked ? 'checked' : ''}`}
                        onClick={() => toggleQuestion(q.id)}
                        role="checkbox"
                        aria-checked={checked}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleQuestion(q.id);
                          }
                        }}
                      >
                        <div className={`qm-picker-box ${checked ? 'checked' : ''}`}>
                          {checked && <Icon name="check" size={14} />}
                        </div>
                        <QuestionThumb question={q} size="sm" />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 2 }}>
                            <Badge tone="neutral">
                              {q.exam} {subj?.short ?? q.subjectId}
                            </Badge>
                            <Badge tone="neutral">{INTENT_LABELS[q.intent]}</Badge>
                          </div>
                          <div className="qm-picker-title">{top?.name ?? 'Konu yok'}</div>
                          <div className="qm-picker-sub">
                            {denemeName
                              ? `${denemeName}${q.questionNo != null ? ` S.${q.questionNo}` : ''}`
                              : q.source || 'Genel'}
                          </div>
                        </div>

                        {checked && config.ordering === 'manual' && (
                          <div
                            style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <IconButton
                              icon="arrow-up"
                              label="Yukarı"
                              size={15}
                              disabled={selIdx <= 0}
                              onClick={() => moveSelected(q.id, -1)}
                            />
                            <IconButton
                              icon="arrow-down"
                              label="Aşağı"
                              size={15}
                              disabled={selIdx >= selectedIds.length - 1}
                              onClick={() => moveSelected(q.id, 1)}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <div className="qm-wizard-step-foot">
              <div />
              <Button
                variant="primary"
                size="lg"
                icon="arrow-right"
                disabled={selectedQuestions.length === 0}
                onClick={() => setStep('design')}
                className="qm-press"
              >
                Tasarla
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: COVER & LAYOUT */}
        {step === 'design' && (
          <div className="qm-wizard-stack">
            <Card className="qm-section-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <h3 className="qm-section-title">Kapak</h3>
                  <InfoTip text="Kitap başlığını, kapak stilini ve vurgu rengini seç." />
                </div>

                <TextField
                  label="Kitap Başlığı"
                  value={config.title}
                  onChange={(e) => patchConfig('title', e.target.value)}
                  placeholder="TYT Matematik"
                />

                <div className="qm-cover-picker">
                  {COVER_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`qm-cover-option qm-press ${config.cover === opt.value ? 'active' : ''}`}
                      onClick={() => patchConfig('cover', opt.value)}
                    >
                      <MiniCoverThumb
                        cover={opt.value}
                        accent={config.accent}
                        title={config.title.slice(0, 14)}
                        size="sm"
                      />
                      <div className="qm-cover-opt-label">{opt.label}</div>
                    </button>
                  ))}
                </div>

                <div className="qm-swatch-row">
                  {ACCENT_PALETTE.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      aria-label={sw.name}
                      title={sw.name}
                      className={`qm-swatch qm-press ${config.accent === sw.hex ? 'active' : ''}`}
                      style={{ backgroundColor: sw.hex }}
                      onClick={() => patchConfig('accent', sw.hex)}
                    >
                      {config.accent === sw.hex && <Icon name="check" size={14} style={{ color: '#fff' }} />}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            <Card className="qm-section-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <h3 className="qm-section-title">Sayfa Düzeni</h3>
                  <InfoTip text="Çalışma modu boş çözüm alanı bırakır; İnceleme modu çözümleri ve notları gösterir." />
                </div>

                <SegmentedControl
                  fullWidth
                  value={config.mode}
                  options={[
                    { value: 'calisma', label: 'Çalışma' },
                    { value: 'inceleme', label: 'İnceleme' },
                  ]}
                  onChange={(mode) => {
                    setConfig((prev) => ({
                      ...prev,
                      mode,
                      columns: mode === 'inceleme' ? 1 : prev.columns,
                      solutions: mode === 'inceleme' ? 'inline' : prev.solutions === 'inline' ? 'none' : prev.solutions,
                    }));
                    setGeneratedResult(null);
                  }}
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <SegmentedControl
                    fullWidth
                    value={String(config.columns)}
                    options={[
                      { value: '1', label: '1 Sütun' },
                      { value: '2', label: '2 Sütun' },
                    ]}
                    onChange={(v) => patchConfig('columns', v === '2' ? 2 : 1)}
                  />
                  <SegmentedControl
                    fullWidth
                    value={config.paper}
                    options={[
                      { value: 'A4', label: 'A4' },
                      { value: 'A5', label: 'A5' },
                    ]}
                    onChange={(p) => patchConfig('paper', p)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Select
                    label="Sıralama"
                    value={config.ordering}
                    options={[
                      { value: 'subject_topic', label: 'Ders → Konu' },
                      { value: 'intent_difficulty', label: 'Niyet → Zorluk' },
                      { value: 'deneme', label: 'Deneme' },
                      { value: 'manual', label: 'Manuel' },
                    ]}
                    onChange={(v) => patchConfig('ordering', v as BookConfig['ordering'])}
                  />
                  <Select
                    label="Cevap Anahtarı"
                    value={config.answerKey}
                    options={[
                      { value: 'book_end', label: 'Kitap Sonu' },
                      { value: 'section_end', label: 'Bölüm Sonu' },
                      { value: 'page_footer_rotated', label: 'Sayfa Altı' },
                      { value: 'none', label: 'Yok' },
                    ]}
                    onChange={(v) => patchConfig('answerKey', v as BookConfig['answerKey'])}
                  />
                </div>
              </div>
            </Card>

            <Card className="qm-section-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="qm-section-head" style={{ marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <h3 className="qm-section-title">Ekler</h3>
                    <InfoTip text="Optik form, altın kurallar eki ve cep özet seçenekleri." />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAdvanced((v) => !v)}
                  >
                    {showAdvanced ? 'Gizle' : 'Detay'}
                  </Button>
                </div>

                <div data-testid="toggle-optic-form">
                  <Switch
                    label="Optik Form"
                    checked={Boolean(config.includeOpticForm)}
                    onChange={(v) => patchConfig('includeOpticForm', v)}
                  />
                </div>
                <div data-testid="toggle-golden-rules-appendix">
                  <Switch
                    label="Altın Kurallar Eki"
                    checked={Boolean(config.includeGoldenRulesAppendix)}
                    onChange={(v) => patchConfig('includeGoldenRulesAppendix', v)}
                  />
                </div>
                <div data-testid="toggle-pocket-rules">
                  <Switch
                    label="Cep Özet Modu"
                    checked={config.presetKind === 'pocket_rules'}
                    onChange={(v) => patchConfig('presetKind', v ? 'pocket_rules' : 'standard')}
                  />
                </div>
                <Switch
                  label="Toner Tasarrufu"
                  checked={tonerSaver}
                  onChange={(v) => {
                    setTonerSaver(v);
                    setGeneratedResult(null);
                  }}
                />

                {showAdvanced && (
                  <div className="qm-wizard-advanced qm-fade-in">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <TextField
                        label="Alt Başlık"
                        value={config.subtitle}
                        onChange={(e) => patchConfig('subtitle', e.target.value)}
                      />
                      <TextField
                        label="Hazırlayan"
                        value={config.author}
                        onChange={(e) => patchConfig('author', e.target.value)}
                      />
                    </div>
                    {config.mode === 'calisma' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <Select
                          label="Çözüm Alanı"
                          value={config.solutionSpace}
                          options={[
                            { value: 'small', label: 'Kompakt' },
                            { value: 'medium', label: 'Orta' },
                            { value: 'large', label: 'Geniş' },
                            { value: 'half_page', label: 'Yarım Sayfa' },
                          ]}
                          onChange={(v) => patchConfig('solutionSpace', v as BookConfig['solutionSpace'])}
                        />
                        <Select
                          label="Rehber"
                          value={config.solutionGuide}
                          options={[
                            { value: 'dots', label: 'Noktalı' },
                            { value: 'lines', label: 'Çizgili' },
                            { value: 'grid', label: 'Kareli' },
                            { value: 'blank', label: 'Boş' },
                          ]}
                          onChange={(v) => patchConfig('solutionGuide', v as BookConfig['solutionGuide'])}
                        />
                      </div>
                    )}
                    <Select
                      label="Çözümler"
                      value={config.solutions}
                      options={[
                        { value: 'none', label: 'Yok' },
                        { value: 'inline', label: 'Soru Altı' },
                        { value: 'book_end', label: 'Kitap Sonu' },
                      ]}
                      onChange={(v) => patchConfig('solutions', v as BookConfig['solutions'])}
                    />
                    <Switch
                      label="Cevap Rozeti"
                      checked={answerUnderQuestion}
                      onChange={(v) => {
                        setAnswerUnderQuestion(v);
                        setGeneratedResult(null);
                      }}
                    />
                    <Switch
                      label="İçindekiler"
                      checked={config.toc}
                      onChange={(v) => patchConfig('toc', v)}
                    />
                    <Switch
                      label="Sayfa No"
                      checked={config.header && config.pageNumbers}
                      onChange={(v) => {
                        setConfig((prev) => ({ ...prev, header: v, pageNumbers: v }));
                        setGeneratedResult(null);
                      }}
                    />
                    <Switch
                      label="Notlar"
                      checked={config.includeNotes}
                      onChange={(v) => patchConfig('includeNotes', v)}
                    />
                    <Switch
                      label="AI Notları"
                      checked={config.includeAiNotes}
                      onChange={(v) => patchConfig('includeAiNotes', v)}
                    />
                    <Switch
                      label="Hata Etiketleri"
                      checked={config.includeErrorTags}
                      onChange={(v) => patchConfig('includeErrorTags', v)}
                    />
                  </div>
                )}
              </div>
            </Card>

            <div className="qm-wizard-step-foot">
              <Button variant="secondary" icon="arrow-left" onClick={() => setStep('select')}>
                Geri
              </Button>
              <Button variant="primary" size="lg" icon="arrow-right" onClick={() => setStep('preview')} className="qm-press">
                Önizle
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: PREVIEW & GENERATE */}
        {step === 'preview' && (
          <div className="qm-wizard-stack">
            <BookPreview plan={previewPlan} tonerSaver={tonerSaver} />

            <Card className="qm-section-card">
              <div className="qm-qdetail-facts" style={{ marginBottom: 'var(--space-3)' }}>
                <Badge tone="primary">{config.title || 'Questmark Kitabı'}</Badge>
                <Badge tone="neutral" className="tabular">{selectedQuestions.length} soru</Badge>
                <Badge tone="neutral" className="tabular">{previewPlan.pageCount} sayfa</Badge>
                <Badge tone="neutral">{config.columns} sütun · {config.paper}</Badge>
              </div>

              {generating && (
                <div style={{ marginBottom: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-xs)' }}>
                    <span>{progressLabel}</span>
                    <strong className="tabular">%{progressPct}</strong>
                  </div>
                  <ProgressBar value={progressPct} ariaLabel="PDF oluşturma ilerlemesi" />
                </div>
              )}

              {generatedResult && (
                <div className="qm-generated-banner qm-pop-in" style={{ marginTop: 0, marginBottom: 'var(--space-3)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong>PDF Hazır</strong>
                    <Badge tone="success" className="tabular">
                      {generatedResult.pageCount} s. · {(generatedResult.blob.size / 1024).toFixed(0)} KB
                    </Badge>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="download"
                      onClick={() =>
                        platform.saveFile(
                          generatedResult.filename,
                          generatedResult.blob,
                          'application/pdf',
                        )
                      }
                    >
                      İndir
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="share"
                      onClick={() =>
                        platform.shareFile(
                          generatedResult.filename,
                          generatedResult.blob,
                          'application/pdf',
                        )
                      }
                    >
                      Paylaş
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onSaved(generatedResult.book)}
                    >
                      Bitir
                    </Button>
                  </div>
                </div>
              )}

              <div className="qm-wizard-step-foot">
                <Button variant="secondary" icon="arrow-left" onClick={() => setStep('design')}>
                  Tasarla
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  icon="download"
                  loading={generating}
                  disabled={selectedQuestions.length === 0}
                  onClick={handleGenerateAndSave}
                  className="qm-press"
                >
                  PDF Oluştur
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>

      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filter}
        onChange={setFilter}
        counts={countForFilterSheet}
      />
    </div>
  );
}
