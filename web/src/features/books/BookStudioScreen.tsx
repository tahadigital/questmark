import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../../app/router';
import { decodeFilter } from '../../core/db/query';
import { Books, Denemeler, Questions } from '../../core/db/repos';
import type { Book } from '../../core/types';
import { Badge, Button, Card, Icon, InfoTip, PageHeader } from '../../ui';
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
    const wizardEl = (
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
    );

    // /books/new is already a focus route (shell hides nav); recipe/edit wizard uses .qm-focus-layer
    if (isNew) {
      return <div className="qm-page qm-books-page qm-books-focus-page">{wizardEl}</div>;
    }

    return (
      <div className="qm-focus-layer qm-books-focus-layer qm-fade-in">
        <div className="qm-books-focus-inner">{wizardEl}</div>
      </div>
    );
  }

  return (
    <div className="qm-page qm-books-page">
      <PageHeader
        title="Kitaplar"
        back="#/hub"
        info="Sorularından ÖSYM tarzı 2 sütunlu ve çözümlü kişisel YKS PDF fasikülleri üret."
        actions={
          <Button variant="primary" size="sm" icon="plus" onClick={handleOpenNew} className="qm-press">
            Yeni Kitap
          </Button>
        }
      />

      {/* Smart Recipes */}
      <section style={{ marginBottom: 'var(--space-5)' }}>
        <div className="qm-section-head" style={{ marginBottom: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h2 className="qm-section-title">Hazır Tarifler</h2>
            <InfoTip text="Tek dokunuşla otomatik soru seçen ve düzen ayarlayan kitap şablonları." />
          </div>
        </div>

        <div className="qm-recipes-grid qm-stagger">
          {BOOK_RECIPES.map((recipe) => {
            const matchCount = recipe.selectQuestions(allQuestions).length;
            return (
              <Card
                key={recipe.id}
                interactive
                className="qm-recipe-card qm-section-card qm-press"
                onClick={() => handleStartRecipe(recipe)}
              >
                <div className="qm-recipe-head">
                  <div className="qm-recipe-icon">
                    <Icon name={recipe.icon} size={20} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Badge tone={matchCount > 0 ? 'primary' : 'neutral'} className="tabular">
                      {matchCount}
                    </Badge>
                    <span onClick={(e) => e.stopPropagation()}>
                      <InfoTip text={recipe.subtitle} />
                    </span>
                  </div>
                </div>
                <h3 className="qm-recipe-title">{recipe.title}</h3>
                <div className="qm-recipe-foot">
                  <Badge tone="neutral">{recipe.badge}</Badge>
                  <span className="qm-recipe-cta">
                    Aç <Icon name="chevron-right" size={14} />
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
          <h2 className="qm-section-title">Kitaplarım</h2>
          <Badge tone="neutral" className="tabular">
            {savedBooks.length}
          </Badge>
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
