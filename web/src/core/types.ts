// ============================================================================
// Questmark Frozen Code Contracts v4.0 (ARCHITECTURE.md §4 + V4_PLAN)
// Changes only via @v4-core / @architect.
// ============================================================================

// ===== Enums (string unions; Turkish labels live in core/taxonomy/labels.ts) =====
export type Exam = 'TYT' | 'AYT' | 'YDT';
export type MiniExamType = Exam | 'MIXED';

export type Intent = 'yanlis' | 'guzel_cozum' | 'kalip_tuzak' | 'sevdim';
// labels: Yanlış | Güzel Çözüm | Kalıp/Tuzak | Sadece Sevdim

export type ErrorType = 'kavram' | 'islem' | 'dikkat' | 'yorum' | 'kalip' | 'sure' | 'diger';
// labels: Kavram Eksiği | İşlem Hatası | Soru Kökü/Dikkat | Eksik Yorum | Kalıp/Yeni Tip | Zaman/Stres | Diğer

export type Understanding = 'tam' | 'kismen' | 'ezber';
// labels: Tam Kavradım | Kısmen / İpucuyla | Ezber / Net Değil

export type SwipeDir = 'right' | 'left' | 'up' | 'down';
export type Stage1Outcome = 'solved' | 'stuck' | 'bookmark' | 'skip'; // right|left|up|down
export type Priority = 'acil' | 'yuksek' | 'normal' | 'dusuk';
export type Choice = 'A' | 'B' | 'C' | 'D' | 'E';
export type AnswerChoice = Choice;
export type Flag = 0 | 1; // IndexedDB cannot index booleans
export type FsrsRating = 1 | 2 | 3 | 4; // Again | Hard | Good | Easy

export interface SrsState {
  due: number; // epoch ms
  stability: number; // days
  difficulty: number; // 1..10
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3; // New | Learning | Review | Relearning (ts-fsrs State)
  lastReview: number | null;
}

export interface Mastery {
  lastUnderstanding: Understanding | null;
  lastOutcome: Stage1Outcome | null;
  tamStreak: number; // consecutive 'tam'
  lastTamAt: number | null;
  blindSpotDueAt: number | null; // when eligible for Kör Nokta check
  blindSpotChecks: number;
  blindSpotCatches: number; // times a "tam" card was failed in a Kör Nokta check
  avgDurationMs: number | null;
}

export interface Question {
  id: string; // crypto.randomUUID()
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null; // tombstone for merge
  exam: Exam;
  subjectId: string; // e.g. 'tyt-mat' (core/taxonomy/subjects.ts)
  topicId: string | null; // e.g. 'tyt-mat-sayi-kesir-problemleri' or 'custom:<uuid>'
  intent: Intent;
  denemeId: string | null;
  questionNo: number | null; // number in the deneme booklet
  source: string | null; // publisher / book name (free text, presets in publishers.ts)
  imageIds: string[]; // question image blob ids (>= 1)
  solutionImageIds: string[]; // teacher/answer-key solution photo(s) + scratchpad exports
  audioNoteId: string | null; // Feynman voice memo (blob kind 'audio')
  correctAnswer: Choice | null;
  userAnswer: Choice | null;
  note: string; // free note (markdown-lite)
  aiNote: string; // appended by Socratic flow ("Neden takıldım?" + summary)
  goldenRule?: string; // "Altın Kural" 1-2 line formula / trap rule for Altın Kurallar & Cep Özet PDF
  tags: string[];
  errorTypes: ErrorType[]; // union of all logged error types (most recent first)
  difficulty: 1 | 2 | 3 | 4 | 5 | null; // user-perceived
  bookmarked: Flag; // "Kitap seçkisi" (swipe up)
  stuckCount: number; // # of stage-1 'stuck' outcomes ever (drives leech detection)
  favorite: Flag;
  archived: Flag;
  srs: SrsState;
  mastery: Mastery;
}

export type NewQuestionInput = Pick<Question, 'exam' | 'subjectId' | 'intent' | 'imageIds'> &
  Partial<Omit<Question, 'id' | 'createdAt' | 'updatedAt' | 'srs' | 'mastery'>>;

