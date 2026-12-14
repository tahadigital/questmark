import { goBack, navigate } from '../app/router';
import { Icon } from './Icon';

export interface FocusExitProps {
  to?: string;
  label?: string;
  onExit?: () => void;
  className?: string;
}

export function FocusExit({
  to,
  label = 'Çık',
  onExit,
  className = '',
}: FocusExitProps): JSX.Element {
  const handleClick = () => {
    if (onExit) {
      onExit();
      return;
    }
    if (to) {
      navigate(to);
      return;
    }
    goBack('#/review');
  };

  return (
    <button
      type="button"
      className={`qm-focus-exit qm-press ${className}`.trim()}
      aria-label={label}
      title={label}
      data-testid="focus-exit"
      onClick={handleClick}
    >
      <Icon name="x" size={20} />
    </button>
  );
}
