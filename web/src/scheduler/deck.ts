import { queryQuestions } from '../core/db/query';
import { getSettings } from '../core/settings';
import type { DeckOptions, Priority, Question, Settings } from '../core/types';
import { injectBlindSpots, selectBlindSpotCandidates } from './blindspot';
import { cardReason, isLeech, priorityOf, priorityScore } from './priority';

export interface DeckCard {
  question: Question;
  isBlindSpot: boolean;
  priority: Priority;
  reason: string;
}

/**
 * Deterministic mulberry32 PRNG for seeded Fisher-Yates shuffles.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  const rng = createSeededRng(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Interleaves cards so no more than `maxRun` (default 3) consecutive cards share the same `subjectId`
 * whenever a mathematically valid arrangement exists (§5.8), while preserving original order as much as possible.
 */
export function interleaveSubjects<T extends { question: Question }>(
  cards: T[],
  maxRun: number = 3,
): T[] {
  if (cards.length <= maxRun) return [...cards];

  // Bucket items by subjectId while preserving original order inside each bucket
  const buckets = new Map<string, { items: T[]; firstPos: number }>();
  cards.forEach((card, idx) => {
    const sid = card.question.subjectId;
    let bucket = buckets.get(sid);
    if (!bucket) {
      bucket = { items: [], firstPos: idx };
      buckets.set(sid, bucket);
    }
    bucket.items.push(card);
  });

  // Track original queue of remaining items so we keep natural order when not constrained
  const indexed = cards.map((card, idx) => ({ card, idx }));
  const used = new Uint8Array(cards.length);
  const out: T[] = [];

  let remaining = cards.length;
  let lastSubject: string | null = null;
  let runLen = 0;

  while (remaining > 0) {
    const allowedEntries = Array.from(buckets.entries()).filter(
      ([sid, b]) => b.items.length > 0 && !(lastSubject === sid && runLen >= maxRun),
    );

    let chosenSid: string | null = null;

    if (allowedEntries.length === 0) {
      // Only lastSubject remains (pigeonhole unavoidable)
      chosenSid = lastSubject;
    } else {
      // 1. Check if any allowed subject is at pigeonhole risk of forming a > maxRun tail clump:
      //    count > maxRun * (remaining - count) means skipping it could make <=maxRun impossible.
      let urgentSid: string | null = null;
      let urgentLen = -1;
      for (const [sid, b] of allowedEntries) {
        const others = remaining - b.items.length;
        if (b.items.length > maxRun * others && b.items.length > urgentLen) {
          urgentLen = b.items.length;
          urgentSid = sid;
        }
      }

      if (urgentSid !== null) {
        chosenSid = urgentSid;
      } else if (lastSubject !== null && runLen >= maxRun) {
        // 2. Forced switch: pick from the largest remaining non-lastSubject bucket
        //    (ties broken by earliest appearance) so tail clumps don't form.
        allowedEntries.sort(
          (a, b) => b[1].items.length - a[1].items.length || a[1].firstPos - b[1].firstPos,
        );
        chosenSid = allowedEntries[0][0];
      } else {
        // 3. Preserve original priority/shuffled order by taking the earliest unused item
        for (let i = 0; i < indexed.length; i++) {
          if (!used[i]) {
            chosenSid = indexed[i].card.question.subjectId;
            break;
          }
        }
      }
    }

    const bucket: { items: T[]; firstPos: number } | undefined = chosenSid
      ? buckets.get(chosenSid)
      : undefined;
    if (!bucket || bucket.items.length === 0) break;

    const picked: T = bucket.items.shift()!;
    // Mark first matching unused entry in `indexed`
    for (let i = 0; i < indexed.length; i++) {
      if (!used[i] && indexed[i].card === picked) {
        used[i] = 1;
        break;
      }
    }

    out.push(picked);
    remaining--;

    if (picked.question.subjectId === lastSubject) {
      runLen++;
    } else {
      lastSubject = picked.question.subjectId;
      runLen = 1;
    }
  }

  return out;
}

