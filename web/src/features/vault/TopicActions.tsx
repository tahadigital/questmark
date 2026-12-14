import { navigate } from '../../app/router';
import { encodeDeckOptions, encodeFilter } from '../../core/db/query';
import type { DeckFilter, DeckOptions } from '../../core/types';
import { Button } from '../../ui';

export interface TopicActionsProps {
  subjectId: string;
  topicId: string;
  compact?: boolean;
}

export function TopicActions({ subjectId, topicId }: TopicActionsProps) {
  const filter: DeckFilter = { subjectIds: [subjectId], topicIds: [topicId] };

  const handleStudyTopic = () => {
    const opts: DeckOptions = {
      mode: 'standard',
      filter,
      limit: 30,
      shuffle: false,
      blindSpotInjection: true,
      timer: 'stopwatch',
    };
    navigate(`#/review/session?o=${encodeDeckOptions(opts)}`);
  };

  const handleGenerateBooklet = () => {
    navigate(`#/books/new?f=${encodeFilter(filter)}`);
  };

  return (
    <div className="qm-topic-actions">
      <Button
        variant="primary"
        size="sm"
        icon="play"
        className="qm-press"
        onClick={(e) => {
          e.stopPropagation();
          handleStudyTopic();
        }}
      >
        Çalış
      </Button>
      <Button
        variant="secondary"
        size="sm"
        icon="book"
        className="qm-press"
        onClick={(e) => {
          e.stopPropagation();
          handleGenerateBooklet();
        }}
      >
        Fasikül
      </Button>
    </div>
  );
}
