import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlobUrl } from '../core/db/blobs';
import { Button } from './Button';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { IconButton } from './IconButton';

const AUDIO_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

const BAR_COUNT = 22;
const DEFAULT_MAX_SEC = 90;

export function formatAudioSeconds(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  for (const mime of AUDIO_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore probe errors on older WebViews
    }
  }
  return 'audio/webm';
}

function classifyMicError(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Mikrofon izni verilmedi. Cihaz veya tarayıcı ayarlarından mikrofon erişimini açıp tekrar deneyebilirsin.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Cihazda kullanılabilir bir mikrofon bulunamadı.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Mikrofon şu anda başka bir uygulama tarafından kullanılıyor.';
  }
  return 'Ses kaydı başlatılamadı. Lütfen tekrar dene.';
}

export interface VoiceRecorderProps {
  maxDurationSec?: number;
  onRecorded(blob: Blob, durationSec: number): void | Promise<void>;
  disabled?: boolean;
  compact?: boolean;
  buttonLabel?: string;
}

export function VoiceRecorder({
  maxDurationSec = DEFAULT_MAX_SEC,
  onRecorded,
  disabled = false,
  compact = false,
  buttonLabel = 'Sesli Çözüm Kaydet',
}: VoiceRecorderProps) {
  const supported = isVoiceRecordingSupported();
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.18));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef<number>(0);
  const stoppedRef = useRef<boolean>(false);

  const cleanupHardware = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stoppedRef.current = true;
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      cleanupHardware();
    };
  }, [cleanupHardware]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupHardware();
        setRecording(false);
      }
    } else {
      cleanupHardware();
      setRecording(false);
    }
  }, [cleanupHardware]);

  const startRecording = async () => {
    if (!supported) {
      setErrorMsg('Bu tarayıcı veya ortam ses kaydını desteklemiyor.');
      return;
    }
    setErrorMsg(null);
    setLimitNotice(null);
    stoppedRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mime = pickSupportedAudioMime();
      const recorder =
        mime && typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);

      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsedSec(0);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        cleanupHardware();
        setRecording(false);
        setErrorMsg('Ses kaydı sırasında beklenmeyen bir hata oluştu.');
      };

      recorder.onstop = async () => {
        const finalElapsed = Math.max(
          1,
          Math.min(maxDurationSec, Math.round((Date.now() - startedAtRef.current) / 1000)),
        );
        const rawMime = recorder.mimeType || mime || 'audio/webm';
        const parts = chunksRef.current;
        chunksRef.current = [];
        cleanupHardware();
        setRecording(false);

        if (stoppedRef.current || parts.length === 0) return;

        const outBlob = new Blob(parts, { type: rawMime });
        if (outBlob.size === 0) return;

        setSaving(true);
        try {
          await onRecorded(outBlob, finalElapsed);
        } catch (err) {
          console.error('[VoiceRecorder] onRecorded error:', err);
          setErrorMsg('Sesli not kaydedilemedi.');
        } finally {
          setSaving(false);
        }
      };

      // Live audio level meter (best-effort; falls back cleanly to gentle pulse)
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          let lastTick = 0;
          const sample = (ts: number) => {
            if (!audioCtxRef.current) return;
            if (ts - lastTick > 70) {
              lastTick = ts;
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i += 1) sum += data[i];
              const avg = data.length > 0 ? sum / data.length / 255 : 0.15;
              const level = Math.max(0.14, Math.min(1, avg * 2.2 + 0.12));
              setLevels((prev) => [...prev.slice(1), level]);
            }
            rafRef.current = window.requestAnimationFrame(sample);
          };
          rafRef.current = window.requestAnimationFrame(sample);
        }
      } catch {
        // Fallback waveform animation handled by interval below
      }

      recorder.start(250);
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(Math.min(secs, maxDurationSec));
        if (!audioCtxRef.current) {
          setLevels((prev) => [...prev.slice(1), 0.25 + Math.random() * 0.6]);
        }
        if (secs >= maxDurationSec) {
          setLimitNotice(`Maksimum ${maxDurationSec} saniye süresine ulaşıldı.`);
          stopRecording();
        }
      }, 250);
    } catch (err) {
      cleanupHardware();
      setRecording(false);
      setErrorMsg(classifyMicError(err));
    }
  };

  if (!supported) {
    return (
      <div className="qm-voice-feedback" role="status" data-testid="voice-unsupported">
        <Icon name="alert" size={16} />
        <span>Bu tarayıcı veya ortam ses kaydını desteklemiyor.</span>
      </div>
    );
  }

  return (
    <div className={`qm-voice-recorder ${compact ? 'is-compact' : ''}`}>
      {recording ? (
        <div className="qm-voice-recording-bar" data-testid="voice-recording-active">
          <span className="qm-voice-rec-dot" aria-hidden="true" />
          <div className="qm-voice-wave" aria-hidden="true">
            {levels.map((lvl, idx) => (
              <span
                key={idx}
                className="qm-voice-wave-bar is-active"
                style={{ height: `${Math.round(lvl * 100)}%` }}
              />
            ))}
          </div>
          <span className="qm-voice-time tabular" aria-live="off">
            {formatAudioSeconds(elapsedSec)} / {formatAudioSeconds(maxDurationSec)}
          </span>
          <Button
            variant="danger"
            size="sm"
            icon="square"
            onClick={stopRecording}
            data-testid="voice-stop-btn"
          >
            Durdur
          </Button>
        </div>
      ) : (
        <div className="qm-voice-idle-row">
          <Button
            variant="secondary"
            size={compact ? 'sm' : 'md'}
            icon="mic"
            loading={saving}
            disabled={disabled || saving}
            onClick={() => void startRecording()}
            data-testid="voice-record-btn"
          >
            {buttonLabel}
          </Button>
          <span className="qm-voice-cap-hint tabular">En fazla {maxDurationSec} sn</span>
        </div>
      )}

      {limitNotice && (
        <div className="qm-voice-notice" role="status">
          {limitNotice}
        </div>
      )}
      {errorMsg && (
        <div className="qm-voice-feedback is-error" role="alert" data-testid="voice-error">
          <Icon name="alert" size={15} />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}

export interface VoicePlayerProps {
  blobId?: string | null;
  src?: string | null;
  onDelete?: () => void | Promise<void>;
  label?: string;
  compact?: boolean;
}

const STATIC_WAVE_PATTERN = [
  0.32, 0.56, 0.44, 0.78, 0.62, 0.9, 0.48, 0.72, 0.85, 0.52, 0.68,
  0.94, 0.6, 0.42, 0.76, 0.54, 0.82, 0.46, 0.64, 0.5, 0.36, 0.28,
];

const PLAYBACK_RATES = [1, 1.25, 1.5] as const;

export function VoicePlayer({
  blobId,
  src,
  onDelete,
  label = 'Feynman Sesli Notu',
  compact = false,
}: VoicePlayerProps) {
  const blobUrl = useBlobUrl(blobId);
  const audioUrl = src ?? blobUrl;
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentSec(0);
    setDurationSec(0);
  }, [audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = PLAYBACK_RATES[rateIdx];
  }, [rateIdx, audioUrl]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(durationSec) || durationSec <= 0) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    audio.currentTime = clamped * durationSec;
    setCurrentSec(audio.currentTime);
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    audioRef.current?.pause();
    setPlaying(false);
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  };

  const progress = durationSec > 0 ? Math.min(1, currentSec / durationSec) : 0;

  return (
    <div className={`qm-voice-player ${compact ? 'is-compact' : ''}`} data-testid="voice-player">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDurationSec(d);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDurationSec(d);
          }}
          onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setCurrentSec(0);
          }}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />
      )}

      <button
        type="button"
        className="qm-voice-play-btn"
        aria-label={playing ? `${label} duraklat` : `${label} oynat`}
        disabled={!audioUrl}
        onClick={() => void togglePlay()}
        data-testid="voice-play-toggle"
      >
        <Icon name={playing ? 'pause' : 'play'} size={16} />
      </button>

      <div className="qm-voice-player-mid">
        <div
          className="qm-voice-wave qm-voice-wave-seekable"
          role="slider"
          tabIndex={0}
          aria-label={`${label} ilerleme çubuğu`}
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.round(currentSec)}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              handleSeek((e.clientX - rect.left) / rect.width);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') handleSeek(progress + 0.1);
            if (e.key === 'ArrowLeft') handleSeek(progress - 0.1);
          }}
        >
          {STATIC_WAVE_PATTERN.map((h, i) => {
            const filled = i / STATIC_WAVE_PATTERN.length <= progress;
            return (
              <span
                key={i}
                className={`qm-voice-wave-bar ${filled ? 'is-filled' : ''}`}
                style={{ height: `${Math.round(h * 100)}%` }}
              />
            );
          })}
        </div>
        <div className="qm-voice-player-meta">
          <span className="qm-voice-player-label">{label}</span>
          <span className="qm-voice-time tabular">
            {formatAudioSeconds(currentSec)}
            {durationSec > 0 ? ` / ${formatAudioSeconds(durationSec)}` : ''}
          </span>
        </div>
      </div>

      <button
        type="button"
        className="qm-voice-rate-btn tabular"
        aria-label="Oynatma hızı"
        onClick={() => setRateIdx((i) => (i + 1) % PLAYBACK_RATES.length)}
      >
        {PLAYBACK_RATES[rateIdx]}×
      </button>

      {onDelete && (
        <IconButton
          icon="trash"
          size={16}
          label="Sesli notu sil"
          disabled={deleting}
          onClick={() => void handleDelete()}
          data-testid="voice-delete-btn"
        />
      )}
    </div>
  );
}

