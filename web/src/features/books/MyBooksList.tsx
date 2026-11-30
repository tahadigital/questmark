import { useState } from 'react';
import { getBlob, putBlob } from '../../core/db/blobs';
import { Books, Questions } from '../../core/db/repos';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { formatTrDate } from '../../core/time';
import type { Book } from '../../core/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState } from '../../ui';
import { MiniCoverThumb } from './BookPreview';
import { slugifyFilename } from './recipes';

export interface MyBooksListProps {
  books: Book[];
  onCreateNew: () => void;
  onEditBook: (book: Book) => void;
}

export function MyBooksList({ books, onCreateNew, onEditBook }: MyBooksListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);

  const ensureBookBlob = async (book: Book): Promise<Blob | null> => {
    if (book.pdfBlobId) {
      const stored = await getBlob(book.pdfBlobId);
      if (stored) return stored.data;
    }
    // Regenerate on demand if blob was pruned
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
        toast('Kitap PDF dosyası oluşturulamadı (sorular silinmiş olabilir)', 'error');
        return;
      }
      const filename = slugifyFilename(book.title, book.createdAt);
      const res = await platform.saveFile(filename, blob, 'application/pdf');
      if (res.ok) {
        toast(`"${filename}" kaydedildi`, 'success');
      }
    } catch (err) {
      toast(`İndirme hatası: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (book: Book) => {
    setBusyId(book.id);
    try {
      const blob = await ensureBookBlob(book);
      if (!blob) {
        toast('Paylaşılacak PDF bulunamadı', 'error');
        return;
      }
      const filename = slugifyFilename(book.title, book.createdAt);
      await platform.shareFile(filename, blob, 'application/pdf');
    } catch (err) {
      toast(`Paylaşım hatası: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await Books.softDelete(deleteTarget.id);
    toast(`"${deleteTarget.title}" silindi`, 'info');
    setDeleteTarget(null);
  };

  if (books.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="book"
          title="Henüz oluşturduğun bir kitap yok"
          description="Yukarıdaki akıllı tariflerden birine dokunarak ya da kendi sorularını seçerek dakikalar içinde basıma hazır PDF fasikül üret."
          action={
            <Button variant="primary" icon="plus" onClick={onCreateNew}>
              İlk Kitabımı Oluştur
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <div className="qm-mybooks-grid">
        {books.map((book) => {
          const isBusy = busyId === book.id;
          return (
            <Card key={book.id} className="qm-book-card">
              <div className="qm-book-card-top">
                <MiniCoverThumb
                  cover={book.config.cover}
                  accent={book.config.accent}
                  title={book.title}
                  size="md"
                />
                <div className="qm-book-card-info">
                  <h3 className="qm-book-card-title">{book.title}</h3>
                  {book.config.subtitle && (
                    <p className="qm-book-card-sub">{book.config.subtitle}</p>
                  )}
                  <div className="qm-book-card-badges">
                    <Badge tone="primary" className="tabular">
                      {book.questionIds.length} soru
                    </Badge>
                    {book.pageCount != null && (
                      <Badge tone="neutral" className="tabular">
                        {book.pageCount} sayfa
                      </Badge>
                    )}
                    <Badge tone="neutral">
                      {book.config.presetKind === 'pocket_rules'
                        ? 'Cep Özet'
                        : book.config.mode === 'calisma'
                          ? 'Çalışma'
                          : 'İnceleme'}
                    </Badge>
                    {book.config.columns === 2 && book.config.presetKind !== 'pocket_rules' && (
                      <Badge tone="info">2 Sütun</Badge>
                    )}
                    {book.config.includeOpticForm && <Badge tone="success">Optik Form</Badge>}
                    {book.config.includeGoldenRulesAppendix && <Badge tone="warning">Altın Kurallar</Badge>}
                  </div>
                  <div className="qm-book-card-date">
                    {formatTrDate(book.updatedAt, 'long')} · {book.config.paper}
                  </div>
                </div>
              </div>

              <div className="qm-book-card-actions">
                <Button
                  variant="primary"
                  size="sm"
                  icon="download"
                  loading={isBusy}
                  onClick={() => handleDownload(book)}
                >
                  İndir
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="share"
                  disabled={isBusy}
                  onClick={() => handleShare(book)}
                >
                  Paylaş
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="edit"
                  onClick={() => onEditBook(book)}
                >
                  Düzenle
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="trash"
                  style={{ color: 'var(--danger)', marginLeft: 'auto' }}
                  onClick={() => setDeleteTarget(book)}
                >
                  Sil
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kitabı sil"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" yerel kitap arşivinden silinecek. Soruların kasada kalır.`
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
