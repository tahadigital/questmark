# Questmark — YKS Aktif Tekrar & Hata Defteri

Yerel-öncelikli (local-first) Android, macOS ve Web/PWA YKS çalışma uygulaması.

- Web çekirdeği: `web/` (TypeScript + React 18 + Vite 5 + Dexie 4)
- Android uygulaması: `android/` (Kotlin WebView kabuğu)
- macOS uygulaması: `macos/` (Swift WKWebView uygulaması)
- Dokümantasyon: `docs/README.md`

## Hızlı Başlangıç

```bash
source scripts/env.sh
cd web
pnpm install
pnpm typecheck && pnpm test && pnpm build
```
