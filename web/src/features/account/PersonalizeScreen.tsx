import { updateSettings, useSettings } from '../../core/settings';
import { playSound, setSoundEnabledCache, triggerHaptic } from '../../core/sound';
import {
  Button,
  Card,
  Icon,
  InfoTip,
  PageHeader,
  SegmentedControl,
  Switch,
  TextField,
} from '../../ui';
import './account.css';

type AccentId = 'teal' | 'indigo' | 'amber' | 'violet' | 'rose';
type MotionLevel = 'full' | 'reduced' | 'off';
type TextSize = 'm' | 'l';

const AVATAR_CHOICES = [
  '🎯',
  '🚀',
  '⚡',
  '🔥',
  '📚',
  '🧠',
  '✨',
  '🏆',
  '🦉',
  '🎨',
  '🌟',
  '💎',
] as const;

const ACCENT_SWATCHES: ReadonlyArray<{ id: AccentId; label: string; hex: string }> = [
  { id: 'teal', label: 'Zümrüt', hex: '#0D9488' },
  { id: 'indigo', label: 'Çivit', hex: '#4F46E5' },
  { id: 'amber', label: 'Kehribar', hex: '#D97706' },
  { id: 'violet', label: 'Mor', hex: '#7C3AED' },
  { id: 'rose', label: 'Mercan', hex: '#E11D48' },
];

const DEFAULT_PROFILE = { name: 'Öğrenci', avatar: '🎯' };
const DEFAULT_PERSONALIZATION = {
  accent: 'teal' as AccentId,
  motion: 'full' as MotionLevel,
  colorfulBackgrounds: true,
  textSize: 'm' as TextSize,
  soundEffects: true,
};

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ÖG';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return `${parts[0][0]}${parts[1][0]}`.toLocaleUpperCase('tr-TR');
}

