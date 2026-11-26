import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { decodeFilter } from '../../core/db/query';
import { Books, Denemeler, Questions } from '../../core/db/repos';
import type { Book } from '../../core/types';
import { Badge, Button, Card, Icon } from '../../ui';
import { BookWizard } from './BookWizard';
import { MyBooksList } from './MyBooksList';
import { BOOK_RECIPES, type BookRecipe } from './recipes';
import './books.css';

export interface BookStudioScreenProps {
  bookId?: string;
  isNew?: boolean;
  encodedFilter?: string;
  preselectedIds?: string[];
}

export function BookStudioScreen({
  bookId,
  isNew = false,
  encodedFilter,
  preselectedIds,
}: BookStudioScreenProps) {
  const allQuestions = useLiveQuery(() => Questions.listAll(false), [], []) ?? [];
  const denemeler = useLiveQuery(() => Denemeler.list(), [], []) ?? [];
  const savedBooks = useLiveQuery(() => Books.list(), [], []) ?? [];

  const [activeRecipe, setActiveRecipe] = useState<BookRecipe | null>(null);
  const [wizardOpen, setWizardOpen] = useState<boolean>(Boolean(isNew || bookId));

  useEffect(() => {
    setWizardOpen(Boolean(isNew || bookId));
    if (!isNew && !bookId) {
      setActiveRecipe(null);
    }
  }, [isNew, bookId]);

  const existingBook = useMemo(
    () => (bookId ? (savedBooks.find((b) => b.id === bookId) ?? null) : null),
    [bookId, savedBooks],
  );

  const initialFilter = useMemo(() => decodeFilter(encodedFilter), [encodedFilter]);

  const handleStartRecipe = (recipe: BookRecipe) => {
    setActiveRecipe(recipe);
    setWizardOpen(true);
  };

  const handleOpenNew = () => {
    setActiveRecipe(null);
    setWizardOpen(true);
    navigate('#/books/new');
  };

  const handleEditBook = (book: Book) => {
    setActiveRecipe(null);
    navigate(`#/books/${book.id}`);
  };

  const handleCloseWizard = () => {
    setActiveRecipe(null);
    setWizardOpen(false);
    navigate('#/books', { replace: true });
  };

  if (wizardOpen) {
    return (
      <div className="qm-page qm-books-page">
        <BookWizard
          key={`${bookId ?? 'new'}-${activeRecipe?.id ?? 'custom'}-${encodedFilter ?? ''}-${preselectedIds?.join(',') ?? ''}`}
          allQuestions={allQuestions}
          denemeler={denemeler}
          existingBook={existingBook}
          initialFilter={initialFilter}
          initialIds={preselectedIds}
          initialRecipe={activeRecipe}
          onCancel={handleCloseWizard}
          onSaved={handleCloseWizard}
        />
      </div>
    );
  }

  return (
    <div className="qm-page qm-books-page">
      <header className="qm-page-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="qm-page-title">Kitap Atölyesi</h1>
          <p className="qm-page-subtitle">
            Türkçe gömülü fontla ÖSYM 2 sütunlu ve çözümlü kişisel YKS fasikülleri üret
          </p>
        </div>

        <Button variant="primary" icon="plus" onClick={handleOpenNew}>
          Yeni Kitap Oluştur
        </Button>
      </header>

      {/* Smart Recipes (§14-A9) */}
      <section style={{ marginBottom: 'var(--space-5)' }}>
        <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
          <div>
            <h2 className="qm-section-title">Akıllı Fasikül Tarifleri</h2>
            <p className="qm-section-sub">
              Tek dokunuşla soruları seç, düzeni ayarla ve doğrudan PDF önizlemesine geç
            </p>
          </div>
        </div>

        <div className="qm-recipes-grid">
          {BOOK_RECIPES.map((recipe) => {
            const matchCount = recipe.selectQuestions(allQuestions).length;
            return (
              <Card
                key={recipe.id}
                interactive
                className="qm-recipe-card"
                onClick={() => handleStartRecipe(recipe)}
              >
                <div className="qm-recipe-head">
                  <div className="qm-recipe-icon">
                    <Icon name={recipe.icon} size={20} />
                  </div>
                  <Badge tone={matchCount > 0 ? 'primary' : 'neutral'} className="tabular">
                    {matchCount} soru
                  </Badge>
                </div>
                <h3 className="qm-recipe-title">{recipe.title}</h3>
                <p className="qm-recipe-sub">{recipe.subtitle}</p>
                <div className="qm-recipe-foot">
                  <Badge tone="neutral">{recipe.badge}</Badge>
                  <span className="qm-recipe-cta">
                    Hazırla <Icon name="chevron-right" size={14} />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Saved Books */}
      <section>
        <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
          <div>
            <h2 className="qm-section-title">Kitaplarım ({savedBooks.length})</h2>
            <p className="qm-section-sub">
              Cihazında kayıtlı PDF fasiküller — indir, paylaş veya düzenleyip yeniden üret
            </p>
          </div>
        </div>

        <MyBooksList
          books={savedBooks}
          onCreateNew={handleOpenNew}
          onEditBook={handleEditBook}
        />
      </section>
    </div>
  );
}
