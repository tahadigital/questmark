import type {
  CurriculumSystem,
  FocusPreset,
  GameMode,
  Settings,
  StreakUpgradeEvent,
  TopicStatus,
} from './types';

export type QmEvents = {
  'question:saved': { id: string; isNew: boolean };
  'review:logged': { questionId: string; logId: string; isBlindSpot: boolean; caught: boolean };
  'session:ended': { sessionId: string };
  'miniExam:saved': { id: string };
  'gameScore:saved': { id: string; mode: GameMode; score: number };
  'focusSession:saved': { id: string; preset: FocusPreset; actualSec: number };
  'streak:upgraded': StreakUpgradeEvent;
  'topicProgress:saved': {
    id: string;
    system: CurriculumSystem;
    subjectId: string;
    topicId: string;
    status: TopicStatus;
  };
  'studyPlan:saved': { id: string };
  'studyPlanLog:saved': {
    id: string;
    date: string;
    blockId: string;
    status: 'done' | 'skipped';
  };
  'stopwatch:saved': {
    id: string;
    subjectId: string;
    durationSec: number;
    countedForStreak: boolean;
  };
  'archive:imported': { mode: 'merge' | 'replace'; counts: Record<string, number> };
  'settings:changed': { keys: (keyof Settings)[] };
  toast: {
    kind: 'info' | 'success' | 'error';
    text: string;
    action?: { label: string; run: () => void };
  };
};

type Handler<K extends keyof QmEvents> = (payload: QmEvents[K]) => void;

const listeners = new Map<keyof QmEvents, Set<Handler<keyof QmEvents>>>();

export function on<K extends keyof QmEvents>(event: K, handler: Handler<K>): () => void {
  let set = listeners.get(event);
  if (!set) {
    set = new Set();
    listeners.set(event, set);
  }
  set.add(handler as Handler<keyof QmEvents>);
  return () => off(event, handler);
}

export function off<K extends keyof QmEvents>(event: K, handler: Handler<K>): void {
  listeners.get(event)?.delete(handler as Handler<keyof QmEvents>);
}

export function emit<K extends keyof QmEvents>(event: K, payload: QmEvents[K]): void {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of Array.from(set)) {
    try {
      (fn as Handler<K>)(payload);
    } catch (err) {
      console.error(`[events] handler error for "${String(event)}":`, err);
    }
  }
}

export function toast(
  text: string,
  kind: 'info' | 'success' | 'error' = 'info',
  action?: { label: string; run: () => void },
): void {
  emit('toast', { kind, text, action });
}