export interface ReviewLog {
  id: string;
  questionId: string;
  sessionId: string;
  at: number;
  outcome: Stage1Outcome;
  understanding: Understanding | null;
  rating: FsrsRating | 0; // 0 = no SRS effect (skip/bookmark)
  durationMs: number;
  hintLevel: 0 | 1 | 2 | 3; // 0 none, 1 micro hint, 2 strategy, 3 full steps
  isBlindSpot: Flag;
  errorType: ErrorType | null;
  prevSrs: SrsState; // enables Undo
  prevMastery: Mastery;
}

export interface Deneme {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  name: string; // "3D TYT Deneme 5"
  publisher: string | null;
  date: string; // 'YYYY-MM-DD'
  exam: Exam;
  nets: Record<string, { d: number; y: number; b: number }> | null; // per subjectId (optional)
  note: string;
}

export type BlobKind =
  | 'question'
  | 'solution'
  | 'scan_page'
  | 'scan_raw'
  | 'thumb'
  | 'book_pdf'
  | 'scan_pdf'
  | 'audio';

export interface StoredBlob {
  id: string;
  kind: BlobKind;
  mime: string;
  width: number | null;
  height: number | null;
  size: number;
  sha256: string;
  createdAt: number;
  data: Blob;
}

export interface Point {
  x: number;
  y: number;
}
export type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL
export type CleanMode = 'original' | 'enhanced' | 'gray' | 'bw';

export interface ScanPage {
  rawBlobId: string; // original photo
  corners: Quad | null; // in raw image pixel coords
  rotation: 0 | 90 | 180 | 270;
  filter: CleanMode;
  outBlobId: string | null; // processed page
}

export interface ScanDoc {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  title: string;
  pages: ScanPage[];
}

export interface ErrorLogEntry {
  id: string;
  questionId: string;
  at: number;
  errorType: ErrorType;
  note: string;
  source: 'ai' | 'offline' | 'manual';
  deletedAt: number | null;
}

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'custom' | 'offline';

export interface AiHintPack {
  id: string; // `${questionId}:${providerId}:${model}`
  questionId: string;
  providerId: AiProviderId;
  model: string;
  createdAt: number;
  microHint: string;
  strategy: string;
  steps: { title: string; body: string }[];
  finalAnswer: string | null;
  distractorNote: string | null; // "Çeldirici analizi": why the most tempting wrong option fails
  takeaway: string | null; // "Altın Kural" 1-line reusable note (1-tap append to question.note)
  likelyErrorTypes: ErrorType[];
  concepts: string[];
}

export interface SessionStats {
  total: number;
  solved: number;
  stuck: number;
  bookmarked: number;
  skipped: number;
  tam: number;
  kismen: number;
  ezber: number;
  blindSpotChecks: number;
  blindSpotCatches: number;
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number | null;
  filter: DeckFilter;
  mode: DeckMode;
  stats: SessionStats;
}

