# Questmark Brand Identity Guide / Marka Kimlik Kılavuzu (v2.0)

> **Slogan / Tagline:** *"Sorularını işaretle, eksiklerini kitaba dönüştür."*
> **EN:** *"Mark what you miss. Turn gaps into your personal study book."*

---

## 1. Marka Özü / Brand Essence

Questmark, YKS (TYT · AYT · YDT) öğrencileri için geliştirilmiş **%100 yerel (local-first)**, aboneliksiz ve reklamsız bir aktif tekrar, belge tarama ve kişisel soru kitabı atölyesidir.

Görsel dilimiz **editöryel yalınlık** ve **sakin akademik güven** üzerine kuruludur:
- **Taktil kâğıt hissi:** Parlak neonlar veya gürültülü gradyanlar yerine sıcak kâğıt yüzeyi (`#F6F5F1`) ve düşük parlamalı grafit karanlık mod (`#111315`).
- **Geometrik disiplin:** Her simge, aralık ve çizgi kalınlığı matematiksel olarak dengelenmiştir.
- **Sınav odaklı dinginlik:** Uzun çalışma seanslarında gözü yormayan yüksek kontrastlı tipografi ve kontrollü vurgu rengi kullanımı.

---

## 2. Questmark Monogramı & Geometri / Monogram Anatomy

Questmark monogramı iki mimari biçimi tek bir geometride birleştirir:
1. **Kesintili Geometrik `Q` Halkası:** Dış yarıçap `R = 34.5`, iç yarıçap `r = 20.0`, et kalınlığı `14.5` (`100×100` ana ızgara, merkez `(46, 46)`). Sağ-alt çeyrekte `4.2` birimlik paralel negatif boşluk kanalı ile açılır.
2. **Kalem Ucu & Ayraç Kuyruğu (Nib-Bookmark Tail):** Halka kalınlığıyla birebir aynı (`14.5`) genişlikte, `45°` eksende ilerleyen ayraç şeridi. İç uçtaki tam `90°` sivri uç (**kalem ucu / doğrulama odağı**) ile dış uçtaki tam `90°` kırlangıç çentiği (**sayfa ayracı**) paralel simetri oluşturur.

Negatif boşluk kanalı sayesinde monogram hem **iki renkli**, hem **tek renkli (Material You / PDF filigranı)**, hem de **16×16 px favicon** boyutunda şeklini ve okunurluğunu kaybetmez.

### Ana Vektör Dosyaları (`brand/`)

| Dosya | Kullanım Alanı | ViewBox |
|---|---|---|
| `brand/logo-mark.svg` | Açık zeminler (Warm Paper / Beyaz) | `0 0 100 100` |
| `brand/logo-mark-dark.svg` | Koyu zeminler (Deep Graphite) | `0 0 100 100` |
| `brand/logo-mark-mono.svg` | Tek renk baskı, PDF filigranı, `currentColor` UI | `0 0 100 100` |
| `brand/logo-app-tile.svg` | Tam taşmalı uygulama ikonu ana dosyası (Play Store, PWA, macOS) | `0 0 1024 1024` |
| `brand/logo-adaptive-bg.svg` | Android Adaptive Icon arka plan katmanı | `0 0 108 108` |
| `brand/logo-adaptive-fg.svg` | Android Adaptive Icon ön plan (`66dp` güvenli alan içinde) | `0 0 108 108` |
| `brand/logo-adaptive-mono.svg` | Android 13+ Material You temalı monokrom katman | `0 0 108 108` |
| `brand/wordmark-light.svg` | Açık zemin yatay logo + kelime işareti | `0 0 360 72` |
| `brand/wordmark-dark.svg` | Koyu zemin yatay logo + kelime işareti | `0 0 360 72` |
| `brand/splash-mark.svg` | Açılış ekranı ve kapak dikey kilidi | `0 0 420 260` |
| `brand/icon-mask-preview.png` | Circle / Squircle / Rounded / Teardrop / Material You görsel kanıtı | `2320 × 1280` |

---

## 3. Renk Sistemi & WCAG Kontrast Oranları / Color System

Tüm token'lar `web/src/styles/tokens.css` ile birebir senkronizedir.

### Aydınlık Tema — Sıcak Kâğıt (Light — Warm Paper)

