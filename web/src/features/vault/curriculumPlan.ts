import { encodeDeckOptions } from '../../core/db/query';
import { SUBJECTS, subjectById } from '../../core/taxonomy/subjects';
import { TOPICS, topicById } from '../../core/taxonomy/topics';
import { DAY_MS, daysUntil, toLocalDayKey } from '../../core/time';
import type {
  DeckOptions,
  Deneme,
  Exam,
  MiniExamType,
  Question,
  ReviewLog,
  Settings,
  Subject,
} from '../../core/types';
import {
  computeDenemeNetSummary,
  isBlindSpotEligible,
  isLeechQuestion,
  isStuckOpen,
} from './analytics';

export type TopicMasteryStatus = 'untouched' | 'weak' | 'learning' | 'mastered';

export interface TopicMasteryEntry {
  topicId: string;
  subjectId: string;
  exam: Exam;
  name: string;
  order: number;
  status: TopicMasteryStatus;
  totalQuestions: number;
  masteredCount: number;
  learningCount: number;
  weakCount: number;
  dueCount: number;
  blindSpotCount: number;
  lapsesSum: number;
  stuckSum: number;
  reviewCount: number;
  masteryPct: number; // 0..100
  lastReviewedAt: number | null;
}

export interface SubjectMasteryEntry {
  subject: Subject;
  topics: TopicMasteryEntry[];
  totalTopics: number;
  touchedTopics: number;
  masteredTopics: number;
  learningTopics: number;
  weakTopics: number;
  untouchedTopics: number;
  totalQuestions: number;
  dueQuestions: number;
  blindSpotQuestions: number;
  masteryPct: number; // 0..100
  coveragePct: number; // 0..100
}

export interface ExamMasterySummary {
  subjectCount: number;
  totalTopics: number;
  touchedTopics: number;
  masteredTopics: number;
  learningTopics: number;
  weakTopics: number;
  untouchedTopics: number;
  totalQuestions: number;
  masteryPct: number;
}

export interface CurriculumMasteryReport {
  subjects: SubjectMasteryEntry[];
  byExam: Record<Exam, ExamMasterySummary>;
  totals: {
    subjectCount: number;
    totalTopics: number;
    touchedTopics: number;
    masteredTopics: number;
    learningTopics: number;
    weakTopics: number;
    untouchedTopics: number;
    totalQuestions: number;
    dueQuestions: number;
    blindSpotQuestions: number;
    masteryPct: number;
  };
}

export interface ExamTargetGap {
  exam: 'TYT' | 'AYT';
  currentNet: number | null;
  targetNet: number;
  maxNet: number;
  gap: number | null; // targetNet - currentNet (positive means still needed)
  progressPct: number; // 0..100
  latestDenemeName: string | null;
  latestDenemeDate: string | null;
  trendDelta: number | null;
}

export interface TargetGapReport {
  tyt: ExamTargetGap;
  ayt: ExamTargetGap;
  examDate: string;
  daysRemaining: number;
  dailyStudyMinutes: number;
}

export type StudyBlockKind = 'weak_topic' | 'due_review' | 'blind_spot' | 'mini_exam' | 'subject_sweep';

export interface StudyBlock {
  id: string;
  kind: StudyBlockKind;
  title: string;
  subtitle: string;
  minutes: number;
  exam?: Exam | MiniExamType;
  subjectId?: string;
  topicId?: string;
  questionCount: number;
  actionLabel: string;
  href: string;
}

export interface DayPlan {
  dayIndex: number; // 0..6
  dateIso: string;
  dayLabel: string;
  shortDay: string;
  totalMinutes: number;
  focusSummary: string;
  blocks: StudyBlock[];
}

const DEFAULT_TARGET_TYT_NET = 85;
const DEFAULT_TARGET_AYT_NET = 55;
const DEFAULT_DAILY_STUDY_MINUTES = 90;

const TR_WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'] as const;
const TR_WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;

function classifyQuestionBucket(q: Question): 'weak' | 'mastered' | 'learning' {
  const weak =
    isStuckOpen(q) ||
    q.mastery.lastUnderstanding === 'ezber' ||
    isLeechQuestion(q) ||
    q.srs.lapses >= 2;
  if (weak) return 'weak';
  if (q.mastery.lastUnderstanding === 'tam' && q.mastery.tamStreak >= 1) {
    return 'mastered';
  }
  return 'learning';
}

