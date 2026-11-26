import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../../core/db/db';
import { norm } from '../../core/db/query';
import { Denemeler } from '../../core/db/repos';
import { toast } from '../../core/events';
import { EXAM_LIST } from '../../core/taxonomy/labels';
import { formatTrDate, todayIso } from '../../core/time';
import type { Deneme, Exam } from '../../core/types';
import { Badge, Button, Chip, Icon, SegmentedControl, TextField } from '../../ui';
import { PublisherCombo } from './PublisherCombo';

export interface DenemePickerProps {
  exam: Exam;
  denemeId: string | null;
  onSelect(deneme: Deneme | null, suggestedQuestionNo?: number | null): void;
  compact?: boolean;
}

/**
 * Find an existing deneme matching a proposed name via Turkish-insensitive normalization
 * (e.g. "ozdebir tyt tg 4" === "Özdebir TYT TG-4" or shared publisher + same number tokens).
 */
export function findDuplicateDeneme(
  candidateName: string,
  candidateExam: Exam,
  existing: readonly Deneme[],
): Deneme | null {
  const clean = norm(candidateName).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  for (const d of existing) {
    const existingClean = norm(d.name).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (existingClean === clean) return d;
  }

  // Fuzzy dedupe: same exam + first word (publisher) + identical numeric tokens ("ozdebir 4" vs "Özdebir TYT TG-4")
  const tokens = clean.split(' ').filter(Boolean);
  const nums = tokens.filter((t) => /^\d+$/.test(t));
  if (tokens.length >= 2 && nums.length > 0) {
    const firstTok = tokens[0];
    for (const d of existing) {
      if (d.exam !== candidateExam) continue;
      const eClean = norm(d.name).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
      const eTokens = eClean.split(' ').filter(Boolean);
      const eNums = eTokens.filter((t) => /^\d+$/.test(t));
      if (
        eTokens.includes(firstTok) &&
        eNums.length === nums.length &&
        eNums.every((n, i) => n === nums[i])
      ) {
        return d;
      }
    }
  }

  return null;
}

async function computeNextQuestionNo(denemeId: string): Promise<number> {
  try {
    const rows = await db.questions.where('denemeId').equals(denemeId).toArray();
    let maxNo = 0;
    for (const r of rows) {
      if (r.deletedAt === null && r.questionNo != null && r.questionNo > maxNo) {
        maxNo = r.questionNo;
      }
    }
    return maxNo + 1;
  } catch {
    return 1;
  }
}

