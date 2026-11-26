// Phase 0 compiling stub — owner: `capture` worker (Phase 1)
import { useState } from 'react';
import { EXAM_LIST, INTENT_LABELS, INTENT_LIST } from '../../core/taxonomy/labels';
import { subjectsByExam } from '../../core/taxonomy/subjects';
import type { Choice, Exam, Intent, Question } from '../../core/types';
import { SegmentedControl, Select, TextArea } from '../../ui';

export interface QuestionMeta {
  exam: Exam;
  subjectId: string;
  topicId: string | null;
  intent: Intent;
  denemeId: string | null;
  questionNo: number | null;
  source: string | null;
  correctAnswer: Choice | null;
  userAnswer: Choice | null;
  note: string;
  tags: string[];
  difficulty: Question['difficulty'];
}

const DEFAULT_META: QuestionMeta = {
  exam: 'TYT',
  subjectId: 'tyt-mat',
  topicId: null,
  intent: 'yanlis',
  denemeId: null,
  questionNo: null,
  source: null,
  correctAnswer: null,
  userAnswer: null,
  note: '',
  tags: [],
  difficulty: null,
};

export function useStickyMeta(): [QuestionMeta, (v: QuestionMeta) => void] {
  const [meta, setMeta] = useState<QuestionMeta>(DEFAULT_META);
  return [meta, setMeta];
}

export function MetaForm(p: {
  value: QuestionMeta;
  onChange(v: QuestionMeta): void;
  compact?: boolean;
  batch?: boolean;
}): JSX.Element {
  const subjects = subjectsByExam(p.value.exam);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <SegmentedControl
        fullWidth
        value={p.value.exam}
        options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
        onChange={(exam) => {
          const first = subjectsByExam(exam)[0];
          p.onChange({ ...p.value, exam, subjectId: first?.id ?? p.value.subjectId, topicId: null });
        }}
      />
      <Select
        label="Ders"
        value={p.value.subjectId}
        options={subjects.map((s) => ({ value: s.id, label: s.name }))}
        onChange={(subjectId) => p.onChange({ ...p.value, subjectId, topicId: null })}
      />
      <Select
        label="Kayıt Niyeti"
        value={p.value.intent}
        options={INTENT_LIST.map((i) => ({ value: i, label: INTENT_LABELS[i] }))}
        onChange={(intent) => p.onChange({ ...p.value, intent: intent as Intent })}
      />
      {!p.compact && (
        <TextArea
          label="Not"
          value={p.value.note}
          onChange={(e) => p.onChange({ ...p.value, note: e.target.value })}
          placeholder="Kısa çözüm notu..."
        />
      )}
    </div>
  );
}
