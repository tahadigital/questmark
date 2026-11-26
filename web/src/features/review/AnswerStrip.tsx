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
 * - Wrong choice nudges left & shows a "Takıldım?" prompt (never auto-commits).
 * - Right choice nudges right & invites moving to Stage 2.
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
        {CHOICE_LIST.map((ch, idx) => {
          const isPicked = picked?.choice === ch;
          const isCorrect = picked && ch === correctAnswer;
          let stateClass = '';
          if (picked) {
            if (isPicked && picked.correct) stateClass = 'correct';
            else if (isPicked && !picked.correct) stateClass = 'wrong';
            else if (!picked.correct && isCorrect) stateClass = 'reveal-correct';
          }

          return (
            <button
              key={ch}
              type="button"
              className={`qm-choice-btn ${stateClass}`}
              aria-pressed={isPicked}
              onClick={() => {
                if (picked) return;
                onPick(ch, ch === correctAnswer);
              }}
            >
              <span className="qm-choice-letter">{ch}</span>
              <span className="qm-choice-key">{idx + 1}</span>
            </button>
          );
        })}
      </div>

      {picked && (
        <div
          className={`qm-answer-feedback ${picked.correct ? 'correct' : 'wrong'}`}
          role="status"
        >
          {picked.correct ? (
            <>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="check" size={15} />
                <span>Doğru şık ({picked.choice})!</span>
              </span>
              <Button variant="ghost" size="sm" onClick={onPromptRight}>
                Çözüme geç →
              </Button>
            </>
          ) : (
            <>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="alert" size={15} />
                <span>
                  {picked.choice} yanlış (Doğru: {correctAnswer}). Takıldım?
                </span>
              </span>
              <Button variant="ghost" size="sm" onClick={onPromptLeft}>
                ← Rehberi aç
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
