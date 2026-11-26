// Phase 0 compiling stub — owner: `review` worker (Phase 1)
import { defaultPriorityOf, queryQuestions } from '../core/db/query';
import type { DeckOptions, Priority, Question } from '../core/types';

export interface DeckCard {
  question: Question;
  isBlindSpot: boolean;
  priority: Priority;
  reason: string;
}

export async function buildDeck(opts: DeckOptions, now: number = Date.now()): Promise<DeckCard[]> {
  const matched = await queryQuestions(opts.filter, { now });
  return matched.slice(0, Math.max(1, opts.limit)).map((q) => ({
    question: q,
    isBlindSpot: opts.mode === 'blindspot',
    priority: defaultPriorityOf(q, now),
    reason: opts.mode === 'blindspot' ? 'Kör nokta kontrolü' : 'Sıradaki tekrar',
  }));
}

export function errorDeckForDeneme(denemeId: string): DeckOptions {
  return {
    mode: 'deneme',
    filter: { denemeIds: [denemeId] },
    limit: 60,
    shuffle: false,
    blindSpotInjection: true,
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