export interface VoiceNoteControlProps {
  blobId: string | null | undefined;
  onSaveAudio(blob: Blob, durationSec: number): Promise<void> | void;
  onDeleteAudio?: () => Promise<void> | void;
  maxDurationSec?: number;
  title?: string;
  hint?: string;
  compact?: boolean;
  readOnly?: boolean;
}

/**
 * All-in-one Feynman Voice Note control:
 * - Shows VoicePlayer when a voice memo is attached (with optional re-record / delete)
 * - Shows VoiceRecorder when empty (with graceful unsupported / permission-denied Turkish feedback)
 */
export function VoiceNoteControl({
  blobId,
  onSaveAudio,
  onDeleteAudio,
  maxDurationSec = DEFAULT_MAX_SEC,
  title = 'Sesli Not',
  hint = 'Çözümü en fazla 90 saniyede kendi cümlelerinle anlat — sesli tekrar kalıcılığı katlar.',
  compact = false,
  readOnly = false,
}: VoiceNoteControlProps) {
  const [replacing, setReplacing] = useState(false);

  const handleRecorded = async (blob: Blob, durationSec: number) => {
    await onSaveAudio(blob, durationSec);
    setReplacing(false);
  };

  return (
    <div className={`qm-voice-box ${compact ? 'is-compact' : ''}`} data-testid="voice-note-control">
      <div className="qm-voice-box-head">
        <div className="qm-voice-box-title-row">
          <Icon name="mic" size={16} />
          <span className="qm-voice-box-title">{title}</span>
          {hint && <InfoTip text={hint} title={title} size={14} />}
        </div>
        {blobId && !readOnly && !replacing && (
          <Button size="sm" variant="ghost" icon="refresh" onClick={() => setReplacing(true)}>
            Yeniden Kaydet
          </Button>
        )}
        {replacing && (
          <Button size="sm" variant="ghost" onClick={() => setReplacing(false)}>
            Vazgeç
          </Button>
        )}
      </div>

      {blobId && !replacing ? (
        <VoicePlayer
          blobId={blobId}
          label={title}
          compact={compact}
          onDelete={readOnly ? undefined : onDeleteAudio}
        />
      ) : readOnly ? (
        <div className="qm-voice-feedback">Henüz sesli çözüm notu eklenmemiş.</div>
      ) : (
        <VoiceRecorder
          maxDurationSec={maxDurationSec}
          compact={compact}
          onRecorded={handleRecorded}
          buttonLabel={replacing ? 'Yeni Kayıt Başlat' : 'Sesli Çözüm Kaydet'}
        />
      )}
    </div>
  );
}
