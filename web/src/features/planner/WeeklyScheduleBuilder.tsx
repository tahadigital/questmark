import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import {
  CURRICULUM_METADATA,
  getCurriculumTopicById,
  getCurriculumTopics,
  type CurriculumStage,
} from '../../core/curriculum';
import { StudyPlanLogs, StudyPlans } from '../../core/db/repos';
import { toast } from '../../core/events';
import { detectCurriculumSystem, useSettings } from '../../core/settings';
import { addCalendarDays, localDateKey, recordStreakActivity } from '../../core/streak';
import { SUBJECTS, subjectById } from '../../core/taxonomy/subjects';
import type { Exam, StudyPlanBlock, StudyPlanLog } from '../../core/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  Modal,
  ProgressBar,
  Select,
  TextField,
} from '../../ui';
import { formatStudyDurationTr, formatSubjectOptionLabel } from './StudyStopwatch';

export interface WeeklyScheduleBuilderProps {
  onStartBlock(subjectId: string, topicId: string | null, label: string): void;
}

type DayFilter = 'all' | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6;
type ExamFilter = 'ALL' | Exam;

const DAY_NAMES_FULL: Record<number, string> = {
  [-1]: 'Her Gün',
  0: 'Pazartesi',
  1: 'Salı',
  2: 'Çarşamba',
  3: 'Perşembe',
  4: 'Cuma',
  5: 'Cumartesi',
  6: 'Pazar',
};

const DAY_NAMES_SHORT: Record<number, string> = {
  [-1]: 'Her Gün',
  0: 'Pzt',
  1: 'Sal',
  2: 'Çar',
  3: 'Per',
  4: 'Cum',
  5: 'Cmt',
  6: 'Paz',
};

const DAY_FILTER_PILLS: Array<{ value: DayFilter; label: string }> = [
  { value: 'all', label: 'Tümü' },
  { value: -1, label: 'Her Gün' },
  { value: 0, label: 'Pzt' },
  { value: 1, label: 'Sal' },
  { value: 2, label: 'Çar' },
  { value: 3, label: 'Per' },
  { value: 4, label: 'Cum' },
  { value: 5, label: 'Cmt' },
  { value: 6, label: 'Paz' },
];

const DAY_SELECT_OPTIONS = [
  { value: '-1', label: 'Her Gün' },
  { value: '0', label: 'Pazartesi' },
  { value: '1', label: 'Salı' },
  { value: '2', label: 'Çarşamba' },
  { value: '3', label: 'Perşembe' },
  { value: '4', label: 'Cuma' },
  { value: '5', label: 'Cumartesi' },
  { value: '6', label: 'Pazar' },
];

const DURATION_PRESETS = [30, 45, 60, 90] as const;

const STAGE_SHORT_LABELS: Record<CurriculumStage, string> = {
  tyt: 'TYT',
  '11': '11. Sınıf',
  '12': '12. Sınıf',
  ydt: 'YDT',
};

interface TemplateBlockSpec {
  dayOfWeek: number;
  startTime: string;
  durationMin: number;
  subjectId: string;
  topicId?: string | null;
  title: string;
}

interface ScheduleTemplate {
  id: string;
  title: string;
  badge: string;
  description: string;
  weeklyHoursLabel: string;
  blocks: TemplateBlockSpec[];
}

