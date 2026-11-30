import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState, type DragEvent } from 'react';
import { db } from '../../core/db/db';
import { toast } from '../../core/events';
import { platform } from '../../core/platform';
import { updateSettings, useSettings } from '../../core/settings';
import { DAY_MS, formatTrDate } from '../../core/time';
import {
  Badge,
  Button,
  Card,
  Icon,
  Modal,
  ProgressBar,
  SegmentedControl,
  Switch,
  TextField,
} from '../../ui';
import { exportArchive } from '../export';
import { applyArchiveImport, inspectArchive } from '../import';
import {
  ARCHIVE_MIME,
  ArchiveError,
  type ArchiveProgress,
  type ExportPreset,
  type ParsedArchive,
} from '../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function platformLabel(kind: 'web' | 'android' | 'desktop'): string {
  if (kind === 'android') return 'Android';
  if (kind === 'desktop') return 'Masaüstü';
  return 'Web / PWA';
}

export function BackupSection(): JSX.Element {
  const settings = useSettings();
  const stats = useLiveQuery(async () => {
    const [questions, denemeler, miniExams, blobs, books] = await Promise.all([
      db.questions.filter((q) => q.deletedAt === null).count(),
      db.denemeler.filter((d) => d.deletedAt === null).count(),
      db.miniExams.filter((m) => m.deletedAt === null).count(),
      db.blobs.count(),
      db.books.filter((b) => b.deletedAt === null).count(),
    ]);
    return { questions, denemeler, miniExams, blobs, books };
  }, []) ?? { questions: 0, denemeler: 0, miniExams: 0, blobs: 0, books: 0 };

  const [preset, setPreset] = useState<ExportPreset>('full');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ArchiveProgress | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [syncGuideOpen, setSyncGuideOpen] = useState(false);

  // Import modal state
  const [parsed, setParsed] = useState<ParsedArchive | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirm, setReplaceConfirm] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const includeApiKeys = settings.ai.includeKeysInBackup;

  const daysSinceBackup =
    settings.lastBackupAt !== null
      ? Math.floor((Date.now() - settings.lastBackupAt) / DAY_MS)
      : null;

  const isOverdue =
    (settings.lastBackupAt === null && stats.questions > 0) ||
    (daysSinceBackup !== null && daysSinceBackup >= settings.backupReminderDays);

  const handleExport = useCallback(
    async (action: 'save' | 'share') => {
      if (busy) return;
      setBusy(true);
      setImportError(null);
      setProgress({ phase: 'collect', done: 0, total: 10, label: 'Yedek hazırlanıyor…' });
      try {
        const result = await exportArchive(
          { preset, includeApiKeys },
          { onProgress: (p) => setProgress(p) },
        );

        if (action === 'share') {
          await platform.shareFile(result.filename, result.blob, ARCHIVE_MIME);
          await updateSettings({ lastBackupAt: Date.now() });
          toast(`Yedek paylaşıma hazır (${formatBytes(result.blob.size)})`, 'success');
        } else {
          const saved = await platform.saveFile(result.filename, result.blob, ARCHIVE_MIME);
          if (saved.ok) {
            await updateSettings({ lastBackupAt: Date.now() });
          }
        }
      } catch (err) {
        console.error('[BackupSection] export failed:', err);
        toast('Yedek oluşturulamadı.', 'error');
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [busy, preset, includeApiKeys],
  );

  const openArchiveBlob = useCallback(async (file: File) => {
    setBusy(true);
    setImportError(null);
    setProgress({ phase: 'extract', done: 0, total: 3, label: 'Yedek inceleniyor…' });
    try {
      const result = await inspectArchive(file, {
        onProgress: (p) => setProgress(p),
      });
      setParsed(result);
      setImportMode('merge');
      setReplaceConfirm('');
    } catch (err) {
      const msg =
        err instanceof ArchiveError
          ? err.message
          : 'Arşiv dosyası okunamadı. Geçerli bir .qmark dosyası seçin.';
      setImportError(msg);
      toast(msg, 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, []);

  const handlePickImport = useCallback(async () => {
    if (busy) return;
    const files = await platform.pickFiles({
      accept: ['.qmark', ARCHIVE_MIME, 'application/zip', 'application/octet-stream'],
      multiple: false,
    });
    const file = files[0];
    if (!file) return;
    await openArchiveBlob(file);
  }, [busy, openArchiveBlob]);

  // Listen to macOS native menu shortcuts (Yedekle ⌘E / İçe Aktar ⌘I)
  useEffect(() => {
    const onTriggerExport = () => {
      void handleExport('save');
    };
    const onTriggerImport = () => {
      void handlePickImport();
    };
    window.addEventListener('qm-trigger-export', onTriggerExport);
    window.addEventListener('qm-trigger-import', onTriggerImport);
    return () => {
      window.removeEventListener('qm-trigger-export', onTriggerExport);
      window.removeEventListener('qm-trigger-import', onTriggerImport);
    };
  }, [handleExport, handlePickImport]);

  const handleConfirmImport = async () => {
    if (!parsed || busy) return;
    if (importMode === 'replace' && replaceConfirm.trim().toLocaleUpperCase('tr-TR') !== 'SİL') {
      return;
    }

    setBusy(true);
    setProgress({ phase: 'write', done: 0, total: 10, label: 'İçe aktarılıyor…' });
    try {
      if (importMode === 'replace') {
        setProgress({
          phase: 'collect',
          done: 0,
          total: 10,
          label: 'Önce otomatik güvenlik yedeği oluşturuluyor…',
        });
        const safety = await exportArchive(
          { preset: 'full', includeApiKeys: false },
          { filenameSuffix: 'guvenlik' },
        );
        await platform.saveFile(safety.filename, safety.blob, ARCHIVE_MIME);
      }

      const result = await applyArchiveImport(parsed, importMode, {
        onProgress: (p) => setProgress(p),
      });

      setParsed(null);
      setReplaceConfirm('');

      if (importMode === 'replace') {
        toast(
          `Yedek yüklendi: ${result.counts.questions ?? 0} soru, ${result.counts.denemeler ?? 0} deneme.`,
          'success',
        );
      } else if (result.changedTotal === 0) {
        toast('Tüm kayıtlar zaten güncel. Yeni değişiklik yapılmadı.', 'info');
      } else {
        toast(
          `Birleştirme tamamlandı: ${result.changedTotal} değişiklik, ${result.blobsAdded} yeni medya.`,
          'success',
        );
      }
    } catch (err) {
      console.error('[BackupSection] import failed:', err);
      toast('İçe aktarma sırasında bir hata oluştu.', 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.qmark')) {
      toast('Lütfen .qmark uzantılı bir Questmark yedek dosyası bırakın.', 'error');
      return;
    }
    void openArchiveBlob(file);
  };

  const canConfirmImport =
    !busy &&
    (importMode === 'merge' || replaceConfirm.trim().toLocaleUpperCase('tr-TR') === 'SİL');

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <Card
        style={
          dragOver
            ? { outline: '2px dashed var(--primary)', outlineOffset: 2 }
            : undefined
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 'var(--space-3)',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--fs-l)' }}>
                Yedekleme &amp; Aktarım (.qmark)
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                Tüm soruların, tekrar geçmişin ve görsellerin tek bir çevrimdışı arşiv dosyasında.
              </p>
            </div>
            <Badge tone={isOverdue ? 'warning' : 'primary'} className="tabular">
              {settings.lastBackupAt !== null
                ? `Son yedek: ${formatTrDate(settings.lastBackupAt, 'short')}`
                : 'Henüz yedek yok'}
            </Badge>
          </div>

          {/* Overdue Reminder Banner */}
          {isOverdue && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-3)',
                flexWrap: 'wrap',
                padding: 'var(--space-3) var(--space-4)',
                borderRadius: 'var(--radius-m)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <Icon name="alert" size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <span style={{ fontSize: 'var(--fs-s)', fontWeight: 600 }}>
                  {daysSinceBackup !== null
                    ? `Son yedek ${daysSinceBackup} gün önce — verilerini korumak için yedekle.`
                    : 'Soruların yalnızca bu cihazda saklanıyor — ilk yedeğini al.'}
                </span>
              </div>
              <Button
                size="sm"
                variant="primary"
                icon="download"
                loading={busy}
                onClick={() => void handleExport('save')}
              >
                Şimdi Yedekle
              </Button>
            </div>
          )}

          {/* Local database summary */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 'var(--space-2)',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-m)',
              background: 'var(--surface-2)',
            }}
          >
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Sorular</div>
              <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 700 }}>
                {stats.questions}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Denemeler</div>
              <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 700 }}>
                {stats.denemeler}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Mini Deneme</div>
              <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 700 }}>
                {stats.miniExams}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Kitaplar</div>
              <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 700 }}>
                {stats.books}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>Medya</div>
              <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 700 }}>
                {stats.blobs}
              </div>
            </div>
          </div>

          {/* Export Scope */}
          <div className="qm-field">
            <span className="qm-field-label">Dışa Aktarım Kapsamı</span>
            <SegmentedControl<ExportPreset>
              ariaLabel="Yedek kapsamı"
              fullWidth
              value={preset}
              options={[
                { value: 'full', label: 'Tam Yedek' },
                { value: 'questions_only', label: 'Sadece Sorular' },
                { value: 'compact', label: 'Kompakt' },
              ]}
              onChange={setPreset}
            />
            <span className="qm-field-hint">
              {preset === 'full' &&
                'Tüm sorular, denemeler, mini denemeler, FSRS tekrar geçmişi, sesli notlar, kitap PDF’leri ve tarama sayfaları.'}
              {preset === 'questions_only' &&
                'Yalnızca soru kartları, denemeler, soru/çözüm görselleri ve sesli çözüm notları (en küçük boyut).'}
              {preset === 'compact' &&
                'Tüm kayıtlar, mini denemeler, tekrar geçmişi ve sesli notlar dahil; büyük kitap PDF’leri ve ham taramalar hariç.'}
            </span>
          </div>

          {/* API Key Inclusion Opt-In */}
          <Switch
            label="API anahtarlarını yedeğe dahil et"
            description="Varsayılan olarak kapalıdır; yapay zeka anahtarları yedek dosyasına yazılmaz."
            checked={includeApiKeys}
            onChange={(checked) =>
              void updateSettings({
                ai: { ...settings.ai, includeKeysInBackup: checked },
              })
            }
          />

          {includeApiKeys && (
            <div
              role="alert"
              style={{
                display: 'flex',
                gap: 'var(--space-2)',
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-s)',
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger)',
                fontSize: 'var(--fs-xs)',
                color: 'var(--text)',
              }}
            >
              <Icon name="shield" size={18} style={{ color: 'var(--danger)', flexShrink: 0 }} />
              <div>
                <strong>Güvenlik Uyarısı:</strong> AI API anahtarlarınız bu yedeğin içine şifresiz
                olarak eklenecektir. Oluşturduğunuz <code>.qmark</code> dosyasını başkalarıyla
                paylaşmayın.
              </div>
            </div>
          )}

          {/* Reminder Interval */}
          <div style={{ maxWidth: 260 }}>
            <TextField
              type="number"
              min={1}
              max={90}
              label="Yedekleme Hatırlatma Aralığı (gün)"
              value={String(settings.backupReminderDays)}
              onChange={(e) => {
                const days = Math.max(1, Math.min(90, Number(e.target.value) || 7));
                void updateSettings({ backupReminderDays: days });
              }}
            />
          </div>

          {/* Active Progress */}
          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                {progress.label ?? 'İşleniyor…'}
              </div>
              <ProgressBar value={progress.done} max={Math.max(1, progress.total)} />
            </div>
          )}

          {/* Error Display */}
          {importError && (
            <div
              role="alert"
              style={{
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-s)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 'var(--fs-s)',
                fontWeight: 500,
              }}
            >
              {importError}
            </div>
          )}

          {/* Primary Export / Import Buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <Button
              variant="primary"
              icon="download"
              loading={busy}
              onClick={() => void handleExport('save')}
            >
              Yedeği Kaydet (.qmark)
            </Button>
            <Button
              variant="secondary"
              icon="share"
              disabled={busy}
              onClick={() => void handleExport('share')}
            >
              Paylaş / Gönder
            </Button>
            <Button
              variant="secondary"
              icon="upload"
              disabled={busy}
              onClick={() => void handlePickImport()}
            >
              İçe Aktar (.qmark)
            </Button>
          </div>

          {/* Android <-> Desktop Sync Guide */}
          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 'var(--space-3)',
            }}
          >
            <button
              type="button"
              onClick={() => setSyncGuideOpen((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                color: 'var(--text)',
                fontSize: 'var(--fs-s)',
                fontWeight: 600,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <Icon name="refresh" size={16} />
                Android ⇄ Masaüstü Çift Yönlü Senkronizasyon Rehberi
              </span>
              <Icon
                name={syncGuideOpen ? 'chevron-down' : 'chevron-right'}
                size={16}
                style={{ color: 'var(--text-3)' }}
              />
            </button>

            {syncGuideOpen && (
              <ol
                style={{
                  margin: 'var(--space-3) 0 0',
                  paddingLeft: 'var(--space-5)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--space-2)',
                  fontSize: 'var(--fs-s)',
                  color: 'var(--text-2)',
                }}
              >
                <li>
                  <strong>1. Dışa Aktar:</strong> Telefonunda <em>Paylaş / Gönder</em> ile{' '}
                  <code>.qmark</code> dosyasını Quick Share, Telegram Kayıtlı Mesajlar, Google
                  Drive veya USB üzerinden bilgisayarına aktar.
                </li>
                <li>
                  <strong>2. Birleştir:</strong> Masaüstü uygulamasında{' '}
                  <em>İçe Aktar (.qmark)</em> butonuna tıkla (veya dosyayı doğrudan bu kartın
                  üzerine sürükleyip bırak) ve <strong>Birleştir (Önerilen)</strong> seçeneğini
                  onayla.
                </li>
                <li>
                  <strong>3. Geri Aktar:</strong> Bilgisayarda PDF deneme kırpıp veya kitap
                  hazırladıktan sonra aynı işlemi ters yönde yap. Birleştirme kuralı en son
                  güncellenen kaydı korur, aynı görselleri tekilleştirir ve kopya oluşturmaz.
                </li>
              </ol>
            )}
          </div>
        </div>
      </Card>

      {/* Import Preview Modal */}
      <Modal
        open={parsed !== null}
        onClose={() => {
          if (!busy) {
            setParsed(null);
            setReplaceConfirm('');
          }
        }}
        title="Yedek Önizleme & İçe Aktarma"
        dismissible={!busy}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setParsed(null);
                setReplaceConfirm('');
              }}
            >
              Vazgeç
            </Button>
            <Button
              variant={importMode === 'replace' ? 'danger' : 'primary'}
              icon={importMode === 'replace' ? 'trash' : 'upload'}
              loading={busy}
              disabled={!canConfirmImport}
              onClick={() => void handleConfirmImport()}
            >
              {importMode === 'replace' ? 'Tümünü Değiştir' : 'Birleştir ve Yükle'}
            </Button>
          </>
        }
      >
        {parsed && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {/* Source Device Metadata */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-m)',
                background: 'var(--surface-2)',
                fontSize: 'var(--fs-s)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong>{parsed.preview.deviceName}</strong>
                <Badge tone="info">{platformLabel(parsed.preview.platform)}</Badge>
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                Tarih: {formatTrDate(Date.parse(parsed.preview.createdAt), 'long')} · Boyut:{' '}
                {formatBytes(parsed.preview.totalArchiveBytes)} · v{parsed.preview.appVersion}
              </div>
            </div>

            {/* Archive Counts */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 'var(--space-2)',
              }}
            >
              {[
                ['Soru', parsed.preview.counts.questions],
                ['Deneme', parsed.preview.counts.denemeler],
                ['Mini Deneme', parsed.preview.counts.miniExams ?? 0],
                ['Tekrar', parsed.preview.counts.reviewLogs],
                ['Kitap', parsed.preview.counts.books],
                ['Medya', parsed.preview.counts.blobs],
              ].map(([label, count]) => (
                <div
                  key={String(label)}
                  style={{
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--radius-s)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>{label}</div>
                  <div className="tabular" style={{ fontSize: 'var(--fs-m)', fontWeight: 700 }}>
                    {count}
                  </div>
                </div>
              ))}
            </div>

            {/* Merge Estimate */}
            <div
              style={{
                fontSize: 'var(--fs-xs)',
                color: 'var(--text-2)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 'var(--space-2)',
              }}
            >
              <Badge tone="success">+{parsed.preview.mergeEstimate.questionsAdded} yeni soru</Badge>
              <Badge tone="primary">
                {parsed.preview.mergeEstimate.questionsUpdated} güncellenecek
              </Badge>
              {parsed.preview.mergeEstimate.questionsKeptLocal > 0 && (
                <Badge tone="neutral">
                  {parsed.preview.mergeEstimate.questionsKeptLocal} yerel daha güncel
                </Badge>
              )}
              {parsed.preview.mergeEstimate.blobsDeduped > 0 && (
                <Badge tone="neutral">
                  {parsed.preview.mergeEstimate.blobsDeduped} medya tekilleştirildi
                </Badge>
              )}
            </div>

            {/* Import Mode Selector */}
            <div className="qm-field">
              <span className="qm-field-label">İçe Aktarma Yöntemi</span>
              <SegmentedControl<'merge' | 'replace'>
                ariaLabel="İçe aktarma yöntemi"
                fullWidth
                value={importMode}
                options={[
                  { value: 'merge', label: 'Birleştir (Önerilen)' },
                  { value: 'replace', label: 'Değiştir (Tümünü Sil)' },
                ]}
                onChange={(m) => {
                  setImportMode(m);
                  setReplaceConfirm('');
                }}
              />
              <span className="qm-field-hint">
                {importMode === 'merge'
                  ? 'İki cihazdaki verileri birleştirir. En son güncellenen kayıt kazanır, görseller SHA-256 ile tekilleştirilir.'
                  : 'Bu cihazdaki tüm veriler silinir ve yalnızca bu yedek yüklenir. Öncesinde otomatik güvenlik yedeği indirilir.'}
              </span>
            </div>

            {/* Replace confirmation gate */}
            {importMode === 'replace' && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--space-2)',
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--radius-m)',
                  background: 'var(--danger-soft)',
                  border: '1px solid var(--danger)',
                }}
              >
                <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--danger)' }}>
                  Bu işlem mevcut verilerin tamamını siler. Devam etmek için aşağıya SİL yazın.
                </div>
                <TextField
                  label='Onay için "SİL" yazın'
                  placeholder="SİL"
                  value={replaceConfirm}
                  onChange={(e) => setReplaceConfirm(e.target.value)}
                  autoComplete="off"
                />
              </div>
            )}

            {progress && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                  {progress.label ?? 'İşleniyor…'}
                </div>
                <ProgressBar value={progress.done} max={Math.max(1, progress.total)} />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
