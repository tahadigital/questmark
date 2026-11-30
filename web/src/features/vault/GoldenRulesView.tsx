import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { db } from '../../core/db/db';
import { Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import {
  collectGoldenRules,
  filterGoldenRules,
  type GoldenRuleItem,
  type GoldenRuleSource,
} from '../../core/goldenRules';
import { platform } from '../../core/platform';
import { useSettings } from '../../core/settings';
import { EXAM_LIST, INTENT_LABELS, INTENT_TONES } from '../../core/taxonomy/labels';
import { SUBJECTS, subjectById, subjectsByExam } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import { formatTrDate } from '../../core/time';
import type { BookConfig, Exam, Question } from '../../core/types';
import { DEFAULT_BOOK_CONFIG } from '../../pdf/layout';
import { Badge, Button, Card, Chip, EmptyState, Icon, Select, TextArea } from '../../ui';
import { slugifyFilename } from '../books/recipes';
import './vault.css';

export interface GoldenRulesViewProps {
  embedded?: boolean;
}

const SUBJECT_ORDER_MAP = new Map<string, number>(SUBJECTS.map((s) => [s.id, s.order]));

const SOURCE_BADGE_TONE: Record<GoldenRuleSource, 'warning' | 'primary' | 'violet'> = {
  question: 'warning',
  ai_cache: 'primary',
  ai_note: 'violet',
};

const SOURCE_SHORT_LABEL: Record<GoldenRuleSource, string> = {
  question: 'Kişisel Altın Kural',
  ai_cache: 'AI Rehber',
  ai_note: 'Sokratik Özet',
};

interface RuleGroup {
  subjectId: string;
  exam: Exam;
  subjectName: string;
  subjectColor: string;
  items: GoldenRuleItem[];
}

export function GoldenRulesView({ embedded = false }: GoldenRulesViewProps): JSX.Element {
  const settings = useSettings();
  const questions = useLiveQuery(() => db.questions.toArray(), [], []) ?? [];
  const aiCache = useLiveQuery(() => db.aiCache.toArray(), [], []) ?? [];

  const [search, setSearch] = useState('');
  const [examFilter, setExamFilter] = useState<Exam | 'ALL'>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<GoldenRuleSource | 'ALL'>('ALL');

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const questionMap = useMemo(
    () => new Map<string, Question>(questions.map((q) => [q.id, q])),
    [questions],
  );

  const allRules = useMemo(
    () => collectGoldenRules(questions, aiCache),
    [questions, aiCache],
  );

  const filteredRules = useMemo(
    () =>
      filterGoldenRules(allRules, {
        exam: examFilter === 'ALL' ? undefined : examFilter,
        subjectId: subjectFilter || undefined,
        source: sourceFilter === 'ALL' ? undefined : sourceFilter,
        text: search.trim() || undefined,
      }),
    [allRules, examFilter, subjectFilter, sourceFilter, search],
  );

  const subjectOptions = useMemo(() => {
    const pool = examFilter === 'ALL' ? SUBJECTS : subjectsByExam(examFilter);
    const counts = new Map<string, number>();
    for (const r of allRules) {
      if (examFilter !== 'ALL' && r.exam !== examFilter) continue;
      counts.set(r.subjectId, (counts.get(r.subjectId) ?? 0) + 1);
    }
    return pool
      .filter((s) => (counts.get(s.id) ?? 0) > 0 || s.id === subjectFilter)
      .map((s) => ({
        value: s.id,
        label: `${s.exam} · ${s.name} (${counts.get(s.id) ?? 0})`,
      }));
  }, [allRules, examFilter, subjectFilter]);

  const groupedRules = useMemo<RuleGroup[]>(() => {
    const bySubject = new Map<string, GoldenRuleItem[]>();
    for (const item of filteredRules) {
      const list = bySubject.get(item.subjectId) ?? [];
      list.push(item);
      bySubject.set(item.subjectId, list);
    }

    return Array.from(bySubject.entries())
      .sort(([a], [b]) => {
        const oa = SUBJECT_ORDER_MAP.get(a) ?? 999;
        const ob = SUBJECT_ORDER_MAP.get(b) ?? 999;
        return oa - ob || a.localeCompare(b, 'tr-TR');
      })
      .map(([subjectId, items]) => {
        const subj = subjectById(subjectId);
        return {
          subjectId,
          exam: items[0].exam,
          subjectName: subj?.name ?? subjectId,
          subjectColor: subj?.color ?? '#2F7A6B',
          items,
        };
      });
  }, [filteredRules]);

  const stats = useMemo(() => {
    const uniqueSubjects = new Set(allRules.map((r) => r.subjectId)).size;
    const personal = allRules.filter((r) => r.source === 'question').length;
    const aiDerived = allRules.length - personal;
    return { total: allRules.length, uniqueSubjects, personal, aiDerived };
  }, [allRules]);

  const hasActiveFilters =
    Boolean(search.trim()) || examFilter !== 'ALL' || Boolean(subjectFilter) || sourceFilter !== 'ALL';

  const clearFilters = () => {
    setSearch('');
    setExamFilter('ALL');
    setSubjectFilter('');
    setSourceFilter('ALL');
  };

  const startInlineEdit = (item: GoldenRuleItem) => {
    const q = questionMap.get(item.questionId);
    setEditingKey(item.id);
    setEditDraft(q?.goldenRule?.trim() || item.rule);
  };

  const saveInlineEdit = async (questionId: string) => {
    setSavingEdit(true);
    try {
      const trimmed = editDraft.trim();
      await Questions.update(questionId, { goldenRule: trimmed });
      setEditingKey(null);
      setEditDraft('');
      toast(trimmed ? 'Altın kural güncellendi' : 'Kişisel altın kural temizlendi', 'success');
    } catch (err) {
      toast(
        `Kaydedilemedi: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportPocketPdf = async () => {
    const seen = new Set<string>();
    const targetQuestions: Question[] = [];
    for (const item of filteredRules) {
      if (seen.has(item.questionId)) continue;
      seen.add(item.questionId);
      const q = questionMap.get(item.questionId);
      if (q && q.deletedAt === null) {
        targetQuestions.push(q);
      }
    }

    if (targetQuestions.length === 0) {
      toast('Cep özet PDF için en az 1 altın kural gerekli', 'error');
      return;
    }

    setExportingPdf(true);
    try {
      const { generateBookPdf } = await import('../../pdf/client');
      const scopeLabel =
        examFilter !== 'ALL'
          ? `${examFilter} Altın Kurallar`
          : subjectFilter
            ? `${subjectById(subjectFilter)?.name ?? ''} Altın Kurallar`
            : 'Tüm YKS Altın Kuralları';

      const config: BookConfig = {
        ...DEFAULT_BOOK_CONFIG,
        title: 'Son 48 Saat Cep Özet',
        subtitle: `${scopeLabel} · ${filteredRules.length} kritik kural`,
        author: settings.deviceName || '',
        cover: 'none',
        accent: '#C98A1E',
        ordering: 'subject_topic',
        mode: 'inceleme',
        columns: 2,
        paper: 'A5',
        answerKey: 'none',
        solutions: 'none',
        includeNotes: true,
        includeAiNotes: true,
        includeErrorTags: true,
        includeMeta: true,
        toc: false,
        pageNumbers: true,
        header: true,
        presetKind: 'pocket_rules',
        includeOpticForm: false,
        includeGoldenRulesAppendix: false,
      };

      const res = await generateBookPdf(targetQuestions, config);
      const filename = slugifyFilename('son-48-saat-cep-ozet-altin-kurallar');
      await platform.saveFile(filename, res.blob, 'application/pdf');
      toast(`Son 48 Saat Cep Özet PDF hazır (${res.pageCount} sayfa)`, 'success');
    } catch (err) {
      toast(
        `Cep Özet PDF oluşturulamadı: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const inner = (
    <div className="qm-rules-root" data-testid="golden-rules-view">
      {/* Compact Stats + 1-Tap Pocket PDF Hero Strip */}
      <Card className="qm-rules-hero">
        <div className="qm-rules-hero-main">
          <div className="qm-rules-hero-badges">
            <Badge tone="warning" className="tabular">
              <Icon name="award" size={13} />
              {stats.total} Altın Kural
            </Badge>
            <Badge tone="neutral" className="tabular">
              {stats.uniqueSubjects} Ders
            </Badge>
            {stats.personal > 0 && (
              <Badge tone="neutral" className="tabular">
                {stats.personal} Kişisel
              </Badge>
            )}
            {stats.aiDerived > 0 && (
              <Badge tone="primary" className="tabular">
                {stats.aiDerived} AI / Sokratik
              </Badge>
            )}
          </div>
          <p className="qm-rules-hero-desc">
            Yanlışlarından ve Sokratik rehberden süzülen kritik formüller, soru kökü tuzakları ve 1 dokunuşla basılabilir A5 cep özeti.
          </p>
        </div>
        <div className="qm-rules-hero-actions">
          <Button
            variant="primary"
            size="md"
            icon="download"
            loading={exportingPdf}
            disabled={filteredRules.length === 0}
            onClick={() => void handleExportPocketPdf()}
            data-testid="export-pocket-rules-pdf"
          >
            Son 48 Saat Cep Özet PDF
          </Button>
        </div>
      </Card>

      {/* Search & Filter Toolbar */}
      <Card className="qm-rules-filters-card">
        <div className="qm-rules-search-row">
          <div className="qm-vault-search-wrap">
            <span className="qm-vault-search-icon">
              <Icon name="search" size={18} />
            </span>
            <input
              type="search"
              className="qm-vault-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Altın kural, formül, konu, ders veya etiket ara (ör. isik, türev, EKOK)..."
              aria-label="Altın kurallarda ara"
              data-testid="golden-rules-search"
            />
            {search && (
              <button
                type="button"
                className="qm-vault-search-clear"
                aria-label="Aramayı temizle"
                onClick={() => setSearch('')}
              >
                <Icon name="x" size={15} />
              </button>
            )}
          </div>

          <div className="qm-rules-subject-select">
            <Select
              aria-label="Derse göre filtrele"
              value={subjectFilter}
              placeholder="Tüm Dersler"
              options={subjectOptions}
              onChange={setSubjectFilter}
            />
          </div>
        </div>

        <div className="qm-rules-chips-row">
          <div className="qm-chip-group" role="group" aria-label="Sınav filtresi">
            <Chip
              selected={examFilter === 'ALL'}
              onClick={() => {
                setExamFilter('ALL');
                setSubjectFilter('');
              }}
            >
              Tümü ({allRules.length})
            </Chip>
            {EXAM_LIST.map((ex) => {
              const cnt = allRules.filter((r) => r.exam === ex).length;
              return (
                <Chip
                  key={ex}
                  selected={examFilter === ex}
                  onClick={() => {
                    setExamFilter(ex);
                    setSubjectFilter('');
                  }}
                >
                  {ex} ({cnt})
                </Chip>
              );
            })}
          </div>

          <div className="qm-chip-group" role="group" aria-label="Kaynak filtresi">
            <Chip
              selected={sourceFilter === 'ALL'}
              tone="neutral"
              onClick={() => setSourceFilter('ALL')}
            >
              Tüm Kaynaklar
            </Chip>
            <Chip
              selected={sourceFilter === 'question'}
              tone="warning"
              onClick={() => setSourceFilter('question')}
            >
              Kişisel
            </Chip>
            <Chip
              selected={sourceFilter === 'ai_cache'}
              tone="info"
              onClick={() => setSourceFilter('ai_cache')}
            >
              AI Rehber
            </Chip>
            <Chip
              selected={sourceFilter === 'ai_note'}
              tone="violet"
              onClick={() => setSourceFilter('ai_note')}
            >
              Sokratik Özet
            </Chip>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="qm-rules-filter-summary">
            <span className="tabular">
              {filteredRules.length} / {allRules.length} kural gösteriliyor
            </span>
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Filtreleri Temizle
            </Button>
          </div>
        )}
      </Card>

      {/* Grouped Editorial Rule Cards */}
      {groupedRules.length === 0 ? (
        <Card>
          <EmptyState
            icon={hasActiveFilters ? 'search' : 'award'}
            title={hasActiveFilters ? 'Eşleşen altın kural bulunamadı' : 'Henüz altın kural eklenmemiş'}
            description={
              hasActiveFilters
                ? 'Arama metnini veya sınav/ders filtrelerini değiştirerek diğer kuralları görebilirsin.'
                : 'Herhangi bir sorunun detay sayfasından "Altın Kural" ekleyerek kişisel formül ve tuzak defterini oluştur.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Filtreleri Temizle
                </Button>
              ) : (
                <Button variant="primary" icon="vault" onClick={() => navigate('#/vault')}>
                  Soru Kasasına Git
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="qm-rules-groups">
          {groupedRules.map((group) => (
            <section key={group.subjectId} className="qm-rules-group">
              <div className="qm-rules-group-head">
                <div className="qm-rules-group-title">
                  <span
                    className="qm-subj-dot"
                    style={{ backgroundColor: group.subjectColor, width: 11, height: 11 }}
                  />
                  <h2>
                    {group.exam} · {group.subjectName}
                  </h2>
                </div>
                <Badge tone="neutral" className="tabular">
                  {group.items.length} kural
                </Badge>
              </div>

              <div className="qm-rules-grid">
                {group.items.map((item) => {
                  const topic = topicById(item.topicId);
                  const isEditing = editingKey === item.id;

                  return (
                    <article
                      key={item.id}
                      className="qm-rule-card"
                      style={{ ['--rule-accent' as string]: group.subjectColor }}
                      data-testid="golden-rule-card"
                    >
                      <div className="qm-rule-card-accent" aria-hidden="true" />
                      <div className="qm-rule-card-inner">
                        <div className="qm-rule-card-head">
                          <div className="qm-rule-card-chips">
                            <span className="qm-rule-topic-pill">
                              {topic?.name ?? group.subjectName}
                            </span>
                            <Badge tone={SOURCE_BADGE_TONE[item.source]}>
                              {SOURCE_SHORT_LABEL[item.source]}
                            </Badge>
                            <Badge tone={INTENT_TONES[item.intent]}>
                              {INTENT_LABELS[item.intent]}
                            </Badge>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="qm-rule-edit-box">
                            <TextArea
                              label="Altın Kuralı Düzenle"
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              placeholder="1-2 cümlelik net kural veya formül..."
                              rows={3}
                              data-testid="inline-golden-rule-input"
                            />
                            <div className="qm-rule-edit-actions">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={savingEdit}
                                onClick={() => {
                                  setEditingKey(null);
                                  setEditDraft('');
                                }}
                              >
                                Vazgeç
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                icon="check"
                                loading={savingEdit}
                                onClick={() => void saveInlineEdit(item.questionId)}
                                data-testid="save-golden-rule-btn"
                              >
                                Kaydet
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <blockquote className="qm-rule-quote">{item.rule}</blockquote>
                        )}

                        <div className="qm-rule-card-foot">
                          <div className="qm-rule-meta">
                            {item.sourceName && (
                              <span>
                                {item.sourceName}
                                {item.questionNo != null ? ` · S.${item.questionNo}` : ''}
                              </span>
                            )}
                            <span>{formatTrDate(item.updatedAt, 'short')}</span>
                            {item.tags.slice(0, 3).map((tag) => (
                              <span key={tag} className="qm-rule-tag">
                                #{tag}
                              </span>
                            ))}
                          </div>

                          <div className="qm-rule-actions">
                            {!isEditing && (
                              <Button
                                variant="ghost"
                                size="sm"
                                icon="edit"
                                onClick={() => startInlineEdit(item)}
                                data-testid="edit-golden-rule-btn"
                              >
                                Düzenle
                              </Button>
                            )}
                            <Button
                              variant="secondary"
                              size="sm"
                              icon="external-link"
                              onClick={() => navigate(`#/vault/q/${item.questionId}`)}
                            >
                              Soruya Git
                            </Button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );

  if (embedded) return inner;

  return (
    <div className="qm-page">
      <header className="qm-page-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="qm-page-title">Altın Kurallar & Formül Defteri</h1>
          <p className="qm-page-subtitle">
            Sınav öncesi kritik kurallar, tuzaklar ve 1 dokunuşla Son 48 Saat Cep Özet PDF&apos;i
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="secondary" size="sm" icon="map" onClick={() => navigate('#/vault/map')}>
            Müfredat Haritası
          </Button>
          <Button variant="secondary" size="sm" icon="arrow-left" onClick={() => navigate('#/vault')}>
            Kasaya Dön
          </Button>
        </div>
      </header>
      {inner}
    </div>
  );
}

export default GoldenRulesView;