const STARTER_TEMPLATES: ScheduleTemplate[] = [
  {
    id: 'maarif-11-balanced',
    title: '11. Sınıf Maarif Dengeli',
    badge: 'Maarif · YKS 2028',
    description:
      'Her gün TYT Paragraf + Problem rutini ile birlikte 11. sınıf Maarif Matematik (Trigonometri, Logaritma, İstatistik) ve Fen blokları.',
    weeklyHoursLabel: '~15 sa / hafta · 9 blok',
    blocks: [
      {
        dayOfWeek: -1,
        startTime: '16:30',
        durationMin: 30,
        subjectId: 'tyt-turkce',
        topicId: 'tyt-turkce-paragraf',
        title: 'Günlük Paragraf Rutini (20 Soru)',
      },
      {
        dayOfWeek: -1,
        startTime: '17:15',
        durationMin: 45,
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-problemler-sayi-yas',
        title: 'TYT Problem ve Modelleme Pratiği',
      },
      {
        dayOfWeek: 0,
        startTime: '18:30',
        durationMin: 60,
        subjectId: 'ayt-mat',
        topicId: 'ayt-mat-11-trigonometrik-fonksiyonlar',
        title: '11. Sınıf Trigonometri Tekrar + 25 Soru',
      },
      {
        dayOfWeek: 1,
        startTime: '18:30',
        durationMin: 60,
        subjectId: 'ayt-fiz',
        topicId: 'ayt-fiz-11-newton-ivmeli',
        title: '11. Sınıf Kuvvet-Hareket & Newton Uygulamaları',
      },
      {
        dayOfWeek: 2,
        startTime: '18:30',
        durationMin: 60,
        subjectId: 'ayt-mat',
        topicId: 'maarif-11-mat-logaritma',
        title: '11. Sınıf Maarif Logaritmik Fonksiyonlar',
      },
      {
        dayOfWeek: 3,
        startTime: '18:30',
        durationMin: 45,
        subjectId: 'ayt-kim',
        topicId: 'ayt-kim-11-gaz-yasalari',
        title: '11. Sınıf Kimya Gazlar ve Hesaplamalar',
      },
      {
        dayOfWeek: 4,
        startTime: '18:30',
        durationMin: 45,
        subjectId: 'ayt-bio',
        topicId: 'ayt-bio-11-sinir-endokrin-duyu',
        title: '11. Sınıf İnsan Fizyolojisi Tekrar',
      },
      {
        dayOfWeek: 5,
        startTime: '10:30',
        durationMin: 90,
        subjectId: 'ayt-mat',
        topicId: 'maarif-11-mat-istatistik-korelasyon',
        title: 'Haftalık Maarif Konu Pekiştirme + Soru Kasası',
      },
      {
        dayOfWeek: 6,
        startTime: '11:00',
        durationMin: 60,
        subjectId: 'tyt-geo',
        topicId: null,
        title: 'Geometri Pratiği & Yanlış Soru Tekrarı',
      },
    ],
  },
  {
    id: 'yks-2027-intensive',
    title: 'YKS 2027 Yoğun TYT+AYT',
    badge: 'Klasik · YKS 2027',
    description:
      'Sabah TYT hız blokları, akşam derin AYT Matematik (Türev, İntegral) ve AYT Fen temposu ile yüksek ritimli sınav haftası.',
    weeklyHoursLabel: '~21 sa / hafta · 9 blok',
    blocks: [
      {
        dayOfWeek: -1,
        startTime: '08:30',
        durationMin: 45,
        subjectId: 'tyt-turkce',
        topicId: 'tyt-turkce-paragraf',
        title: 'Sabah Paragraf & Dil Bilgisi (30 Soru)',
      },
      {
        dayOfWeek: -1,
        startTime: '16:00',
        durationMin: 60,
        subjectId: 'tyt-mat',
        topicId: 'tyt-mat-problemler-hiz-yuzde',
        title: 'TYT Matematik Hız & Problem Kampı',
      },
      {
        dayOfWeek: 0,
        startTime: '18:00',
        durationMin: 90,
        subjectId: 'ayt-mat',
        topicId: 'ayt-mat-12-turev',
        title: 'AYT Matematik Türev & Grafik Yorumu',
      },
      {
        dayOfWeek: 1,
        startTime: '18:00',
        durationMin: 60,
        subjectId: 'ayt-fiz',
        topicId: 'ayt-fiz-11-atislar',
        title: 'AYT Fizik Atışlar & Momentum Soru Çözümü',
      },
      {
        dayOfWeek: 2,
        startTime: '18:00',
        durationMin: 90,
        subjectId: 'ayt-mat',
        topicId: 'klasik-12-mat-integral',
        title: 'AYT Matematik İntegral ve Alan Hesabı',
      },
      {
        dayOfWeek: 3,
        startTime: '18:00',
        durationMin: 60,
        subjectId: 'ayt-kim',
        topicId: 'ayt-kim-11-derisim-koligatif',
        title: 'AYT Kimya Sıvı Çözeltiler & Koligatif Özellikler',
      },
      {
        dayOfWeek: 4,
        startTime: '18:00',
        durationMin: 60,
        subjectId: 'ayt-bio',
        topicId: 'ayt-bio-11-dolasim-bagisiklik',
        title: 'AYT Biyoloji Sistemler & Deneme Analizi',
      },
      {
        dayOfWeek: 5,
        startTime: '10:00',
        durationMin: 90,
        subjectId: 'tyt-mat',
        topicId: null,
        title: 'Haftalık TYT Branş Denemesi + Hata Analizi',
      },
      {
        dayOfWeek: 6,
        startTime: '11:00',
        durationMin: 90,
        subjectId: 'ayt-geo',
        topicId: 'klasik-12-geo-cember-analitik',
        title: 'AYT Geometri & Haftalık Eksik Kapatma',
      },
    ],
  },
];

function toPlannerDayOfWeek(date: Date): number {
  const jsDay = date.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
}

function dayOfWeekFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toPlannerDayOfWeek(new Date(y, m - 1, d, 12, 0, 0, 0));
}

function formatTodayHeadingTr(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });
}

