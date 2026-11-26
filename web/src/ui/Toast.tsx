import { useEffect, useState } from 'react';
import { on, type QmEvents } from '../core/events';
import { newId } from '../core/ids';

interface ToastItem {
  id: string;
  kind: QmEvents['toast']['kind'];
  text: string;
  action?: QmEvents['toast']['action'];
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const off = on('toast', (payload) => {
      const id = newId();
      setItems((prev) => [...prev.slice(-2), { id, ...payload }]);
      const timer = setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
        timers.delete(id);
      }, payload.action ? 5500 : 3400);
      timers.set(id, timer);
    });

    return () => {
      off();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="qm-toast-host" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`qm-toast qm-toast-${item.kind}`}>
          <span>{item.text}</span>
          {item.action && (
            <button
              type="button"
              className="qm-toast-action"
              onClick={() => {
                item.action?.run();
                setItems((prev) => prev.filter((t) => t.id !== item.id));
              }}
            >
              {item.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
