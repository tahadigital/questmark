import { db } from '../db/db';
import { newId } from '../ids';
import type { Topic } from '../types';

export type { Topic };

function t(
  subjectId: string,
  slug: string,
  name: string,
  order: number,
  aliases?: string[],
): Topic {
  return {
    id: `${subjectId}-${slug}`,
    subjectId,
    name,
    order,
    ...(aliases ? { aliases } : {}),
  };
}

export const TOPICS: Topic[] = [
  // ===== 1. TYT Türkçe (15) =====
  t('tyt-turkce', 'sozcukte-anlam', 'Sözcükte Anlam (Söz Yorumu, Deyimler ve Atasözleri)', 1, ['deyim', 'atasözü']),
  t('tyt-turkce', 'cumlede-anlam', 'Cümlede Anlam', 2),
  t('tyt-turkce', 'paragrafta-anlam', 'Paragrafta Anlam (Ana Düşünce, Yardımcı Düşünce, Yapı)', 3, ['paragraf', 'anlatım teknikleri']),
  t('tyt-turkce', 'ses-bilgisi', 'Ses Bilgisi', 4),
  t('tyt-turkce', 'yazim-kurallari', 'Yazım Kuralları', 5, ['imla']),
  t('tyt-turkce', 'noktalama', 'Noktalama İşaretleri', 6),
  t('tyt-turkce', 'sozcukte-yapi', 'Sözcükte Yapı ve Ekler', 7, ['ekler', 'kök']),
  t('tyt-turkce', 'sozcuk-turleri', 'Sözcük Türleri (İsim, Sıfat, Zamir, Zarf, Edat-Bağlaç-Ünlem)', 8),
  t('tyt-turkce', 'fiiller', 'Fiiller (Anlam, Kip, Kişi, Yapı)', 9),
  t('tyt-turkce', 'ek-fiil', 'Ek Fiil', 10),
  t('tyt-turkce', 'fiilimsiler', 'Fiilimsiler (Eylemsiler)', 11, ['eylemsi']),
  t('tyt-turkce', 'fiilde-cati', 'Fiilde Çatı', 12),
  t('tyt-turkce', 'cumlenin-ogeleri', 'Cümlenin Ögeleri', 13),
  t('tyt-turkce', 'cumle-turleri', 'Cümle Türleri', 14),
  t('tyt-turkce', 'anlatim-bozukluklari', 'Anlatım Bozuklukları', 15),

  // ===== 2. TYT Matematik (26) =====
  t('tyt-mat', 'temel-kavramlar', 'Temel Kavramlar', 1),
  t('tyt-mat', 'sayi-basamaklari', 'Sayı Basamakları', 2),
  t('tyt-mat', 'bolme-bolunebilme', 'Bölme ve Bölünebilme', 3),
  t('tyt-mat', 'ebob-ekok', 'EBOB – EKOK', 4, ['obeb', 'okek']),
  t('tyt-mat', 'rasyonel-sayilar', 'Rasyonel Sayılar', 5),
  t('tyt-mat', 'basit-esitsizlikler', 'Basit Eşitsizlikler', 6),
  t('tyt-mat', 'mutlak-deger', 'Mutlak Değer', 7),
  t('tyt-mat', 'uslu-sayilar', 'Üslü Sayılar', 8),
  t('tyt-mat', 'koklu-sayilar', 'Köklü Sayılar', 9),
  t('tyt-mat', 'carpanlara-ayirma', 'Çarpanlara Ayırma', 10),
  t('tyt-mat', 'oran-oranti', 'Oran – Orantı', 11),
  t('tyt-mat', 'denklem-cozme', 'Denklem Çözme', 12),
  t('tyt-mat', 'sayi-kesir-problemleri', 'Sayı ve Kesir Problemleri', 13, ['problemler', 'problem']),
  t('tyt-mat', 'yas-problemleri', 'Yaş Problemleri', 14, ['problemler']),
  t('tyt-mat', 'hareket-problemleri', 'Hareket (Hız) Problemleri', 15, ['hız', 'problemler']),
  t('tyt-mat', 'isci-problemleri', 'İşçi ve Emek Problemleri', 16, ['problemler']),
  t('tyt-mat', 'yuzde-kar-zarar-karisim', 'Yüzde, Kâr-Zarar ve Karışım Problemleri', 17, ['problemler', 'karışım', 'yüzde']),
  t('tyt-mat', 'grafik-rutin-olmayan', 'Grafik ve Rutin Olmayan Problemler', 18, ['problemler', 'grafik']),
  t('tyt-mat', 'kumeler-kartezyen', 'Kümeler ve Kartezyen Çarpım', 19),
  t('tyt-mat', 'mantik', 'Mantık', 20),
  t('tyt-mat', 'fonksiyonlar', 'Fonksiyonlar (Temel)', 21),
  t('tyt-mat', 'polinomlar', 'Polinomlar (Temel)', 22),
  t('tyt-mat', 'ikinci-derece-denklemler', 'İkinci Dereceden Denklemler (Temel)', 23),
  t('tyt-mat', 'pkb', 'Permütasyon, Kombinasyon ve Binom', 24, ['sayma', 'binom']),
  t('tyt-mat', 'olasilik', 'Olasılık', 25),
  t('tyt-mat', 'veri-istatistik', 'Veri ve İstatistik', 26),

  // ===== 3. TYT Geometri (11) =====
  t('tyt-geo', 'acilar', 'Doğruda ve Üçgende Açılar', 1),
  t('tyt-geo', 'ozel-ucgenler', 'Dik, İkizkenar ve Eşkenar Üçgenler (Özel Üçgenler)', 2),
  t('tyt-geo', 'aci-kenar', 'Üçgende Açı-Kenar Bağıntıları', 3),
  t('tyt-geo', 'aciortay-kenarortay', 'Üçgende Açıortay ve Kenarortay', 4),
  t('tyt-geo', 'eslik-benzerlik', 'Üçgende Eşlik ve Benzerlik', 5),
  t('tyt-geo', 'ucgende-alan', 'Üçgende Alan', 6),
  t('tyt-geo', 'cokgenler', 'Çokgenler', 7),
  t('tyt-geo', 'dortgenler', 'Dörtgenler (Yamuk, Paralelkenar, Eşkenar Dörtgen, Kare, Dikdörtgen, Deltoid)', 8),
  t('tyt-geo', 'cember-daire', 'Çember ve Daire (Açı, Uzunluk, Alan)', 9),
  t('tyt-geo', 'kati-cisimler', 'Katı Cisimler (Prizma, Piramit, Silindir, Koni, Küre)', 10),
  t('tyt-geo', 'analitik-temel', 'Analitik Geometri (Temel)', 11),

  // ===== 4. TYT Fizik (12) =====
  t('tyt-fiz', 'fizik-bilimine-giris', 'Fizik Bilimine Giriş', 1),
  t('tyt-fiz', 'madde-ozellikleri', 'Madde ve Özellikleri', 2),
  t('tyt-fiz', 'hareket-kuvvet', 'Hareket ve Kuvvet', 3),
  t('tyt-fiz', 'newton-yasalari', "Newton'un Hareket Yasaları", 4),
  t('tyt-fiz', 'is-guc-enerji', 'İş, Güç ve Enerji', 5),
  t('tyt-fiz', 'isi-sicaklik', 'Isı, Sıcaklık ve Genleşme', 6),
  t('tyt-fiz', 'basinc-kaldirma', 'Basınç ve Kaldırma Kuvveti', 7),
  t('tyt-fiz', 'elektrostatik', 'Elektrostatik', 8),
  t('tyt-fiz', 'elektrik-akimi', 'Elektrik Akımı ve Devreler', 9),
  t('tyt-fiz', 'miknatis-manyetizma', 'Mıknatıslar ve Manyetizma', 10),
  t('tyt-fiz', 'dalgalar', 'Dalgalar (Yay, Su, Ses, Deprem Dalgaları)', 11),
  t('tyt-fiz', 'optik', 'Optik (Aydınlanma, Gölge, Aynalar, Kırılma, Mercekler, Renk)', 12, ['ışık', 'ayna', 'mercek']),

  // ===== 5. TYT Kimya (9) =====
  t('tyt-kim', 'kimya-bilimi', 'Kimya Bilimi', 1),
  t('tyt-kim', 'atom-periyodik', 'Atom ve Periyodik Sistem', 2),
  t('tyt-kim', 'kimyasal-turler', 'Kimyasal Türler Arası Etkileşimler', 3),
  t('tyt-kim', 'maddenin-halleri', 'Maddenin Halleri', 4),
  t('tyt-kim', 'doga-kimya', 'Doğa ve Kimya', 5),
  t('tyt-kim', 'mol-hesaplamalar', 'Kimyanın Temel Kanunları ve Kimyasal Hesaplamalar (Mol)', 6, ['mol']),
  t('tyt-kim', 'karisimlar', 'Karışımlar ve Ayırma Yöntemleri', 7),
  t('tyt-kim', 'asit-baz-tuz', 'Asitler, Bazlar ve Tuzlar', 8),
  t('tyt-kim', 'kimya-her-yerde', 'Kimya Her Yerde', 9),

  // ===== 6. TYT Biyoloji (7) =====
  t('tyt-bio', 'canlilarin-ortak', 'Yaşam Bilimi Biyoloji ve Canlıların Ortak Özellikleri', 1),
  t('tyt-bio', 'temel-bilesenler', 'Canlıların Temel Bileşenleri (İnorganik ve Organik)', 2),
  t('tyt-bio', 'hucre-organeller', 'Hücre, Organeller ve Hücre Zarından Madde Geçişleri', 3, ['hücre']),
  t('tyt-bio', 'siniflandirma', 'Canlılar Dünyası ve Sınıflandırma', 4),
  t('tyt-bio', 'hucre-bolunmeleri', 'Hücre Bölünmeleri (Mitoz, Mayoz, Üreme)', 5, ['mitoz', 'mayoz']),
  t('tyt-bio', 'kalitim', 'Kalıtımın Genel İlkeleri', 6, ['genetik', 'çaprazlama']),
  t('tyt-bio', 'ekosistem', 'Ekosistem Ekolojisi ve Güncel Çevre Sorunları', 7),

  // ===== 7. TYT Tarih (15) =====
  t('tyt-tar', 'tarih-zaman', 'Tarih ve Zaman (Tarih Bilimine Giriş)', 1),
  t('tyt-tar', 'ilk-cag', 'İnsanlığın İlk Dönemleri (İlk Çağ Uygarlıkları)', 2),
  t('tyt-tar', 'orta-cag', "Orta Çağ'da Dünya", 3),
  t('tyt-tar', 'islamiyet-oncesi-turk', 'İlk ve Orta Çağlarda Türk Dünyası', 4),
  t('tyt-tar', 'islam-medeniyeti', 'İslam Medeniyetinin Doğuşu', 5),
  t('tyt-tar', 'ilk-turk-islam', "Türklerin İslamiyet'i Kabulü ve İlk Türk-İslam Devletleri", 6),
  t('tyt-tar', 'selcuklu', 'Yerleşme ve Devletleşme Sürecinde Selçuklu Türkiyesi', 7),
  t('tyt-tar', 'osmanli-kurulus', 'Beylikten Devlete Osmanlı Siyaseti ve Medeniyeti (1302–1453)', 8),
  t('tyt-tar', 'osmanli-yukselme', 'Dünya Gücü Osmanlı (1453–1595)', 9),
  t('tyt-tar', 'osmanli-17-18', 'Değişen Dünya Dengeleri Karşısında Osmanlı (17–18. Yüzyıl)', 10),
  t('tyt-tar', 'osmanli-19', 'Uluslararası İlişkilerde Denge Stratejisi (19. Yüzyıl)', 11),
  t('tyt-tar', 'birinci-dunya', 'XX. Yüzyıl Başlarında Osmanlı Devleti ve I. Dünya Savaşı', 12),
  t('tyt-tar', 'milli-mucadele', 'Millî Mücadele (Hazırlık ve Cepheler)', 13),
  t('tyt-tar', 'ataturk-inkilabi', 'Atatürkçülük ve Türk İnkılabı', 14),
  t('tyt-tar', 'dis-politika', 'Atatürk Dönemi Türk Dış Politikası', 15),

  // ===== 8. TYT Coğrafya (12) =====
  t('tyt-cog', 'doga-insan', 'Doğa ve İnsan', 1),
  t('tyt-cog', 'dunyanin-sekli', "Dünya'nın Şekli ve Hareketleri", 2),
  t('tyt-cog', 'cografi-konum', 'Coğrafi Konum (Koordinat Sistemi)', 3),
  t('tyt-cog', 'harita-bilgisi', 'Harita Bilgisi', 4),
  t('tyt-cog', 'atmosfer-iklim', 'Atmosfer ve İklim Bilgisi', 5),
  t('tyt-cog', 'turkiye-iklimi', "Türkiye'nin İklimi ve Bitki Örtüsü", 6),
  t('tyt-cog', 'ic-dis-kuvvetler', "Dünya'nın Yapısı, İç ve Dış Kuvvetler", 7),
  t('tyt-cog', 'turkiye-yer-sekilleri', "Türkiye'nin Yer Şekilleri, Su, Toprak ve Bitki Varlığı", 8),
  t('tyt-cog', 'nufus-goc', 'Nüfus, Göç ve Yerleşme (Dünya ve Türkiye)', 9),
  t('tyt-cog', 'ekonomik-faaliyetler', 'Ekonomik Faaliyetlerin Sınıflandırılması', 10),
  t('tyt-cog', 'bolgeler-ulasim', 'Bölgeler ve Ulaşım Hatları', 11),
  t('tyt-cog', 'dogal-afetler', 'Çevre, Toplum ve Doğal Afetler', 12),

  // ===== 9. TYT Felsefe (9) =====
  t('tyt-fel', 'felsefeyi-tanima', 'Felsefeyi Tanıma ve Felsefe ile Düşünme', 1),
  t('tyt-fel', 'bilgi-felsefesi', 'Bilgi Felsefesi (Epistemoloji)', 2),
  t('tyt-fel', 'varlik-felsefesi', 'Varlık Felsefesi (Ontoloji)', 3),
  t('tyt-fel', 'ahlak-felsefesi', 'Ahlak Felsefesi (Etik)', 4),
  t('tyt-fel', 'sanat-felsefesi', 'Sanat Felsefesi (Estetik)', 5),
  t('tyt-fel', 'din-felsefesi', 'Din Felsefesi', 6),
  t('tyt-fel', 'siyaset-felsefesi', 'Siyaset Felsefesi', 7),
  t('tyt-fel', 'bilim-felsefesi', 'Bilim Felsefesi', 8),
  t('tyt-fel', 'felsefe-tarihi', 'Felsefe Tarihi Dönemleri (MÖ 6. yy – 20. yy)', 9),

  // ===== 10. TYT Din Kültürü (9) =====
  t('tyt-din', 'bilgi-inanc', 'Bilgi ve İnanç', 1),
  t('tyt-din', 'din-islam', 'Din ve İslam', 2),
  t('tyt-din', 'ahlak-degerler', 'İslam ve İbadet / Ahlak ve Değerler', 3),
  t('tyt-din', 'hz-muhammed', "Kur'an'a Göre Hz. Muhammed", 4),
  t('tyt-din', 'vahiy-akil', "Vahiy ve Akıl / Kur'an'da Bazı Kavramlar", 5),
  t('tyt-din', 'inanc-meseleleri', 'İnançla İlgili Meseleler', 6),
  t('tyt-din', 'mezhepler-tasavvuf', 'İslam Düşüncesinde Yorumlar, Mezhepler ve Tasavvuf', 7),
  t('tyt-din', 'islam-bilim', 'Din, Kültür, Sanat ve İslam-Bilim İlişkisi', 8),
  t('tyt-din', 'yasayan-dinler', 'Yaşayan Dinler', 9),

  // ===== 11. AYT Matematik (15) =====
  t('ayt-mat', 'temel-kavramlar-ileri', 'Temel Kavramlar ve Sayılar (İleri Yorum)', 1),
  t('ayt-mat', 'kumeler-mantik', 'Kümeler, Kartezyen Çarpım ve Mantık', 2),
  t('ayt-mat', 'fonksiyonlar', 'Fonksiyonlar ve Fonksiyonlarda Uygulamalar', 3),
  t('ayt-mat', 'polinomlar', 'Polinomlar', 4),
  t('ayt-mat', 'ikinci-derece-denklem', 'İkinci Dereceden Denklemler', 5),
  t('ayt-mat', 'karmasik-sayilar', 'Karmaşık Sayılar', 6),
  t('ayt-mat', 'esitsizlikler', 'İkinci Dereceden Eşitsizlikler ve Eşitsizlik Sistemleri', 7),
  t('ayt-mat', 'parabol', 'Parabol (İkinci Dereceden Fonksiyonlar)', 8),
  t('ayt-mat', 'pkbo', 'Permütasyon, Kombinasyon, Binom ve Olasılık', 9),
  t('ayt-mat', 'trigonometri', 'Trigonometri', 10, ['sin', 'cos', 'yarım açı']),
  t('ayt-mat', 'logaritma', 'Logaritma ve Üstel Fonksiyonlar', 11),
  t('ayt-mat', 'diziler', 'Diziler (Aritmetik ve Geometrik Diziler)', 12),
  t('ayt-mat', 'limit-sureklilik', 'Limit ve Süreklilik', 13, ['limit']),
  t('ayt-mat', 'turev', 'Türev (Alma, Geometrik Yorum, Ekstremum, Maks-Min)', 14, ['türev']),
  t('ayt-mat', 'integral', 'İntegral (Belirsiz/Belirli, Değişken Değiştirme, Alan)', 15, ['integral']),

  // ===== 12. AYT Geometri (7) =====
  t('ayt-geo', 'ucgen-cokgen-dortgen', 'Üçgenler, Çokgenler ve Özel Dörtgenler', 1),
  t('ayt-geo', 'cember-daire', 'Çemberde Açı, Uzunluk ve Dairede Alan', 2),
  t('ayt-geo', 'nokta-dogru-analitik', 'Noktanın ve Doğrunun Analitik İncelenmesi', 3, ['analitik']),
  t('ayt-geo', 'donusum-geometrisi', 'Dönüşüm Geometrisi (Öteleme, Dönme, Simetri)', 4),
  t('ayt-geo', 'cember-analitik', 'Çemberin Analitik İncelenmesi', 5),
  t('ayt-geo', 'kati-cisimler', 'Katı Cisimler (Prizma, Piramit, Silindir, Koni, Küre)', 6),
  t('ayt-geo', 'trigonometrik-uygulamalar', 'Geometride Trigonometrik Uygulamalar', 7),

  // ===== 13. AYT Fizik (20) =====
  t('ayt-fiz', 'vektorler', 'Vektörler', 1),
  t('ayt-fiz', 'bagil-hareket', 'Bağıl Hareket', 2),
  t('ayt-fiz', 'newton-yasalari', "Newton'un Hareket Yasaları", 3),
  t('ayt-fiz', 'bir-boyutta-hareket', 'Bir Boyutta Sabit İvmeli Hareket', 4),
  t('ayt-fiz', 'atislar', 'İki Boyutta Hareket (Atışlar)', 5, ['atış']),
  t('ayt-fiz', 'enerji-hareket', 'Enerji ve Hareket (İş-Güç-Enerji)', 6),
  t('ayt-fiz', 'itme-momentum', 'İtme ve Çizgisel Momentum', 7),
  t('ayt-fiz', 'tork-denge', 'Tork, Denge ve Kütle/Ağırlık Merkezi', 8),
  t('ayt-fiz', 'basit-makineler', 'Basit Makineler', 9),
  t('ayt-fiz', 'elektrik-alan-potansiyel', 'Elektriksel Kuvvet, Elektrik Alan, Potansiyel ve Paralel Levhalar', 10),
  t('ayt-fiz', 'siga-sigaclar', 'Sığa ve Sığaçlar (Kondansatörler)', 11),
  t('ayt-fiz', 'manyetizma-induksiyon', 'Manyetizma ve Elektromanyetik İndüksiyon', 12),
  t('ayt-fiz', 'alternatif-akim', 'Alternatif Akım ve Transformatörler', 13),
  t('ayt-fiz', 'cembersel-hareket', 'Düzgün Çembersel Hareket ve Dönme/Yuvarlanma', 14),
  t('ayt-fiz', 'acisal-momentum-kepler', 'Açısal Momentum, Kütle Çekim ve Kepler Kanunları', 15),
  t('ayt-fiz', 'basit-harmonik', 'Basit Harmonik Hareket', 16),
  t('ayt-fiz', 'dalga-mekanigi', 'Dalga Mekaniği (Kırınım, Girişim, Doppler, EM Dalgalar)', 17),
  t('ayt-fiz', 'atom-radyoaktivite', 'Atom Fiziğine Giriş ve Radyoaktivite', 18),
  t('ayt-fiz', 'modern-fizik', 'Modern Fizik (Fotoelektrik, Compton, De Broglie)', 19),
  t('ayt-fiz', 'modern-fizik-teknoloji', 'Modern Fiziğin Teknolojideki Uygulamaları', 20),

  // ===== 14. AYT Kimya (12) =====
  t('ayt-kim', 'modern-atom', 'Modern Atom Teorisi (Kuantum, Elektron Dizilimi)', 1),
  t('ayt-kim', 'gazlar', 'Gazlar (İdeal Gaz, Kinetik Teori, Kısmi Basınç)', 2),
  t('ayt-kim', 'sivi-cozeltiler', 'Sıvı Çözeltiler ve Çözünürlük (Koligatif Özellikler)', 3),
  t('ayt-kim', 'entalpi-enerji', 'Kimyasal Tepkimelerde Enerji (Entalpi, Hess Yasası)', 4),
  t('ayt-kim', 'tepkime-hizi', 'Kimyasal Tepkimelerde Hız', 5),
  t('ayt-kim', 'kimyasal-denge', 'Kimyasal Tepkimelerde Denge (Kc, Kp, Le Chatelier)', 6, ['denge']),
  t('ayt-kim', 'asit-baz-dengesi', 'Sulu Çözeltilerde Asit-Baz Dengesi (pH, Tampon, Titrasyon)', 7),
  t('ayt-kim', 'cozunurluk-dengesi', 'Çözünürlük Dengesi (Kçç, Ortak İyon Etkisi)', 8),
  t('ayt-kim', 'kimya-elektrik', 'Kimya ve Elektrik (Redoks, Galvanik Piller, Elektroliz)', 9),
  t('ayt-kim', 'karbon-kimyasi', 'Karbon Kimyasına Giriş (Lewis, Hibritleşme, VSEPR)', 10),
  t('ayt-kim', 'organik-bilesikler', 'Organik Bileşikler (Hidrokarbonlar ve Fonksiyonel Gruplar)', 11, ['organik']),
  t('ayt-kim', 'enerji-kaynaklari', 'Enerji Kaynakları ve Bilimsel Gelişmeler', 12),

  // ===== 15. AYT Biyoloji (15) =====
  t('ayt-bio', 'sinir-sistemi', 'Sinir Sistemi', 1),
  t('ayt-bio', 'endokrin-sistem', 'Endokrin Sistem (Hormonlar)', 2),
  t('ayt-bio', 'duyu-organlari', 'Duyu Organları', 3),
  t('ayt-bio', 'destek-hareket', 'Destek ve Hareket Sistemi', 4),
  t('ayt-bio', 'sindirim-sistemi', 'Sindirim Sistemi', 5),
  t('ayt-bio', 'dolasim-bagisiklik', 'Dolaşım ve Bağışıklık Sistemi', 6),
  t('ayt-bio', 'solunum-sistemi', 'Solunum Sistemi', 7),
  t('ayt-bio', 'uriner-sistem', 'Üriner (Boşaltım) Sistem', 8),
  t('ayt-bio', 'ureme-embriyo', 'Üreme Sistemi ve Embriyonik Gelişim', 9),
  t('ayt-bio', 'komunite-populasyon', 'Komünite ve Popülasyon Ekolojisi', 10),
  t('ayt-bio', 'genden-proteine', 'Genden Proteine (DNA, RNA, Protein Sentezi, Biyoteknoloji)', 11),
  t('ayt-bio', 'fotosentez-kemosentez', 'Canlılarda Enerji Dönüşümleri (ATP, Fotosentez, Kemosentez)', 12, ['fotosentez']),
  t('ayt-bio', 'hucresel-solunum', 'Hücresel Solunum ve Fermantasyon', 13),
  t('ayt-bio', 'bitki-biyolojisi', 'Bitki Biyolojisi', 14),
  t('ayt-bio', 'canlilar-cevre', 'Canlılar ve Çevre', 15),

  // ===== 16. AYT Türk Dili ve Edebiyatı (14) =====
  t('ayt-edb', 'anlam-bilgisi', 'Anlam Bilgisi (Sözcük, Cümle, Paragraf)', 1),
  t('ayt-edb', 'siir-bilgisi', 'Şiir Bilgisi (Ölçü, Kafiye, Redif, Nazım Biçimleri)', 2),
  t('ayt-edb', 'edebi-sanatlar', 'Edebi Sanatlar (Söz Sanatları)', 3),
  t('ayt-edb', 'metin-turleri', 'Metin Türleri', 4),
  t('ayt-edb', 'islamiyet-oncesi-gecis', 'İslamiyet Öncesi Türk Edebiyatı ve Geçiş Dönemi', 5),
  t('ayt-edb', 'halk-edebiyati', 'Halk Edebiyatı (Anonim, Âşık, Dinî-Tasavvufi)', 6),
  t('ayt-edb', 'divan-edebiyati', 'Divan Edebiyatı (Nazım Şekilleri, Akımlar, Sanatçılar)', 7, ['divan']),
  t('ayt-edb', 'tanzimat', 'Tanzimat Dönemi Türk Edebiyatı (I. ve II. Dönem)', 8),
  t('ayt-edb', 'servetifunun-fecriati', 'Servetifünun ve Fecriâti Edebiyatı', 9),
  t('ayt-edb', 'milli-edebiyat', 'Millî Edebiyat Dönemi ve Bağımsızlar', 10),
  t('ayt-edb', 'cumhuriyet-siiri', 'Cumhuriyet Dönemi Şiiri', 11),
  t('ayt-edb', 'cumhuriyet-roman-tiyatro', 'Cumhuriyet Dönemi Roman, Hikâye ve Tiyatrosu', 12),
  t('ayt-edb', 'cumhuriyet-ogretici', 'Cumhuriyet Dönemi Öğretici Metinler', 13),
  t('ayt-edb', 'bati-edebiyati-akimlar', 'Batı Edebiyatı ve Edebi Akımlar', 14),

  // ===== 17. AYT Tarih-1 (13) =====
  t('ayt-tar1', 'tarih-zaman', 'Tarih ve Zaman', 1),
  t('ayt-tar1', 'ilk-cag', 'İnsanlığın İlk Dönemleri ve İlk Çağ Medeniyetleri', 2),
  t('ayt-tar1', 'turk-dunyasi', 'İlk ve Orta Çağlarda Türk Dünyası', 3),
  t('ayt-tar1', 'islam-medeniyeti', 'İslam Medeniyetinin Doğuşu', 4),
  t('ayt-tar1', 'turk-islam-selcuklu', 'İlk Türk-İslam Devletleri ve Türkiye Selçukluları', 5),
  t('ayt-tar1', 'osmanli-kurulus', 'Beylikten Devlete Osmanlı Siyaseti, Toplum ve Kültür (1302–1453)', 6),
  t('ayt-tar1', 'osmanli-yukselme', 'Dünya Gücü Osmanlı (1453–1595)', 7),
  t('ayt-tar1', 'osmanli-17-18', 'Arayış Yılları (17. yy) ve Değişim-Diplomasi (18. yy)', 8),
  t('ayt-tar1', 'en-uzun-yuzyil', 'En Uzun Yüzyıl (19. Yüzyıl Osmanlı Islahatları ve Siyaseti)', 9),
  t('ayt-tar1', 'birinci-dunya', 'XX. Yüzyıl Başlarında Osmanlı ve I. Dünya Savaşı', 10),
  t('ayt-tar1', 'milli-mucadele', 'Millî Mücadele (Hazırlık, TBMM, Cepheler, Mudanya-Lozan)', 11),
  t('ayt-tar1', 'ataturk-inkilabi', 'Atatürkçülük, Türk İnkılabı ve Dış Politika', 12),
  t('ayt-tar1', 'cagdas-tarih-temel', 'İki Savaş Arası, II. Dünya Savaşı ve Soğuk Savaş', 13),

  // ===== 18. AYT Coğrafya-1 (8) =====
  t('ayt-cog1', 'ekosistem-biyomlar', 'Ekosistem, Madde Döngüleri ve Biyomlar', 1),
  t('ayt-cog1', 'nufus-politikalari', "Nüfus Politikaları ve Türkiye'de Nüfus", 2),
  t('ayt-cog1', 'sehirler-yerlesme', "Şehirlerin Fonksiyonları ve Türkiye'de Yerleşme", 3),
  t('ayt-cog1', 'ekonomik-dogal-kaynaklar', 'Ekonomik Faaliyetler ve Doğal Kaynaklar', 4),
  t('ayt-cog1', 'turkiye-ekonomisi', 'Türkiye Ekonomisi (Tarım, Maden, Sanayi, Ulaşım, Turizm)', 5),
  t('ayt-cog1', 'kalkinma-projeleri', 'Bölgesel Kalkınma Projeleri (GAP, KOP, DOKAP, DAP, ZBK, YHGP)', 6),
  t('ayt-cog1', 'kuresel-ortam', 'Küresel Ortam: Bölgeler, Ülkeler ve Uluslararası Örgütler', 7),
  t('ayt-cog1', 'cevre-iklim', 'Çevre, Doğal Afetler ve Küresel İklim Değişikliği', 8),

  // ===== 19. AYT Tarih-2 (11) =====
  t('ayt-tar2', 'tarih-bilimi-yontem', 'Tarih Bilimi, Yöntemi ve Tarih Yazımı', 1),
  t('ayt-tar2', 'ilk-orta-cag', 'İlk ve Orta Çağ Dünya Medeniyetleri', 2),
  t('ayt-tar2', 'islam-oncesi-teskilat', 'İslam Öncesi Türk Tarihi ve Teşkilat Yapısı', 3),
  t('ayt-tar2', 'islam-turk-islam', 'İslam Tarihi ve İlk Türk-İslam Medeniyeti', 4),
  t('ayt-tar2', 'osmanli-kultur-teskilat', 'Osmanlı Kültür, Medeniyet ve Devlet Teşkilatı', 5),
  t('ayt-tar2', 'avrupa-tarihi', 'Yeni Çağ ve Yakın Çağ Avrupa Tarihi', 6),
  t('ayt-tar2', 'osmanli-siyasi', 'Osmanlı Siyasi Tarihi (Kuruluş–Dağılma)', 7),
  t('ayt-tar2', 'milli-mucadele-detay', 'Millî Mücadele ve Atatürk Dönemi (Detaylı Analiz)', 8),
  t('ayt-tar2', 'iki-savas-arasi', 'İki Küresel Savaş Arasında Dünya (1918–1939)', 9),
  t('ayt-tar2', 'ikinci-dunya-turkiye', 'II. Dünya Savaşı ve Türkiye', 10),
  t('ayt-tar2', 'soguk-savas-kuresel', 'Soğuk Savaş, Yumuşama Dönemi ve Küreselleşen Dünya', 11),

  // ===== 20. AYT Coğrafya-2 (9) =====
  t('ayt-cog2', 'biyocesitlilik-ekosistem', 'Biyoçeşitlilik, Ekosistemler ve Madde Döngüleri', 1),
  t('ayt-cog2', 'nufus-goc-sehirlesme', 'Nüfus Politikaları, Göçler ve Şehirleşme', 2),
  t('ayt-cog2', 'uretim-dagitim-tuketim', 'Doğal Kaynaklar, Ekonomi ve Üretim-Dağıtım-Tüketim', 3),
  t('ayt-cog2', 'turkiye-mekansal-kalkinma', "Türkiye'nin Ekonomi Politikaları ve Kalkınma Projeleri", 4),
  t('ayt-cog2', 'kultur-bolgeleri', 'İlk Kültür Merkezleri ve Kültür Bölgeleri', 5),
  t('ayt-cog2', 'kuresel-ticaret-turizm', 'Küresel Ticaret, Ulaşım Ağları ve Turizm', 6),
  t('ayt-cog2', 'gelismislik-orgutler', 'Ülkelerin Gelişmişlik Düzeyleri ve Küresel Örgütler', 7),
  t('ayt-cog2', 'jeopolitik-catisma', 'Jeopolitik Konum, Stratejik Su Yolları ve Çatışma Bölgeleri', 8),
  t('ayt-cog2', 'surdurulebilir-kalkinma', 'Çevre Sorunları, Atık Yönetimi ve Sürdürülebilir Kalkınma', 9),

  // ===== 21. AYT Felsefe Grubu (14) =====
  t('ayt-fel', 'felsefe-bilgi-varlik', 'Felsefe: Felsefenin Alanı, Bilgi ve Varlık Felsefesi', 1),
  t('ayt-fel', 'felsefe-ahlak-sanat', 'Felsefe: Ahlak ve Sanat Felsefesi', 2),
  t('ayt-fel', 'felsefe-din-siyaset-bilim', 'Felsefe: Din, Siyaset ve Bilim Felsefesi', 3),
  t('ayt-fel', 'psikoloji-giris', 'Psikoloji: Psikoloji Bilimini Tanıyalım', 4),
  t('ayt-fel', 'psikoloji-temel-surecler', 'Psikoloji: Temel Süreçler (Duyum, Algı, Güdü, Gelişim)', 5),
  t('ayt-fel', 'psikoloji-ogrenme-bellek', 'Psikoloji: Öğrenme, Bellek ve Düşünme', 6),
  t('ayt-fel', 'psikoloji-ruh-sagligi', 'Psikoloji: Ruh Sağlığının Temelleri', 7),
  t('ayt-fel', 'sosyoloji-giris', 'Sosyoloji: Sosyolojiye Giriş, Birey ve Toplum', 8),
  t('ayt-fel', 'sosyoloji-yapi-degisme', 'Sosyoloji: Toplumsal Yapı, Değişme ve Gelişme', 9),
  t('ayt-fel', 'sosyoloji-kultur-kurumlar', 'Sosyoloji: Toplum, Kültür ve Toplumsal Kurumlar', 10),
  t('ayt-fel', 'mantik-giris', 'Mantık: Mantığa Giriş', 11),
  t('ayt-fel', 'mantik-klasik', 'Mantık: Klasik Mantık (Kavram, Önerme, Çıkarım, Kıyas)', 12),
  t('ayt-fel', 'mantik-dil', 'Mantık: Mantık ve Dil', 13),
  t('ayt-fel', 'mantik-sembolik', 'Mantık: Sembolik Mantık (Önermeler ve Niceleme Mantığı)', 14),

  // ===== 22. AYT Din Kültürü (6) =====
  t('ayt-din', 'dunya-ahiret-peygamber', "Dünya ve Ahiret / Kur'an'a Göre Hz. Muhammed", 1),
  t('ayt-din', 'kuran-kavramlar-inanc', "Kur'an'da Bazı Kavramlar ve İnançla İlgili Meseleler", 2),
  t('ayt-din', 'itikadi-siyasi-fikhi', 'İslam Düşüncesinde İtikadi, Siyasi ve Fıkhi Yorumlar', 3),
  t('ayt-din', 'islam-bilim-tasavvuf', "İslam ve Bilim / Anadolu'da İslam ve Tasavvuf", 4),
  t('ayt-din', 'guncel-dini-meseleler', "İslam'da Güncel Dini Meseleler", 5),
  t('ayt-din', 'yasayan-dinler', 'Yaşayan Dinler (Yahudilik, Hristiyanlık, Hint ve Çin Dinleri)', 6),

  // ===== 23. YDT İngilizce (16) =====
  t('ydt-ing', 'vocabulary', 'Vocabulary (Kelime Bilgisi, Phrasal Verbs, Collocations)', 1),
  t('ydt-ing', 'tenses', 'Grammar: Tenses & Time Clauses', 2),
  t('ydt-ing', 'modals-passive', 'Grammar: Modals & Passive Voice', 3),
  t('ydt-ing', 'gerunds-infinitives', 'Grammar: Gerunds, Infinitives & Participles', 4),
  t('ydt-ing', 'conditionals-wish', 'Grammar: Conditionals (If Clauses) & Wish Clauses', 5),
  t('ydt-ing', 'clauses', 'Grammar: Relative, Noun & Adverbial Clauses', 6),
  t('ydt-ing', 'conjunctions-prepositions', 'Grammar: Conjunctions, Prepositions & Quantifiers', 7),
  t('ydt-ing', 'cloze-test', 'Cloze Test', 8),
  t('ydt-ing', 'sentence-completion', 'Sentence Completion (Cümle Tamamlama)', 9),
  t('ydt-ing', 'translation', 'Translation (İngilizce ↔ Türkçe Çeviri)', 10),
  t('ydt-ing', 'reading', 'Reading Comprehension (Paragraf Soruları)', 11),
  t('ydt-ing', 'dialogue', 'Dialogue Completion (Diyalog Tamamlama)', 12),
  t('ydt-ing', 'restatement', 'Restatement (Anlamca En Yakın Cümle)', 13),
  t('ydt-ing', 'situational', 'Situational Response (Verilen Durumda Söylenecek İfade)', 14),
  t('ydt-ing', 'paragraph-completion', 'Paragraph Completion (Paragraf Tamamlama)', 15),
  t('ydt-ing', 'irrelevant-sentence', 'Irrelevant Sentence (Anlam Bütünlüğünü Bozan Cümle)', 16),
];