function formatEndTime(startTime: string, durationMin: number): string {
  const [hStr, mStr] = startTime.split(':');
  const startTotal = Number(hStr) * 60 + Number(mStr);
  if (!Number.isFinite(startTotal)) return '';
  const endTotal = (startTotal + durationMin) % (24 * 60);
  const eh = Math.floor(endTotal / 60);
  const em = endTotal % 60;
  return `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
}

interface BlockFormState {
  dayOfWeek: number;
  startTime: string;
  durationMin: string;
  subjectId: string;
  topicId: string;
  title: string;
}

export function WeeklyScheduleBuilder({ onStartBlock }: WeeklyScheduleBuilderProps) {
  const settings = useSettings();
  const curriculumSystem = useMemo(
    () => detectCurriculumSystem(settings.yksYear, settings.curriculumOverride),
    [settings.yksYear, settings.curriculumOverride],
  );

  const todayKey = localDateKey();
  const todayDow = dayOfWeekFromDateKey(todayKey);
  const sevenDaysStart = addCalendarDays(todayKey, -6);

  // Live Dexie data
  const allBlocks = useLiveQuery(
    async () => StudyPlans.list(),
    [],
    [] as StudyPlanBlock[],
  );

  const todayLogs = useLiveQuery(
    async () => StudyPlanLogs.listByDate(todayKey),
    [todayKey],
    [] as StudyPlanLog[],
  );

  const last7Logs = useLiveQuery(
    async () => StudyPlanLogs.listRange(sevenDaysStart, todayKey),
    [sevenDaysStart, todayKey],
    [] as StudyPlanLog[],
  );

  // UI state
  const [dayFilter, setDayFilter] = useState<DayFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<StudyPlanBlock | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null);
  const [busyBlockId, setBusyBlockId] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [examFilter, setExamFilter] = useState<ExamFilter>('ALL');

  const [form, setForm] = useState<BlockFormState>({
    dayOfWeek: -1,
    startTime: '17:00',
    durationMin: '45',
    subjectId: 'tyt-mat',
    topicId: '',
    title: '',
  });

  // Today's scheduled blocks sorted by startTime
  const todayBlocks = useMemo(
    () =>
      allBlocks
        .filter((b) => b.dayOfWeek === todayDow || b.dayOfWeek === -1)
        .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.createdAt - b.createdAt),
    [allBlocks, todayDow],
  );

  const todayLogMap = useMemo(() => {
    const map = new Map<string, StudyPlanLog>();
    for (const log of todayLogs) {
      map.set(log.blockId, log);
    }
    return map;
  }, [todayLogs]);

  // Daily compliance metrics
  const todayMetrics = useMemo(() => {
    const total = todayBlocks.length;
    let done = 0;
    let skipped = 0;
    let plannedMin = 0;
    let completedMin = 0;
    for (const block of todayBlocks) {
      plannedMin += block.durationMin;
      const log = todayLogMap.get(block.id);
      if (log?.status === 'done') {
        done += 1;
        completedMin += log.actualMin ?? block.durationMin;
      } else if (log?.status === 'skipped') {
        skipped += 1;
      }
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, skipped, plannedMin, completedMin, pct };
  }, [todayBlocks, todayLogMap]);

  // Last 7 days compliance series
  const last7Series = useMemo(() => {
    const doneByDate = new Map<string, Set<string>>();
    for (const log of last7Logs) {
      if (log.status !== 'done') continue;
      let set = doneByDate.get(log.date);
      if (!set) {
        set = new Set<string>();
        doneByDate.set(log.date, set);
      }
      set.add(log.blockId);
    }

    const days: Array<{
      dateKey: string;
      dow: number;
      shortLabel: string;
      isToday: boolean;
      planned: number;
      done: number;
      pct: number;
    }> = [];

    for (let offset = -6; offset <= 0; offset += 1) {
      const dateKey = addCalendarDays(todayKey, offset);
      const dow = dayOfWeekFromDateKey(dateKey);
      const scheduled = allBlocks.filter((b) => b.dayOfWeek === dow || b.dayOfWeek === -1);
      const doneSet = doneByDate.get(dateKey);
      const doneCount = scheduled.reduce((acc, b) => acc + (doneSet?.has(b.id) ? 1 : 0), 0);
      const pct = scheduled.length > 0 ? Math.round((doneCount / scheduled.length) * 100) : 0;
      days.push({
        dateKey,
        dow,
        shortLabel: DAY_NAMES_SHORT[dow],
        isToday: offset === 0,
        planned: scheduled.length,
        done: doneCount,
        pct,
      });
    }

    return days;
  }, [allBlocks, last7Logs, todayKey]);

  const weeklyAvgPct = useMemo(() => {
    const daysWithPlan = last7Series.filter((d) => d.planned > 0);
    if (daysWithPlan.length === 0) return 0;
    const sum = daysWithPlan.reduce((acc, d) => acc + d.pct, 0);
    return Math.round(sum / daysWithPlan.length);
  }, [last7Series]);

  // Weekly planned minutes summary (Her Gün counts x7)
  const weeklyPlannedMinutes = useMemo(
    () =>
      allBlocks.reduce(
        (acc, b) => acc + (b.dayOfWeek === -1 ? b.durationMin * 7 : b.durationMin),
        0,
      ),
    [allBlocks],
  );

  // Day pill counts
  const countForFilter = (filter: DayFilter): number => {
    if (filter === 'all') return allBlocks.length;
    if (filter === -1) return allBlocks.filter((b) => b.dayOfWeek === -1).length;
    return allBlocks.filter((b) => b.dayOfWeek === filter).length;
  };

  // Filtered blocks for Section B
  const filteredBlocks = useMemo(() => {
    if (dayFilter === 'all') return allBlocks;
    if (dayFilter === -1) return allBlocks.filter((b) => b.dayOfWeek === -1);
    return allBlocks
      .filter((b) => b.dayOfWeek === dayFilter || b.dayOfWeek === -1)
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.createdAt - b.createdAt);
  }, [allBlocks, dayFilter]);

  // Grouped blocks when viewing 'all'
  const groupedBlocks = useMemo(() => {
    if (dayFilter !== 'all') return null;
    const order = [-1, 0, 1, 2, 3, 4, 5, 6];
    return order
      .map((dow) => ({
        dow,
        label: DAY_NAMES_FULL[dow],
        blocks: allBlocks
          .filter((b) => b.dayOfWeek === dow)
          .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.createdAt - b.createdAt),
      }))
      .filter((g) => g.blocks.length > 0);
  }, [allBlocks, dayFilter]);

  // Form subject & topic options
  const modalSubjectOptions = useMemo(() => {
    const filtered =
      examFilter === 'ALL' ? SUBJECTS : SUBJECTS.filter((s) => s.exam === examFilter);
    // Always include currently selected subject even if exam filter changed
    const hasSelected = filtered.some((s) => s.id === form.subjectId);
    const list = hasSelected
      ? filtered
      : [
          ...filtered,
          ...(subjectById(form.subjectId) ? [subjectById(form.subjectId)!] : []),
        ];
    return list.map((s) => ({
      value: s.id,
      label: formatSubjectOptionLabel(s),
    }));
  }, [examFilter, form.subjectId]);

  const modalTopicOptions = useMemo(
    () =>
      getCurriculumTopics({
        system: curriculumSystem,
        subjectId: form.subjectId,
      }).map((t) => ({
        value: t.id,
        label: `${STAGE_SHORT_LABELS[t.stage]} · ${t.name}`,
      })),
    [curriculumSystem, form.subjectId],
  );

  // Actions
  const handleToggleDone = async (block: StudyPlanBlock) => {
    if (busyBlockId === block.id) return;
    setBusyBlockId(block.id);
    try {
      const existing = todayLogMap.get(block.id);
      if (existing?.status === 'done') {
        await StudyPlanLogs.unmark(todayKey, block.id);
        toast('Tamamlanma geri alındı', 'info');
      } else {
        await StudyPlanLogs.mark({
          date: todayKey,
          blockId: block.id,
          status: 'done',
          actualMin: block.durationMin,
        });
        await recordStreakActivity('plan_block');
        toast(`"${block.title}" tamamlandı ✓`, 'success');
      }
    } catch (err) {
      console.error('[WeeklyScheduleBuilder] toggle done failed:', err);
      toast('Durum güncellenemedi.', 'error');
    } finally {
      setBusyBlockId(null);
    }
  };

  const handleToggleSkip = async (block: StudyPlanBlock) => {
    if (busyBlockId === block.id) return;
    setBusyBlockId(block.id);
    try {
      const existing = todayLogMap.get(block.id);
      if (existing?.status === 'skipped') {
        await StudyPlanLogs.unmark(todayKey, block.id);
        toast('Blok tekrar bugüne eklendi', 'info');
      } else {
        await StudyPlanLogs.mark({
          date: todayKey,
          blockId: block.id,
          status: 'skipped',
        });
        toast('Blok bugün için atlandı', 'info');
      }
    } catch (err) {
      console.error('[WeeklyScheduleBuilder] toggle skip failed:', err);
      toast('İşlem tamamlanamadı.', 'error');
    } finally {
      setBusyBlockId(null);
    }
  };

  const openAddModal = () => {
    const defaultDay = dayFilter === 'all' ? -1 : dayFilter;
    setEditingBlock(null);
    setExamFilter('ALL');
    setForm({
      dayOfWeek: defaultDay,
      startTime: '17:00',
      durationMin: '45',
      subjectId: 'tyt-mat',
      topicId: '',
      title: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (block: StudyPlanBlock) => {
    setEditingBlock(block);
    setExamFilter('ALL');
    setForm({
      dayOfWeek: block.dayOfWeek,
      startTime: block.startTime,
      durationMin: String(block.durationMin),
      subjectId: block.subjectId,
      topicId: block.topicId ?? '',
      title: block.title,
    });
    setModalOpen(true);
  };

  const handleModalSubjectChange = (nextSubjectId: string) => {
    setForm((prev) => {
      const validTopic = getCurriculumTopics({
        system: curriculumSystem,
        subjectId: nextSubjectId,
      }).some((t) => t.id === prev.topicId);
      return {
        ...prev,
        subjectId: nextSubjectId,
        topicId: validTopic ? prev.topicId : '',
      };
    });
  };

  const handleSaveBlock = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    if (formSaving) return;

    const parsedDur = Number(form.durationMin);
    if (!Number.isFinite(parsedDur) || parsedDur < 5 || parsedDur > 600) {
      toast('Süre 5 ile 600 dakika arasında olmalı.', 'error');
      return;
    }

    const subj = subjectById(form.subjectId);
    const chosenTopic = form.topicId
      ? getCurriculumTopicById(form.topicId, curriculumSystem) ??
        getCurriculumTopicById(form.topicId)
      : undefined;
    const resolvedTitle =
      form.title.trim() ||
      (chosenTopic ? chosenTopic.name : `${subj?.name ?? 'Ders'} Çalışma Bloğu`);

    setFormSaving(true);
    try {
      if (editingBlock) {
        await StudyPlans.update(editingBlock.id, {
          dayOfWeek: form.dayOfWeek,
          startTime: form.startTime || '17:00',
          durationMin: Math.round(parsedDur),
          subjectId: form.subjectId,
          topicId: form.topicId || null,
          title: resolvedTitle,
        });
        toast('Çalışma bloğu güncellendi', 'success');
      } else {
        await StudyPlans.create({
          dayOfWeek: form.dayOfWeek,
          startTime: form.startTime || '17:00',
          durationMin: Math.round(parsedDur),
          subjectId: form.subjectId,
          topicId: form.topicId || null,
          title: resolvedTitle,
        });
        toast('Yeni çalışma bloğu eklendi', 'success');
      }
      setModalOpen(false);
    } catch (err) {
      console.error('[WeeklyScheduleBuilder] save block failed:', err);
      toast('Blok kaydedilemedi.', 'error');
    } finally {
      setFormSaving(false);
    }
  };

  const handleDeleteBlock = async (block: StudyPlanBlock) => {
    try {
      await StudyPlans.softDelete(block.id);
      toast(`"${block.title}" programdan silindi`, 'info');
    } catch (err) {
      console.error('[WeeklyScheduleBuilder] delete block failed:', err);
      toast('Blok silinemedi.', 'error');
    }
  };

  const handleApplyTemplate = async (template: ScheduleTemplate) => {
    if (applyingTemplateId) return;
    setApplyingTemplateId(template.id);
    try {
      for (const spec of template.blocks) {
        await StudyPlans.create({
          dayOfWeek: spec.dayOfWeek,
          startTime: spec.startTime,
          durationMin: spec.durationMin,
          subjectId: spec.subjectId,
          topicId: spec.topicId ?? null,
          title: spec.title,
        });
      }
      toast(`${template.title} şablonu eklendi (${template.blocks.length} blok)`, 'success');
      setTemplateModalOpen(false);
    } catch (err) {
      console.error('[WeeklyScheduleBuilder] apply template failed:', err);
      toast('Şablon eklenirken bir hata oluştu.', 'error');
    } finally {
      setApplyingTemplateId(null);
    }
  };

  // Ring geometry for Circular Compliance Meter
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - todayMetrics.pct / 100);

  const renderEditableBlockRow = (block: StudyPlanBlock, showDayTag: boolean) => {
    const subj = subjectById(block.subjectId);
    const topic = block.topicId
      ? getCurriculumTopicById(block.topicId, curriculumSystem) ??
        getCurriculumTopicById(block.topicId)
      : undefined;
    const color = subj?.color ?? 'var(--primary)';
    const endTime = formatEndTime(block.startTime, block.durationMin);

    return (
      <div key={block.id} className="qm-plan-edit-row">
        <div className="qm-plan-edit-stripe" style={{ backgroundColor: color }} aria-hidden="true" />
        <div className="qm-plan-edit-time tabular">
          <span className="qm-plan-time-main">{block.startTime}</span>
          {endTime && <span className="qm-plan-time-end">{endTime}</span>}
          <span className="qm-plan-time-dur">{block.durationMin} dk</span>
        </div>

        <div className="qm-plan-edit-body">
          <div className="qm-plan-edit-badges">
            <span className="qm-plan-subj-tag">
              <span className="qm-planner-dot" style={{ backgroundColor: color }} />
              {subj ? formatSubjectOptionLabel(subj) : block.subjectId}
            </span>
            {showDayTag && (
              <Badge tone={block.dayOfWeek === -1 ? 'primary' : 'neutral'}>
                {DAY_NAMES_SHORT[block.dayOfWeek]}
              </Badge>
            )}
          </div>
          <div className="qm-plan-edit-title">{block.title}</div>
          {topic && <div className="qm-plan-edit-topic">{topic.name}</div>}
        </div>

        <div className="qm-plan-edit-actions">
          <button
            type="button"
            className="qm-planner-icon-btn qm-planner-icon-btn-primary"
            aria-label={`${block.title} için kronometreyi aç`}
            title="Kronometreye yükle"
            onClick={() => onStartBlock(block.subjectId, block.topicId ?? null, block.title)}
          >
            <Icon name="play" size={14} />
          </button>
          <button
            type="button"
            className="qm-planner-icon-btn"
            aria-label={`${block.title} bloğunu düzenle`}
            title="Düzenle"
            onClick={() => openEditModal(block)}
          >
            <Icon name="edit" size={14} />
          </button>
          <button
            type="button"
            className="qm-planner-icon-btn qm-planner-icon-btn-danger"
            aria-label={`${block.title} bloğunu sil`}
            title="Sil"
            onClick={() => handleDeleteBlock(block)}
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="qm-planner-schedule-stack">
      {/* Section A: Bugünün Programı & Uyum */}
      <Card glass className="qm-compliance-card" data-testid="today-compliance-card">
        <div className="qm-compliance-top">
          <div className="qm-compliance-head-copy">
            <div className="qm-compliance-kicker">
              <Icon name="calendar" size={14} />
              <span>{formatTodayHeadingTr(todayKey)}</span>
            </div>
            <h2 className="qm-planner-section-title">Bugünün Programı &amp; Uyum</h2>
            <p className="qm-compliance-summary tabular" data-testid="daily-compliance-pct">
              <strong>%{todayMetrics.pct} uyum</strong> · {todayMetrics.done}/{todayMetrics.total}{' '}
              blok tamamlandı
              {todayMetrics.skipped > 0 ? ` · ${todayMetrics.skipped} atlandı` : ''}
            </p>
            {todayMetrics.plannedMin > 0 && (
              <div className="qm-compliance-minutes tabular">
                {formatStudyDurationTr(todayMetrics.completedMin * 60)} /{' '}
                {formatStudyDurationTr(todayMetrics.plannedMin * 60)} planlanan süre
              </div>
            )}
          </div>

          {/* Circular Compliance Ring */}
          <div className="qm-compliance-ring" aria-hidden="true">
            <svg viewBox="0 0 92 92" className="qm-compliance-ring-svg">
              <circle cx="46" cy="46" r={ringRadius} className="qm-compliance-ring-track" />
              <circle
                cx="46"
                cy="46"
                r={ringRadius}
                className={`qm-compliance-ring-fill ${todayMetrics.pct === 100 && todayMetrics.total > 0 ? 'is-complete' : ''}`}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="qm-compliance-ring-center tabular">
              <span className="qm-compliance-ring-pct">%{todayMetrics.pct}</span>
              <span className="qm-compliance-ring-sub">
                {todayMetrics.done}/{todayMetrics.total}
              </span>
            </div>
          </div>
        </div>

        <ProgressBar
          value={todayMetrics.pct}
          ariaLabel={`Günlük program uyumu yüzde ${todayMetrics.pct}`}
        />

        {/* Today's Checklist */}
        {todayBlocks.length === 0 ? (
          <div className="qm-today-empty">
            <div className="qm-today-empty-copy">
              <strong>Bugün ({DAY_NAMES_FULL[todayDow]}) için planlanmış blok yok</strong>
              <span>
                Kendi bloğunu ekleyebilir veya tek dokunuşla düzenlenebilir hazır şablonlardan birini
                yükleyebilirsin.
              </span>
            </div>
            <div className="qm-today-empty-actions">
              <Button variant="primary" size="sm" icon="plus" onClick={openAddModal}>
                Blok Ekle
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="sparkles"
                onClick={() => setTemplateModalOpen(true)}
              >
                Hazır Şablon
              </Button>
            </div>
          </div>
        ) : (
          <div className="qm-today-list">
            {todayBlocks.map((block) => {
              const log = todayLogMap.get(block.id);
              const isDone = log?.status === 'done';
              const isSkipped = log?.status === 'skipped';
              const subj = subjectById(block.subjectId);
              const topic = block.topicId
                ? getCurriculumTopicById(block.topicId, curriculumSystem) ??
                  getCurriculumTopicById(block.topicId)
                : undefined;
              const color = subj?.color ?? 'var(--primary)';

              return (
                <div
                  key={block.id}
                  className={`qm-today-item ${isDone ? 'is-done' : ''} ${isSkipped ? 'is-skipped' : ''}`}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isDone}
                    aria-label={`${block.title} bloğunu tamamlandı olarak işaretle`}
                    data-testid={`plan-check-${block.id}`}
                    disabled={busyBlockId === block.id}
                    className={`qm-plan-checkbox ${isDone ? 'checked' : ''}`}
                    onClick={() => handleToggleDone(block)}
                  >
                    {isDone && <Icon name="check" size={14} />}
                  </button>

                  <div className="qm-today-item-main">
                    <div className="qm-today-item-meta">
                      <span className="qm-today-time tabular">
                        {block.startTime} · {block.durationMin} dk
                      </span>
                      <span className="qm-plan-subj-tag">
                        <span className="qm-planner-dot" style={{ backgroundColor: color }} />
                        {subj ? subj.short : block.subjectId}
                      </span>
                      {block.dayOfWeek === -1 && <Badge tone="neutral">Her Gün</Badge>}
                      {isSkipped && <Badge tone="warning">Atlandı</Badge>}
                    </div>
                    <div className="qm-today-item-title">{block.title}</div>
                    {topic && <div className="qm-today-item-topic">{topic.name}</div>}
                  </div>

                  <div className="qm-today-item-actions">
                    <button
                      type="button"
                      className={`qm-today-skip-btn ${isSkipped ? 'active' : ''}`}
                      disabled={busyBlockId === block.id}
                      onClick={() => handleToggleSkip(block)}
                    >
                      {isSkipped ? 'Geri Al' : 'Atla'}
                    </button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="play"
                      aria-label={`${block.title} için kronometreyi aç`}
                      onClick={() =>
                        onStartBlock(block.subjectId, block.topicId ?? null, block.title)
                      }
                    >
                      Kronometre
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Last 7 Days Compliance Mini Chart */}
        <div className="qm-week-chart-box">
          <div className="qm-week-chart-head">
            <span className="qm-week-chart-title">Son 7 Gün Program Uyumu</span>
            <Badge tone={weeklyAvgPct >= 70 ? 'success' : 'neutral'} className="tabular">
              7 Gün Ort. %{weeklyAvgPct}
            </Badge>
          </div>
          <div className="qm-week-bars" role="img" aria-label="Son 7 gün program uyum grafiği">
            {last7Series.map((day) => {
              const barHeight = day.planned > 0 ? Math.max(8, day.pct) : 6;
              return (
                <div
                  key={day.dateKey}
                  className={`qm-week-bar-col ${day.isToday ? 'is-today' : ''}`}
                  title={`${day.shortLabel}: %${day.pct} (${day.done}/${day.planned})`}
                >
                  <span className="qm-week-bar-pct tabular">
                    {day.planned > 0 ? `%${day.pct}` : '—'}
                  </span>
                  <div className="qm-week-bar-track">
                    <div
                      className={`qm-week-bar-fill ${day.pct === 100 && day.planned > 0 ? 'is-full' : ''} ${day.planned === 0 ? 'is-empty' : ''}`}
                      style={{ height: `${barHeight}%` }}
                    />
                  </div>
                  <span className="qm-week-bar-day">{day.shortLabel}</span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Section B: Haftalık Programını Düzenle */}
      <Card glass className="qm-schedule-editor-card">
        <div className="qm-planner-card-head">
          <div>
            <h2 className="qm-planner-section-title">Haftalık Programını Düzenle</h2>
            <p className="qm-planner-section-sub tabular">
              {allBlocks.length > 0
                ? `${allBlocks.length} aktif blok · haftalık ${formatStudyDurationTr(weeklyPlannedMinutes * 60)} · ${CURRICULUM_METADATA[curriculumSystem].shortTitle}`
                : 'Kendi saat ve ders bloklarını oluştur ya da hazır şablonu özelleştir'}
            </p>
          </div>
          <div className="qm-schedule-head-actions">
            <Button
              variant="secondary"
              size="sm"
              icon="sparkles"
              data-testid="open-templates-btn"
              onClick={() => setTemplateModalOpen(true)}
            >
              Hazır Şablon
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="plus"
              data-testid="add-plan-block-btn"
              onClick={openAddModal}
            >
              Blok Ekle
            </Button>
          </div>
        </div>

        {/* Day Selector Pills */}
        <div className="qm-day-pills" role="tablist" aria-label="Gün filtresi">
          {DAY_FILTER_PILLS.map((pill) => {
            const count = countForFilter(pill.value);
            return (
              <Chip
                key={String(pill.value)}
                selected={dayFilter === pill.value}
                onClick={() => setDayFilter(pill.value)}
                className="qm-day-pill"
              >
                <span>{pill.label}</span>
                {count > 0 && <span className="qm-day-pill-count tabular">{count}</span>}
              </Chip>
            );
          })}
        </div>

        {/* Empty State with 1-Tap Editable Starter Templates */}
        {allBlocks.length === 0 ? (
          <div className="qm-templates-onboarding">
            <EmptyState
              icon="calendar"
              title="Henüz haftalık çalışma bloğun yok"
              description="Tek dokunuşla bir başlangıç şablonu yükleyip her bloğu kendine göre düzenleyebilir veya sıfırdan blok ekleyebilirsin."
            />

            <div className="qm-template-cards">
              {STARTER_TEMPLATES.map((tpl) => (
                <div key={tpl.id} className="qm-template-card">
                  <div className="qm-template-card-head">
                    <Badge tone={tpl.id === 'maarif-11-balanced' ? 'primary' : 'info'}>
                      {tpl.badge}
                    </Badge>
                    <span className="qm-template-hours tabular">{tpl.weeklyHoursLabel}</span>
                  </div>
                  <h3 className="qm-template-title">{tpl.title}</h3>
                  <p className="qm-template-desc">{tpl.description}</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="plus"
                    fullWidth
                    loading={applyingTemplateId === tpl.id}
                    data-testid={`template-${tpl.id}`}
                    onClick={() => handleApplyTemplate(tpl)}
                  >
                    Şablonu Yükle ve Düzenle
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : dayFilter === 'all' && groupedBlocks ? (
          <div className="qm-schedule-groups">
            {groupedBlocks.map((group) => (
              <div key={group.dow} className="qm-schedule-day-group">
                <div className="qm-schedule-day-head">
                  <span className="qm-schedule-day-label">
                    {group.label}
                    {group.dow === todayDow && (
                      <Badge tone="primary" className="qm-schedule-today-badge">
                        Bugün
                      </Badge>
                    )}
                  </span>
                  <span className="qm-schedule-day-total tabular">
                    {group.blocks.length} blok ·{' '}
                    {formatStudyDurationTr(
                      group.blocks.reduce((acc, b) => acc + b.durationMin, 0) * 60,
                    )}
                  </span>
                </div>
                <div className="qm-plan-edit-list">
                  {group.blocks.map((block) => renderEditableBlockRow(block, false))}
                </div>
              </div>
            ))}
          </div>
        ) : filteredBlocks.length === 0 ? (
          <EmptyState
            icon="clock"
            title={`${DAY_NAMES_FULL[dayFilter as number]} için blok yok`}
            description="Bu güne özel bir çalışma bloğu ekleyebilirsin."
            action={
              <Button variant="primary" size="sm" icon="plus" onClick={openAddModal}>
                Bu Güne Blok Ekle
              </Button>
            }
          />
        ) : (
          <div className="qm-plan-edit-list">
            {filteredBlocks.map((block) => renderEditableBlockRow(block, dayFilter !== -1))}
          </div>
        )}
      </Card>

      {/* Add / Edit Block Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBlock ? 'Çalışma Bloğunu Düzenle' : 'Yeni Çalışma Bloğu Ekle'}
        footer={
          <div className="qm-planner-modal-footer">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              İptal
            </Button>
            <Button
              variant="primary"
              icon="check"
              loading={formSaving}
              data-testid="plan-block-save-btn"
              onClick={handleSaveBlock}
            >
              {editingBlock ? 'Değişiklikleri Kaydet' : 'Bloğu Ekle'}
            </Button>
          </div>
        }
      >
        <form className="qm-plan-form" onSubmit={handleSaveBlock}>
          <div className="qm-plan-form-row">
            <Select
              label="Gün"
              data-testid="plan-block-day-select"
              options={DAY_SELECT_OPTIONS}
              value={String(form.dayOfWeek)}
              onChange={(v) => setForm((prev) => ({ ...prev, dayOfWeek: Number(v) }))}
            />
            <TextField
              label="Başlangıç Saati"
              type="time"
              data-testid="plan-block-time-input"
              value={form.startTime}
              onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
            />
          </div>

          <div className="qm-plan-form-duration">
            <div className="qm-field-label">Süre</div>
            <div className="qm-plan-dur-chips">
              {DURATION_PRESETS.map((min) => (
                <Chip
                  key={min}
                  selected={Number(form.durationMin) === min}
                  onClick={() => setForm((prev) => ({ ...prev, durationMin: String(min) }))}
                >
                  {min} dk
                </Chip>
              ))}
            </div>
            <TextField
              label="Özel Süre (dk)"
              type="number"
              min={5}
              max={600}
              step={5}
              data-testid="plan-block-duration-input"
              value={form.durationMin}
              onChange={(e) => setForm((prev) => ({ ...prev, durationMin: e.target.value }))}
            />
          </div>

          <div className="qm-plan-exam-filter">
            <span className="qm-field-label">Ders Seçimi</span>
            <div className="qm-plan-dur-chips">
              {(['ALL', 'TYT', 'AYT', 'YDT'] as const).map((ex) => (
                <Chip
                  key={ex}
                  selected={examFilter === ex}
                  onClick={() => setExamFilter(ex)}
                >
                  {ex === 'ALL' ? 'Tümü' : ex}
                </Chip>
              ))}
            </div>
            <Select
              aria-label="Ders"
              data-testid="plan-block-subject-select"
              options={modalSubjectOptions}
              value={form.subjectId}
              onChange={handleModalSubjectChange}
            />
          </div>

          <Select
            label={`Konu · ${CURRICULUM_METADATA[curriculumSystem].shortTitle} (isteğe bağlı)`}
            placeholder="Konu seç (isteğe bağlı)"
            data-testid="plan-block-topic-select"
            options={modalTopicOptions}
            value={form.topicId}
            onChange={(topicId) => setForm((prev) => ({ ...prev, topicId }))}
          />

          <TextField
            label="Hedef Başlığı"
            placeholder="Örn. 11. Sınıf Trigonometri 30 Soru"
            data-testid="plan-block-title-input"
            maxLength={120}
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            hint="Boş bırakırsan seçtiğin ders/konudan otomatik oluşturulur."
          />
        </form>
      </Modal>

      {/* Starter Templates Modal */}
      <Modal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        title="Hazır Haftalık Program Şablonları"
      >
        <div className="qm-templates-modal-body">
          <p className="qm-templates-modal-note">
            Seçtiğin şablon programına eklenir; ardından her bloğun gününü, saatini veya konusunu
            dilediğin gibi düzenleyip silebilirsin.
          </p>
          <div className="qm-template-cards is-stacked">
            {STARTER_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="qm-template-card">
                <div className="qm-template-card-head">
                  <Badge tone={tpl.id === 'maarif-11-balanced' ? 'primary' : 'info'}>
                    {tpl.badge}
                  </Badge>
                  <span className="qm-template-hours tabular">{tpl.weeklyHoursLabel}</span>
                </div>
                <h3 className="qm-template-title">{tpl.title}</h3>
                <p className="qm-template-desc">{tpl.description}</p>
                <Button
                  variant="primary"
                  size="sm"
                  icon="plus"
                  fullWidth
                  loading={applyingTemplateId === tpl.id}
                  data-testid={`modal-template-${tpl.id}`}
                  onClick={() => handleApplyTemplate(tpl)}
                >
                  Programa Ekle
                </Button>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