export function DenemePicker({ exam, denemeId, onSelect, compact = false }: DenemePickerProps) {
  const denemeler = useLiveQuery(() => Denemeler.list(), []) ?? [];
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');

  // Inline create form state (§14-A10 smart naming: Publisher + Exam + Code)
  const [publisher, setPublisher] = useState('');
  const [newExam, setNewExam] = useState<Exam>(exam);
  const [code, setCode] = useState('');
  const [customName, setCustomName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [date, setDate] = useState(() => todayIso());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!creating) {
      setNewExam(exam);
    }
  }, [exam, creating]);

  const composedName = useMemo(() => {
    if (nameEdited) return customName;
    const parts = [publisher.trim(), newExam, code.trim()].filter(Boolean);
    return parts.join(' ');
  }, [publisher, newExam, code, customName, nameEdited]);

  const duplicate = useMemo(
    () => (creating ? findDuplicateDeneme(composedName, newExam, denemeler) : null),
    [creating, composedName, newExam, denemeler],
  );

  const selectedDeneme = useMemo(
    () => denemeler.find((d) => d.id === denemeId) ?? null,
    [denemeler, denemeId],
  );

  const filteredDenemeler = useMemo(() => {
    const q = norm(search);
    const list = q
      ? denemeler.filter(
          (d) =>
            norm(d.name).includes(q) ||
            norm(d.publisher ?? '').includes(q) ||
            norm(d.exam).includes(q),
        )
      : denemeler;
    // Prioritize same exam first, then most recent
    return [...list].sort((a, b) => {
      const aMatch = a.exam === exam ? 0 : 1;
      const bMatch = b.exam === exam ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
    });
  }, [denemeler, search, exam]);

  const handlePickExisting = async (d: Deneme | null) => {
    if (!d) {
      onSelect(null, null);
      return;
    }
    const nextNo = await computeNextQuestionNo(d.id);
    onSelect(d, nextNo);
    setCreating(false);
    setSearch('');
  };

  const handleCreate = async () => {
    const finalName = composedName.trim();
    if (!finalName) {
      toast('Deneme adı veya yayınevi girin.', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await Denemeler.create({
        name: finalName,
        publisher: publisher.trim() || null,
        date: date || todayIso(),
        exam: newExam,
      });
      toast(`Deneme oluşturuldu: ${created.name}`, 'success');
      setCreating(false);
      setPublisher('');
      setCode('');
      setCustomName('');
      setNameEdited(false);
      onSelect(created, 1);
    } catch (err) {
      console.error('[DenemePicker] create failed:', err);
      toast('Deneme oluşturulamadı.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="qm-deneme-picker">
      <div className="qm-deneme-header">
        <span className="qm-field-label">Deneme</span>
        <button
          type="button"
          className="qm-link-btn"
          onClick={() => {
            setCreating((prev) => !prev);
            setNewExam(exam);
          }}
        >
          <Icon name={creating ? 'x' : 'plus'} size={14} />
          <span>{creating ? 'Kapat' : 'Yeni Deneme'}</span>
        </button>
      </div>

      {/* Selected or quick-pick recent denemeler */}
      {!creating && (
        <>
          {denemeler.length > 4 && !compact && (
            <div className="qm-deneme-search">
              <Icon name="search" size={15} className="qm-deneme-search-icon" />
              <input
                type="text"
                className="qm-input qm-deneme-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Kayıtlı denemelerde ara..."
                aria-label="Kayıtlı denemelerde ara"
              />
            </div>
          )}

          <div className="qm-chip-group qm-deneme-chips">
            <Chip selected={denemeId === null} onClick={() => handlePickExisting(null)}>
              Denemesiz
            </Chip>
            {filteredDenemeler.slice(0, search ? 12 : 6).map((d) => (
              <Chip
                key={d.id}
                selected={d.id === denemeId}
                tone="info"
                onClick={() => handlePickExisting(d)}
              >
                <span>{d.name}</span>
                <span className="qm-deneme-chip-date">{formatTrDate(d.date)}</span>
              </Chip>
            ))}
          </div>

          {selectedDeneme && (
            <div className="qm-deneme-selected-meta">
              <Badge tone="info">{selectedDeneme.exam}</Badge>
              <span>{selectedDeneme.name}</span>
              <span className="qm-deneme-selected-date">{formatTrDate(selectedDeneme.date)}</span>
            </div>
          )}
        </>
      )}

      {/* Smart inline deneme creator (§14-A10) */}
      {creating && (
        <div className="qm-deneme-create-box">
          <PublisherCombo
            label="Yayınevi"
            value={publisher}
            onChange={(val) => {
              setPublisher(val);
              if (!nameEdited) {
                setCustomName('');
              }
            }}
            placeholder="Özdebir, 3D, Bilgi Sarmal..."
          />

          <div className="qm-deneme-row-2">
            <div className="qm-field">
              <span className="qm-field-label">Sınav</span>
              <SegmentedControl<Exam>
                fullWidth
                value={newExam}
                options={EXAM_LIST.map((e) => ({ value: e, label: e }))}
                onChange={setNewExam}
                ariaLabel="Deneme sınav türü"
              />
            </div>

            <TextField
              label="Kod / Sayı"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setNameEdited(false);
              }}
              placeholder="örn. TG-4, Deneme 5"
            />
          </div>

          <div className="qm-deneme-row-2">
            <TextField
              label="Deneme Adı"
              value={composedName}
              onChange={(e) => {
                setCustomName(e.target.value);
                setNameEdited(true);
              }}
              placeholder="örn. Özdebir TYT TG-4"
            />
            <TextField
              label="Tarih"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          {duplicate && (
            <div className="qm-deneme-dup-banner" role="alert">
              <div className="qm-deneme-dup-text">
                <Icon name="alert" size={16} />
                <span>
                  Benzer deneme zaten kayıtlı: <strong>{duplicate.name}</strong> (
                  {formatTrDate(duplicate.date)})
                </span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handlePickExisting(duplicate)}
              >
                Mevcut denemeyi seç
              </Button>
            </div>
          )}

          <div className="qm-deneme-create-actions">
            <Button variant="ghost" size="sm" onClick={() => setCreating(false)}>
              Vazgeç
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="check"
              loading={saving}
              disabled={!composedName.trim()}
              onClick={handleCreate}
            >
              Denemeyi Oluştur ve Seç
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