export function PersonalizeScreen(): JSX.Element {
  const settings = useSettings();
  const profile = settings.profile ?? DEFAULT_PROFILE;
  const pers = {
    ...DEFAULT_PERSONALIZATION,
    ...(settings.personalization ?? {}),
  };

  const activeSwatch = ACCENT_SWATCHES.find((s) => s.id === pers.accent) ?? ACCENT_SWATCHES[0];
  const initials = initialsFromName(profile.name);

  const patchProfile = (patch: Partial<{ name: string; avatar: string }>) => {
    void updateSettings({
      profile: {
        ...profile,
        ...patch,
      },
    });
  };

  const patchPersonalization = (
    patch: Partial<{
      accent: AccentId;
      motion: MotionLevel;
      colorfulBackgrounds: boolean;
      textSize: TextSize;
      soundEffects: boolean;
    }>,
  ) => {
    const next = { ...pers, ...patch };
    const reduceMotion =
      next.motion === 'off' ? true : next.motion === 'reduced' ? true : 'system';
    if (patch.soundEffects !== undefined) {
      setSoundEnabledCache(patch.soundEffects);
    }
    void updateSettings({
      personalization: next,
      reduceMotion,
    });
  };

  const handleToggleSound = (enabled: boolean) => {
    patchPersonalization({ soundEffects: enabled });
    if (enabled) {
      playSound('pop', { force: true });
      triggerHaptic('light');
    }
  };

  const handlePreviewSound = () => {
    playSound('correct', { combo: 2, force: true });
    triggerHaptic('success');
  };

  const previewBg = pers.colorfulBackgrounds
    ? `color-mix(in srgb, ${activeSwatch.hex} 14%, var(--section-surface, var(--surface)))`
    : 'var(--surface)';

  return (
    <div className="qm-page qm-acc-page" data-testid="personalize-screen">
      <PageHeader
        title="Kişiselleştir"
        back="#/account"
        info="Tema, vurgu rengi, ses efektleri, hareket düzeyi, renkli arka plan ve profil tercihlerin anında uygulanır."
      />

      {/* Live Preview */}
      <section
        className="qm-pers-preview qm-pop-in"
        style={{
          ['--preview-accent' as string]: activeSwatch.hex,
          ['--preview-bg' as string]: previewBg,
          fontSize: pers.textSize === 'l' ? '1.08rem' : '1rem',
        }}
        aria-label="Canlı Önizleme"
        data-testid="personalize-preview"
      >
        <div className="qm-pers-preview-top">
          <div className="qm-pers-preview-avatar">{profile.avatar || '🎯'}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontWeight: 800,
                color: 'var(--text)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {profile.name.trim() || DEFAULT_PROFILE.name}
            </div>
            <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text-2)' }}>
              {activeSwatch.label} ·{' '}
              {pers.motion === 'full' ? 'Tam' : pers.motion === 'reduced' ? 'Az' : 'Kapalı'}
            </div>
          </div>
          <InfoTip text="Yaptığın seçimler uygulama genelinde anında görünür." size={15} />
        </div>
        <div className="qm-pers-preview-chips">
          <span className="qm-pers-preview-btn">Başla</span>
          <span className="qm-pers-preview-chip">
            {pers.colorfulBackgrounds ? 'Renkli' : 'Sade'}
          </span>
          <span className="qm-pers-preview-chip">
            {pers.soundEffects ? 'Ses Açık' : 'Sessiz'}
          </span>
          <span className="qm-pers-preview-chip">
            {pers.textSize === 'l' ? 'Büyük' : 'Normal'}
          </span>
        </div>
      </section>

      {/* Appearance: Theme, Accent, Colorful Backgrounds, Text Size */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Görünüm</h2>
              <InfoTip text="Tema, vurgu rengi, sayfa arka plan renkleri ve yazı boyutu." size={15} />
            </div>
          </div>

          <div className="qm-field" data-testid="personalize-theme">
            <span className="qm-field-label">Tema</span>
            <SegmentedControl
              ariaLabel="Tema seçimi"
              fullWidth
              value={settings.theme}
              options={[
                { value: 'system', label: 'Sistem' },
                { value: 'light', label: 'Aydınlık' },
                { value: 'dark', label: 'Karanlık' },
              ]}
              onChange={(theme) => {
                playSound('tap');
                void updateSettings({ theme });
              }}
            />
          </div>

          <div className="qm-field">
            <span className="qm-field-label">Vurgu Rengi</span>
            <div
              className="qm-pers-swatches"
              role="radiogroup"
              aria-label="Vurgu rengi"
              data-testid="personalize-accent-picker"
            >
              {ACCENT_SWATCHES.map((swatch) => {
                const selected = pers.accent === swatch.id;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`qm-pers-swatch qm-press ${selected ? 'selected' : ''}`}
                    style={{ ['--swatch-hex' as string]: swatch.hex }}
                    onClick={() => {
                      playSound('tap');
                      triggerHaptic('light');
                      patchPersonalization({ accent: swatch.id });
                    }}
                    data-testid={`accent-swatch-${swatch.id}`}
                  >
                    <span className="qm-pers-swatch-dot">
                      {selected && <Icon name="check" size={16} />}
                    </span>
                    <span>{swatch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
            data-testid="personalize-colorful-switch"
          >
            <div style={{ flex: 1 }}>
              <Switch
                label="Renkli Arka Plan"
                checked={pers.colorfulBackgrounds}
                onChange={(colorfulBackgrounds) => {
                  playSound('tap');
                  patchPersonalization({ colorfulBackgrounds });
                }}
              />
            </div>
            <InfoTip
              text="Açıkken her bölüm kendi renk tonunu taşır; kapalıyken nötr zemin kullanılır."
              size={15}
            />
          </div>

          <div className="qm-field" data-testid="personalize-text-size">
            <span className="qm-field-label">Yazı Boyutu</span>
            <SegmentedControl<TextSize>
              ariaLabel="Yazı boyutu"
              fullWidth
              value={pers.textSize}
              options={[
                { value: 'm', label: 'Normal' },
                { value: 'l', label: 'Büyük' },
              ]}
              onChange={(textSize) => {
                playSound('tap');
                patchPersonalization({ textSize });
              }}
            />
          </div>
        </div>
      </Card>

      {/* Motion & Sound */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Hareket &amp; Ses</h2>
              <InfoTip
                text="Animasyon yoğunluğunu ve doğru cevap, kombo, görev tamamlama ses efektlerini ayarla."
                size={15}
              />
            </div>
          </div>

          <div className="qm-pers-sound-row" data-testid="personalize-sound-switch">
            <div style={{ flex: 1, minWidth: 160 }}>
              <Switch
                label="Ses Efektleri"
                checked={pers.soundEffects}
                onChange={handleToggleSound}
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="volume"
              onClick={handlePreviewSound}
              data-testid="personalize-sound-preview"
            >
              Dene
            </Button>
          </div>

          <div className="qm-field" data-testid="personalize-motion">
            <span className="qm-field-label">Animasyon</span>
            <SegmentedControl<MotionLevel>
              ariaLabel="Animasyon düzeyi"
              fullWidth
              value={pers.motion}
              options={[
                { value: 'full', label: 'Tam' },
                { value: 'reduced', label: 'Az' },
                { value: 'off', label: 'Kapalı' },
              ]}
              onChange={(motion) => {
                playSound('tap');
                patchPersonalization({ motion });
              }}
            />
          </div>
        </div>
      </Card>

      {/* Profile: Name & Avatar */}
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="qm-set-card-head">
            <div className="qm-set-card-title">
              <h2>Profil</h2>
              <InfoTip text="İsim ve avatar yalnızca bu cihazda saklanır." size={15} />
            </div>
          </div>

          <TextField
            type="text"
            label="İsim"
            maxLength={24}
            value={profile.name}
            placeholder="Öğrenci"
            data-testid="personalize-name-input"
            onChange={(e) => patchProfile({ name: e.target.value })}
          />

          <div className="qm-field">
            <span className="qm-field-label">Avatar</span>
            <div
              className="qm-pers-avatar-grid"
              role="radiogroup"
              aria-label="Avatar seçimi"
              data-testid="personalize-avatar-picker"
            >
              {AVATAR_CHOICES.map((emoji) => {
                const selected = profile.avatar === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`qm-pers-avatar-btn qm-press ${selected ? 'selected' : ''}`}
                    onClick={() => {
                      playSound('tap');
                      triggerHaptic('light');
                      patchProfile({ avatar: emoji });
                    }}
                  >
                    {emoji}
                  </button>
                );
              })}
              <button
                type="button"
                role="radio"
                aria-checked={profile.avatar === initials}
                className={`qm-pers-avatar-btn qm-press ${profile.avatar === initials ? 'selected' : ''}`}
                style={{ fontSize: 15 }}
                onClick={() => {
                  playSound('tap');
                  triggerHaptic('light');
                  patchProfile({ avatar: initials });
                }}
                aria-label="Baş harfler"
              >
                {initials}
              </button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
