// Phase 0 compiling stub — owner: `books` worker (Phase 1)
import { createElement } from 'react';
import { Card, EmptyState } from '../../ui';

export function BookStudioScreen(_props: {
  bookId?: string;
  isNew?: boolean;
  encodedFilter?: string;
  preselectedIds?: string[];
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
        createElement('h1', { className: 'qm-page-title' }, 'Kitap Atölyesi'),
        createElement(
          'p',
          { className: 'qm-page-subtitle' },
          'ÖSYM 2-sütun & Çalışma modu PDF fasikül üretici',
        ),
      ),
    ),
    createElement(
      Card,
      null,
      createElement(EmptyState, {
        icon: 'book',
        title: 'Kitap Atölyesi Hazırlanıyor',
        description: 'Modül 4 (books) bu ekranı Türkçe gömülü PDF motoru ve akıllı tariflerle tamamlayacak.',
      }),
    ),
  );
}

export default BookStudioScreen;