// ===== ÖSYM Mini Deneme Simülasyonu (v2.0, DB table `miniExams`) =====
export interface MiniExamRecord {
  id: string;
  title: string;
  examType: MiniExamType;
  questionIds: string[];
  choices: Record<string, AnswerChoice | null>; // keyed by questionId
  timeLimitSec: number;
  elapsedSec: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  net: number; // ÖSYM 4 yanlış 1 doğru götürür: correctCount - wrongCount / 4
  wrongQuestionIds: string[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type NewMiniExamInput = Omit<
  MiniExamRecord,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & {
  id?: string;
  createdAt?: number;
  updatedAt?: number;
  deletedAt?: number | null;
};

// ===== Instants & YKS Mini-Games (v3.0, DB table `gameScores`) =====
export type GameMode = 'instants' | 'trap_blitz' | 'memory_match' | 'flash_hunt';

export interface GameScoreRecord {
  id: string;
  mode: GameMode;
  score: number;
  accuracy: number; // 0..100 percentage
  bestStreak: number;
  totalCards: number;
  durationSec: number;
  detail?: string;
  createdAt: number;
}

export type NewGameScoreInput = Omit<GameScoreRecord, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

// ===== Odak & Sınav Kronometresi (v3.0, DB table `focusSessions`) =====
export type FocusPreset = 'pomodoro_25' | 'deep_50' | 'tyt_165' | 'ayt_180' | 'custom';

export interface FocusSessionRecord {
  id: string;
  preset: FocusPreset;
  label: string;
  plannedMin: number;
  actualSec: number;
  subjectId?: string;
  completed: boolean;
  completedAt: number;
}

export type NewFocusSessionInput = Omit<FocusSessionRecord, 'id' | 'completedAt'> & {
  id?: string;
  completedAt?: number;
};

// ===== v4.0 YKS Year, Dual Curriculum (Maarif / Klasik), Streak, Planner & Stopwatch =====
export type YksYear = 2027 | 2028 | 2029;
export type YksField = 'SAY' | 'EA' | 'SOZ' | 'DIL';
export type GradeLevel = '10' | '11' | '12' | 'mezun';
export type CurriculumSystem = 'klasik' | 'maarif';
export type CurriculumOverride = 'auto' | CurriculumSystem;
export type TopicStatus = 'eksik' | 'calisiliyor' | 'tamamlandi' | 'tekrar_gerekli';
export type StreakActivityKind =
  | 'review'
  | 'mini_exam'
  | 'topic_quiz'
  | 'game'
  | 'stopwatch'
  | 'focus'
  | 'plan_block';

export interface StreakReminderSettings {
  enabled: boolean;
  permissionAsked: boolean;
  reminderTime: string; // 'HH:MM' local time, default '19:30'
  motivationalTone: 'calm' | 'energetic';
  lastNotifiedDate?: string | null;
}

export interface DailyActivityRecord {
  date: string; // YYYY-MM-DD PK
  activities: StreakActivityKind[];
  count: number;
  totalStudySec: number;
  shieldUsed?: boolean;
  firstActivityAt: number;
  updatedAt: number;
}

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  lastCelebratedDate: string | null;
  unlockedMilestones: number[];
  shieldWeekKey: string | null;
  shieldUsedThisWeek: boolean;
  shieldUsedDates: string[];
  totalActiveDays: number;
}

export interface StreakBadgeTier {
  milestone: number;
  id: string;
  title: string;
  subtitle: string;
  gradientFrom: string;
  gradientTo: string;
  accent: string;
  iconKey: 'spark' | 'bronze' | 'silver' | 'gold' | 'emerald' | 'sapphire' | 'diamond';
}

export interface StreakUpgradeEvent {
  prevStreak: number;
  nextStreak: number;
  isFirstActivityToday: boolean;
  crossedMilestone: StreakBadgeTier | null;
  prevTier: StreakBadgeTier;
  nextTier: StreakBadgeTier;
  shieldSavedStreak: boolean;
  activityKind: StreakActivityKind;
  date: string;
}

export interface TopicProgressRecord {
  id: string; // `${system}:${topicId}`
  system: CurriculumSystem;
  subjectId: string;
  topicId: string;
  status: TopicStatus;
  easyBestPct: number | null;
  hardBestPct: number | null;
  quizAttempts: number;
  notes?: string;
  updatedAt: number;
}

export interface StudyPlanBlock {
  id: string;
  dayOfWeek: number; // 0=Pzt..6=Paz, -1=Her Gün
  startTime: string; // '17:00'
  durationMin: number;
  subjectId: string;
  topicId?: string | null;
  title: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type NewStudyPlanBlockInput = Omit<
  StudyPlanBlock,
  'id' | 'active' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & {
  id?: string;
  active?: boolean;
  createdAt?: number;
  updatedAt?: number;
  deletedAt?: number | null;
};

export interface StudyPlanLog {
  id: string; // `${date}:${blockId}`
  date: string; // YYYY-MM-DD
  blockId: string;
  status: 'done' | 'skipped';
  completedAt: number;
  actualMin?: number;
}

export interface StudyStopwatchLog {
  id: string;
  date: string; // YYYY-MM-DD
  subjectId: string;
  topicId?: string | null;
  label?: string;
  durationSec: number;
  startedAt: number;
  endedAt: number;
  countedForStreak: boolean;
}

export type NewStudyStopwatchLogInput = Omit<StudyStopwatchLog, 'id' | 'date' | 'countedForStreak'> & {
  id?: string;
  date?: string;
  countedForStreak?: boolean;
};

// ===== Filtering (shared by Review setup, Vault, Books picker) =====
export type DeckMode = 'standard' | 'due' | 'blindspot' | 'last48' | 'deneme' | 'cram' | 'leech';
// leech = Kronik Hatalar (lapses >= 4 or >= 3 stuck outcomes)

export interface DeckFilter {
  exams?: Exam[];
  subjectIds?: string[];
  topicIds?: string[];
  intents?: Intent[];
  errorTypes?: ErrorType[];
  priorities?: Priority[];
  understandings?: Understanding[];
  denemeIds?: string[];
  bookmarkedOnly?: boolean;
  favoritesOnly?: boolean;
  addedWithinDays?: number;
  minLapses?: number; // 'Kronik Hata' filter (default preset 3)
  topicIdsExcl?: string[];
  text?: string; // search: note, aiNote, tags, source, topic name
  includeArchived?: boolean;
}

export interface DeckOptions {
  mode: DeckMode;
  filter: DeckFilter;
  limit: number; // default 30
  shuffle: boolean;
  blindSpotInjection: boolean; // default true (standard/due modes)
  timer: 'off' | 'stopwatch' | 'pressure';
}

// ===== Settings (kv store, key 'settings') =====
export interface AiProviderEntry {
  apiKey: string;
  model: string;
  baseUrl?: string;
  enabled: boolean;
}

export interface AiSettings {
  activeProvider: AiProviderId; // default 'offline'
  providers: Record<Exclude<AiProviderId, 'offline'>, AiProviderEntry>;
  sendImages: boolean; // default true
  temperature: number; // default 0.3
  includeKeysInBackup: boolean; // default false
}

export interface ProfileSettings {
  name: string;
  avatar: string; // emoji or 1–2 letters
}

export type AccentColor = 'teal' | 'indigo' | 'amber' | 'violet' | 'rose';
export type MotionLevel = 'full' | 'reduced' | 'off';
export type TextSize = 'm' | 'l';

export interface PersonalizationSettings {
  accent: AccentColor;
  motion: MotionLevel;
  colorfulBackgrounds: boolean;
  textSize: TextSize;
  soundEffects?: boolean;
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  examDate: string; // 'YYYY-MM-DD' YKS (TYT) date. Default placeholder '2027-06-19'; user-confirmed in onboarding
  dailyGoal: number; // review cards/day for the progress ring, default 20
  desiredRetention: number; // 0.80..0.95, default 0.90
  dailyNewLimit: number; // default 40
  blindSpotRatio: number; // 0..0.3, default 0.12
  blindSpotMinGapDays: number; // default 7
  swipeUpContinues: boolean; // default false
  haptics: boolean;
  reduceMotion: boolean | 'system';
  pressureSecondsPerQuestion: Record<Exam, number>; // default TYT 75, AYT 90, YDT 60
  ai: AiSettings;
  lastBackupAt: number | null;
  backupReminderDays: number; // default 7
  deviceName: string;
  // v2.0 Curriculum Mastery & Smart Study Plan targets (backwards-compatible optional)
  targetTytNet?: number; // 0..120, default 85
  targetAytNet?: number; // 0..80, default 55
  dailyStudyMinutes?: number; // 15..600, default 90
  // v3.0 Community Beta optional nickname preference
  communityNickname?: string;
  // v4.0 YKS Year, Dual Curriculum & Streak Reminders (backwards-compatible optional)
  yksYear?: YksYear;
  yksField?: YksField;
  gradeLevel?: GradeLevel;
  curriculumOverride?: CurriculumOverride;
  streakReminders?: StreakReminderSettings;
  // v5.0 Profile & Personalization
  profile: ProfileSettings;
  personalization: PersonalizationSettings;
}

// ===== Books (§9.1 + §14 A14 + v2.0) =====
export interface BookConfig {
  title: string;
  subtitle: string;
  author: string; // default settings.deviceName
  cover: 'minimal' | 'band' | 'osym' | 'grid' | 'none';
  accent: string; // hex, from palette
  ordering: 'subject_topic' | 'intent_difficulty' | 'deneme' | 'manual';
  mode: 'calisma' | 'inceleme'; // Çalışma: blank solution space; İnceleme: solutions/notes
  columns: 1 | 2; // 2 = ÖSYM-like dense layout (Çalışma only)
  solutionSpace: 'small' | 'medium' | 'large' | 'half_page'; // 18% | 30% | 45% | half page
  solutionGuide: 'blank' | 'lines' | 'grid' | 'dots';
  answerKey: 'none' | 'section_end' | 'book_end' | 'page_footer_rotated';
  solutions: 'inline' | 'book_end' | 'none'; // İnceleme: inline default; Çalışma: book_end or none
  includeNotes: boolean;
  includeAiNotes: boolean;
  includeErrorTags: boolean;
  includeMeta: boolean; // meta line: ders · konu · deneme · soru no
  toc: boolean;
  pageNumbers: boolean;
  header: boolean;
  paper: 'A4' | 'A5';
  // v2.0 Book Studio extensions (backwards-compatible optional)
  includeOpticForm?: boolean; // printable ÖSYM A-E bubble sheet page
  includeGoldenRulesAppendix?: boolean; // printable Altın Kurallar appendix
  presetKind?: 'standard' | 'pocket_rules'; // ultra-compact Son 48 Saat Cep Özet PDF
}

export interface Book {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  title: string;
  config: BookConfig;
  questionIds: string[];
  pdfBlobId: string | null;
  pageCount: number | null;
}

// ===== Archive (§10.1 + v2.0 + v4.0) =====
export interface QmarkManifest {
  format: 'questmark-archive';
  formatVersion: 1;
  schemaVersion: number; // Dexie version (1, 2, 3, or 4)
  appVersion: string;
  createdAt: string; // ISO
  deviceId: string;
  deviceName: string;
  platform: 'web' | 'android' | 'desktop';
  counts: Record<
    | 'questions'
    | 'denemeler'
    | 'reviewLogs'
    | 'errorLog'
    | 'books'
    | 'scanDocs'
    | 'sessions'
    | 'aiCache'
    | 'blobs',
    number
  > & {
    miniExams?: number;
    topicProgress?: number;
    studyPlans?: number;
    studyPlanLogs?: number;
    studyStopwatchLogs?: number;
    dailyActivity?: number;
  };
  blobs: {
    id: string;
    sha256: string;
    kind: BlobKind;
    mime: string;
    width: number | null;
    height: number | null;
    size: number;
    path: string;
  }[];
  includes: {
    reviewLogs: boolean;
    bookPdfs: boolean;
    scanRaw: boolean;
    aiCache: boolean;
    apiKeys: boolean;
    audioNotes?: boolean;
    miniExams?: boolean;
    v4StudyData?: boolean;
    streakState?: boolean;
  };
  checksums: Record<string, string>; // sha256 of each data/*.json
}

export interface QmarkTables {
  questions: Question[];
  denemeler: Deneme[];
  reviewLogs: ReviewLog[];
  errorLog: ErrorLogEntry[];
  books: Book[];
  scanDocs: ScanDoc[];
  sessions: Session[];
  aiCache: AiHintPack[];
  miniExams?: MiniExamRecord[];
  topicProgress?: TopicProgressRecord[];
  studyPlans?: StudyPlanBlock[];
  studyPlanLogs?: StudyPlanLog[];
  studyStopwatchLogs?: StudyStopwatchLog[];
  dailyActivity?: DailyActivityRecord[];
  streakState?: StreakState | null;
  settings: Partial<Settings> | null;
  customTopics?: Topic[];
}

// ===== Taxonomy (§4.5) =====
export interface Subject {
  id: string;
  exam: Exam;
  name: string;
  short: string;
  color: string;
  order: number;
  questionCount?: number;
  note?: string;
}

export interface Topic {
  id: string;
  subjectId: string;
  name: string;
  order: number;
  aliases?: string[];
}

// ===== KV Store =====
export interface KvEntry<T = unknown> {
  key: string;
  value: T;
}
