import { db } from './db/db';
import { norm } from './db/query';
import { subjectById } from './taxonomy/subjects';
import { topicById } from './taxonomy/topics';
import type { AiHintPack, Exam, Flag, Intent, Question } from './types';

export type GoldenRuleSource = 'question' | 'ai_cache' | 'ai_note';

export interface GoldenRuleItem {
  id: string;
  questionId: string;
  exam: Exam;
  subjectId: string;
  topicId: string | null;
  rule: string;
  source: GoldenRuleSource;
  sourceLabel: string;
  updatedAt: number;
  tags: string[];
  intent: Intent;
  bookmarked: Flag;
  stuckCount: number;
  questionNo: number | null;
  sourceName: string | null;
}

export interface GoldenRuleFilter {
  exam?: Exam;
  subjectId?: string;
  topicId?: string;
  source?: GoldenRuleSource;
  text?: string;
}

const RULE_LINE_REGEX = /^(?:altın\s*kural|altin\s*kural|kural|özet|ozet|formül|formul|çıkarım|cikarim)\s*[:—–-]\s*(.+)$/i;

/**
 * Extracts a 1-2 line golden rule takeaway from a question's `aiNote` text if present.
 */
export function extractRuleFromAiNote(aiNote: string | null | undefined): string | null {
  if (!aiNote) return null;
  const lines = aiNote
    .split(/\r?\n/)
    .map((line) => line.replace(/^\[[^\]]+\]\s*/, '').trim())
    .filter(Boolean);

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = lines[i].match(RULE_LINE_REGEX);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * Collects deduplicated Golden Rules across active questions, AI Hint Pack takeaways,
 * and structured `aiNote` takeaways. Pure function for fast reactive UI & unit tests.
 */
export function collectGoldenRules(
  questions: Question[],
  aiCache: AiHintPack[] = [],
): GoldenRuleItem[] {
  const bestTakeawayByQ = new Map<string, AiHintPack>();
  for (const pack of aiCache) {
    const takeaway = pack.takeaway?.trim();
    if (!takeaway) continue;
    const prev = bestTakeawayByQ.get(pack.questionId);
    if (!prev || pack.createdAt > prev.createdAt) {
      bestTakeawayByQ.set(pack.questionId, pack);
    }
  }

  const results: GoldenRuleItem[] = [];

  for (const q of questions) {
    if (q.deletedAt !== null || q.archived === 1) continue;

    const seenForQuestion = new Set<string>();
    const pushRule = (rule: string, source: GoldenRuleSource, sourceLabel: string, updatedAt: number) => {
      const cleaned = rule.trim();
      if (!cleaned) return;
      const key = norm(cleaned);
      if (!key || seenForQuestion.has(key)) return;
      seenForQuestion.add(key);
      results.push({
        id: `${q.id}:${source}`,
        questionId: q.id,
        exam: q.exam,
        subjectId: q.subjectId,
        topicId: q.topicId,
        rule: cleaned,
        source,
        sourceLabel,
        updatedAt,
        tags: q.tags,
        intent: q.intent,
        bookmarked: q.bookmarked,
        stuckCount: q.stuckCount,
        questionNo: q.questionNo,
        sourceName: q.source,
      });
    };

    if (q.goldenRule?.trim()) {
      pushRule(q.goldenRule, 'question', 'Kişisel Altın Kural', q.updatedAt);
    }

    const aiPack = bestTakeawayByQ.get(q.id);
    if (aiPack?.takeaway?.trim()) {
      pushRule(aiPack.takeaway, 'ai_cache', 'AI Rehber Altın Kuralı', aiPack.createdAt);
    }

    const extracted = extractRuleFromAiNote(q.aiNote);
    if (extracted) {
      pushRule(extracted, 'ai_note', 'Sokratik Özet', q.updatedAt);
    }
  }

  return results.sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Applies Turkish-insensitive search & taxonomy filters to a GoldenRuleItem list.
 */
export function filterGoldenRules(
  items: GoldenRuleItem[],
  filter?: GoldenRuleFilter,
): GoldenRuleItem[] {
  if (!filter) return items;
  const needle = filter.text ? norm(filter.text) : '';
  const tokens = needle ? needle.split(' ') : [];

  return items.filter((item) => {
    if (filter.exam && item.exam !== filter.exam) return false;
    if (filter.subjectId && item.subjectId !== filter.subjectId) return false;
    if (filter.topicId && item.topicId !== filter.topicId) return false;
    if (filter.source && item.source !== filter.source) return false;

    if (tokens.length > 0) {
      const subj = subjectById(item.subjectId);
      const top = topicById(item.topicId);
      const haystack = norm(
        [
          item.rule,
          item.exam,
          subj?.name ?? '',
          subj?.short ?? '',
          top?.name ?? '',
          ...(top?.aliases ?? []),
          item.tags.join(' '),
          item.sourceName ?? '',
        ].join(' '),
      );
      if (!tokens.every((tok) => haystack.includes(tok))) return false;
    }
    return true;
  });
}

/**
 * Loads all active Golden Rules directly from IndexedDB (`questions` + `aiCache`).
 */
export async function listGoldenRules(filter?: GoldenRuleFilter): Promise<GoldenRuleItem[]> {
  const [questions, aiCache] = await Promise.all([
    db.questions.toArray(),
    db.aiCache.toArray(),
  ]);
  return filterGoldenRules(collectGoldenRules(questions, aiCache), filter);
}