function classifyTopicStatus(
  total: number,
  mastered: number,
  weak: number,
  lapsesSum: number,
  masteryPct: number,
): TopicMasteryStatus {
  if (total === 0) return 'untouched';
  if (weak > 0 && (weak >= mastered || weak / total >= 0.4 || lapsesSum >= 3)) {
    return 'weak';
  }
  if (mastered === total || (mastered > 0 && weak === 0 && masteryPct >= 75)) {
    return 'mastered';
  }
  return 'learning';
}

/**
 * Computes full YKS Curriculum Mastery across ALL 23 ÖSYM subjects (`SUBJECTS`)
 * and every built-in topic (`TOPICS`, plus any custom topic referenced by active questions).
 * Pure, deterministic function.
 */
export function computeCurriculumMastery(
  questions: Question[],
  reviewLogs: ReviewLog[] = [],
  now: number = Date.now(),
): CurriculumMasteryReport {
  const activeQs = questions.filter((q) => q.deletedAt === null && q.archived === 0);

  // Aggregate review log stats per questionId
  const reviewCountByQ = new Map<string, number>();
  const lastReviewByQ = new Map<string, number>();
  for (const log of reviewLogs) {
    reviewCountByQ.set(log.questionId, (reviewCountByQ.get(log.questionId) ?? 0) + 1);
    const prev = lastReviewByQ.get(log.questionId) ?? 0;
    if (log.at > prev) lastReviewByQ.set(log.questionId, log.at);
  }

  // Group active questions by subjectId and (subjectId::topicId)
  const qsBySubject = new Map<string, Question[]>();
  const qsByTopic = new Map<string, Question[]>();
  const extraTopicsBySubject = new Map<string, Set<string>>();

  const builtInTopicIds = new Set(TOPICS.map((t) => t.id));

  for (const q of activeQs) {
    const sList = qsBySubject.get(q.subjectId) ?? [];
    sList.push(q);
    qsBySubject.set(q.subjectId, sList);

    if (q.topicId) {
      const tList = qsByTopic.get(q.topicId) ?? [];
      tList.push(q);
      qsByTopic.set(q.topicId, tList);

      if (!builtInTopicIds.has(q.topicId)) {
        const set = extraTopicsBySubject.get(q.subjectId) ?? new Set<string>();
        set.add(q.topicId);
        extraTopicsBySubject.set(q.subjectId, set);
      }
    }
  }

  // Built-in topics grouped by subjectId
  const builtInBySubject = new Map<string, typeof TOPICS>();
  for (const topic of TOPICS) {
    const list = builtInBySubject.get(topic.subjectId) ?? [];
    list.push(topic);
    builtInBySubject.set(topic.subjectId, list);
  }

  const subjects: SubjectMasteryEntry[] = SUBJECTS.map((subject) => {
    const baseTopics = [...(builtInBySubject.get(subject.id) ?? [])].sort(
      (a, b) => a.order - b.order,
    );
    const customIds = Array.from(extraTopicsBySubject.get(subject.id) ?? []).sort();
    const allSubjectTopics = [
      ...baseTopics.map((t) => ({ id: t.id, name: t.name, order: t.order })),
      ...customIds.map((cid, idx) => ({
        id: cid,
        name: topicById(cid)?.name ?? cid.replace(/^custom:/, 'Özel Konu '),
        order: baseTopics.length + idx + 1,
      })),
    ];

    const topicEntries: TopicMasteryEntry[] = allSubjectTopics.map((t) => {
      const qs = qsByTopic.get(t.id) ?? [];
      let masteredCount = 0;
      let learningCount = 0;
      let weakCount = 0;
      let dueCount = 0;
      let blindSpotCount = 0;
      let lapsesSum = 0;
      let stuckSum = 0;
      let reviewCount = 0;
      let lastReviewedAt: number | null = null;

      for (const q of qs) {
        const bucket = classifyQuestionBucket(q);
        if (bucket === 'mastered') masteredCount += 1;
        else if (bucket === 'weak') weakCount += 1;
        else learningCount += 1;

        if (q.srs.due <= now) dueCount += 1;
        if (isBlindSpotEligible(q, now)) blindSpotCount += 1;
        lapsesSum += q.srs.lapses;
        stuckSum += q.stuckCount;
        reviewCount += reviewCountByQ.get(q.id) ?? 0;

        const qLastRev = Math.max(q.srs.lastReview ?? 0, lastReviewByQ.get(q.id) ?? 0);
        if (qLastRev > 0 && (lastReviewedAt === null || qLastRev > lastReviewedAt)) {
          lastReviewedAt = qLastRev;
        }
      }

      const total = qs.length;
      const masteryPct =
        total === 0
          ? 0
          : Math.min(100, Math.max(0, Math.round(((masteredCount + learningCount * 0.45) / total) * 100)));
      const status = classifyTopicStatus(total, masteredCount, weakCount, lapsesSum, masteryPct);

      return {
        topicId: t.id,
        subjectId: subject.id,
        exam: subject.exam,
        name: t.name,
        order: t.order,
        status,
        totalQuestions: total,
        masteredCount,
        learningCount,
        weakCount,
        dueCount,
        blindSpotCount,
        lapsesSum,
        stuckSum,
        reviewCount,
        masteryPct,
        lastReviewedAt,
      };
    });

    const subjectQs = qsBySubject.get(subject.id) ?? [];
    let sMasteredQ = 0;
    let sLearningQ = 0;
    let sDueQ = 0;
    let sBlindSpotQ = 0;
    for (const q of subjectQs) {
      const bucket = classifyQuestionBucket(q);
      if (bucket === 'mastered') sMasteredQ += 1;
      else if (bucket === 'learning') sLearningQ += 1;
      if (q.srs.due <= now) sDueQ += 1;
      if (isBlindSpotEligible(q, now)) sBlindSpotQ += 1;
    }

    const totalTopics = topicEntries.length;
    const masteredTopics = topicEntries.filter((t) => t.status === 'mastered').length;
    const learningTopics = topicEntries.filter((t) => t.status === 'learning').length;
    const weakTopics = topicEntries.filter((t) => t.status === 'weak').length;
    const untouchedTopics = topicEntries.filter((t) => t.status === 'untouched').length;
    const touchedTopics = totalTopics - untouchedTopics;

    const masteryPct =
      subjectQs.length === 0
        ? 0
        : Math.min(100, Math.max(0, Math.round(((sMasteredQ + sLearningQ * 0.45) / subjectQs.length) * 100)));
    const coveragePct = totalTopics > 0 ? Math.round((touchedTopics / totalTopics) * 100) : 0;

    return {
      subject,
      topics: topicEntries,
      totalTopics,
      touchedTopics,
      masteredTopics,
      learningTopics,
      weakTopics,
      untouchedTopics,
      totalQuestions: subjectQs.length,
      dueQuestions: sDueQ,
      blindSpotQuestions: sBlindSpotQ,
      masteryPct,
      coveragePct,
    };
  });

  const makeExamSummary = (exam: Exam): ExamMasterySummary => {
    const list = subjects.filter((s) => s.subject.exam === exam);
    const totalTopics = list.reduce((a, s) => a + s.totalTopics, 0);
    const touchedTopics = list.reduce((a, s) => a + s.touchedTopics, 0);
    const masteredTopics = list.reduce((a, s) => a + s.masteredTopics, 0);
    const learningTopics = list.reduce((a, s) => a + s.learningTopics, 0);
    const weakTopics = list.reduce((a, s) => a + s.weakTopics, 0);
    const untouchedTopics = list.reduce((a, s) => a + s.untouchedTopics, 0);
    const totalQuestions = list.reduce((a, s) => a + s.totalQuestions, 0);
    const weightedSum = list.reduce((a, s) => a + s.masteryPct * s.totalQuestions, 0);
    const masteryPct = totalQuestions > 0 ? Math.round(weightedSum / totalQuestions) : 0;
    return {
      subjectCount: list.length,
      totalTopics,
      touchedTopics,
      masteredTopics,
      learningTopics,
      weakTopics,
      untouchedTopics,
      totalQuestions,
      masteryPct,
    };
  };

  const byExam: Record<Exam, ExamMasterySummary> = {
    TYT: makeExamSummary('TYT'),
    AYT: makeExamSummary('AYT'),
    YDT: makeExamSummary('YDT'),
  };

  const totalQuestions = subjects.reduce((a, s) => a + s.totalQuestions, 0);
  const weightedMastery = subjects.reduce((a, s) => a + s.masteryPct * s.totalQuestions, 0);

  return {
    subjects,
    byExam,
    totals: {
      subjectCount: subjects.length,
      totalTopics: subjects.reduce((a, s) => a + s.totalTopics, 0),
      touchedTopics: subjects.reduce((a, s) => a + s.touchedTopics, 0),
      masteredTopics: subjects.reduce((a, s) => a + s.masteredTopics, 0),
      learningTopics: subjects.reduce((a, s) => a + s.learningTopics, 0),
      weakTopics: subjects.reduce((a, s) => a + s.weakTopics, 0),
      untouchedTopics: subjects.reduce((a, s) => a + s.untouchedTopics, 0),
      totalQuestions,
      dueQuestions: subjects.reduce((a, s) => a + s.dueQuestions, 0),
      blindSpotQuestions: subjects.reduce((a, s) => a + s.blindSpotQuestions, 0),
      masteryPct: totalQuestions > 0 ? Math.round(weightedMastery / totalQuestions) : 0,
    },
  };
}

