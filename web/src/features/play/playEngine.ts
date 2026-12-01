import type { GoldenRuleItem } from '../../core/goldenRules';
import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import type { Choice, Exam, Question } from '../../core/types';
import type { MatchDeck, MatchPair, TrapStatement } from './knowledgeBank';

export type RngFn = () => number;

export function shuffleWithRng<T>(items: readonly T[], rng: RngFn = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// ============================================================================
// 1. YKS Instants Feed & Swipe Scoring
// ============================================================================

export type InstantsCardKind = 'golden_rule' | 'trap' | 'concept';

export interface InstantsCard {
  id: string;
  kind: InstantsCardKind;
  exam: Exam;
  subjectId: string;
  subjectName: string;
  sourceBadge: string;
  promptLabel: string;
  frontText: string;
  frontHint?: string;
  answerTitle: string;
  backText: string;
  tag?: string;
  isTrue?: boolean;
  questionId?: string;
}

function buildRuleTeaser(rule: string, subjectName: string): string {
  const words = rule.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 6) {
    return `"${words.slice(0, 4).join(' ')} …" kuralının devamını hatırla`;
  }
  return `${subjectName} — Kişisel Altın Kuralını Hatırla`;
}

function goldenRuleToInstantsCard(item: GoldenRuleItem): InstantsCard {
  const subject = subjectById(item.subjectId);
  const subjectName = subject?.name ?? item.subjectId;
  const topic = topicById(item.topicId);
  const metaParts: string[] = [];
  if (item.sourceName) metaParts.push(item.sourceName);
  if (item.questionNo != null) metaParts.push(`Soru ${item.questionNo}`);
  if (item.tags.length > 0) metaParts.push(item.tags.slice(0, 3).map((t) => `#${t}`).join(' '));

  const frontText = topic
    ? `${topic.name} — Altın Kuralını Hatırla`
    : metaParts.length > 0
      ? `${subjectName} (${metaParts[0]}) — Altın Kuralını Hatırla`
      : buildRuleTeaser(item.rule, subjectName);

  const frontHint =
    metaParts.length > 0
      ? metaParts.join(' · ')
      : 'Bu soru için kaydettiğin kişisel notu zihninde canlandır, sonra dokunup kontrol et.';

  return {
    id: `instant-rule-${item.id}`,
    kind: 'golden_rule',
    exam: item.exam,
    subjectId: item.subjectId,
    subjectName,
    sourceBadge: item.sourceLabel || 'Kişisel Altın Kural',
    promptLabel: 'Kişisel Altın Kural',
    frontText,
    frontHint,
    answerTitle: 'Kaydettiğin Altın Kural',
    backText: item.rule,
    tag: item.tags[0],
    questionId: item.questionId,
  };
}

function trapToInstantsCard(trap: TrapStatement): InstantsCard {
  return {
    id: `instant-trap-${trap.id}`,
    kind: 'trap',
    exam: trap.exam,
    subjectId: trap.subjectId,
    subjectName: trap.subject,
    sourceBadge: 'ÖSYM Tuzak Kontrolü',
    promptLabel: 'Doğru mu, Tuzak mı?',
    frontText: trap.statement,
    frontHint: 'Önce karar ver, sonra karta dokunup açıklamayı aç.',
    answerTitle: trap.isTrue ? 'DOĞRU BİLGİ' : 'ÖSYM TUZAĞI!',
    backText: trap.explanation,
    tag: trap.trapTag,
    isTrue: trap.isTrue,
  };
}

function pairToInstantsCard(deck: MatchDeck, pair: MatchPair): InstantsCard {
  const subject = subjectById(deck.subjectId);
  return {
    id: `instant-concept-${deck.id}-${pair.id}`,
    kind: 'concept',
    exam: deck.exam,
    subjectId: deck.subjectId,
    subjectName: subject?.name ?? deck.title,
    sourceBadge: deck.title,
    promptLabel: `${deck.leftLabel} → ${deck.rightLabel}`,
    frontText: pair.left,
    frontHint:
      pair.hint ?? `Doğru ${deck.rightLabel.toLocaleLowerCase('tr-TR')} karşılığını zihninde söyle.`,
    answerTitle: deck.rightLabel,
    backText: pair.right,
    tag: deck.leftLabel,
  };
}

