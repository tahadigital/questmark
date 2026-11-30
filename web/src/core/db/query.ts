import { subjectById } from '../taxonomy/subjects';
import { topicById } from '../taxonomy/topics';
import { DAY_MS } from '../time';
import type { DeckFilter, DeckOptions, Priority, Question } from '../types';
import { db } from './db';

/**
 * Turkish-insensitive normalization:
 * "ışık" ≈ "ISIK" ≈ "isik", "İSTANBUL" ≈ "istanbul", "Çalışma" ≈ "calisma"
 */
export function norm(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pure priority estimator matching ARCHITECTURE.md §5.6.
 */
export function defaultPriorityOf(q: Question, now: number = Date.now()): Priority {
  if (q.srs.state === 0) {
    return q.intent === 'yanlis' ? 'yuksek' : 'normal';
  }
  const elapsedDays = q.srs.lastReview ? Math.max(0, (now - q.srs.lastReview) / DAY_MS) : 0;
  const stability = Math.max(0.1, q.srs.stability || 0.1);
  const retrievability = Math.pow(1 + (19 / 81) * (elapsedDays / stability), -0.5);

  const score =
    2 * (1 - retrievability) +
    (q.mastery.lastOutcome === 'stuck' ? 1.0 : 0) +
    (q.mastery.lastUnderstanding === 'ezber' ? 0.6 : 0) +
    (q.mastery.lastUnderstanding === 'kismen' ? 0.35 : 0) +
    (q.intent === 'kalip_tuzak' ? 0.4 : 0) +
    0.15 * Math.min(q.srs.lapses, 4) +
    (now - q.srs.due > 2 * DAY_MS ? 0.5 : 0);

  if (score >= 2.0) return 'acil';
  if (score >= 1.2) return 'yuksek';
  if (score >= 0.5) return 'normal';
  return 'dusuk';
}

export interface MatchFilterContext {
  now: number;
  priorityOf(q: Question): Priority;
  denemeNameById?: Map<string, string>;
}

export function matchesFilter(q: Question, f: DeckFilter, ctx: MatchFilterContext): boolean {
  if (q.deletedAt !== null) return false;
  if (!f.includeArchived && q.archived === 1) return false;

  if (f.exams && f.exams.length > 0 && !f.exams.includes(q.exam)) return false;
  if (f.subjectIds && f.subjectIds.length > 0 && !f.subjectIds.includes(q.subjectId)) return false;
  if (f.topicIds && f.topicIds.length > 0) {
    if (!q.topicId || !f.topicIds.includes(q.topicId)) return false;
  }
  if (f.topicIdsExcl && f.topicIdsExcl.length > 0) {
    if (q.topicId && f.topicIdsExcl.includes(q.topicId)) return false;
  }
  if (f.intents && f.intents.length > 0 && !f.intents.includes(q.intent)) return false;
  if (f.errorTypes && f.errorTypes.length > 0) {
    if (!q.errorTypes.some((e) => f.errorTypes!.includes(e))) return false;
  }
  if (f.priorities && f.priorities.length > 0) {
    if (!f.priorities.includes(ctx.priorityOf(q))) return false;
  }
  if (f.understandings && f.understandings.length > 0) {
    if (!q.mastery.lastUnderstanding || !f.understandings.includes(q.mastery.lastUnderstanding)) {
      return false;
    }
  }
  if (f.denemeIds && f.denemeIds.length > 0) {
    if (!q.denemeId || !f.denemeIds.includes(q.denemeId)) return false;
  }
  if (f.bookmarkedOnly && q.bookmarked !== 1) return false;
  if (f.favoritesOnly && q.favorite !== 1) return false;
  if (f.addedWithinDays != null && f.addedWithinDays > 0) {
    if (ctx.now - q.createdAt > f.addedWithinDays * DAY_MS) return false;
  }
  if (f.minLapses != null && f.minLapses > 0) {
    if (q.srs.lapses < f.minLapses && q.stuckCount < f.minLapses) return false;
  }
  if (f.text && f.text.trim().length > 0) {
    const needle = norm(f.text);
    if (needle.length > 0) {
      const subj = subjectById(q.subjectId);
      const top = topicById(q.topicId);
      const denemeName = q.denemeId ? (ctx.denemeNameById?.get(q.denemeId) ?? '') : '';
      const haystack = norm(
        [
          q.note,
          q.aiNote,
          q.goldenRule ?? '',
          q.tags.join(' '),
          q.source ?? '',
          q.exam,
          subj?.name ?? '',
          subj?.short ?? '',
          top?.name ?? '',
          ...(top?.aliases ?? []),
          denemeName,
        ].join(' '),
      );
      const tokens = needle.split(' ');
      if (!tokens.every((tok) => haystack.includes(tok))) return false;
    }
  }

  return true;
}

export async function queryQuestions(
  f: DeckFilter,
  opts?: { now?: number; priorityOf?: (q: Question) => Priority },
): Promise<Question[]> {
  const now = opts?.now ?? Date.now();
  const priorityOf = opts?.priorityOf ?? ((q: Question) => defaultPriorityOf(q, now));

  // Indexed pre-filter when a selective single-value index is present
  let candidates: Question[];
  if (f.denemeIds && f.denemeIds.length === 1) {
    candidates = await db.questions.where('denemeId').equals(f.denemeIds[0]).toArray();
  } else if (f.subjectIds && f.subjectIds.length === 1) {
    candidates = await db.questions.where('subjectId').equals(f.subjectIds[0]).toArray();
  } else if (f.exams && f.exams.length === 1) {
    candidates = await db.questions.where('exam').equals(f.exams[0]).toArray();
  } else if (f.bookmarkedOnly) {
    candidates = await db.questions.where('bookmarked').equals(1).toArray();
  } else {
    candidates = await db.questions.toArray();
  }

  let denemeNameById: Map<string, string> | undefined;
  if (f.text && f.text.trim().length > 0) {
    const denemeler = await db.denemeler.toArray();
    denemeNameById = new Map(
      denemeler.filter((d) => d.deletedAt === null).map((d) => [d.id, `${d.name} ${d.publisher ?? ''}`]),
    );
  }

  return candidates.filter((q) => matchesFilter(q, f, { now, priorityOf, denemeNameById }));
}

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function stripEmptyFilter(f: DeckFilter): DeckFilter {
  const out: DeckFilter = {};
  if (f.exams?.length) out.exams = [...f.exams];
  if (f.subjectIds?.length) out.subjectIds = [...f.subjectIds];
  if (f.topicIds?.length) out.topicIds = [...f.topicIds];
  if (f.topicIdsExcl?.length) out.topicIdsExcl = [...f.topicIdsExcl];
  if (f.intents?.length) out.intents = [...f.intents];
  if (f.errorTypes?.length) out.errorTypes = [...f.errorTypes];
  if (f.priorities?.length) out.priorities = [...f.priorities];
  if (f.understandings?.length) out.understandings = [...f.understandings];
  if (f.denemeIds?.length) out.denemeIds = [...f.denemeIds];
  if (f.bookmarkedOnly) out.bookmarkedOnly = true;
  if (f.favoritesOnly) out.favoritesOnly = true;
  if (f.addedWithinDays != null && f.addedWithinDays > 0) out.addedWithinDays = f.addedWithinDays;
  if (f.minLapses != null && f.minLapses > 0) out.minLapses = f.minLapses;
  if (f.text && f.text.trim().length > 0) out.text = f.text;
  if (f.includeArchived) out.includeArchived = true;
  return out;
}

export function encodeFilter(f: DeckFilter): string {
  const clean = stripEmptyFilter(f);
  if (Object.keys(clean).length === 0) return '';
  return utf8ToBase64Url(JSON.stringify(clean));
}

export function decodeFilter(s: string | null | undefined): DeckFilter {
  if (!s) return {};
  try {
    const parsed = JSON.parse(base64UrlToUtf8(s));
    if (parsed && typeof parsed === 'object') {
      return stripEmptyFilter(parsed as DeckFilter);
    }
    return {};
  } catch {
    return {};
  }
}

export function encodeDeckOptions(o: DeckOptions): string {
  const clean: DeckOptions = {
    ...o,
    filter: stripEmptyFilter(o.filter),
  };
  return utf8ToBase64Url(JSON.stringify(clean));
}

export function decodeDeckOptions(s: string | null | undefined): DeckOptions | null {
  if (!s) return null;
  try {
    const parsed = JSON.parse(base64UrlToUtf8(s));
    if (parsed && typeof parsed === 'object' && typeof parsed.mode === 'string') {
      return {
        mode: parsed.mode,
        filter: stripEmptyFilter(parsed.filter ?? {}),
        limit: typeof parsed.limit === 'number' ? parsed.limit : 30,
        shuffle: Boolean(parsed.shuffle),
        blindSpotInjection: parsed.blindSpotInjection !== false,
        timer: parsed.timer ?? 'stopwatch',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function countActiveFilters(f: DeckFilter): number {
  let count = 0;
  if (f.exams?.length) count += f.exams.length;
  if (f.subjectIds?.length) count += f.subjectIds.length;
  if (f.topicIds?.length) count += f.topicIds.length;
  if (f.topicIdsExcl?.length) count += f.topicIdsExcl.length;
  if (f.intents?.length) count += f.intents.length;
  if (f.errorTypes?.length) count += f.errorTypes.length;
  if (f.priorities?.length) count += f.priorities.length;
  if (f.understandings?.length) count += f.understandings.length;
  if (f.denemeIds?.length) count += f.denemeIds.length;
  if (f.bookmarkedOnly) count += 1;
  if (f.favoritesOnly) count += 1;
  if (f.addedWithinDays != null && f.addedWithinDays > 0) count += 1;
  if (f.minLapses != null && f.minLapses > 0) count += 1;
  if (f.includeArchived) count += 1;
  return count;
}
