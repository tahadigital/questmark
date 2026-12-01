# Questmark Gizlilik Politikası / Privacy Policy

**Son Güncelleme / Last Updated:** 2026-12-02  
**Uygulama / Application:** Questmark (`com.questmark.app`)  
**Geliştirici / Developer:** Taha Yasin Altaş  
**Resmî Web Sitesi / Official Website:** `https://questmark.pages.dev` (Yedek / Backup: `https://questmark.mavie.workers.dev`)  
**Gizlilik Politikası URL / Privacy Policy URL:** `https://questmark.pages.dev/privacy.html`  
**Geliştirici İletişim / Developer Contact:** `tahayasinaltas25@gmail.com`

---

## TÜRKÇE — GİZLİLİK POLİTİKASI

### 1. Özet: %100 Yerel (Local-First) Yaklaşım
Questmark, kullanıcı gizliliğini temel ilke olarak benimser. Uygulamanın temel çalışma stüdyosu **hesap oluşturma gerektirmez**, **kişisel çalışma verilerinizi geliştirici sunucularına göndermez**, **reklam göstermez** ve **üçüncü taraf analitik veya izleme SDK'sı içermez**. İsteğe bağlı Açık Beta Topluluk alanında gönüllü paylaştığınız gönderiler herkese açık olarak yayımlanır.

### 2. Cihazınızda Saklanan Veriler
Questmark'ta oluşturduğunuz tüm kişisel çalışma içerikleri yalnızca kendi cihazınızdaki yerel veritabanında (`IndexedDB`) saklanır:
- Taradığınız veya içe aktardığınız soru görselleri ve kırpılmış PDF sayfaları
- Ders, konu, kaynak, deneme neti, hata türü ve "Altın Kural" notları
- FSRS tekrar geçmişi, Kör Nokta sonuçları, Mini Deneme, Instants mini oyun ve odak kronometresi kayıtları
- İsteğe bağlı olarak kaydettiğiniz sesli anlatım notları (cihaz içi ses kayıtları)
- Uygulama tema, hedef net, OBP ve çalışma süresi tercihleri

Bu yerel verilere Questmark geliştiricisinin erişimi yoktur.

### 3. İsteğe Bağlı Açık Beta Topluluk Alanı (`https://questmark.pages.dev/topluluk`)
Questmark, öğrencilerin hesap açmadan YKS stratejisi, soru ve PDF ders notu paylaşabilmesi için isteğe bağlı bir Açık Beta Topluluk alanı sunar:
- **Gönüllü herkese açık paylaşım:** Yalnızca kendiniz gönderdiğiniz başlık, metin, isteğe bağlı takma ad, yorum ve ek PDF/görsel dosyaları Cloudflare D1 / KV altyapısında saklanır ve diğer ziyaretçilere açık görünür.
- **Hesap ve kimlik bilgisi gerekmez:** Üyelik, e-posta veya telefon numarası istenmez. Gönderilerinizde kişisel kimlik bilgisi paylaşmayınız.
- **Silme anahtarı & moderasyon:** Oluşturduğunuz her paylaşım için yalnızca cihazınızda/tarayıcınızda saklanan bir silme anahtarı (`deleteToken`) üretilir (sunucuda yalnızca SHA-256 özeti tutulur). Paylaşımınızı istediğiniz zaman silebilir veya moderasyon için `tahayasinaltas25@gmail.com` adresine yazabilirsiniz.
- **Spam koruması:** Ham IP adresi saklanmadan, tek yönlü kriptografik özet yalnızca hız sınırı ve tekrarlı bildirim engelleme amacıyla geçici olarak (en fazla 24 saat) tutulur. Reklam veya izleme çerezi kullanılmaz.

### 4. İzinlerin Kullanım Amacı
- **Kamera (`CAMERA`):** Yalnızca siz soru taramak veya fotoğraf çekmek istediğinizde cihaz içi belge tarayıcı ve hızlı soru ekleme ekranları tarafından kullanılır. Görüntüler tamamen cihaz içinde işlenir.
- **Mikrofon (`RECORD_AUDIO`):** Yalnızca bir soruya sesli çözüm notu kaydetmek için kayıt düğmesine dokunduğunuzda kullanılır. Ses dosyaları cihaz içi yerel veritabanında saklanır ve hiçbir sunucuya yüklenmez.
- **İnternet (`INTERNET`):** Uygulamanın temel çalışma akışı %100 çevrimdışı çalışır. İnternet izni yalnızca isteğe bağlı **Sokratik AI Rehberi** (kendi API anahtarınızla doğrudan seçtiğiniz sağlayıcıya istek) ve isteğe bağlı **Açık Beta Topluluk** özelliği kullanıldığında devreye girer.
- **Titreşim (`VIBRATE`):** Tekrar kartlarında, Instants mini oyunlarında ve mini denemelerde hafif dokunsal geri bildirim sağlamak için kullanılır.

### 5. İsteğe Bağlı Sokratik AI Rehberi (Kendi Anahtarınla — BYOK)
Sokratik AI özelliğini etkinleştirmeyi seçerseniz:
- Girdiğiniz API anahtarı yalnızca cihazınızdaki yerel depolamada tutulur.
- İpucu istediğinizde ilgili soru görüntüsü veya metni, geliştirici sunucularından geçmeden **doğrudan** sizin seçtiğiniz sağlayıcıya (Google Gemini, OpenAI, Anthropic, OpenRouter veya kendi yerel Ollama/özel sunucunuz) iletilir.
- Bu isteklere ilgili sağlayıcının kendi gizlilik politikası uygulanır. AI özelliğini hiç kullanmadan Questmark'ın tüm temel özelliklerinden tamamen çevrimdışı yararlanabilirsiniz.