const STATIC_TOPIC_MAP = new Map<string, Topic>(TOPICS.map((item) => [item.id, item]));
let customTopicsCache: Topic[] = [];

export async function loadCustomTopics(): Promise<Topic[]> {
  try {
    const entry = await db.kv.get('customTopics');
    const list = Array.isArray(entry?.value) ? (entry.value as Topic[]) : [];
    customTopicsCache = list;
    return list;
  } catch {
    return customTopicsCache;
  }
}

export async function addCustomTopic(subjectId: string, name: string): Promise<Topic> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Konu adı boş olamaz.');
  }
  const existing = await loadCustomTopics();
  const normalizedTarget = trimmed.toLocaleLowerCase('tr-TR');
  const duplicate = [...TOPICS, ...existing].find(
    (item) =>
      item.subjectId === subjectId &&
      item.name.toLocaleLowerCase('tr-TR') === normalizedTarget,
  );
  if (duplicate) {
    return duplicate;
  }
  const order = TOPICS.filter((item) => item.subjectId === subjectId).length +
    existing.filter((item) => item.subjectId === subjectId).length +
    1;
  const topic: Topic = {
    id: `custom:${newId()}`,
    subjectId,
    name: trimmed,
    order,
  };
  const next = [...existing, topic];
  customTopicsCache = next;
  await db.kv.put({ key: 'customTopics', value: next });
  return topic;
}

export function setCustomTopicsCache(list: Topic[]): void {
  customTopicsCache = [...list];
}

export function topicsOf(subjectId: string): Topic[] {
  const builtIn = TOPICS.filter((item) => item.subjectId === subjectId);
  const custom = customTopicsCache.filter((item) => item.subjectId === subjectId);
  return [...builtIn, ...custom];
}

export function topicById(id: string | null | undefined): Topic | undefined {
  if (!id) return undefined;
  return STATIC_TOPIC_MAP.get(id) ?? customTopicsCache.find((item) => item.id === id);
}
