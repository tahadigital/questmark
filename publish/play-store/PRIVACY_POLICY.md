# Questmark Gizlilik Politikası / Privacy Policy

**Son Güncelleme / Last Updated:** 2026-11-30  
**Uygulama / Application:** Questmark (`com.questmark.app`)  
**Geliştirici İletişim / Developer Contact:** `privacy@questmark.app` *(yayınlamadan önce aktif destek e-posta adresinizle güncelleyin)*

---

## TÜRKÇE — GİZLİLİK POLİTİKASI

### 1. Özet: %100 Yerel (Local-First) Yaklaşım
Questmark, kullanıcı gizliliğini temel ilke olarak benimser. Uygulama **hesap oluşturma gerektirmez**, **kişisel verilerinizi geliştirici sunucularına göndermez**, **reklam göstermez** ve **üçüncü taraf analitik veya izleme SDK'sı içermez**.

### 2. Cihazınızda Saklanan Veriler
Questmark'ta oluşturduğunuz tüm içerikler yalnızca kendi cihazınızdaki yerel veritabanında (`IndexedDB`) saklanır:
- Taradığınız veya içe aktardığınız soru görselleri ve kırpılmış PDF sayfaları
- Ders, konu, kaynak, deneme neti, hata türü ve "Altın Kural" notları
- FSRS tekrar geçmişi, Kör Nokta sonuçları ve Mini Deneme kayıtları
- İsteğe bağlı olarak kaydettiğiniz sesli anlatım notları (cihaz içi ses kayıtları)
- Uygulama tema ve çalışma hedefi tercihleri

Bu verilere Questmark geliştiricilerinin erişimi yoktur.

### 3. İzinlerin Kullanım Amacı
- **Kamera (`CAMERA`):** Yalnızca siz soru taramak veya fotoğraf çekmek istediğinizde cihaz içi belge tarayıcı ve hızlı soru ekleme ekranları tarafından kullanılır. Görüntüler tamamen cihaz içinde işlenir.
- **Mikrofon (`RECORD_AUDIO`):** Yalnızca bir soruya sesli çözüm notu kaydetmek için kayıt düğmesine dokunduğunuzda kullanılır. Ses dosyaları cihaz içi yerel veritabanında saklanır ve hiçbir sunucuya yüklenmez.
- **İnternet (`INTERNET`):** Uygulama varsayılan olarak %100 çevrimdışı çalışır. İnternet izni yalnızca isteğe bağlı **Sokratik AI Rehberi** özelliğinde kendi API anahtarınızı girdiğinizde doğrudan seçtiğiniz yapay zekâ sağlayıcısına istek göndermek için kullanılır.
- **Titreşim (`VIBRATE`):** Tekrar kartlarında ve mini denemelerde hafif dokunsal geri bildirim sağlamak için kullanılır.

### 4. İsteğe Bağlı Sokratik AI Rehberi (Kendi Anahtarınla — BYOK)
Sokratik AI özelliğini etkinleştirmeyi seçerseniz:
- Girdiğiniz API anahtarı yalnızca cihazınızdaki yerel depolamada tutulur.
- İpucu istediğinizde ilgili soru görüntüsü veya metni, geliştirici sunucularından geçmeden **doğrudan** sizin seçtiğiniz sağlayıcıya (Google Gemini, OpenAI, Anthropic, OpenRouter veya kendi yerel Ollama/özel sunucunuz) iletilir.
- Bu isteklere ilgili sağlayıcının kendi gizlilik politikası uygulanır. AI özelliğini hiç kullanmadan Questmark'ın tüm temel özelliklerinden tamamen çevrimdışı yararlanabilirsiniz.

### 5. Veri Paylaşımı, Yedekleme ve Silme
- **Üçüncü taraflarla paylaşım:** Questmark hiçbir veriyi satmaz, kiralamaz veya üçüncü taraflarla paylaşmaz.
- **Kullanıcı kontrollü yedekleme:** Dışa aktardığınız `.qmark` yedek dosyaları ve ürettiğiniz PDF soru kitapçıkları yalnızca sizin seçtiğiniz konumda (dosya sistemi veya paylaşım menüsü) oluşturulur.
- **Veri silme:** Uygulama içindeki **Ayarlar → Veriler → Tüm Verileri Temizle** seçeneğiyle veya uygulamayı cihazınızdan kaldırarak tüm yerel verilerinizi kalıcı olarak silebilirsiniz.

### 6. Çocukların ve Öğrencilerin Gizliliği (KVKK & Google Play)
Questmark herhangi bir kişisel kimlik bilgisi, konum, rehber, cihaz reklam kimliği veya kullanıcı profili toplamaz. Öğrencilerin güvenle ve çevrimdışı çalışabilmesi için tasarlanmıştır.

### 7. Değişiklikler ve İletişim
Bu politika güncellendiğinde en güncel sürüm bu sayfada ve uygulama yayın sayfasında yayımlanır. Sorularınız için `privacy@questmark.app` adresinden bize ulaşabilirsiniz.

---

## ENGLISH — PRIVACY POLICY

### 1. Summary: 100% Local-First Design
Questmark is built on strict privacy by design. The app **requires no user account**, **collects zero personal data on developer servers**, **displays no ads**, and **contains no third-party analytics, crash-reporting, or tracking SDKs**.

### 2. Data Stored Locally on Your Device
All study content you create stays exclusively in local storage (`IndexedDB`) on your device:
- Captured question photos, scanned pages, and cropped PDF regions
- Subject/topic tags, exam scores, error categories, and Golden Rules notes
- FSRS spaced-repetition logs, Blind-Spot verification history, and Mini-Exam records
- Optional voice self-explanation recordings (stored locally as audio blobs)
- App theme and study target preferences

The developer has no access to any of this data.

### 3. Device Permissions
- **Camera (`CAMERA`):** Used solely when you actively scan a test page or capture a question photo. All perspective correction and image cleanup run 100% on-device.
- **Microphone (`RECORD_AUDIO`):** Used solely when you explicitly tap Record to attach an audio self-explanation note to a question. Recordings remain on your device and are never uploaded.
- **Internet (`INTERNET`):** Core app functionality works 100% offline. Network access is used exclusively if you opt in to the optional **Bring-Your-Own-Key (BYOK) Socratic AI Tutor**, sending requests directly to the provider endpoint you configure.
- **Vibration (`VIBRATE`):** Used for subtle haptic feedback during card swipes and quiz interactions.

### 4. Optional BYOK Socratic AI Tutor
If you choose to configure an AI provider in Settings:
- Your API key is stored locally on your device only.
- When you request a hint, the prompt/image is sent **directly** from your device to the provider you chose (Google Gemini, OpenAI, Anthropic, OpenRouter, or a self-hosted Ollama/custom endpoint), bypassing any Questmark server.
- Requests sent to an external AI provider are governed by that provider's privacy policy. You can use Questmark entirely offline without configuring any AI key.

### 5. Data Sharing, Export & Deletion
- **No third-party sharing:** We never collect, sell, rent, or transfer your data to third parties.
- **User-controlled exports:** `.qmark` backup archives, PNG study cards, and printable PDF books are generated locally on-device and saved/shared only where you choose.
- **Data deletion:** You can permanently erase all stored data at any time via **Settings → Data → Clear All Data** or by uninstalling the app.

### 6. Student & Youth Privacy
Questmark collects no personally identifiable information, advertising IDs, location data, or behavioral telemetry, making it safe for high-school and university-prep students.

### 7. Policy Updates & Contact
Any updates to this policy will be posted on this page with an updated revision date. For privacy questions, contact `privacy@questmark.app`.
