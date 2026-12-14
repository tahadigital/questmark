import { CHOICE_LIST } from '../../core/taxonomy/labels';
import type { Choice } from '../../core/types';
import { Button, Icon } from '../../ui';

export interface AnswerStripProps {
  correctAnswer: Choice;
  picked: { choice: Choice; correct: boolean } | null;
  onPick(choice: Choice, correct: boolean): void;
  onPromptLeft(): void;
  onPromptRight(): void;
}

/**
 * Interactive A–E answer strip (§14 A4):
 * - Shown only when question.correctAnswer is known.
 * - Animated pop / shake feedback on pick (respects --motion / data-motion).
 */
export function AnswerStrip({
  correctAnswer,
  picked,
  onPick,
  onPromptLeft,
  onPromptRight,
}: AnswerStripProps): JSX.Element {
  return (
    <div className="qm-answer-strip" data-no-swipe="true" data-testid="answer-strip">
      <div className="qm-answer-strip-row" role="group" aria-label="Şık seçimi A–E">
        {CHOICE_LIST.map((ch) => {
          const isPicked = picked?.choice === ch;
          const isCorrect = picked && ch === correctAnswer;
          let stateClass = '';
          if (picked) {
            if (isPicked && picked.correct) stateClass = 'correct is-correct-pop';
            else if (isPicked && !picked.correct) stateClass = 'wrong is-wrong-shake';
            else if (!picked.correct && isCorrect) stateClass = 'reveal-correct';
          }

          return (
            <button
              key={ch}
              type="button"
              className={`qm-choice-btn qm-press ${stateClass}`}
              aria-pressed={isPicked}
              onClick={() => {
                if (picked) return;
                onPick(ch, ch === correctAnswer);
              }}
            >
              <span className="qm-choice-letter">{ch}</span>
            </button>
          );
        })}
      </div>

      {picked && (
        <div
          className={`qm-answer-feedback qm-pop-in ${picked.correct ? 'correct' : 'wrong'}`}
          role="status"
        >
          {picked.correct ? (
            <>
              <span className="qm-answer-feedback-text">
                <Icon name="check" size={15} />
                <span>Doğru · {picked.choice}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={onPromptRight}>
                Çözüm →
              </Button>
            </>
          ) : (
            <>
              <span className="qm-answer-feedback-text">
                <Icon name="alert" size={15} />
                <span>Doğru: {correctAnswer}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={onPromptLeft}>
                Rehber
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
