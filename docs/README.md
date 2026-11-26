# Questmark

**Questmark**, YKS (TYT / AYT / YDT) öğrencileri için geliştirilmiş **%100 yerel (local-first)**, aboneliksiz ve reklamsız aktif tekrar & hata defteri uygulamasıdır.

## Temel Modüller

1. **Tekrar Stüdyosu**: FSRS aralıklı tekrar algoritması, **Kör Nokta** (sahte kavrama yakalayıcı) kontrolleri, kart kaydırma (swipe) fiziği, A–E hızlı şık kontrolü ve kart üzeri karalama tahtası.
2. **Hızlı Soru Ekleme & Belge Tarayıcı**: Yapışkan deneme metadatası ile saniyeler içinde kayıt, 4-köşe perspektif düzeltmeli belge tarayıcı, gölge temizleme / uyarlamalı siyah-beyaz filtreler, tek sayfadan çoklu soru bölme ve PDF deneme kırpıcı.
3. **Soru Kasası & Analiz**: Türkçe duyarsız hızlı arama, çoklu filtreleme, deneme net takibi ve konu bazlı Zayıf Halka matrisi.
4. **Sokratik AI Rehberi**: Cevabı doğrudan vermeyen 4 aşamalı kademeli ipucu akışı (Gemini, OpenAI, Anthropic, OpenRouter, Ollama / özel uç nokta + çevrimdışı rehber).
5. **Kitap Atölyesi**: Gömülü Türkçe Unicode yazı tipli, baskıya hazır ÖSYM 2-sütun veya Çalışma 1-sütun kişisel PDF soru kitapçıkları.
6. **`.qmark` Taşınabilir Yedekleme**: Tek dosya ZIP arşiviyle Android ⇄ macOS Masaüstü arasında bulutsuz senkronizasyon.

## Geliştirme

```bash
source scripts/env.sh
cd web
pnpm install
pnpm dev
```

Doğrulama komutları:

```bash
source scripts/env.sh
cd web
pnpm typecheck && pnpm test && pnpm build
```

Detaylı mimari ve paketleme (Android `.apk` / macOS `.app`) bilgileri için `docs/` klasörüne bakın.
