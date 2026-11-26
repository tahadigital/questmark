// Phase 0 compiling stub — owner: `review` worker (Phase 1)
import { createElement } from 'react';
import { navigate } from '../../app/router';
import { Button, Card, EmptyState } from '../../ui';

export function ReviewSetupScreen() {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      'header',
      { className: 'qm-page-header' },
      createElement(
        'div',
        null,
        createElement('h1', { className: 'qm-page-title' }, 'Tekrar Stüdyosu'),
        createElement('p', { className: 'qm-page-subtitle' }, 'FSRS + Kör Nokta aktif tekrar desteleri'),
      ),
    ),
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'repeat',
        title: 'Tekrar Stüdyosu Hazırlanıyor',
        description:
          "Modül 1 (review) geliştirme aşamasında. Ayarlar'dan örnek YKS verilerini yükleyebilir veya diğer sekmelere geçebilirsin.",
        action: createElement(
          Button,
          { variant: 'primary', icon: 'settings', onClick: () => navigate('#/settings') },
          'Ayarları Aç',
        ),
      }),
    ),
  );
}

export function ReviewSession(_props: { encodedOptions?: string }) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'play',
        title: 'Tekrar Oturumu',
        description: 'Swipe tekrar oturumu Modül 1 (review) tarafından sağlanır.',
        action: createElement(
          Button,
          { variant: 'secondary', onClick: () => navigate('#/review') },
          'Tekrar Kurulumuna Dön',
        ),
      }),
    ),
  );
}

export default ReviewSetupScreen;