| Token | Ad | Hex | Kullanım |
|---|---|---|---|
| `--primary` | Emerald Ink | `#2F7A6B` | Ana marka rengi, birincil eylem, Q halkası |
| `--accent` | Warm Amber | `#C98A1E` | Ayraç vurgusu, rozet ve grafik vurgu |
| `--bg` | Warm Paper | `#F6F5F1` | Sayfa arka planı |
| `--surface` | Pure Card | `#FFFFFF` | Kart ve çalışma yüzeyi |
| `--surface-2` | Paper Tint | `#EFEDE7` | İkincil panel ve alanlar |
| `--border` | Warm Hairline | `#DEDAD0` | İnce ayırıcı çizgiler |
| `--text` | Editorial Graphite | `#1E2227` | Ana gövde ve başlık metni |
| `--text-2` | Slate Ink | `#4E5561` | İkincil açıklamalar |

### Karanlık Tema — Düşük Parlamalı Grafit (Dark — Low-Glare Graphite)

| Token | Ad | Hex | Kullanım |
|---|---|---|---|
| `--primary` | Mint Emerald | `#5DB5A1` | Koyu mod marka ve Q halkası |
| `--accent` | Luminous Amber | `#E0A63F` | Koyu mod ayraç ve vurgu (uygulama ikonu üzerinde de kullanılır) |
| `--bg` | Deep Graphite | `#111315` | Koyu sayfa arka planı (saf siyah `#000` yerine) |
| `--surface` | Charcoal Card | `#181B1E` | Koyu kart yüzeyi |
| `--border` | Graphite Line | `#30363C` | Koyu ayırıcı çizgiler |
| `--text` | Warm Off-White | `#E7E5DF` | Ana metin |
| `--text-2` | Cool Mist | `#B4B9C0` | İkincil metin |

### Doğrulanmış WCAG 2.1 Kontrast Oranları

| Ön Plan / Arka Plan | Hex Çifti | Kontrast | Seviye / Kural |
|---|---|---|---|
| Graphite Ink / Warm Paper | `#1E2227` / `#F6F5F1` | **14.66 : 1** | **AAA** — Gövde ve başlıklar |
| Slate Ink / Warm Paper | `#4E5561` / `#F6F5F1` | **6.88 : 1** | **AA+** — İkincil metin |
| Emerald Ink / Pure White | `#2F7A6B` / `#FFFFFF` | **5.10 : 1** | **AA** — Buton ve link metni |
| Emerald Ink / Warm Paper | `#2F7A6B` / `#F6F5F1` | **4.68 : 1** | **AA** — Başlık, link ve marka işareti |
| Warm Paper / Emerald Tile | `#F6F5F1` / `#2F7A6B` | **4.68 : 1** | **AA** — Uygulama ikonu Q halkası |
| Warm Off-White / Deep Graphite | `#E7E5DF` / `#111315` | **14.78 : 1** | **AAA** — Koyu mod gövde |
| Mint Emerald / Graphite Card | `#5DB5A1` / `#181B1E` | **7.07 : 1** | **AAA** — Koyu mod marka ve aksiyon |
| Luminous Amber / Graphite Card | `#E0A63F` / `#181B1E` | **7.98 : 1** | **AAA** — Koyu mod vurgu ve etiket |
| Warm Amber / Warm Paper | `#C98A1E` / `#F6F5F1` | **2.70 : 1** | **Yalnızca Grafik / Vurgu** — Aydınlık modda küçük gövde metninde kullanılmaz; metin rozetlerinde `--accent-soft` (`#F6EAD2`) üzerine koyu `#1E2227` metin tercih edilir. |

---

## 4. Boşluk Kuralları & Minimum Boyutlar / Clearspace & Sizing

- **Monogram Koruma Alanı (Clearspace):** İşaretin dört kenarında en az **`0.25×` monogram genişliği** kadar boşluk bırakılır (`100` birimlik işaretin dış kenarlarında en az `25` birim).
- **Wordmark Koruma Alanı:** Yatay kilidin çevresinde en az **`0.5×` monogram yüksekliği** boşluk bırakılır.
- **Minimum Boyutlar:**
  - Dijital favicon: **`16 × 16 px`** (zümrüt kare kılıf ile)
  - Arayüz içi bağımsız monogram: **`20 × 20 px`**
  - Yatay wordmark: genişlik en az **`110 px`**
  - Baskı / PDF soru kitabı başlığı: en az **`10 mm`** monogram yüksekliği

---

## 5. Uygulama İkonu Güvenli Alanları / Icon Safe Zones

