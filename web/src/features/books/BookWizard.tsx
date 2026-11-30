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
  Icon,
  IconButton,
  ProgressBar,
  QuestionThumb,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
  TextField,
} from '../../ui';
import { BookPreview, MiniCoverThumb } from './BookPreview';
import { BOOK_RECIPES, slugifyFilename, type BookRecipe } from './recipes';

type WizardStep = 'select' | 'design' | 'preview';

const ACCENT_PALETTE = [
  { hex: '#2F7A6B', name: 'Orman Yeşili' },
  { hex: '#4F74CF', name: 'Kobalt Mavi' },
  { hex: '#CC5546', name: 'Kiremit' },
  { hex: '#C98A1E', name: 'Kehribar' },
  { hex: '#9A5EB8', name: 'Mürdüm' },
  { hex: '#1E2227', name: 'Grafit' },
];

const COVER_OPTIONS: { value: BookConfig['cover']; label: string; desc: string }[] = [
  { value: 'minimal', label: 'Minimal', desc: 'Temiz başlık ve ince vurgu çizgisi' },
  { value: 'band', label: 'Editoryal', desc: 'Sol renk şeridi ve ders etiketleri' },
  { value: 'osym', label: 'ÖSYM Fasikül', desc: 'Klasik çerçeveli sınav kitapçığı' },
  { value: 'grid', label: 'Koyu Vurgu', desc: 'Kareli defter + koyu başlık bloğu' },
  { value: 'none', label: 'Kırtasiye Tasarruf', desc: 'Kapaksız, kompakt 1. sayfa şeridi' },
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

  // Sync initial selection if allQuestions arrived asynchronously right after mount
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

  // Live WYSIWYG LayoutPlan (pure, sync, zero pdf-lib overhead!)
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
    toast(`"${recipe.title}" uygulandı (${picked.length} soru)`, 'info');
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
      toast('PDF üretmek için en az 1 soru seçmelisin', 'error');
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
      const title = config.title.trim() || 'Questmark Soru Kitabı';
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
      toast(`"${title}" (${res.pageCount} sayfa) oluşturuldu ve kaydedildi!`, 'success');
    } catch (err) {
      toast(
        `PDF oluşturulurken hata oluştu: ${err instanceof Error ? err.message : String(err)}`,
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
      ? `Görseller hazırlanıyor (${progress.done}/${progress.total})...`
      : progress?.phase === 'layout'
        ? 'Sayfa düzeni ve İçindekiler hesaplanıyor...'
        : progress?.phase === 'render'
          ? `PDF sayfaları çiziliyor (${progress.done}/${progress.total})...`
          : 'Hazırlanıyor...';

  return (
    <div className="qm-wizard-root">
      <div className="qm-wizard-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Button variant="ghost" size="sm" icon="arrow-left" onClick={onCancel}>
            Kitaplarım
          </Button>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>
            {existingBook ? 'Kitabı Düzenle' : 'Yeni Kitap Oluştur'}
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Badge tone="primary" className="tabular">
            {selectedQuestions.length} soru
          </Badge>
          <Badge tone="neutral" className="tabular">
            ~{previewPlan.pageCount} sayfa
          </Badge>
        </div>
      </div>

      <Tabs<WizardStep>
        value={step}
        onChange={setStep}
        items={[
          { value: 'select', label: '1. Soruları Seç', count: selectedQuestions.length },
          { value: 'design', label: '2. Kapak & Düzen' },
          { value: 'preview', label: '3. Önizle & Oluştur', count: previewPlan.pageCount },
        ]}
      />

      <div className="qm-wizard-split">
        {/* Left: Wizard Step Controls */}
        <div className="qm-wizard-form">
          {step === 'select' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {/* Quick Smart Recipes bar */}
              <Card>
                <div className="qm-field-label" style={{ marginBottom: 8 }}>
                  Hızlı Akıllı Tarifler (Tek Tık Doldur)
                </div>
                <div className="qm-recipe-pills">
                  {BOOK_RECIPES.map((r) => {
                    const cnt = r.selectQuestions(allQuestions).length;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className="qm-recipe-pill"
                        onClick={() => applyRecipe(r)}
                      >
                        <Icon name={r.icon} size={15} />
                        <span>{r.title}</span>
                        <Badge tone="neutral" className="tabular">
                          {cnt}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* Filter + Search */}
              <Card>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 'var(--space-3)' }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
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
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedIds(pickerList.map((q) => q.id))}
                  >
                    Görünenleri Seç ({pickerList.length})
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                    Temizle
                  </Button>
                </div>

                {pickerList.length === 0 ? (
                  <p className="qm-vault-muted">Bu filtreyle eşleşen soru bulunamadı.</p>
                ) : (
                  <div className="qm-picker-list">
                    {pickerList.map((q) => {
                      const checked = selectedSet.has(q.id);
                      const subj = subjectById(q.subjectId);
                      const top = topicById(q.topicId);
                      const denemeName = q.denemeId ? denemeNameMap.get(q.denemeId) : null;
                      const selIdx = selectedIds.indexOf(q.id);

                      return (
                        <div
                          key={q.id}
                          className={`qm-picker-row ${checked ? 'checked' : ''}`}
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
                              {q.correctAnswer && <Badge tone="success">Cevap {q.correctAnswer}</Badge>}
                            </div>
                            <div className="qm-picker-title">{top?.name ?? 'Konu belirtilmedi'}</div>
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
                                label="Yukarı taşı"
                                size={15}
                                disabled={selIdx <= 0}
                                onClick={() => moveSelected(q.id, -1)}
                              />
                              <IconButton
                                icon="arrow-down"
                                label="Aşağı taşı"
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

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-3)' }}>
                  <Button
                    variant="primary"
                    icon="arrow-right"
                    disabled={selectedQuestions.length === 0}
                    onClick={() => setStep('design')}
                  >
                    Kapak & Düzen Ayarlarına Geç
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {step === 'design' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {/* Title & Cover */}
              <Card>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                  <h3 className="qm-section-title">Kitap Bilgileri & Kapak</h3>
                  <TextField
                    label="Kitap Başlığı"
                    value={config.title}
                    onChange={(e) => patchConfig('title', e.target.value)}
                    placeholder="Örn: TYT Matematik Tuzakları"
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <TextField
                      label="Alt Başlık"
                      value={config.subtitle}
                      onChange={(e) => patchConfig('subtitle', e.target.value)}
                      placeholder="Kişisel çalışma fasikülü"
                    />
                    <TextField
                      label="Hazırlayan / İsim"
                      value={config.author}
                      onChange={(e) => patchConfig('author', e.target.value)}
                      placeholder="Adın"
                    />
                  </div>

                  <div>
                    <div className="qm-field-label" style={{ marginBottom: 8 }}>
                      Kapak Tasarımı
                    </div>
                    <div className="qm-cover-picker">
                      {COVER_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className={`qm-cover-option ${config.cover === opt.value ? 'active' : ''}`}
                          onClick={() => patchConfig('cover', opt.value)}
                        >
                          <MiniCoverThumb
                            cover={opt.value}
                            accent={config.accent}
                            title={config.title.slice(0, 14)}
                            size="sm"
                          />
                          <div className="qm-cover-opt-label">{opt.label}</div>
                          <div className="qm-cover-opt-desc">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="qm-field-label" style={{ marginBottom: 8 }}>
                      Vurgu Rengi
                    </div>
                    <div className="qm-swatch-row">
                      {ACCENT_PALETTE.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          aria-label={sw.name}
                          title={sw.name}
                          className={`qm-swatch ${config.accent === sw.hex ? 'active' : ''}`}
                          style={{ backgroundColor: sw.hex }}
                          onClick={() => patchConfig('accent', sw.hex)}
                        >
                          {config.accent === sw.hex && <Icon name="check" size={14} style={{ color: '#fff' }} />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>

              {/* Mode, Columns, Ordering */}
              <Card>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                  <h3 className="qm-section-title">Sayfa Düzeni & Mod</h3>

                  <div>
                    <div className="qm-field-label" style={{ marginBottom: 6 }}>
                      Kitap Modu
                    </div>
                    <SegmentedControl
                      fullWidth
                      value={config.mode}
                      options={[
                        { value: 'calisma', label: 'Çalışma Modu (Boş Çözüm Alanı)' },
                        { value: 'inceleme', label: 'İnceleme Modu (Çözüm & Notlar)' },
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
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <div className="qm-field-label" style={{ marginBottom: 6 }}>
                        Sütun Düzeni
                      </div>
                      <SegmentedControl
                        fullWidth
                        value={String(config.columns)}
                        options={[
                          { value: '1', label: '1 Sütun' },
                          { value: '2', label: '2 Sütun (ÖSYM)' },
                        ]}
                        onChange={(v) => patchConfig('columns', v === '2' ? 2 : 1)}
                      />
                    </div>

                    <div>
                      <div className="qm-field-label" style={{ marginBottom: 6 }}>
                        Kağıt Boyutu
                      </div>
                      <SegmentedControl
                        fullWidth
                        value={config.paper}
                        options={[
                          { value: 'A4', label: 'A4' },
                          { value: 'A5', label: 'A5 Cep' },
                        ]}
                        onChange={(p) => patchConfig('paper', p)}
                      />
                    </div>
                  </div>

                  <Select
                    label="Bölüm & Soru Sıralaması"
                    value={config.ordering}
                    options={[
                      { value: 'subject_topic', label: 'Ders → Konu (Önerilen)' },
                      { value: 'intent_difficulty', label: 'Kayıt Niyeti → Zorluk' },
                      { value: 'deneme', label: 'Deneme Bazında' },
                      { value: 'manual', label: 'Manuel Seçim Sırası' },
                    ]}
                    onChange={(v) => patchConfig('ordering', v as BookConfig['ordering'])}
                  />

                  {config.mode === 'calisma' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <Select
                        label="Çözüm Alanı Boyutu"
                        value={config.solutionSpace}
                        options={[
                          { value: 'small', label: 'Kompakt (%16)' },
                          { value: 'medium', label: 'Orta (%27)' },
                          { value: 'large', label: 'Geniş (%40)' },
                          { value: 'half_page', label: 'Yarım Sayfa' },
                        ]}
                        onChange={(v) => patchConfig('solutionSpace', v as BookConfig['solutionSpace'])}
                      />
                      <Select
                        label="Çözüm Alanı Rehberi"
                        value={config.solutionGuide}
                        options={[
                          { value: 'dots', label: 'Noktalı' },
                          { value: 'lines', label: 'Çizgili' },
                          { value: 'grid', label: 'Kareli' },
                          { value: 'blank', label: 'Düz Boş' },
                        ]}
                        onChange={(v) => patchConfig('solutionGuide', v as BookConfig['solutionGuide'])}
                      />
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <Select
                      label="Cevap Anahtarı Konumu"
                      value={config.answerKey}
                      options={[
                        { value: 'book_end', label: 'Kitap Sonunda' },
                        { value: 'section_end', label: 'Her Bölüm Sonunda' },
                        { value: 'page_footer_rotated', label: 'Sayfa Altı 180° Ters (Baskı Dostu)' },
                        { value: 'none', label: 'Cevap Anahtarı Yok' },
                      ]}
                      onChange={(v) => patchConfig('answerKey', v as BookConfig['answerKey'])}
                    />
                    <Select
                      label="Çözüm Görselleri & Notlar"
                      value={config.solutions}
                      options={[
                        { value: 'none', label: 'Çözüm Ekleme' },
                        { value: 'inline', label: 'Soru Altında (Satır İçi)' },
                        { value: 'book_end', label: 'Kitap Sonunda Çözümler Bölümü' },
                      ]}
                      onChange={(v) => patchConfig('solutions', v as BookConfig['solutions'])}
                    />
                  </div>
                </div>
              </Card>

              {/* Toggles & Print-shop saver */}
              <Card>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <h3 className="qm-section-title" style={{ marginBottom: 6 }}>
                    İçerik & Kırtasiye Seçenekleri
                  </h3>
                  <div data-testid="toggle-optic-form">
                    <Switch
                      label="ÖSYM Optik Cevap Formu Ekle"
                      description="Kitap sonuna basılabilir A–E kabarcıklı optik form ve net tablosu ekler"
                      checked={Boolean(config.includeOpticForm)}
                      onChange={(v) => patchConfig('includeOpticForm', v)}
                    />
                  </div>
                  <div data-testid="toggle-golden-rules-appendix">
                    <Switch
                      label="Altın Kurallar Eki Ekle"
                      description="Sorulara eklediğin altın kuralları ve kritik notları ders bazında ek bölümde listeler"
                      checked={Boolean(config.includeGoldenRulesAppendix)}
                      onChange={(v) => patchConfig('includeGoldenRulesAppendix', v)}
                    />
                  </div>
                  <div data-testid="toggle-pocket-rules">
                    <Switch
                      label="Son 48 Saat Cep Özet Modu (2 Sütun)"
                      description="Soru görselleri yerine yalnızca altın kurallar, tuzaklar ve notlardan oluşan kompakt cep özeti üretir"
                      checked={config.presetKind === 'pocket_rules'}
                      onChange={(v) => patchConfig('presetKind', v ? 'pocket_rules' : 'standard')}
                    />
                  </div>
                  <Switch
                    label="Toner Tasarrufu (Gri Ton / Düşük Mürekkep)"
                    description="Görselleri gri tona çevirir ve koyu kapak dolgusunu sadeleştirir"
                    checked={tonerSaver}
                    onChange={(v) => {
                      setTonerSaver(v);
                      setGeneratedResult(null);
                    }}
                  />
                  <Switch
                    label="Doğru cevabı sorunun altında göster"
                    description="Her sorunun başlığında küçük cevap rozeti basar"
                    checked={answerUnderQuestion}
                    onChange={(v) => {
                      setAnswerUnderQuestion(v);
                      setGeneratedResult(null);
                    }}
                  />
                  <Switch
                    label="İçindekiler Sayfası (TOC)"
                    description="Tam hesaplanmış sayfa numaralarıyla bölüm dizini"
                    checked={config.toc}
                    onChange={(v) => patchConfig('toc', v)}
                  />
                  <Switch
                    label="Üst Bilgi & Sayfa Numaraları"
                    checked={config.header && config.pageNumbers}
                    onChange={(v) => {
                      setConfig((prev) => ({ ...prev, header: v, pageNumbers: v }));
                      setGeneratedResult(null);
                    }}
                  />
                  <Switch
                    label="Soru Meta Satırı (Ders · Konu · Deneme)"
                    checked={config.includeMeta}
                    onChange={(v) => patchConfig('includeMeta', v)}
                  />
                  <Switch
                    label="Kişisel Notlarımı Dahil Et"
                    checked={config.includeNotes}
                    onChange={(v) => patchConfig('includeNotes', v)}
                  />
                  <Switch
                    label="Sokratik Rehber Notlarını Dahil Et"
                    checked={config.includeAiNotes}
                    onChange={(v) => patchConfig('includeAiNotes', v)}
                  />
                  <Switch
                    label="Hata Tipi Etiketlerini Göster"
                    checked={config.includeErrorTags}
                    onChange={(v) => patchConfig('includeErrorTags', v)}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'var(--space-4)' }}>
                  <Button variant="ghost" icon="arrow-left" onClick={() => setStep('select')}>
                    Sorulara Dön
                  </Button>
                  <Button variant="primary" icon="arrow-right" onClick={() => setStep('preview')}>
                    Önizle & PDF Üret
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {step === 'preview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              <Card>
                <h3 className="qm-section-title" style={{ marginBottom: 'var(--space-2)' }}>
                  Yayımlamaya Hazır
                </h3>
                <div className="qm-summary-grid">
                  <div className="qm-fsrs-stat">
                    <span>Başlık</span>
                    <strong>{config.title || 'Questmark Soru Kitabı'}</strong>
                  </div>
                  <div className="qm-fsrs-stat">
                    <span>Soru / Sayfa</span>
                    <strong className="tabular">
                      {selectedQuestions.length} soru · {previewPlan.pageCount} sayfa
                    </strong>
                  </div>
                  <div className="qm-fsrs-stat">
                    <span>Düzen</span>
                    <strong>
                      {config.presetKind === 'pocket_rules'
                        ? `Cep Özet · 2 Sütun · ${config.paper}`
                        : `${config.mode === 'calisma' ? 'Çalışma' : 'İnceleme'} · ${config.columns} Sütun · ${config.paper}`}
                    </strong>
                  </div>
                  <div className="qm-fsrs-stat">
                    <span>Cevap Anahtarı</span>
                    <strong>
                      {config.answerKey === 'page_footer_rotated'
                        ? 'Sayfa Altı 180° Ters'
                        : config.answerKey === 'book_end'
                          ? 'Kitap Sonu'
                          : config.answerKey === 'section_end'
                            ? 'Bölüm Sonu'
                            : 'Yok'}
                    </strong>
                  </div>
                </div>

                {generating && (
                  <div style={{ marginTop: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-xs)' }}>
                      <span>{progressLabel}</span>
                      <strong className="tabular">%{progressPct}</strong>
                    </div>
                    <ProgressBar value={progressPct} ariaLabel="PDF oluşturma ilerlemesi" />
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="primary"
                    size="lg"
                    icon="download"
                    loading={generating}
                    disabled={selectedQuestions.length === 0}
                    onClick={handleGenerateAndSave}
                  >
                    PDF Oluştur & Kaydet
                  </Button>
                  <Button variant="secondary" icon="edit" onClick={() => setStep('design')}>
                    Düzeni Değiştir
                  </Button>
                </div>

                {generatedResult && (
                  <div className="qm-generated-banner">
                    <div>
                      <strong>PDF Hazır: {generatedResult.filename}</strong>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                        {generatedResult.pageCount} sayfa · {(generatedResult.blob.size / 1024).toFixed(0)} KB ·
                        Kitaplarım arşivine kaydedildi
                      </div>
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
                        Tekrar İndir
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
                        Kitaplarıma Git
                      </Button>
                    </div>
                  </div>
                )}
              </Card>

              {/* Mobile preview rendered inline in step 3 */}
              <div className="qm-mobile-only-preview">
                <BookPreview plan={previewPlan} tonerSaver={tonerSaver} />
              </div>
            </div>
          )}
        </div>

        {/* Right: Always-visible Live Visual Preview on Desktop >= 900px */}
        <aside className="qm-wizard-preview-pane" aria-label="Canlı kitap önizlemesi">
          <BookPreview plan={previewPlan} tonerSaver={tonerSaver} />
        </aside>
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