/**
 * Mixes the student's own GoldenRuleItems with ÖSYM traps and concept Q→A cards
 * into a varied Instagram Instants-style vertical recall feed.
 */
export function buildInstantsFeed(
  userRules: readonly GoldenRuleItem[],
  traps: readonly TrapStatement[],
  matchDecks: readonly MatchDeck[],
  count = 10,
  rng: RngFn = Math.random,
): InstantsCard[] {
  const targetCount = Math.max(0, Math.floor(count));
  if (targetCount === 0) return [];

  const rulePool = shuffleWithRng(userRules, rng).map(goldenRuleToInstantsCard);
  const trapPool = shuffleWithRng(traps, rng).map(trapToInstantsCard);
  const allConcepts: InstantsCard[] = [];
  for (const deck of matchDecks) {
    for (const pair of deck.pairs) {
      allConcepts.push(pairToInstantsCard(deck, pair));
    }
  }
  const conceptPool = shuffleWithRng(allConcepts, rng);

  // Reserve ~35% for the student's personal Golden Rules when present
  const desiredRules =
    rulePool.length > 0 ? Math.min(rulePool.length, Math.max(1, Math.round(targetCount * 0.35))) : 0;
  const remainingAfterRules = targetCount - desiredRules;
  const desiredTraps = Math.min(trapPool.length, Math.ceil(remainingAfterRules / 2));
  const desiredConcepts = Math.min(conceptPool.length, remainingAfterRules - desiredTraps);

  const pickedRules = rulePool.slice(0, desiredRules);
  const pickedTraps = trapPool.slice(0, desiredTraps);
  const pickedConcepts = conceptPool.slice(0, desiredConcepts);

  let usedRules = pickedRules.length;
  let usedTraps = pickedTraps.length;
  let usedConcepts = pickedConcepts.length;

  // Top up if any bucket had fewer items than desired
  while (usedRules + usedTraps + usedConcepts < targetCount) {
    let added = false;
    if (usedTraps < trapPool.length) {
      pickedTraps.push(trapPool[usedTraps]);
      usedTraps += 1;
      added = true;
    }
    if (usedRules + usedTraps + usedConcepts >= targetCount) break;
    if (usedConcepts < conceptPool.length) {
      pickedConcepts.push(conceptPool[usedConcepts]);
      usedConcepts += 1;
      added = true;
    }
    if (usedRules + usedTraps + usedConcepts >= targetCount) break;
    if (usedRules < rulePool.length) {
      pickedRules.push(rulePool[usedRules]);
      usedRules += 1;
      added = true;
    }
    if (!added) break;
  }

  // Interleave buckets round-robin so card kinds alternate naturally
  const buckets = [pickedRules, pickedTraps, pickedConcepts].filter((b) => b.length > 0);
  const feed: InstantsCard[] = [];
  const cursors = buckets.map(() => 0);

  while (feed.length < targetCount) {
    let progressed = false;
    for (let i = 0; i < buckets.length && feed.length < targetCount; i += 1) {
      if (cursors[i] < buckets[i].length) {
        feed.push(buckets[i][cursors[i]]);
        cursors[i] += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return feed;
}

export interface InstantsSwipeScore {
  nextStreak: number;
  multiplier: 1 | 2 | 3 | 5;
  delta: number;
}

export function scoreInstantsSwipe(streak: number, understood: boolean): InstantsSwipeScore {
  if (!understood) {
    return { nextStreak: 0, multiplier: 1, delta: 0 };
  }
  const nextStreak = Math.max(0, Math.floor(streak)) + 1;
  const multiplier: 1 | 2 | 3 | 5 =
    nextStreak >= 8 ? 5 : nextStreak >= 5 ? 3 : nextStreak >= 2 ? 2 : 1;
  return {
    nextStreak,
    multiplier,
    delta: 100 * multiplier,
  };
}

// ============================================================================
// 2. 60sn Doğru mu Tuzak mı? (Trap Blitz)
// ============================================================================

export type TrapExamFilter = 'ALL' | 'TYT' | 'AYT';

export interface TrapBlitzScore {
  nextStreak: number;
  multiplier: 1 | 2 | 3;
  delta: number;
}

/**
 * Combo multiplier: ×1 (<3), ×2 (streak >= 3), ×3 (streak >= 6).
 */
export function scoreTrapBlitzAnswer(streak: number, isCorrect: boolean): TrapBlitzScore {
  if (!isCorrect) {
    return { nextStreak: 0, multiplier: 1, delta: 0 };
  }
  const nextStreak = Math.max(0, Math.floor(streak)) + 1;
  const multiplier: 1 | 2 | 3 = nextStreak >= 6 ? 3 : nextStreak >= 3 ? 2 : 1;
  return {
    nextStreak,
    multiplier,
    delta: 100 * multiplier,
  };
}

export function filterTrapStatements(
  traps: readonly TrapStatement[],
  filter: TrapExamFilter,
): TrapStatement[] {
  if (filter === 'ALL') return [...traps];
  return traps.filter((t) => t.exam === filter);
}

export function buildTrapBlitzQueue(
  traps: readonly TrapStatement[],
  filter: TrapExamFilter,
  rng: RngFn = Math.random,
): TrapStatement[] {
  return shuffleWithRng(filterTrapStatements(traps, filter), rng);
}

// ============================================================================
// 3. Kavram & Formül Eşleştirme (Memory Match)
// ============================================================================

export interface MatchTile {
  id: string;
  pairId: string;
  side: 'left' | 'right';
  text: string;
  hint?: string;
}

export interface MatchRound {
  deckId: string;
  pairs: MatchPair[];
  leftTiles: MatchTile[];
  rightTiles: MatchTile[];
}

/**
 * Draws `count` pairs (default 5) from a MatchDeck and returns independently
 * shuffled left & right tiles with exact pair IDs preserved.
 */
export function drawMatchRound(
  deck: MatchDeck,
  count = 5,
  excludePairIds?: ReadonlySet<string>,
  rng: RngFn = Math.random,
): MatchRound {
  const target = Math.max(0, Math.floor(count));
  const unseen = excludePairIds
    ? deck.pairs.filter((p) => !excludePairIds.has(p.id))
    : [...deck.pairs];

  const candidatePool = unseen.length >= target ? unseen : deck.pairs;
  const selected = shuffleWithRng(candidatePool, rng).slice(0, Math.min(target, candidatePool.length));

  const leftTiles: MatchTile[] = shuffleWithRng(
    selected.map((p) => ({
      id: `left-${p.id}`,
      pairId: p.id,
      side: 'left' as const,
      text: p.left,
      hint: p.hint,
    })),
    rng,
  );

  const rightTiles: MatchTile[] = shuffleWithRng(
    selected.map((p) => ({
      id: `right-${p.id}`,
      pairId: p.id,
      side: 'right' as const,
      text: p.right,
      hint: p.hint,
    })),
    rng,
  );

  // Prevent trivial 1-to-1 row alignment when >= 2 tiles
  if (
    leftTiles.length >= 2 &&
    leftTiles.every((tile, idx) => tile.pairId === rightTiles[idx]?.pairId)
  ) {
    const first = rightTiles.shift();
    if (first) rightTiles.push(first);
  }

  return {
    deckId: deck.id,
    pairs: selected,
    leftTiles,
    rightTiles,
  };
}

export function computeMatchRoundScore(
  totalPairs: number,
  mistakes: number,
  durationSec: number,
): { score: number; accuracy: number } {
  const safePairs = Math.max(0, totalPairs);
  const safeMistakes = Math.max(0, mistakes);
  const attempts = safePairs + safeMistakes;
  const accuracy = attempts > 0 ? Math.round((safePairs / attempts) * 100) : 100;
  const speedBonus = Math.max(0, Math.round((60 - Math.min(60, Math.max(0, durationSec))) * 8));
  const rawScore = safePairs * 150 + speedBonus - safeMistakes * 40;
  return {
    score: safePairs > 0 ? Math.max(100, rawScore) : 0,
    accuracy,
  };
}

// ============================================================================
// 4. Flaş Avı (4-Choice Fast Recall from Vault + Fallback Bank)
// ============================================================================

export type FlashHuntSource = 'vault_rule' | 'vault_question' | 'bank';

export interface FlashHuntOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export interface FlashHuntQuestion {
  id: string;
  source: FlashHuntSource;
  exam: Exam;
  subjectId: string;
  subjectName: string;
  topicLabel?: string;
  prompt: string;
  subtitle?: string;
  questionId?: string;
  imageBlobId?: string;
  options: FlashHuntOption[];
  explanation: string;
}

const ALL_CHOICES: readonly Choice[] = ['A', 'B', 'C', 'D', 'E'];

function buildVaultRuleQuestions(
  uniqueRules: GoldenRuleItem[],
  questionMap: Map<string, Question>,
  maxCount: number,
  rng: RngFn,
): FlashHuntQuestion[] {
  if (uniqueRules.length < 4 || maxCount <= 0) return [];

  const picked = shuffleWithRng(uniqueRules, rng).slice(0, Math.min(maxCount, uniqueRules.length));
  const out: FlashHuntQuestion[] = [];

  for (const item of picked) {
    const others = uniqueRules.filter(
      (r) =>
        r.id !== item.id &&
        r.rule.trim().toLocaleLowerCase('tr-TR') !== item.rule.trim().toLocaleLowerCase('tr-TR'),
    );
    if (others.length < 3) continue;

    // Prefer distractors from same exam for more realistic challenge
    const sameExam = shuffleWithRng(
      others.filter((r) => r.exam === item.exam),
      rng,
    );
    const diffExam = shuffleWithRng(
      others.filter((r) => r.exam !== item.exam),
      rng,
    );
    const distractors = [...sameExam, ...diffExam].slice(0, 3);

    const subject = subjectById(item.subjectId);
    const subjectName = subject?.name ?? item.subjectId;
    const topic = topicById(item.topicId);
    const linkedQ = questionMap.get(item.questionId);
    const clueParts: string[] = [];
    if (topic?.name) clueParts.push(topic.name);
    if (item.sourceName) clueParts.push(item.sourceName);
    if (item.questionNo != null) clueParts.push(`S.${item.questionNo}`);
    if (item.tags.length > 0) clueParts.push(item.tags.slice(0, 2).map((t) => `#${t}`).join(' '));

    const prompt =
      clueParts.length > 0
        ? `${subjectName} · ${clueParts.join(' · ')}`
        : `${item.exam} ${subjectName} — Kişisel Kasan`;

    const options: FlashHuntOption[] = shuffleWithRng(
      [
        { id: `opt-correct-${item.id}`, label: item.rule.trim(), isCorrect: true },
        ...distractors.map((d, idx) => ({
          id: `opt-dist-${item.id}-${idx}`,
          label: d.rule.trim(),
          isCorrect: false,
        })),
      ],
      rng,
    );

    out.push({
      id: `flash-rule-${item.id}`,
      source: 'vault_rule',
      exam: item.exam,
      subjectId: item.subjectId,
      subjectName,
      topicLabel: topic?.name,
      prompt,
      subtitle: 'Bu soru için kaydettiğin Altın Kural hangisi?',
      questionId: item.questionId,
      imageBlobId: linkedQ?.imageIds[0],
      options,
      explanation: item.rule.trim(),
    });
  }

  return out;
}

function buildVaultChoiceQuestions(
  activeQuestions: Question[],
  usedQuestionIds: Set<string>,
  maxCount: number,
  rng: RngFn,
): FlashHuntQuestion[] {
  if (maxCount <= 0) return [];
  const candidates = shuffleWithRng(
    activeQuestions.filter(
      (q) =>
        q.correctAnswer !== null &&
        !usedQuestionIds.has(q.id) &&
        (q.imageIds.length > 0 || q.note.trim().length > 0 || (q.goldenRule?.trim().length ?? 0) > 0),
    ),
    rng,
  ).slice(0, maxCount);

  const out: FlashHuntQuestion[] = [];
  for (const q of candidates) {
    const correct = q.correctAnswer;
    if (!correct) continue;
    const distractorsPool = ALL_CHOICES.filter((c) => c !== correct);
    const mustInclude =
      q.userAnswer && q.userAnswer !== correct ? [q.userAnswer] : [];
    const restPool = shuffleWithRng(
      distractorsPool.filter((c) => !mustInclude.includes(c)),
      rng,
    );
    const chosenFour = [...mustInclude, ...restPool].slice(0, 3);
    const fourChoices = ALL_CHOICES.filter((c) => c === correct || chosenFour.includes(c));

    const subject = subjectById(q.subjectId);
    const subjectName = subject?.name ?? q.subjectId;
    const topic = topicById(q.topicId);
    const clueText = q.note.trim() || (topic?.name ? `${topic.name} sorusu` : `${subjectName} sorusu`);

    out.push({
      id: `flash-q-${q.id}`,
      source: 'vault_question',
      exam: q.exam,
      subjectId: q.subjectId,
      subjectName,
      topicLabel: topic?.name,
      prompt: clueText,
      subtitle: 'Kendi kasandaki bu sorunun doğru şıkkı hangisiydi?',
      questionId: q.id,
      imageBlobId: q.imageIds[0],
      options: fourChoices.map((ch) => ({
        id: `opt-${q.id}-${ch}`,
        label: `${ch} Şıkkı`,
        isCorrect: ch === correct,
      })),
      explanation: q.goldenRule?.trim()
        ? `Doğru cevap ${correct} şıkkı. Altın Kural: ${q.goldenRule.trim()}`
        : `Bu sorunun doğru cevabı ${correct} şıkkıydı.`,
    });
  }
  return out;
}

function buildBankFlashQuestions(
  matchDecks: readonly MatchDeck[],
  needed: number,
  rng: RngFn,
): FlashHuntQuestion[] {
  if (needed <= 0) return [];
  const eligibleDecks = matchDecks.filter((d) => d.pairs.length >= 4);
  if (eligibleDecks.length === 0) return [];

  const pairEntries: Array<{ deck: MatchDeck; pair: MatchPair }> = [];
  for (const deck of eligibleDecks) {
    for (const pair of deck.pairs) {
      pairEntries.push({ deck, pair });
    }
  }

  const shuffled = shuffleWithRng(pairEntries, rng);
  const out: FlashHuntQuestion[] = [];

  for (const { deck, pair } of shuffled) {
    if (out.length >= needed) break;

    const seenRight = new Set<string>([pair.right.trim().toLocaleLowerCase('tr-TR')]);
    const sameDeckOthers = shuffleWithRng(
      deck.pairs.filter((p) => p.id !== pair.id),
      rng,
    );
    const distractors: MatchPair[] = [];
    for (const cand of sameDeckOthers) {
      const key = cand.right.trim().toLocaleLowerCase('tr-TR');
      if (seenRight.has(key)) continue;
      seenRight.add(key);
      distractors.push(cand);
      if (distractors.length === 3) break;
    }
    if (distractors.length < 3) continue;

    const subject = subjectById(deck.subjectId);
    const options: FlashHuntOption[] = shuffleWithRng(
      [
        { id: `opt-bank-${pair.id}-ok`, label: pair.right, isCorrect: true },
        ...distractors.map((d, idx) => ({
          id: `opt-bank-${pair.id}-d${idx}`,
          label: d.right,
          isCorrect: false,
        })),
      ],
      rng,
    );

    out.push({
      id: `flash-bank-${deck.id}-${pair.id}`,
      source: 'bank',
      exam: deck.exam,
      subjectId: deck.subjectId,
      subjectName: subject?.name ?? deck.title,
      topicLabel: deck.title,
      prompt: pair.left,
      subtitle: `${deck.leftLabel} → Doğru ${deck.rightLabel.toLocaleLowerCase('tr-TR')} eşleşmesi hangisi?`,
      options,
      explanation: pair.hint
        ? `${pair.left} ↔ ${pair.right} (${pair.hint})`
        : `${pair.left} ↔ ${pair.right}`,
    });
  }

  return out;
}

/**
 * Builds 4-choice rapid recall questions prioritizing the student's personal Vault
 * (Golden Rules + answered Questions) and seamlessly falling back to MATCH_DECKS.
 */
export function buildFlashHuntQuestions(
  userQuestions: readonly Question[],
  userRules: readonly GoldenRuleItem[],
  matchDecks: readonly MatchDeck[],
  count = 8,
  rng: RngFn = Math.random,
): FlashHuntQuestion[] {
  const target = Math.max(0, Math.floor(count));
  if (target === 0) return [];

  const activeQuestions = userQuestions.filter((q) => q.deletedAt === null && q.archived === 0);
  const questionMap = new Map<string, Question>(activeQuestions.map((q) => [q.id, q]));

  // Deduplicate rules by normalized rule text so 4-choice options are always distinct
  const seenRuleText = new Set<string>();
  const uniqueRules: GoldenRuleItem[] = [];
  for (const r of userRules) {
    const key = r.rule.trim().toLocaleLowerCase('tr-TR');
    if (!key || seenRuleText.has(key)) continue;
    seenRuleText.add(key);
    uniqueRules.push(r);
  }

  const ruleQuestions = buildVaultRuleQuestions(
    uniqueRules,
    questionMap,
    Math.ceil(target * 0.6),
    rng,
  );

  const usedQuestionIds = new Set<string>(
    ruleQuestions.map((q) => q.questionId).filter((id): id is string => Boolean(id)),
  );

  const personalRemaining = Math.max(0, target - ruleQuestions.length);
  // Reserve at least 2 slots for bank variety if user has few questions, or allow up to 3 choice cards
  const choiceQuota = Math.min(personalRemaining, Math.max(2, Math.floor(target * 0.4)));
  const choiceQuestions = buildVaultChoiceQuestions(
    activeQuestions,
    usedQuestionIds,
    choiceQuota,
    rng,
  );

  const vaultCards = [...ruleQuestions, ...choiceQuestions].slice(0, target);
  const bankNeeded = Math.max(0, target - vaultCards.length);
  const bankCards = buildBankFlashQuestions(matchDecks, bankNeeded, rng);

  return shuffleWithRng([...vaultCards, ...bankCards], rng).slice(0, target);
}

export function scoreFlashHuntAnswer(
  streak: number,
  remainingSec: number,
  isCorrect: boolean,
): { nextStreak: number; delta: number } {
  if (!isCorrect) {
    return { nextStreak: 0, delta: 0 };
  }
  const nextStreak = Math.max(0, Math.floor(streak)) + 1;
  const speedBonus = Math.max(0, Math.min(15, Math.round(remainingSec))) * 10;
  const streakBonus = Math.min(nextStreak - 1, 5) * 25;
  return {
    nextStreak,
    delta: 100 + speedBonus + streakBonus,
  };
}