1. **Android Adaptive Icon (`108dp × 108dp`):**
   - Görünür başlatıcı penceresi: orta `72dp × 72dp`.
   - Kesilmeme garantili güvenli daire: orta **`66dp` çap** (`r = 33.0dp`, merkez `(54, 54)`).
   - Questmark ön planının merkezden en uzak noktaları: halka `26.67dp`, ayraç ucu **`30.25dp`** — güvenli daire içinde **`2.75dp` ek nefes payı** bırakır. Circle, Squircle, Rounded Square, Teardrop ve paralaks efektlerinde **%0 kesilme** garanti edilir.
   - **Android 13+ Material You:** `ic_launcher_monochrome.xml` aynı `108dp` koordinatlarını tek renkli beyaz vektör olarak sunar; `4.2` birimlik negatif kanal sayesinde monokromda ayrım net kalır.
2. **Google Play Store (`512 × 512 px`):**
   - `web/public/icons/play-store-512.png` tam taşmalı, saydamlık içermeyen (opak) kare PNG olarak üretilir; Play Store köşe yuvarlama ve gölgeyi kendisi uygular.
3. **PWA Maskable (`512 × 512 px`):**
   - `web/public/icons/icon-maskable-512.png`, Android `108dp` arka plan + `66dp` güvenli ön plan katmanlarından üretilir.
4. **macOS App Icon (`.icns`):**
   - `scripts/generate-icons.py --macos-only --macos-iconset <dir>`, Apple HIG oranlarına uygun (`%82.4` yumuşak köşeli squircle karo + doğal alt gölge) 10 çözünürlük üretir.

---

## 6. Tipografi Hiyerarşisi / Typography

- **Birincil Arayüz & Wordmark Yazı Tipi:** `Inter` → sistem `SF Pro` / `Roboto` → gömülü `Noto Sans` (PDF baskılar ve Türkçe karakter güvenliği için: `Ç, Ğ, İ, Ö, Ş, Ü, ç, ğ, ı, ö, ş, ü`).
- **Wordmark Ağırlık Dengesi:** **`Quest`** (`700 Bold`, `-0.03em` tracking) + **`mark`** (`500 Medium`, `-0.03em` tracking, Emerald Ink).
- **Ölçek (`tokens.css`):**
  - `Display / Kapak`: `34px` (`--fs-2xl`), Bold, `-0.03em`
  - `Ekran Başlığı`: `26px` (`--fs-xl`), Bold, `-0.025em`
  - `Bölüm / Kart Başlığı`: `20px` (`--fs-l`), Semibold, `-0.015em`
  - `Gövde Metni`: `16px` (`--fs-m`), Regular, `1.55` satır aralığı
  - `Meta / Rozet / Alt Bilgi`: `12px–14px` (`--fs-xs`, `--fs-s`), Medium

---

## 7. Yapılacaklar & Yapılmayacaklar / Do's & Don'ts

### Yapılacaklar (Do)
- Açık kâğıt zeminlerde `logo-mark.svg` / `wordmark-light.svg`, koyu grafit zeminlerde `logo-mark-dark.svg` / `wordmark-dark.svg` kullanın.
- PDF kitap kapakları ve tek renkli filigranlarda `logo-mark-mono.svg` kullanın.
- İkon üretimi gerektiğinde daima `brand/` altındaki ana SVG'lerden `scripts/generate-icons.py` ile render alın.

### Yapılmayacaklar (Don't)
- Monogramı orantısız esnetmeyin, döndürmeyin veya ayraç açısını (`45°`) değiştirmeyin.
- Q halkası ile ayraç arasındaki `4.2` birimlik negatif boşluk kanalını kapatmayın.
- Düz monogramın üzerine ağır gölge (drop shadow), dış parlama (outer glow) veya çok renkli gökkuşağı gradyan eklemeyin.
- Google Play `512×512` görseline manuel yuvarlatılmış köşe veya beyaz çerçeve koymayın.
- Aydınlık modda Warm Amber (`#C98A1E`) rengini uzun gövde metni olarak kullanmayın.

---

## 8. İkon Yeniden Üretim Komutları / Regeneration

```bash
# Yalnızca web / PWA / Play Store ikonları + maske görsel kanıtı
python3 scripts/generate-icons.py --web-only --preview

# Yalnızca Android mipmap PNG + VectorDrawable adaptive XML'ler (Material You dahil)
python3 scripts/generate-icons.py --android-only

# Yalnızca macOS .iconset (iconutil -c icns için)
python3 scripts/generate-icons.py --macos-only --macos-iconset /tmp/AppIcon.iconset

# Web + Android birlikte (build-android.sh varsayılanı)
python3 scripts/generate-icons.py
```