export interface BuildDeckExtra {
  settings?: Pick<Settings, 'dailyNewLimit' | 'blindSpotRatio' | 'blindSpotMinGapDays'>;
  seed?: number;
  /** Optional pre-loaded candidate list (great for pure unit tests without DB) */
  allQuestions?: Question[];
}

/**
 * Pure deck construction over an already-filtered question array + full pool (for Kör Nokta).
 */
export function buildDeckFromPool(
  matched: Question[],
  allPool: Question[],
  opts: DeckOptions,
  now: number = Date.now(),
  extra: Pick<BuildDeckExtra, 'settings' | 'seed'> = {},
): DeckCard[] {
  const dailyNewLimit = extra.settings?.dailyNewLimit ?? 40;
  const blindSpotRatio = extra.settings?.blindSpotRatio ?? 0.12;
  const blindSpotMinGapDays = extra.settings?.blindSpotMinGapDays ?? 7;
  const seed = extra.seed ?? Math.floor(now / 60_000);
  const limit = Math.max(1, opts.limit || 30);

  // Exclude deleted/archived unless explicitly allowed
  const active = matched.filter(
    (q) => q.deletedAt === null && (opts.filter.includeArchived || q.archived === 0),
  );

  // 1. Dedicated Blind Spot mode (§5.7)
  if (opts.mode === 'blindspot') {
    const rng = opts.shuffle ? createSeededRng(seed) : undefined;
    const eligible = selectBlindSpotCandidates(active, now, {
      minGapDays: blindSpotMinGapDays,
      rng,
    });
    const sliced = eligible.slice(0, limit).map((q) => ({
      question: q,
      isBlindSpot: true,
      priority: priorityOf(q, now),
      reason: cardReason(q, true, now),
    }));
    return opts.shuffle ? interleaveSubjects(sliced, 3) : sliced;
  }

  // 2. Filter & order by mode (§5.8)
  let selected: Question[] = [];

  if (opts.mode === 'due') {
    const dueCards = active
      .filter((q) => q.srs.state !== 0 && q.srs.due <= now)
      .sort((a, b) => priorityScore(b, now) - priorityScore(a, now) || a.srs.due - b.srs.due);

    const newCards = active
      .filter((q) => q.srs.state === 0)
      .sort((a, b) => priorityScore(b, now) - priorityScore(a, now) || a.createdAt - b.createdAt)
      .slice(0, Math.max(0, dailyNewLimit));

    selected = [...dueCards, ...newCards];
  } else if (opts.mode === 'last48') {
    selected = active
      .filter(
        (q) =>
          q.intent === 'kalip_tuzak' ||
          q.mastery.lastUnderstanding === 'kismen' ||
          q.mastery.lastUnderstanding === 'ezber' ||
          q.mastery.lastOutcome === 'stuck',
      )
      .sort((a, b) => priorityScore(b, now) - priorityScore(a, now));
  } else if (opts.mode === 'deneme') {
    selected = active
      .filter(
        (q) =>
          q.intent === 'yanlis' ||
          q.mastery.lastOutcome === 'stuck' ||
          q.errorTypes.length > 0,
      )
      .sort(
        (a, b) =>
          (a.questionNo ?? Number.MAX_SAFE_INTEGER) - (b.questionNo ?? Number.MAX_SAFE_INTEGER) ||
          a.createdAt - b.createdAt,
      );
  } else if (opts.mode === 'leech') {
    const threshold = opts.filter.minLapses ?? 3;
    selected = active
      .filter((q) => isLeech(q, threshold))
      .sort(
        (a, b) =>
          b.stuckCount + b.srs.lapses - (a.stuckCount + a.srs.lapses) ||
          priorityScore(b, now) - priorityScore(a, now),
      );
  } else if (opts.mode === 'cram') {
    selected = [...active];
  } else {
    // 'standard'
    selected = [...active].sort((a, b) => priorityScore(b, now) - priorityScore(a, now));
  }

  let cards: DeckCard[] = selected.slice(0, limit).map((q) => ({
    question: q,
    isBlindSpot: false,
    priority: priorityOf(q, now),
    reason: cardReason(q, false, now),
  }));

  // 3. Shuffle & interleave subjects (max run 3)
  if (opts.shuffle || opts.mode === 'cram') {
    cards = seededShuffle(cards, seed);
    cards = interleaveSubjects(cards, 3);
  } else if (opts.mode !== 'deneme') {
    // Even without shuffle, ensure non-deneme modes don't have huge monotonic subject runs
    cards = interleaveSubjects(cards, 3);
  }

  // 4. Kör Nokta injection for standard / due / deneme modes (§5.7)
  const supportsInjection =
    opts.blindSpotInjection &&
    (opts.mode === 'standard' || opts.mode === 'due' || opts.mode === 'deneme');

  if (supportsInjection && cards.length >= 2) {
    const bsCandidates = selectBlindSpotCandidates(allPool, now, {
      minGapDays: blindSpotMinGapDays,
      rng: createSeededRng(seed ^ 0x9e3779b9),
    });
    cards = injectBlindSpots(
      cards,
      bsCandidates,
      (q) => ({
        question: q,
        isBlindSpot: true,
        priority: priorityOf(q, now),
        reason: cardReason(q, true, now),
      }),
      blindSpotRatio,
    );
  }

  return cards;
}