function computeExamGap(
  denemeler: Deneme[],
  exam: 'TYT' | 'AYT',
  targetNet: number,
  maxNet: number,
): ExamTargetGap {
  const scored = denemeler
    .filter((d) => d.deletedAt === null && d.exam === exam)
    .map((d) => ({ deneme: d, summary: computeDenemeNetSummary(d) }))
    .filter((x): x is { deneme: Deneme; summary: ReturnType<typeof computeDenemeNetSummary> & { totalNet: number } } =>
      x.summary.totalNet !== null,
    )
    .sort(
      (a, b) =>
        b.deneme.date.localeCompare(a.deneme.date) ||
        b.deneme.createdAt - a.deneme.createdAt,
    );

  const safeTarget = Math.max(1, Math.min(maxNet, targetNet));
  if (scored.length === 0) {
    return {
      exam,
      currentNet: null,
      targetNet: safeTarget,
      maxNet,
      gap: null,
      progressPct: 0,
      latestDenemeName: null,
      latestDenemeDate: null,
      trendDelta: null,
    };
  }

  const latest = scored[0];
  const prev = scored[1] ?? null;
  const currentNet = latest.summary.totalNet;
  const gap = Math.round((safeTarget - currentNet) * 100) / 100;
  const progressPct = Math.max(0, Math.min(100, Math.round((currentNet / safeTarget) * 100)));
  const trendDelta = prev
    ? Math.round((currentNet - prev.summary.totalNet) * 100) / 100
    : null;

  return {
    exam,
    currentNet,
    targetNet: safeTarget,
    maxNet,
    gap,
    progressPct,
    latestDenemeName: latest.deneme.name,
    latestDenemeDate: latest.deneme.date,
    trendDelta,
  };
}

