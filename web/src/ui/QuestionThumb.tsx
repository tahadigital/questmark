import { useBlobUrl } from '../core/db/blobs';
import { INTENT_LABELS } from '../core/taxonomy/labels';
import { subjectById } from '../core/taxonomy/subjects';
import type { Intent, Question } from '../core/types';
import { Badge } from './Badge';
import { Icon } from './Icon';

const INTENT_DOT_COLORS: Record<Intent, string> = {
  yanlis: 'var(--danger)',
  guzel_cozum: 'var(--success)',
  kalip_tuzak: 'var(--accent)',
  sevdim: 'var(--info)',
};

export interface QuestionThumbProps {
  question: Question;
  size?: 'sm' | 'md';
  className?: string;
}

export function QuestionThumb({ question, size = 'md', className = '' }: QuestionThumbProps) {
  const url = useBlobUrl(question.imageIds[0]);
  const subject = subjectById(question.subjectId);

  return (
    <div className={`qm-qthumb ${size === 'sm' ? 'qm-qthumb-sm' : ''} ${className}`.trim()}>
      {url ? (
        <img
          src={url}
          alt={`${question.exam} ${subject?.name ?? question.subjectId}`}
          loading="lazy"
        />
      ) : (
        <div className="qm-qthumb-placeholder">
          <Icon name="image" size={size === 'sm' ? 18 : 26} />
        </div>
      )}
      <span
        className="qm-qthumb-dot"
        style={{ backgroundColor: INTENT_DOT_COLORS[question.intent] }}
        title={INTENT_LABELS[question.intent]}
      />
      {size === 'md' && (
        <div className="qm-qthumb-meta">
          <Badge tone="neutral" style={{ background: 'rgb(24 27 30 / 0.78)', color: '#fff' }}>
            {question.exam} · {subject?.short ?? question.subjectId}
          </Badge>
        </div>
      )}
    </div>
  );
}