/**
 * Frozen contract (§4.8): builds the ordered review deck from Dexie.
 */
export async function buildDeck(
  opts: DeckOptions,
  now: number = Date.now(),
  extra?: BuildDeckExtra,
): Promise<DeckCard[]> {
  const settings = extra?.settings ?? (await getSettings());
  const matched =
    extra?.allQuestions != null
      ? extra.allQuestions
      : await queryQuestions(opts.filter, { now, priorityOf: (q) => priorityOf(q, now) });

  // For blind-spot injection, pull from the matching exam/subject/deneme scope (or full active pool if unfiltered)
  const poolForBs =
    extra?.allQuestions != null
      ? extra.allQuestions
      : opts.blindSpotInjection &&
          (opts.mode === 'standard' || opts.mode === 'due' || opts.mode === 'deneme')
        ? await queryQuestions(
            {
              exams: opts.filter.exams,
              subjectIds: opts.filter.subjectIds,
              denemeIds: opts.filter.denemeIds,
              includeArchived: opts.filter.includeArchived,
            },
            { now, priorityOf: (q) => priorityOf(q, now) },
          )
        : matched;

  return buildDeckFromPool(matched, poolForBs, opts, now, {
    settings,
    seed: extra?.seed,
  });
}

// ===== Frozen Preset Option Builders (§4.8 + §14 A5) =====

export function dueTodayOptions(limit = 30): DeckOptions {
  return {
    mode: 'due',
    filter: {},
    limit,
    shuffle: false,
    blindSpotInjection: true,
    timer: 'stopwatch',
  };
}

export function errorDeckForDeneme(denemeId: string): DeckOptions {
  return {
    mode: 'deneme',
    filter: { denemeIds: [denemeId] },
    limit: 60,
    shuffle: false,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
}

export function last48Options(): DeckOptions {
  return {
    mode: 'last48',
    filter: {},
    limit: 60,
    shuffle: true,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
}

export function blindSpotOptions(): DeckOptions {
  return {
    mode: 'blindspot',
    filter: {},
    limit: 20,
    shuffle: true,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
}

export function leechOptions(minLapses = 3): DeckOptions {
  return {
    mode: 'leech',
    filter: { minLapses },
    limit: 30,
    shuffle: false,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
}

export function bookmarkedOptions(): DeckOptions {
  return {
    mode: 'standard',
    filter: { bookmarkedOnly: true },
    limit: 50,
    shuffle: false,
    blindSpotInjection: false,
    timer: 'stopwatch',
  };
}
