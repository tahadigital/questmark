import { useState } from 'react';
import { getBlob, putBlob } from '../../core/db/blobs';
import { Books, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { formatTrDate } from '../../core/time';
import type { Book } from '../../core/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Sheet } from '../../ui';
import { MiniCoverThumb } from './BookPreview';
import { slugifyFilename } from './recipes';

export interface MyBooksListProps {
  books: Book[];
  onCreateNew: () => void;
  onEditBook: (book: Book) => void;
}

export function MyBooksList({ books, onCreateNew, onEditBook }: MyBooksListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [menuBook, setMenuBook] = useState<Book | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);

  const ensureBookBlob = async (book: Book): Promise<Blob | null> => {
    if (book.pdfBlobId) {
      const stored = await getBlob(book.pdfBlobId);
      if (stored) return stored.data;
    }
    const qs = (
      await Promise.all(book.questionIds.map((id) => Questions.get(id)))
    ).filter((q): q is NonNullable<typeof q> => Boolean(q && q.deletedAt === null));
    if (qs.length === 0) return null;
    const { generateBookPdf } = await import('../../pdf/client');
    const res = await generateBookPdf(qs, book.config);
    const saved = await putBlob(res.blob, 'book_pdf');
    await Books.update(book.id, { pdfBlobId: saved.id, pageCount: res.pageCount });
    return res.blob;
  };

  const handleDownload = async (book: Book) => {
    setBusyId(book.id);
    try {
      const blob = await ensureBookBlob(book);
      if (!blob) {
        toast('PDF oluşturulamadı', 'error');
        return;
      }
      const filename = slugifyFilename(book.title, book.createdAt);
      const res = await platform.saveFile(filename, blob, 'application/pdf');
      if (res.ok) {
        toast('Kaydedildi', 'success');
      }
    } catch (err) {
      toast(`Hata: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (book: Book) => {
    setBusyId(book.id);
    setMenuBook(null);
    try {
      const blob = await ensureBookBlob(book);
      if (!blob) {
        toast('PDF bulunamadı', 'error');
        return;
      }
      const filename = slugifyFilename(book.title, book.createdAt);
      await platform.shareFile(filename, blob, 'application/pdf');
    } catch (err) {
      toast(`Hata: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await Books.softDelete(deleteTarget.id);
    toast('Kitap silindi', 'info');
    setDeleteTarget(null);
  };

  if (books.length === 0) {
    return (
      <Card className="qm-section-card">
        <EmptyState
          icon="book"
          title="Kitap yok"
          action={
            <Button variant="primary" icon="plus" onClick={onCreateNew}>
              Kitap Oluştur
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <div className="qm-mybooks-grid qm-stagger">
        {books.map((book) => {
          const isBusy = busyId === book.id;
          return (
            <Card key={book.id} className="qm-book-card qm-section-card">
              <div className="qm-book-card-top">
                <MiniCoverThumb
                  cover={book.config.cover}
                  accent={book.config.accent}
                  title={book.title}
                  size="md"
                />
                <div className="qm-book-card-info">
                  <h3 className="qm-book-card-title">{book.title}</h3>
                  <div className="qm-book-card-badges">
                    <Badge tone="primary" className="tabular">
                      {book.questionIds.length} soru
                    </Badge>
                    {book.pageCount != null && (
                      <Badge tone="neutral" className="tabular">
                        {book.pageCount} s.
                      </Badge>
                    )}
                    <Badge tone="neutral">{book.config.paper}</Badge>
                  </div>
                  <div className="qm-book-card-date">{formatTrDate(book.updatedAt, 'short')}</div>
                </div>
              </div>

              <div className="qm-book-card-actions">
                <Button
                  variant="primary"
                  size="sm"
                  icon="download"
                  loading={isBusy}
                  onClick={() => handleDownload(book)}
                  className="qm-press"
                  style={{ flex: 1 }}
                >
                  İndir
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Diğer işlemler"
                  disabled={isBusy}
                  onClick={() => setMenuBook(book)}
                  className="qm-overflow-btn qm-press"
                >
                  ⋯
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Book Overflow Sheet */}
      <Sheet
        open={Boolean(menuBook)}
        onClose={() => setMenuBook(null)}
        title={menuBook?.title ?? 'İşlemler'}
      >
        {menuBook && (
          <div className="qm-sheet-actions-list">
            <Button
              variant="secondary"
              icon="share"
              onClick={() => void handleShare(menuBook)}
            >
              Paylaş
            </Button>
            <Button
              variant="secondary"
              icon="edit"
              onClick={() => {
                const target = menuBook;
                setMenuBook(null);
                onEditBook(target);
              }}
            >
              Düzenle
            </Button>
            <Button
              variant="ghost"
              icon="trash"
              style={{ color: 'var(--danger)' }}
              onClick={() => {
                const target = menuBook;
                setMenuBook(null);
                setDeleteTarget(target);
              }}
            >
              Sil
            </Button>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kitabı sil"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" silinecek, sorular kasada kalır.`
            : ''
        }
        confirmLabel="Sil"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
