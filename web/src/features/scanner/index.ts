// Phase 0 compiling stub — owner: `scanner` worker (Phase 1)
import { createElement } from 'react';
import { Card, EmptyState } from '../../ui';

export function ScannerScreen(_props: { docId?: string; initialMode?: 'scan' | 'pdf' }) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      'header',
      { className: 'qm-page-header' },
      createElement(
        'div',
        null,
        createElement('h1', { className: 'qm-page-title' }, 'Belge Tarayıcı'),
        createElement(
          'p',
          { className: 'qm-page-subtitle' },
          'Perspektif düzeltme, temizleme ve çoklu soru bölme',
        ),
      ),
    ),
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'scan',
        title: 'Belge Tarayıcı Hazırlanıyor',
        description: 'Modül 2 (scanner) bu ekranı yerel CV motoru ve PDF kırpıcıyla tamamlayacak.',
      }),
    ),
  );
}

export default ScannerScreen;