/**
 * Compares latest TYT & AYT deneme total nets against user target nets
 * (`settings.targetTytNet ?? 85`, `settings.targetAytNet ?? 55`) and computes days remaining to YKS.
 */
export function computeTargetGap(
  denemeler: Deneme[],
  settings: Partial<Settings>,
  now: number = Date.now(),
): TargetGapReport {
  const targetTyt = settings.targetTytNet ?? DEFAULT_TARGET_TYT_NET;
  const targetAyt = settings.targetAytNet ?? DEFAULT_TARGET_AYT_NET;
  const examDate = settings.examDate || '2027-06-19';
  const dailyStudyMinutes = Math.max(
    15,
    Math.min(600, Math.round(settings.dailyStudyMinutes ?? DEFAULT_DAILY_STUDY_MINUTES)),
  );

  return {
    tyt: computeExamGap(denemeler, 'TYT', targetTyt, 120),
    ayt: computeExamGap(denemeler, 'AYT', targetAyt, 80),
    examDate,
    daysRemaining: Math.max(0, daysUntil(examDate, now)),
    dailyStudyMinutes,
  };
}

function buildSessionHref(opts: DeckOptions): string {
  return `#/review/session?o=${encodeDeckOptions(opts)}`;
}

function splitBudget(total: number, weights: number[]): number[] {
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => Math.max(5, Math.round((total * w) / sumW)));
  const diff = total - raw.reduce((a, b) => a + b, 0);
  if (raw.length > 0) {
    raw[0] = Math.max(5, raw[0] + diff);
  }
  return raw;
}