### 6. Veri Paylaşımı, Yedekleme ve Silme
- **Üçüncü taraflarla satış/reklam paylaşımı yok:** Questmark kullanıcı verilerini satmaz, kiralamaz veya reklam/analitik ağlarıyla paylaşmaz.
- **Kullanıcı kontrollü yedekleme:** Dışa aktardığınız `.qmark` yedek dosyaları ve ürettiğiniz PDF soru kitapçıkları yalnızca sizin seçtiğiniz konumda (dosya sistemi veya paylaşım menüsü) oluşturulur.
- **Veri silme:** Uygulama içindeki **Ayarlar → Veriler → Tüm Verileri Temizle** seçeneğiyle veya uygulamayı cihazınızdan kaldırarak tüm yerel verilerinizi kalıcı olarak silebilirsiniz.

### 7. Çocukların ve Öğrencilerin Gizliliği (KVKK & Google Play)
Questmark herhangi bir kişisel kimlik bilgisi, konum, rehber, cihaz reklam kimliği veya kullanıcı profili toplamaz. Öğrencilerin güvenle çalışabilmesi için tasarlanmıştır.

### 8. Değişiklikler ve İletişim
Bu politika güncellendiğinde en güncel sürüm `https://questmark.pages.dev/privacy.html` adresinde yayımlanır. Sorularınız veya topluluk moderasyonu talepleriniz için geliştirici **Taha Yasin Altaş** ile `tahayasinaltas25@gmail.com` adresinden iletişime geçebilirsiniz.

---

## ENGLISH — PRIVACY POLICY

### 1. Summary: 100% Local-First Design
Questmark is built on privacy by design. The core study studio **requires no user account**, **sends zero personal study records to developer servers**, **displays no ads**, and **contains no third-party analytics, crash-reporting, or tracking SDKs**. Posts voluntarily submitted to the optional Open Beta Community Hub are publicly visible.

### 2. Data Stored Locally on Your Device
All personal study content you create stays exclusively in local storage (`IndexedDB`) on your device:
- Captured question photos, scanned pages, and cropped PDF regions
- Subject/topic tags, exam scores, error categories, and Golden Rules notes
- FSRS spaced-repetition logs, Blind-Spot verification history, Mini-Exam records, Instants scores, and focus sessions
- Optional voice self-explanation recordings (stored locally as audio blobs)
- App theme, target score, OBP, and study preferences

The developer has no access to your local study data.

### 3. Optional Open Beta Community Hub (`https://questmark.pages.dev/topluluk`)
Questmark provides an optional, account-free Open Beta Community Hub where students can share study blogs, questions, images, and PDF notes:
- **Voluntary public sharing:** Only content you explicitly submit (title, body, optional nickname, comments, and attached PDF/image files) is stored on Cloudflare D1 / KV and shown publicly to other visitors.
- **No accounts or PII:** No sign-up, email, or phone number is collected. Please avoid posting personally identifiable information.
- **Creator deletion & moderation:** Creating a post issues a random local `deleteToken` saved only in your browser/device (the server stores only its SHA-256 hash) so you can remove your post anytime. Contact `tahayasinaltas25@gmail.com` for moderation requests.
- **Anti-abuse rate limiting:** A non-reversible cryptographic hash of the requester IP (never the raw IP) is stored transiently for up to 24 hours solely for anti-spam rate limiting and duplicate report prevention. No advertising or tracking cookies are set.

### 4. Device Permissions
- **Camera (`CAMERA`):** Used solely when you actively scan a test page or capture a question photo. All perspective correction and image cleanup run 100% on-device.
- **Microphone (`RECORD_AUDIO`):** Used solely when you explicitly tap Record to attach an audio self-explanation note to a question. Recordings remain on your device and are never uploaded.
- **Internet (`INTERNET`):** Core study functionality works 100% offline. Network access is used exclusively if you opt in to the optional **BYOK Socratic AI Tutor** or open the optional **Open Beta Community Hub**.
- **Vibration (`VIBRATE`):** Used for subtle haptic feedback during card swipes, Instants mini-games, and mini-exams.

### 5. Optional BYOK Socratic AI Tutor
If you choose to configure an AI provider in Settings:
- Your API key is stored locally on your device only.
- When you request a hint, the prompt/image is sent **directly** from your device to the provider you chose (Google Gemini, OpenAI, Anthropic, OpenRouter, or a self-hosted Ollama/custom endpoint), bypassing any Questmark server.
- Requests sent to an external AI provider are governed by that provider's privacy policy. You can use Questmark entirely offline without configuring any AI key.

### 6. Data Sharing, Export & Deletion
- **No third-party data sales:** We never sell, rent, or transfer your data to advertisers or analytics SDKs.
- **User-controlled exports:** `.qmark` backup archives, PNG study cards, and printable PDF books are generated locally on-device and saved/shared only where you choose.
- **Data deletion:** You can permanently erase all local stored data at any time via **Settings → Data → Clear All Data** or by uninstalling the app.

### 7. Student & Youth Privacy
Questmark collects no personally identifiable information, advertising IDs, location data, or behavioral telemetry, making it safe for high-school and university-prep students.

### 8. Policy Updates & Contact
Updates are published at `https://questmark.pages.dev/privacy.html`. For privacy or moderation inquiries, contact developer **Taha Yasin Altaş** at `tahayasinaltas25@gmail.com`.
