// Phase 0 compiling stub — owner: `vault` worker (Phase 1)
import { createElement } from 'react';
import { navigate } from '../../app/router';
import { Button, Card, EmptyState } from '../../ui';

export function VaultScreen(_props: {
  initialTab?: 'questions' | 'analytics' | 'denemeler';
  encodedFilter?: string;
  initialView?: 'grid' | 'list';
}) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      'header',
      { className: 'qm-page-header' },
      createElement(
        'div',
        null,
        createElement('h1', { className: 'qm-page-title' }, 'Soru Kasası'),
        createElement('p', { className: 'qm-page-subtitle' }, 'Arşiv, hata analizi ve denemeler'),
      ),
    ),
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'vault',
        title: 'Soru Kasası Hazırlanıyor',
        description: 'Modül 3 (vault) bu ekranı gelişmiş arama, grafikler ve deneme takibiyle tamamlayacak.',
      }),
    ),
  );
}

export function QuestionDetail(props: { questionId: string }) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'image',
        title: 'Soru Detayı',
        description: `Soru #${props.questionId} detayı Modül 3 (vault) tarafından sağlanır.`,
        action: createElement(
          Button,
          { variant: 'secondary', onClick: () => navigate('#/vault') },
          'Kasaya Dön',
        ),
      }),
    ),
  );
}

export function DenemeDetail(props: { denemeId: string }) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'bar-chart',
        title: 'Deneme Detayı',
        description: `Deneme #${props.denemeId} detayı Modül 3 (vault) tarafından sağlanır.`,
        action: createElement(
          Button,
          { variant: 'secondary', onClick: () => navigate('#/vault/denemeler') },
          'Denemelere Dön',
        ),
      }),
    ),
  );
}

export default VaultScreen;