/**
 * Generates a 100% deterministic 7-day prioritized YKS study schedule
 * allocating `settings.dailyStudyMinutes ?? 90` minutes/day across weakest topics,
 * due FSRS queues, blind-spot verifications, and mini exam checkpoints.
 */
export function generateWeeklyStudyPlan(
  mastery: CurriculumMasteryReport,
  questions: Question[],
  settings: Partial<Settings>,
  now: number = Date.now(),
): DayPlan[] {
  const activeQs = questions.filter((q) => q.deletedAt === null && q.archived === 0);
  const dailyMinutes = Math.max(
    15,
    Math.min(600, Math.round(settings.dailyStudyMinutes ?? DEFAULT_DAILY_STUDY_MINUTES)),
  );

  // Rank priority topics: weak topics first, then learning topics with open errors/due cards
  const allTopics = mastery.subjects.flatMap((s) => s.topics);
  const priorityTopics = allTopics
    .filter((t) => t.totalQuestions > 0 && (t.status === 'weak' || t.status === 'learning' || t.dueCount > 0))
    .sort((a, b) => {
      const rankA = a.status === 'weak' ? 0 : a.status === 'learning' ? 1 : 2;
      const rankB = b.status === 'weak' ? 0 : b.status === 'learning' ? 1 : 2;
      if (rankA !== rankB) return rankA - rankB;
      const weightA = a.weakCount * 4 + a.lapsesSum * 2 + a.stuckSum + a.dueCount;
      const weightB = b.weakCount * 4 + b.lapsesSum * 2 + b.stuckSum + b.dueCount;
      return weightB - weightA || a.masteryPct - b.masteryPct || a.topicId.localeCompare(b.topicId);
    });

  // Fallback starter subjects when vault is empty or fully mastered
  const starterSubjects = ['tyt-mat', 'tyt-turkce', 'tyt-fiz', 'ayt-mat', 'tyt-geo', 'ayt-fiz', 'tyt-kim'];

  const days: DayPlan[] = [];

  for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
    const dayMs = now + dayIdx * DAY_MS;
    const dayDate = new Date(dayMs);
    const dateIso = toLocalDayKey(dayMs);
    const wdIdx = dayDate.getDay();
    const weekdayName = TR_WEEKDAYS[wdIdx];
    const shortDay = TR_WEEKDAYS_SHORT[wdIdx];
    const dayLabel =
      dayIdx === 0
        ? `Bugün · ${weekdayName}`
        : dayIdx === 1
          ? `Yarın · ${weekdayName}`
          : weekdayName;

    // Count due & blindspot queues projected for this day
    const dayEndMs = dayMs + DAY_MS;
    const dueForDay = activeQs.filter((q) => q.srs.due <= dayEndMs).length;
    const blindSpotForDay = activeQs.filter((q) => isBlindSpotEligible(q, dayEndMs)).length;

    const blocks: StudyBlock[] = [];
    const useThreeBlocks = dailyMinutes >= 45;

    // Primary Focus Block (weak topic or subject sweep)
    const focusTopic =
      priorityTopics.length > 0 ? priorityTopics[dayIdx % priorityTopics.length] : null;
    const fallbackSubjId = starterSubjects[dayIdx % starterSubjects.length];
    const fallbackSubj = subjectById(fallbackSubjId);

    // Secondary Block (FSRS due review)
    const dueHref = buildSessionHref({
      mode: 'due',
      filter: {},
      limit: 25,
      shuffle: false,
      blindSpotInjection: true,
      timer: 'stopwatch',
    });

    // Tertiary Block: alternates Blind-Spot check & Mini Exam checkpoint
    const preferBlindSpot = blindSpotForDay > 0 && dayIdx % 2 === 1;
    const examRotation: MiniExamType[] = ['TYT', 'AYT', 'TYT', 'AYT', 'MIXED', 'TYT', 'MIXED'];
    const miniExamType = examRotation[dayIdx % examRotation.length];

    const weights = useThreeBlocks ? [0.46, 0.32, 0.22] : [0.58, 0.42];
    const mins = splitBudget(dailyMinutes, weights);

    if (focusTopic) {
      const subj = subjectById(focusTopic.subjectId);
      const topicHref = buildSessionHref({
        mode: 'cram',
        filter: {
          exams: [focusTopic.exam],
          subjectIds: [focusTopic.subjectId],
          topicIds: [focusTopic.topicId],
        },
        limit: Math.max(10, focusTopic.totalQuestions),
        shuffle: false,
        blindSpotInjection: false,
        timer: 'stopwatch',
      });

      blocks.push({
        id: `d${dayIdx}-focus-${focusTopic.topicId}`,
        kind: 'weak_topic',
        title: `${subj?.short ?? focusTopic.subjectId}: ${focusTopic.name}`,
        subtitle:
          focusTopic.status === 'weak'
            ? `${focusTopic.weakCount} zayıf kart · Hakimiyet %${focusTopic.masteryPct}`
            : `${focusTopic.totalQuestions} kart · Hakimiyet %${focusTopic.masteryPct}`,
        minutes: mins[0],
        exam: focusTopic.exam,
        subjectId: focusTopic.subjectId,
        topicId: focusTopic.topicId,
        questionCount: focusTopic.totalQuestions,
        actionLabel: 'Konuyu Çalış',
        href: topicHref,
      });
    } else {
      const sweepExam = fallbackSubj?.exam ?? 'TYT';
      const sweepHref = buildSessionHref({
        mode: 'standard',
        filter: fallbackSubj ? { exams: [sweepExam], subjectIds: [fallbackSubj.id] } : {},
        limit: 15,
        shuffle: true,
        blindSpotInjection: true,
        timer: 'stopwatch',
      });
      blocks.push({
        id: `d${dayIdx}-sweep-${fallbackSubjId}`,
        kind: 'subject_sweep',
        title: `${sweepExam} ${fallbackSubj?.name ?? 'Karma'} Konu Taraması`,
        subtitle: 'Yeni hatalı veya zor soruları kasaya ekleyip pekiştir',
        minutes: mins[0],
        exam: sweepExam,
        subjectId: fallbackSubj?.id,
        questionCount: activeQs.filter((q) => q.subjectId === fallbackSubjId).length,
        actionLabel: 'Çalışmaya Başla',
        href: sweepHref,
      });
    }

    blocks.push({
      id: `d${dayIdx}-due`,
      kind: 'due_review',
      title: 'FSRS Günlük Tekrar Kuyruğu',
      subtitle:
        dueForDay > 0
          ? `Vadesi gelen ~${dueForDay} soru ile unutma eğrisini sıfırla`
          : 'Vadesi gelen kartları hızlıca kontrol et',
      minutes: mins[1],
      questionCount: dueForDay,
      actionLabel: 'Tekrar Et',
      href: dueHref,
    });

    if (useThreeBlocks) {
      if (preferBlindSpot) {
        blocks.push({
          id: `d${dayIdx}-blindspot`,
          kind: 'blind_spot',
          title: 'Kör Nokta Doğrulaması',
          subtitle: `${blindSpotForDay} "Tam Kavradım" kartında gerçek kalıcılık kontrolü`,
          minutes: mins[2],
          questionCount: blindSpotForDay,
          actionLabel: 'Kontrol Et',
          href: buildSessionHref({
            mode: 'blindspot',
            filter: {},
            limit: 15,
            shuffle: true,
            blindSpotInjection: false,
            timer: 'stopwatch',
          }),
        });
      } else {
        const examLabel = miniExamType === 'MIXED' ? 'Karma' : miniExamType;
        blocks.push({
          id: `d${dayIdx}-miniexam`,
          kind: 'mini_exam',
          title: `${examLabel} ÖSYM Mini Deneme`,
          subtitle: 'Süre tutarak 10 soruluk gerçekçi ÖSYM hız ve net provası',
          minutes: mins[2],
          exam: miniExamType,
          questionCount: Math.min(10, activeQs.length),
          actionLabel: 'Denemeyi Başlat',
          href: `#/review/exam?exam=${miniExamType}&count=10`,
        });
      }
    }

    const focusSummary = focusTopic
      ? `${subjectById(focusTopic.subjectId)?.short ?? ''} · ${focusTopic.name}`
      : `${fallbackSubj?.exam ?? 'YKS'} ${fallbackSubj?.name ?? 'Genel'} & Tekrar`;

    days.push({
      dayIndex: dayIdx,
      dateIso,
      dayLabel,
      shortDay,
      totalMinutes: blocks.reduce((acc, b) => acc + b.minutes, 0),
      focusSummary,
      blocks,
    });
  }

  return days;
}
