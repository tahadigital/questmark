// Phase 0 compiling stub — owner: `capture` worker (Phase 1)
import { createElement } from 'react';
import { Card, EmptyState } from '../../ui';

export { CropEditor } from './CropEditor';
export { MetaForm, useStickyMeta, type QuestionMeta } from './MetaForm';

export function CaptureScreen(_props: { scanDocId?: string; page?: number }) {
  return createElement(
    'div',
    { className: 'qm-page' },
    createElement(
      'header',
      { className: 'qm-page-header' },
      createElement(
        'div',
        null,
        createElement('h1', { className: 'qm-page-title' }, 'Hızlı Soru Ekle'),
        createElement('p', { className: 'qm-page-subtitle' }, 'Fotoğraf çek, kırp ve 3 dokunuşta kaydet'),
      ),
    ),
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'camera',
        title: 'Hızlı Soru Ekleme Hazırlanıyor',
        description: 'Modül 2 (capture) bu ekranı yapışkan seri kayıt ve kırpma aracıyla tamamlayacak.',
      }),
    ),
  );
}

export default CaptureScreen;
