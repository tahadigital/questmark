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
  InfoTip,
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

const PRESET_INFO: Record<ExportPreset, string> = {
  full: 'Tüm sorular, denemeler, mini denemeler, tekrar geçmişi, sesli notlar, kitap PDF’leri ve tarama sayfaları.',
  questions_only: 'Yalnızca soru kartları, denemeler, görseller ve sesli notlar (en küçük boyut).',
  compact: 'Tüm kayıtlar, mini denemeler ve tekrar geçmişi dahil; büyük kitap PDF’leri hariç.',
};

const SYNC_GUIDE_TEXT =
  '1) Telefonunda Paylaş ile .qmark dosyasını aktar. 2) Diğer cihazda İçe Aktar seçip Birleştir onayla. 3) En güncel kayıt korunur, görseller SHA-256 ile tekilleştirilir.';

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
      setProgress({ phase: 'collect', done: 0, total: 10, label: 'Hazırlanıyor…' });
      try {
        const result = await exportArchive(
          { preset, includeApiKeys },
          { onProgress: (p) => setProgress(p) },
        );

        if (action === 'share') {
          await platform.shareFile(result.filename, result.blob, ARCHIVE_MIME);
          await updateSettings({ lastBackupAt: Date.now() });
          toast(`Yedek hazır (${formatBytes(result.blob.size)})`, 'success');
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
    setProgress({ phase: 'extract', done: 0, total: 3, label: 'İnceleniyor…' });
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
          : 'Geçerli bir .qmark dosyası seçin.';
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
    setProgress({ phase: 'write', done: 0, total: 10, label: 'Yükleniyor…' });
    try {
      if (importMode === 'replace') {
        setProgress({
          phase: 'collect',
          done: 0,
          total: 10,
          label: 'Güvenlik yedeği alınıyor…',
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
          `Yüklendi: ${result.counts.questions ?? 0} soru, ${result.counts.denemeler ?? 0} deneme.`,
          'success',
        );
      } else if (result.changedTotal === 0) {
        toast('Tüm kayıtlar güncel.', 'info');
      } else {
        toast(
          `Birleştirildi: ${result.changedTotal} kayıt, ${result.blobsAdded} medya.`,
          'success',
        );
      }
    } catch (err) {
      console.error('[BackupSection] import failed:', err);
      toast('İçe aktarma başarısız.', 'error');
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
      toast('Yalnızca .qmark dosyası bırakın.', 'error');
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
            ? { outline: '2px dashed var(--section-accent, var(--primary))', outlineOffset: 2 }
            : undefined
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {/* Header */}
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Arşiv (.qmark)</h2>
              <InfoTip
                title="Yedekleme & Aktarım"
                text={`Tüm verilerin tek çevrimdışı .qmark arşivinde saklanır. ${SYNC_GUIDE_TEXT}`}
                size={15}
              />
            </div>
            <Badge tone={isOverdue ? 'warning' : 'primary'} className="tabular">
              {settings.lastBackupAt !== null
                ? formatTrDate(settings.lastBackupAt, 'short')
                : 'Yedek yok'}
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
                padding: 'var(--space-3)',
                borderRadius: 'var(--radius-m)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <Icon name="alert" size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <span style={{ fontSize: 'var(--fs-s)', fontWeight: 700 }}>
                  {daysSinceBackup !== null ? `${daysSinceBackup} gün geçti` : 'Yedek önerilir'}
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))',
              gap: 'var(--space-2)',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-m)',
              background: 'var(--section-soft, var(--surface-2))',
            }}
          >
            {[
              ['Soru', stats.questions],
              ['Deneme', stats.denemeler],
              ['Mini', stats.miniExams],
              ['Kitap', stats.books],
              ['Medya', stats.blobs],
            ].map(([lbl, val]) => (
              <div key={String(lbl)}>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)', fontWeight: 600 }}>
                  {lbl}
                </div>
                <div className="tabular" style={{ fontSize: 'var(--fs-l)', fontWeight: 800 }}>
                  {val}
                </div>
              </div>
            ))}
          </div>

          {/* Export Scope */}
          <div className="qm-field">
            <span className="qm-set-row-label">
              <span className="qm-field-label">Kapsam</span>
              <InfoTip text={PRESET_INFO[preset]} size={14} />
            </span>
            <SegmentedControl<ExportPreset>
              ariaLabel="Yedek kapsamı"
              fullWidth
              value={preset}
              options={[
                { value: 'full', label: 'Tam' },
                { value: 'questions_only', label: 'Sorular' },
                { value: 'compact', label: 'Kompakt' },
              ]}
              onChange={setPreset}
            />
          </div>

          {/* API Key Inclusion Opt-In */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <Switch
                label="API Anahtarları"
                checked={includeApiKeys}
                onChange={(checked) =>
                  void updateSettings({
                    ai: { ...settings.ai, includeKeysInBackup: checked },
                  })
                }
              />
            </div>
            <InfoTip
              text="Varsayılan kapalıdır. Açıkken AI anahtarları şifresiz olarak yedeğe eklenir; dosyayı paylaşmayın."
              size={14}
            />
          </div>

          {includeApiKeys && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-2)',
                padding: 'var(--space-2) var(--space-3)',
                borderRadius: 'var(--radius-s)',
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger)',
                fontSize: 'var(--fs-xs)',
                fontWeight: 700,
                color: 'var(--danger)',
              }}
            >
              <Icon name="shield" size={16} style={{ flexShrink: 0 }} />
              <span>Anahtarlar dahil — dosyayı paylaşma</span>
            </div>
          )}

          {/* Reminder Interval */}
          <div style={{ maxWidth: 200 }}>
            <TextField
              type="number"
              min={1}
              max={90}
              label="Hatırlatma (gün)"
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
                fontWeight: 600,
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
              Kaydet
            </Button>
            <Button
              variant="secondary"
              icon="share"
              disabled={busy}
              onClick={() => void handleExport('share')}
            >
              Paylaş
            </Button>
            <Button
              variant="secondary"
              icon="upload"
              disabled={busy}
              onClick={() => void handlePickImport()}
            >
              İçe Aktar
            </Button>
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
        title="Yedek Önizleme"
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
              {importMode === 'replace' ? 'Değiştir' : 'Birleştir'}
            </Button>
          </>
        }
      >
        {parsed && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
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
                {formatTrDate(Date.parse(parsed.preview.createdAt), 'short')} ·{' '}
                {formatBytes(parsed.preview.totalArchiveBytes)} · v{parsed.preview.appVersion}
              </div>
            </div>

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
                ['Mini', parsed.preview.counts.miniExams ?? 0],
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

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <Badge tone="success">+{parsed.preview.mergeEstimate.questionsAdded} yeni</Badge>
              <Badge tone="primary">
                {parsed.preview.mergeEstimate.questionsUpdated} güncel
              </Badge>
              {parsed.preview.mergeEstimate.questionsKeptLocal > 0 && (
                <Badge tone="neutral">
                  {parsed.preview.mergeEstimate.questionsKeptLocal} yerel
                </Badge>
              )}
            </div>

            <div className="qm-field">
              <span className="qm-set-row-label">
                <span className="qm-field-label">Yöntem</span>
                <InfoTip
                  text={
                    importMode === 'merge'
                      ? 'İki cihazdaki verileri birleştirir. En son güncellenen kayıt kazanır.'
                      : 'Tüm mevcut veriler silinir ve bu yedek yüklenir. Önce güvenlik yedeği indirilir.'
                  }
                  size={14}
                />
              </span>
              <SegmentedControl<'merge' | 'replace'>
                ariaLabel="İçe aktarma yöntemi"
                fullWidth
                value={importMode}
                options={[
                  { value: 'merge', label: 'Birleştir' },
                  { value: 'replace', label: 'Değiştir' },
                ]}
                onChange={(m) => {
                  setImportMode(m);
                  setReplaceConfirm('');
                }}
              />
            </div>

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
                <TextField
                  label='Onay: "SİL" yaz'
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
