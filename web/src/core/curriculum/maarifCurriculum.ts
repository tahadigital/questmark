import { SUBJECTS } from '../taxonomy/subjects';

export type CurriculumSystem = 'klasik' | 'maarif';
export type YksField = 'SAY' | 'EA' | 'SOZ' | 'DIL';
export type CurriculumStage = 'tyt' | '11' | '12' | 'ydt';

export interface CurriculumTopic {
  id: string;
  subjectId: string; // matches SUBJECTS in core/taxonomy/subjects.ts
  name: string;
  stage: CurriculumStage; // 'tyt' (9-10. sınıf), '11' (11. sınıf AYT/Maarif), '12' (12. sınıf AYT), 'ydt'
  system: 'both' | 'klasik' | 'maarif';
  fields: YksField[]; // which tracks need this topic (TYT has all 4 fields)
  theme?: string; // Türkiye Yüzyılı Maarif Modeli theme / unit name
  maarifNote?: string; // helpful callout, e.g. "Maarif Modeli ile 12. sınıftan 11. sınıfa alındı"
  weight?: 1 | 2 | 3; // YKS importance (3 = high yield)
  order: number;
}

export interface CurriculumMetadataEntry {
  id: CurriculumSystem;
  title: string;
  shortTitle: string;
  examYearsLabel: string;
  summary: string;
  highlights: string[];
}

export const CURRICULUM_METADATA: Record<CurriculumSystem, CurriculumMetadataEntry> = {
  maarif: {
    id: 'maarif',
    title: 'Türkiye Yüzyılı Maarif Modeli · YKS 2028+',
    shortTitle: 'Maarif (YKS 2028+)',
    examYearsLabel: 'YKS 2028 ve sonrası',
    summary:
      'Tematik öğrenme, beceri/senaryo temelli sorular ve güncel 9–12. sınıf MEB Türkiye Yüzyılı Maarif Modeli kazanımlarıyla uyumlu konu haritası.',
    highlights: [
      '11. sınıf Matematikte Üstel ve Logaritmik Fonksiyonlar ile İstatistiksel Araştırma Süreci yer alır.',
      '11. sınıf Fizikte Kuvvet-Hareket, Elektrik-Manyetizma ve Dalga Mekaniği bütüncül işlenir.',
      '12. sınıf ortak Matematik müfredatında Türev korunurken İntegral ortak kapsamdan çıkarılmıştır.',
      'TYT konularında algoritma/veri okuryazarlığı, sürdürülebilirlik ve bağlam temelli yorum ön plandadır.',
    ],
  },
  klasik: {
    id: 'klasik',
    title: 'Klasik MEB Müfredatı · YKS 2027',
    shortTitle: 'Klasik (YKS 2027)',
    examYearsLabel: 'YKS 2027',
    summary:
      'YKS 2027 adayları için klasik 9–12. sınıf MEB kazanımları ve standart ÖSYM TYT–AYT–YDT konu dağılımı.',
    highlights: [
      'AYT Matematikte Karmaşık Sayılar, Çemberin Analitiği ve İntegral tam kapsamıyla bulunur.',
      '11. sınıf Matematikte Fonksiyon Uygulamaları, Parabol ve Eşitsizlik Sistemleri işlenir.',
      '12. sınıf Matematikte Üstel-Logaritmik Fonksiyonlar, Diziler, Limit, Türev ve İntegral yer alır.',
      'TYT–AYT–YDT dağılımı klasik ÖSYM sınav çerçevesiyle birebir örtüşür.',
    ],
  },
};

const ALL_FIELDS: YksField[] = ['SAY', 'EA', 'SOZ', 'DIL'];
const SAY_ONLY: YksField[] = ['SAY'];
const SAY_EA: YksField[] = ['SAY', 'EA'];
const EA_SOZ: YksField[] = ['EA', 'SOZ'];
const SOZ_ONLY: YksField[] = ['SOZ'];
const DIL_ONLY: YksField[] = ['DIL'];

function topic(
  id: string,
  subjectId: string,
  name: string,
  stage: CurriculumStage,
  system: 'both' | 'klasik' | 'maarif',
  fields: YksField[],
  order: number,
  extra?: { theme?: string; maarifNote?: string; weight?: 1 | 2 | 3 },
): CurriculumTopic {
  return {
    id,
    subjectId,
    name,
    stage,
    system,
    fields,
    order,
    ...(extra?.theme ? { theme: extra.theme } : {}),
    ...(extra?.maarifNote ? { maarifNote: extra.maarifNote } : {}),
    ...(extra?.weight ? { weight: extra.weight } : {}),
  };
}

export const CURRICULUM_TOPICS: CurriculumTopic[] = [
  // ===========================================================================
  // STAGE 1: TYT (9.–10. Sınıf — 10 TYT Dersi, Tüm Alanlar)
  // ===========================================================================

  // ----- TYT Türkçe -----
  topic(
    'tyt-turkce-sozcukte-anlam',
    'tyt-turkce',
    'Sözcükte Anlam, Deyimler ve Atasözleri',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Sözün İnceliği ve Anlam İlişkileri', weight: 3 },
  ),
  topic(
    'tyt-turkce-cumlede-anlam',
    'tyt-turkce',
    'Cümlede Anlam ve Yorum',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Anlam İlişkileri', weight: 3 },
  ),
  topic(
    'tyt-turkce-paragraf',
    'tyt-turkce',
    'Paragrafta Anlam, Yapı ve Düşünceyi Geliştirme',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    {
      theme: 'Okuma ve Anlam İnşası',
      maarifNote: 'Maarif Modelinde çoklu metin karşılaştırması, çıkarım ve eleştirel okuma becerileri öne çıkar.',
      weight: 3,
    },
  ),
  topic('tyt-turkce-ses-bilgisi', 'tyt-turkce', 'Ses Bilgisi', 'tyt', 'both', ALL_FIELDS, 4, {
    theme: 'Dil Yapıları',
    weight: 2,
  }),
  topic(
    'tyt-turkce-yazim-kurallari',
    'tyt-turkce',
    'Yazım Kuralları',
    'tyt',
    'both',
    ALL_FIELDS,
    5,
    { theme: 'Yazım ve İmla Bilinci', weight: 3 },
  ),
  topic(
    'tyt-turkce-noktalama',
    'tyt-turkce',
    'Noktalama İşaretleri',
    'tyt',
    'both',
    ALL_FIELDS,
    6,
    { theme: 'Yazım ve İmla Bilinci', weight: 3 },
  ),
  topic(
    'tyt-turkce-sozcukte-yapi',
    'tyt-turkce',
    'Sözcükte Yapı ve Ekler',
    'tyt',
    'both',
    ALL_FIELDS,
    7,
    { theme: 'Dil Yapıları', weight: 2 },
  ),
  topic(
    'tyt-turkce-sozcuk-turleri',
    'tyt-turkce',
    'Sözcük Türleri (İsim, Sıfat, Zamir, Zarf, Edat-Bağlaç)',
    'tyt',
    'both',
    ALL_FIELDS,
    8,
    { theme: 'Dil Yapıları', weight: 2 },
  ),
  topic(
    'tyt-turkce-fiiller-fiilimsiler',
    'tyt-turkce',
    'Fiiller, Ek Fiil, Fiilimsiler ve Çatı',
    'tyt',
    'both',
    ALL_FIELDS,
    9,
    { theme: 'Eylem ve Cümle İlişkisi', weight: 2 },
  ),
  topic(
    'tyt-turkce-cumlenin-ogeleri',
    'tyt-turkce',
    'Cümlenin Ögeleri ve Cümle Türleri',
    'tyt',
    'both',
    ALL_FIELDS,
    10,
    { theme: 'Söz Dizimi', weight: 3 },
  ),
  topic(
    'tyt-turkce-anlatim-bozukluklari',
    'tyt-turkce',
    'Anlatım Bozuklukları',
    'tyt',
    'both',
    ALL_FIELDS,
    11,
    { theme: 'Doğru ve Etkili Anlatım', weight: 1 },
  ),

  // ----- TYT Matematik -----
  topic(
    'tyt-mat-temel-kavramlar',
    'tyt-mat',
    'Gerçek Sayılar ve Temel Kavramlar',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    {
      theme: 'Tema: Sayılar',
      maarifNote: 'Maarif Modelinde sayı kümeleri ve sayı doğrusu aralık gösterimleri bağlam temelli işlenir.',
      weight: 3,
    },
  ),
  topic(
    'tyt-mat-bolme-ebob-ekok',
    'tyt-mat',
    'Sayı Basamakları, Bölünebilme ve EBOB–EKOK',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Tema: Sayılar', weight: 2 },
  ),
  topic(
    'tyt-mat-rasyonel-esitsizlik-mutlak',
    'tyt-mat',
    'Rasyonel Sayılar, Basit Eşitsizlikler ve Mutlak Değer',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Tema: Sayılar ve Aralıklar', weight: 3 },
  ),
  topic(
    'tyt-mat-uslu-koklu',
    'tyt-mat',
    'Üslü ve Köklü Sayılar',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    { theme: 'Tema: Sayılar', weight: 3 },
  ),
  topic(
    'tyt-mat-oran-carpanlar',
    'tyt-mat',
    'Oran–Orantı, Çarpanlara Ayırma ve Denklem Çözme',
    'tyt',
    'both',
    ALL_FIELDS,
    5,
    { theme: 'Cebirsel İfadeler ve Nicelikler', weight: 3 },
  ),
  topic(
    'tyt-mat-problemler-sayi-yas',
    'tyt-mat',
    'Sayı, Kesir ve Yaş Problemleri',
    'tyt',
    'both',
    ALL_FIELDS,
    6,
    {
      theme: 'Günlük Hayat Modellemesi',
      maarifNote: 'Maarif senaryo temelli matematiksel modelleme odağının merkezindedir.',
      weight: 3,
    },
  ),
  topic(
    'tyt-mat-problemler-hiz-yuzde',
    'tyt-mat',
    'Hareket, İşçi, Yüzde, Kâr-Zarar, Karışım ve Grafik Problemleri',
    'tyt',
    'both',
    ALL_FIELDS,
    7,
    { theme: 'Günlük Hayat Modellemesi', weight: 3 },
  ),
  topic(
    'tyt-mat-kumeler-mantik',
    'tyt-mat',
    'Kümeler, Kartezyen Çarpım ve Mantık',
    'tyt',
    'klasik',
    ALL_FIELDS,
    8,
    { theme: 'Klasik 9. Sınıf Mantık ve Kümeler', weight: 2 },
  ),
  topic(
    'tyt-mat-algoritma-kumeler',
    'tyt-mat',
    'Algoritma, Bilişimsel Düşünme ve Kümeler',
    'tyt',
    'maarif',
    ALL_FIELDS,
    8,
    {
      theme: 'Tema: Algoritma ve Bilişim',
      maarifNote: 'Maarif Modeli 9–10. sınıfta akış şeması, algoritma okuma ve küme temelli mantıksal çıkarım öne alınmıştır.',
      weight: 2,
    },
  ),
  topic(
    'tyt-mat-fonksiyonlar',
    'tyt-mat',
    'Fonksiyonlar (Doğrusal, Parçalı ve Grafik Yorumu)',
    'tyt',
    'both',
    ALL_FIELDS,
    9,
    {
      theme: 'Tema: Nicelikler ve Değişimler',
      maarifNote: 'Maarif 9. sınıftan itibaren fonksiyon kavramı doğrusal değişim ve grafik okuma ile başlar.',
      weight: 3,
    },
  ),
  topic(
    'tyt-mat-polinom-ikinci-derece',
    'tyt-mat',
    'Polinomlar ve İkinci Dereceden Denklemler (Temel)',
    'tyt',
    'both',
    ALL_FIELDS,
    10,
    { theme: 'Cebirsel Dönüşümler', weight: 2 },
  ),
  topic(
    'tyt-mat-sayma-olasilik',
    'tyt-mat',
    'Sayma, Permütasyon, Kombinasyon, Binom ve Olasılık',
    'tyt',
    'both',
    ALL_FIELDS,
    11,
    { theme: 'Tema: Sayma, Algoritma ve Olasılık', weight: 3 },
  ),
  topic(
    'tyt-mat-veri-istatistik',
    'tyt-mat',
    'Veri ve Tek Değişkenli İstatistik',
    'tyt',
    'both',
    ALL_FIELDS,
    12,
    {
      theme: 'Tema: İstatistiksel Araştırma Süreci',
      maarifNote: 'Maarif 9–10. sınıfta araştırma sorusu kurma, veri dağılımı ve merkezî eğilim yorumu vurgulanır.',
      weight: 2,
    },
  ),

  // ----- TYT Geometri -----
  topic(
    'tyt-geo-ucgen-acilar',
    'tyt-geo',
    'Doğruda ve Üçgende Açılar, Özel Üçgenler',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Geometrik Şekiller', weight: 3 },
  ),
  topic(
    'tyt-geo-eslik-benzerlik-alan',
    'tyt-geo',
    'Üçgende Eşlik, Benzerlik, Açıortay-Kenarortay ve Alan',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    {
      theme: 'Geometrik Dönüşümler ve Üçgenler',
      maarifNote: 'Maarif Modelinde eşlik ve benzerlik öteleme-yansıma-dönme dönüşümleriyle ilişkilendirilir.',
      weight: 3,
    },
  ),
  topic(
    'tyt-geo-cokgen-dortgen',
    'tyt-geo',
    'Çokgenler ve Özel Dörtgenler',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Geometrik Şekiller', weight: 3 },
  ),
  topic(
    'tyt-geo-cember-daire',
    'tyt-geo',
    'Çember ve Daire',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    { theme: 'Çember ve Daire', weight: 3 },
  ),
  topic(
    'tyt-geo-kati-cisimler',
    'tyt-geo',
    'Katı Cisimler (Prizma, Piramit, Silindir, Koni, Küre)',
    'tyt',
    'both',
    ALL_FIELDS,
    5,
    { theme: 'Uzay Geometri', weight: 2 },
  ),

  // ----- TYT Fizik -----
  topic(
    'tyt-fiz-bilim-madde',
    'tyt-fiz',
    'Fizik Bilimine Giriş ve Maddenin Özellikleri',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Fizik Bilimi ve Kariyer Keşfi / Akışkanlar', weight: 2 },
  ),
  topic(
    'tyt-fiz-hareket-kuvvet-enerji',
    'tyt-fiz',
    'Hareket, Kuvvet, Newton Yasaları ve İş-Güç-Enerji',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    {
      theme: 'Kuvvet ve Hareket / Enerji',
      maarifNote: 'Maarif 9–10. sınıfta mekanik enerji dönüşümleri gerçek yaşam senaryolarıyla modellenir.',
      weight: 3,
    },
  ),
  topic(
    'tyt-fiz-isi-basinc',
    'tyt-fiz',
    'Isı, Sıcaklık, Basınç ve Kaldırma Kuvveti',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Akışkanlar ve Isı-Sıcaklık', weight: 3 },
  ),
  topic(
    'tyt-fiz-elektrik-manyetizma',
    'tyt-fiz',
    'Elektrostatik, Elektrik Akımı, Devreler ve Mıknatıslar',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    { theme: 'Elektrik ve Manyetizma', weight: 3 },
  ),
  topic(
    'tyt-fiz-dalgalar-optik',
    'tyt-fiz',
    'Dalgalar ve Optik (Aynalar, Kırılma, Mercekler, Renk)',
    'tyt',
    'both',
    ALL_FIELDS,
    5,
    { theme: 'Dalgalar ve Optik', weight: 3 },
  ),

  // ----- TYT Kimya -----
  topic(
    'tyt-kim-bilim-atom',
    'tyt-kim',
    'Kimya Bilimi, Atom Modelleri ve Periyodik Sistem',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    {
      theme: 'Etkileşim / Atomdan Periyodik Tabloya',
      maarifNote: 'Maarif 9. sınıfta orbital kavramına sezgisel giriş ve periyodik eğilimler öne alınır.',
      weight: 3,
    },
  ),
  topic(
    'tyt-kim-etkilesim-haller',
    'tyt-kim',
    'Kimyasal Türler Arası Etkileşimler ve Maddenin Hâlleri',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Çeşitlilik / Etkileşimler', weight: 3 },
  ),
  topic(
    'tyt-kim-mol-hesaplama',
    'tyt-kim',
    'Kimyanın Temel Kanunları, Mol ve Hesaplamalar',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Tepkimeler ve Hesaplamalar', weight: 3 },
  ),
  topic(
    'tyt-kim-karisim-asit-baz',
    'tyt-kim',
    'Karışımlar, Asitler-Bazlar-Tuzlar ve Sürdürülebilir Kimya',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    {
      theme: 'Sürdürülebilirlik ve Günlük Kimya',
      maarifNote: 'Maarif Modelinde çevre bilinci, yeşil kimya ve sürdürülebilirlik vurgulanır.',
      weight: 3,
    },
  ),

  // ----- TYT Biyoloji -----
  topic(
    'tyt-bio-yasam-bilesenler',
    'tyt-bio',
    'Yaşam Bilimi Biyoloji ve Canlıların Temel Bileşenleri',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Yaşam', weight: 3 },
  ),
  topic(
    'tyt-bio-hucre-madde-gecis',
    'tyt-bio',
    'Hücre, Organeller ve Zardan Madde Geçişleri',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Organizasyon', weight: 3 },
  ),
  topic(
    'tyt-bio-siniflandirma-ekosistem',
    'tyt-bio',
    'Canlılar Dünyası, Sınıflandırma ve Ekosistem Ekolojisi',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    {
      theme: 'Çeşitlilik ve Sürdürülebilir Ekosistem',
      maarifNote: 'Maarif Modelinde biyoçeşitliliği koruma ve ekolojik ayak izi analizi öne çıkar.',
      weight: 3,
    },
  ),
  topic(
    'tyt-bio-bolunme-kalitim',
    'tyt-bio',
    'Hücre Bölünmeleri (Mitoz-Mayoz) ve Kalıtım',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    { theme: 'Kalıtım ve Üreme', weight: 3 },
  ),

  // ----- TYT Tarih -----
  topic(
    'tyt-tar-tarih-ilk-cag',
    'tyt-tar',
    'Tarih Bilimi, İlk Çağ Uygarlıkları ve Orta Çağ',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Geçmişin İnşa Sürecinde Tarih', weight: 2 },
  ),
  topic(
    'tyt-tar-turk-islam',
    'tyt-tar',
    'İlk Türk Devletleri, İslam Medeniyeti ve Selçuklu Türkiyesi',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    {
      theme: "Türkistan'dan Türkiye'ye",
      maarifNote: 'Maarif Modelinde tarihsel kanıt analizi ve süreklilik-değişim becerisi temel alınır.',
      weight: 3,
    },
  ),
  topic(
    'tyt-tar-osmanli-temel',
    'tyt-tar',
    'Beylikten Devlete ve Dünya Gücü Osmanlı',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Cihan Devleti Osmanlı', weight: 3 },
  ),
  topic(
    'tyt-tar-milli-mucadele',
    'tyt-tar',
    'I. Dünya Savaşı, Millî Mücadele ve Atatürk İlkeleri',
    'tyt',
    'both',
    ALL_FIELDS,
    4,
    { theme: 'Millî Mücadele ve Cumhuriyet', weight: 3 },
  ),

  // ----- TYT Coğrafya -----
  topic(
    'tyt-cog-doga-harita',
    'tyt-cog',
    'Doğa-İnsan, Coğrafi Konum ve Harita Bilgisi',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    {
      theme: 'Coğrafyanın Doğası ve Mekânsal Bilgi Teknolojileri',
      maarifNote: 'Maarif Modelinde Coğrafi Bilgi Sistemleri (CBS) ve harita okuryazarlığı vurgulanır.',
      weight: 3,
    },
  ),
  topic(
    'tyt-cog-iklim-yer-sekilleri',
    'tyt-cog',
    'Atmosfer, İklim Bilgisi, İç-Dış Kuvvetler ve Türkiye Yer Şekilleri',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Doğal Sistemler ve Süreçler', weight: 3 },
  ),
  topic(
    'tyt-cog-nufus-bolge-afet',
    'tyt-cog',
    'Nüfus, Göç, Yerleşme, Bölgeler ve Doğal Afetler',
    'tyt',
    'both',
    ALL_FIELDS,
    3,
    { theme: 'Beşerî Sistemler ve Afet Bilinci', weight: 3 },
  ),

  // ----- TYT Felsefe -----
  topic(
    'tyt-fel-bilgi-varlik',
    'tyt-fel',
    'Felsefeyi Tanıma, Bilgi (Epistemoloji) ve Varlık (Ontoloji)',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'Felsefenin Doğası ve Temel Disiplinler', weight: 3 },
  ),
  topic(
    'tyt-fel-degerler-bilim',
    'tyt-fel',
    'Ahlak, Sanat, Din, Siyaset ve Bilim Felsefesi',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'Değerler ve Bilim Felsefesi', weight: 3 },
  ),

  // ----- TYT Din Kültürü -----
  topic(
    'tyt-din-bilgi-inanc-ahlak',
    'tyt-din',
    'Bilgi ve İnanç, İslamda İbadet ve Ahlak İlkeleri',
    'tyt',
    'both',
    ALL_FIELDS,
    1,
    { theme: 'İnanç ve Değerler', weight: 3 },
  ),
  topic(
    'tyt-din-peygamber-yorumlar',
    'tyt-din',
    'Hz. Muhammed, İslam Düşüncesinde Yorumlar ve Yaşayan Dinler',
    'tyt',
    'both',
    ALL_FIELDS,
    2,
    { theme: 'İslam Düşüncesi ve Kültür', weight: 3 },
  ),

  // ===========================================================================
  // STAGE 2: 11. SINIF (Türkiye Yüzyılı Maarif Modeli 2028+ & Klasik 11. Sınıf)
  // ===========================================================================

  // ----- 11. Sınıf Matematik (ayt-mat) -----
  topic(
    'maarif-11-mat-istatistik-korelasyon',
    'ayt-mat',
    'İki Nicel Değişken Arasındaki İlişki, Saçılım Grafikleri ve Korelasyon',
    '11',
    'maarif',
    SAY_EA,
    1,
    {
      theme: 'Tema 1: İstatistiksel Araştırma Süreci',
      maarifNote: 'Maarif Modeli 11. sınıf Tema 1: iki nicel değişkenin saçılım diyagramı ve doğrusal korelasyon yorumu.',
      weight: 2,
    },
  ),
  topic(
    'maarif-11-mat-veri-dagilimlari',
    'ayt-mat',
    'Veri Dağılımları ve İstatistiksel Yorumlama',
    '11',
    'maarif',
    SAY_EA,
    2,
    {
      theme: 'Tema 1: İstatistiksel Araştırma Süreci',
      maarifNote: 'Maarif Modeli 11. sınıf: veri dağılımlarının karşılaştırılması, çeyrekler açıklığı ve uç değer analizi.',
      weight: 2,
    },
  ),
  topic(
    'ayt-mat-11-trigonometrik-fonksiyonlar',
    'ayt-mat',
    'Trigonometrik Fonksiyonlar ve Birim Çember',
    '11',
    'both',
    SAY_EA,
    3,
    { theme: 'Tema 3: Nicelikler ve Değişimler', weight: 3 },
  ),
  topic(
    'ayt-mat-11-trigonometrik-ozdeslik-denklem',
    'ayt-mat',
    'Trigonometrik Özdeşlikler ve Denklemler',
    '11',
    'both',
    SAY_EA,
    4,
    {
      theme: 'Tema 3: Nicelikler ve Değişimler',
      maarifNote: 'Maarif Modelinde toplam-fark, yarım açı ve trigonometrik denklemler 11. sınıfta bütüncül işlenir.',
      weight: 3,
    },
  ),
  topic(
    'maarif-11-mat-ustel-fonksiyonlar',
    'ayt-mat',
    'Üstel Fonksiyonlar',
    '11',
    'maarif',
    SAY_EA,
    5,
    {
      theme: 'Tema 3: Nicelikler ve Değişimler',
      maarifNote: 'Maarif Modeli ile 12. sınıftan 11. sınıfa çekildi.',
      weight: 3,
    },
  ),
  topic(
    'maarif-11-mat-logaritma',
    'ayt-mat',
    'Logaritmik Fonksiyonlar ve Denklemler',
    '11',
    'maarif',
    SAY_EA,
    6,
    {
      theme: 'Tema 3: Nicelikler ve Değişimler',
      maarifNote: 'Maarif Modeli ile 12. sınıftan 11. sınıfa çekildi.',
      weight: 3,
    },
  ),
  topic(
    'ayt-mat-11-analitik-dogru',
    'ayt-mat',
    'Analitik Geometri: Doğru ve Eğim',
    '11',
    'both',
    SAY_EA,
    7,
    { theme: 'Tema 3: Nicelikler ve Değişimler', weight: 3 },
  ),
  topic(
    'klasik-11-mat-fonksiyon-uygulamalari',
    'ayt-mat',
    'Fonksiyonlarda Uygulamalar ve Parabol',
    '11',
    'klasik',
    SAY_EA,
    8,
    { theme: 'Klasik 11. Sınıf Fonksiyon Uygulamaları', weight: 3 },
  ),
  topic(
    'klasik-11-mat-esitsizlik-sistemleri',
    'ayt-mat',
    'İkinci Dereceden Denklem ve Eşitsizlik Sistemleri',
    '11',
    'klasik',
    SAY_EA,
    9,
    { theme: 'Klasik 11. Sınıf Eşitsizlik Sistemleri', weight: 3 },
  ),
  topic(
    'klasik-11-mat-karmasik-sayilar',
    'ayt-mat',
    'Karmaşık Sayılar',
    '11',
    'klasik',
    SAY_EA,
    10,
    {
      theme: 'Klasik AYT Cebir',
      maarifNote: 'YKS 2027 Klasik müfredatta yer alır; Maarif Modeli ortak programında daraltılmıştır.',
      weight: 2,
    },
  ),

  // ----- 11. Sınıf Geometri (ayt-geo) -----
  topic(
    'ayt-geo-11-cokgenler',
    'ayt-geo',
    'Çokgenler',
    '11',
    'both',
    SAY_EA,
    1,
    { theme: 'Tema 2: Geometrik Şekiller', weight: 2 },
  ),
  topic(
    'ayt-geo-11-dortgenler',
    'ayt-geo',
    'Dörtgenler ve Özel Dörtgenler',
    '11',
    'both',
    SAY_EA,
    2,
    { theme: 'Tema 2: Geometrik Şekiller', weight: 3 },
  ),
  topic(
    'ayt-geo-11-simetri-donusum',
    'ayt-geo',
    'Simetri ve Dönüşümler',
    '11',
    'both',
    SAY_EA,
    3,
    {
      theme: 'Tema 2: Geometrik Şekiller',
      maarifNote: 'Maarif 11. sınıfta öteleme, dönme ve eksen/nokta simetrisi koordinat düzleminde derinleştirilir.',
      weight: 3,
    },
  ),
  topic(
    'ayt-geo-11-cember-daire',
    'ayt-geo',
    'Çemberde Açı, Uzunluk ve Dairede Alan',
    '11',
    'both',
    SAY_EA,
    4,
    { theme: 'Tema 2: Geometrik Şekiller', weight: 3 },
  ),

  // ----- 11. Sınıf Fizik (ayt-fiz) -----
  topic(
    'ayt-fiz-11-vektorler-bagil',
    'ayt-fiz',
    'Vektörler, Bileşke Kuvvet ve Bağıl Hareket',
    '11',
    'both',
    SAY_ONLY,
    1,
    { theme: 'Ünite 1: Kuvvet ve Hareket', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-newton-ivmeli',
    'ayt-fiz',
    "Newton'un Hareket Yasaları ve Bir Boyutta Sabit İvmeli Hareket",
    '11',
    'both',
    SAY_ONLY,
    2,
    { theme: 'Ünite 1: Kuvvet ve Hareket', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-atislar',
    'ayt-fiz',
    'İki Boyutta Hareket ve Atışlar',
    '11',
    'both',
    SAY_ONLY,
    3,
    { theme: 'Ünite 1: Kuvvet ve Hareket', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-enerji-momentum',
    'ayt-fiz',
    'Enerji-Hareket, İtme ve Çizgisel Momentum',
    '11',
    'both',
    SAY_ONLY,
    4,
    { theme: 'Ünite 1: Kuvvet ve Hareket', weight: 3 },
  ),
  topic(
    'klasik-11-fiz-tork-denge',
    'ayt-fiz',
    'Tork, Denge, Ağırlık Merkezi ve Basit Makineler',
    '11',
    'klasik',
    SAY_ONLY,
    5,
    { theme: 'Klasik 11. Sınıf Denge ve Basit Makineler', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-elektrik-alan-potansiyel',
    'ayt-fiz',
    'Elektriksel Kuvvet, Elektrik Alan, Potansiyel ve İş',
    '11',
    'both',
    SAY_ONLY,
    6,
    { theme: 'Ünite 2: Elektrik ve Manyetizma', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-duzgun-alan-sigaclar',
    'ayt-fiz',
    'Düzgün Elektrik Alan ve Sığaçlar',
    '11',
    'both',
    SAY_ONLY,
    7,
    { theme: 'Ünite 2: Elektrik ve Manyetizma', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-manyetik-induksiyon',
    'ayt-fiz',
    'Manyetik Alan, Manyetik Kuvvet ve Elektromanyetik İndüksiyon',
    '11',
    'both',
    SAY_ONLY,
    8,
    { theme: 'Ünite 2: Elektrik ve Manyetizma', weight: 3 },
  ),
  topic(
    'ayt-fiz-11-alternatif-akim',
    'ayt-fiz',
    'Alternatif Akım ve Transformatörler',
    '11',
    'both',
    SAY_ONLY,
    9,
    { theme: 'Ünite 2: Elektrik ve Manyetizma', weight: 2 },
  ),
  topic(
    'maarif-11-fiz-dalga-mekanigi',
    'ayt-fiz',
    'Su ve Işık Dalgalarında Kırınım, Girişim, Doppler ve EM Dalgalar',
    '11',
    'maarif',
    SAY_ONLY,
    10,
    {
      theme: 'Ünite 3: Dalga Mekaniği',
      maarifNote: 'Maarif Modeli ile Dalga Mekaniği 11. sınıf Ünite 3 kapsamına alınmıştır.',
      weight: 3,
    },
  ),

  // ----- 11. Sınıf Kimya (ayt-kim) -----
  topic(
    'ayt-kim-11-modern-atom',
    'ayt-kim',
    'Kuantum Modeli, Orbitaller, Elektron Dizilimi ve Periyodik Özellikler',
    '11',
    'both',
    SAY_ONLY,
    1,
    { theme: 'Tema 1: Modern Atom Teorisi', weight: 3 },
  ),
  topic(
    'ayt-kim-11-yukseltgenme',
    'ayt-kim',
    'Periyodik Eğilimler ve Yükseltgenme Basamakları',
    '11',
    'both',
    SAY_ONLY,
    2,
    { theme: 'Tema 1: Modern Atom Teorisi', weight: 2 },
  ),
  topic(
    'ayt-kim-11-gaz-yasalari',
    'ayt-kim',
    'Gaz Yasaları ve İdeal Gaz Denklemi',
    '11',
    'both',
    SAY_ONLY,
    3,
    { theme: 'Tema 2: Gazlar ve Kimyasal Hesaplamalar', weight: 3 },
  ),
  topic(
    'ayt-kim-11-kinetik-kismi-basinc',
    'ayt-kim',
    'Kinetik Teori, Difüzyon, Gaz Karışımları, Kısmi Basınç ve Tepkime Hesaplamaları',
    '11',
    'both',
    SAY_ONLY,
    4,
    { theme: 'Tema 2: Gazlar ve Kimyasal Hesaplamalar', weight: 3 },
  ),
  topic(
    'ayt-kim-11-derisim-koligatif',
    'ayt-kim',
    'Çözücü-Çözünen Etkileşimleri, Derişim Birimleri ve Koligatif Özellikler',
    '11',
    'both',
    SAY_ONLY,
    5,
    { theme: 'Tema 3: Sıvı Çözeltiler ve Çözünürlük', weight: 3 },
  ),
  topic(
    'ayt-kim-11-cozunurluk',
    'ayt-kim',
    'Çözünürlük ve Çözünürlüğe Etki Eden Faktörler',
    '11',
    'both',
    SAY_ONLY,
    6,
    { theme: 'Tema 3: Sıvı Çözeltiler ve Çözünürlük', weight: 2 },
  ),

  // ----- 11. Sınıf Biyoloji (ayt-bio) -----
  topic(
    'ayt-bio-11-sinir-endokrin-duyu',
    'ayt-bio',
    'Sinir Sistemi, Endokrin Sistem ve Duyu Organları',
    '11',
    'both',
    SAY_ONLY,
    1,
    { theme: 'Tema 1: İnsan Fizyolojisi', weight: 3 },
  ),
  topic(
    'ayt-bio-11-destek-sindirim',
    'ayt-bio',
    'Destek-Hareket Sistemi ve Sindirim Sistemi',
    '11',
    'both',
    SAY_ONLY,
    2,
    { theme: 'Tema 1: İnsan Fizyolojisi', weight: 3 },
  ),
  topic(
    'ayt-bio-11-dolasim-bagisiklik',
    'ayt-bio',
    'Dolaşım ve Bağışıklık Sistemi',
    '11',
    'both',
    SAY_ONLY,
    3,
    { theme: 'Tema 1: İnsan Fizyolojisi', weight: 3 },
  ),
  topic(
    'ayt-bio-11-solunum-uriner',
    'ayt-bio',
    'Solunum Sistemi ve Üriner (Boşaltım) Sistem',
    '11',
    'both',
    SAY_ONLY,
    4,
    { theme: 'Tema 1: İnsan Fizyolojisi', weight: 3 },
  ),
  topic(
    'ayt-bio-11-ureme-embriyo',
    'ayt-bio',
    'Üreme Sistemi ve Embriyonik Gelişim',
    '11',
    'both',
    SAY_ONLY,
    5,
    { theme: 'Tema 1: İnsan Fizyolojisi', weight: 2 },
  ),
  topic(
    'ayt-bio-11-komunite-populasyon',
    'ayt-bio',
    'Komünite Ekolojisi, Süksesyon ve Popülasyon Dinamikleri',
    '11',
    'both',
    SAY_ONLY,
    6,
    { theme: 'Tema 2: Komünite ve Popülasyon Ekolojisi', weight: 3 },
  ),

  // ----- 11. Sınıf Edebiyat (ayt-edb) -----
  topic(
    'ayt-edb-11-donemler',
    'ayt-edb',
    'Tanzimat, Servetifünun, Fecriâti ve Millî Edebiyat Dönemleri',
    '11',
    'both',
    EA_SOZ,
    1,
    { theme: '11. Sınıf Edebiyat Dönemleri', weight: 3 },
  ),
  topic(
    'ayt-edb-11-roman-tiyatro',
    'ayt-edb',
    'Roman ve Tiyatro',
    '11',
    'both',
    EA_SOZ,
    2,
    { theme: 'Anlatmaya ve Göstermeye Bağlı Metinler', weight: 3 },
  ),
  topic(
    'ayt-edb-11-ogretici-metinler',
    'ayt-edb',
    'Makale, Sohbet, Fıkra, Eleştiri ve Mülakat-Röportaj',
    '11',
    'both',
    EA_SOZ,
    3,
    { theme: 'Öğretici Metinler', weight: 2 },
  ),
  topic(
    'ayt-edb-11-dil-anlatim',
    'ayt-edb',
    'Cümlenin Ögeleri ve Anlatım Bozuklukları',
    '11',
    'both',
    EA_SOZ,
    4,
    { theme: 'Dil ve Anlatım Becerileri', weight: 2 },
  ),

  // ----- 11. Sınıf Tarih (ayt-tar1 & ayt-tar2) -----
  topic(
    'ayt-tar1-11-degisen-dunya-osmanli',
    'ayt-tar1',
    'Değişen Dünya Dengeleri Karşısında Osmanlı Siyaseti ve Değişim Çağında Avrupa',
    '11',
    'both',
    EA_SOZ,
    1,
    { theme: 'Değişen Dünya Dengeleri', weight: 3 },
  ),
  topic(
    'ayt-tar1-11-denge-devrim-sermaye',
    'ayt-tar1',
    'Uluslararası İlişkilerde Denge Stratejisi, Devrimler Çağı ve Sermaye-Emek',
    '11',
    'both',
    EA_SOZ,
    2,
    { theme: 'Devrimler Çağı ve Diplomasi', weight: 3 },
  ),
  topic(
    'ayt-tar2-11-avrupa-devrim-sermaye',
    'ayt-tar2',
    'Yeni-Yakın Çağ Avrupa, Denge Stratejisi, Devrimler ve Sermaye-Emek',
    '11',
    'both',
    SOZ_ONLY,
    1,
    { theme: '11. Sınıf Tarih-2 Derinleştirme', weight: 3 },
  ),

  // ----- 11. Sınıf Coğrafya (ayt-cog1 & ayt-cog2) -----
  topic(
    'ayt-cog1-11-ekosistem-nufus',
    'ayt-cog1',
    'Biyoçeşitlilik, Ekosistemler, Nüfus Politikaları ve Şehirleşme',
    '11',
    'both',
    EA_SOZ,
    1,
    { theme: 'Doğal Sistemler ve Beşerî Süreçler', weight: 3 },
  ),
  topic(
    'ayt-cog1-11-ekonomi-kuresel-cevre',
    'ayt-cog1',
    'Ekonomik Faaliyetler (Üretim-Dağıtım-Tüketim), Küresel Etkileşim ve Çevre',
    '11',
    'both',
    EA_SOZ,
    2,
    { theme: 'Ekonomi, Kültür Bölgeleri ve Çevre', weight: 3 },
  ),
  topic(
    'ayt-cog2-11-ekosistem-kultur-cevre',
    'ayt-cog2',
    'Biyoçeşitlilik, Kültür Bölgeleri, Üretim-Dağıtım-Tüketim ve Çevre-Toplum',
    '11',
    'both',
    SOZ_ONLY,
    1,
    { theme: '11. Sınıf Küresel Etkileşim ve Çevre', weight: 3 },
  ),

  // ----- 11. Sınıf Felsefe (ayt-fel) -----
  topic(
    'ayt-fel-11-ilk-orta-cag',
    'ayt-fel',
    'MÖ 6. yy – MS 2. yy ve MS 2. – 15. yy Felsefesi',
    '11',
    'both',
    SOZ_ONLY,
    1,
    { theme: 'İlk ve Orta Çağ Felsefesi', weight: 3 },
  ),
  topic(
    'ayt-fel-11-modern-cagdas',
    'ayt-fel',
    '15.–17. yy, 18.–19. yy ve 20. yy Felsefesi',
    '11',
    'both',
    SOZ_ONLY,
    2,
    { theme: 'Modern ve Çağdaş Felsefe', weight: 3 },
  ),

  // ----- 11. Sınıf Din Kültürü (ayt-din) -----
  topic(
    'ayt-din-11-ahiret-peygamber',
    'ayt-din',
    "Dünya ve Ahiret, Kur'an'a Göre Hz. Muhammed",
    '11',
    'both',
    SOZ_ONLY,
    1,
    { theme: 'İnanç ve Nübüvvet', weight: 3 },
  ),
  topic(
    'ayt-din-11-inanc-yahudilik-hristiyanlik',
    'ayt-din',
    'İnançla İlgili Meseleler, Yahudilik ve Hristiyanlık',
    '11',
    'both',
    SOZ_ONLY,
    2,
    { theme: 'İnanç Meseleleri ve Semavi Dinler', weight: 3 },
  ),

  // ===========================================================================
  // STAGE 3: 12. SINIF / AYT (Maarif 2028+ & Klasik 2027)
  // ===========================================================================

  // ----- 12. Sınıf Matematik (ayt-mat) -----
  topic(
    'klasik-12-mat-ustel-logaritma',
    'ayt-mat',
    'Üstel ve Logaritmik Fonksiyonlar (Klasik 12. Sınıf)',
    '12',
    'klasik',
    SAY_EA,
    11,
    { theme: 'Klasik 12. Sınıf Logaritma', weight: 3 },
  ),
  topic(
    'ayt-mat-12-diziler',
    'ayt-mat',
    'Diziler (Aritmetik ve Geometrik Diziler)',
    '12',
    'both',
    SAY_EA,
    12,
    { theme: 'Diziler ve Modelleme', weight: 3 },
  ),
  topic(
    'ayt-mat-12-limit-sureklilik',
    'ayt-mat',
    'Limit ve Süreklilik',
    '12',
    'both',
    SAY_EA,
    13,
    { theme: 'Değişimin Analizi', weight: 3 },
  ),
  topic(
    'ayt-mat-12-turev',
    'ayt-mat',
    'Türev (Alma, Geometrik Yorum, Ekstremum ve Maksimum-Minimum)',
    '12',
    'both',
    SAY_EA,
    14,
    {
      theme: 'Değişimin Analizi',
      maarifNote: 'Maarif Modelinde Türev korunurken İntegral ortak müfredattan çıkarılmıştır.',
      weight: 3,
    },
  ),
  topic(
    'klasik-12-mat-integral',
    'ayt-mat',
    'İntegral (Belirsiz/Belirli İntegral, Değişken Değiştirme ve Alan)',
    '12',
    'klasik',
    SAY_EA,
    15,
    {
      theme: 'Klasik 12. Sınıf İntegral',
      maarifNote: 'YKS 2027 Klasik müfredatta bulunur; Maarif Modeli ortak müfredatından çıkarılmıştır.',
      weight: 3,
    },
  ),

  // ----- 12. Sınıf Geometri (ayt-geo) -----
  topic(
    'klasik-12-geo-cember-analitik',
    'ayt-geo',
    'Çemberin Analitik İncelenmesi',
    '12',
    'klasik',
    SAY_EA,
    5,
    { theme: 'Klasik 12. Sınıf Analitik Geometri', weight: 2 },
  ),
  topic(
    'ayt-geo-12-uzay-trigo',
    'ayt-geo',
    'Katı Cisimler ve Geometride Trigonometrik Uygulamalar',
    '12',
    'both',
    SAY_EA,
    6,
    { theme: 'Uzay Geometri ve Trigonometri', weight: 3 },
  ),

  // ----- 12. Sınıf Fizik (ayt-fiz) -----
  topic(
    'ayt-fiz-12-cembersel-kepler',
    'ayt-fiz',
    'Düzgün Çembersel Hareket, Açısal Momentum ve Kütle Çekim-Kepler',
    '12',
    'both',
    SAY_ONLY,
    11,
    { theme: 'Çembersel Hareket ve Gök Mekaniği', weight: 3 },
  ),
  topic(
    'ayt-fiz-12-basit-harmonik',
    'ayt-fiz',
    'Basit Harmonik Hareket',
    '12',
    'both',
    SAY_ONLY,
    12,
    { theme: 'Salınım Hareketi', weight: 3 },
  ),
  topic(
    'klasik-12-fiz-dalga-mekanigi',
    'ayt-fiz',
    'Dalga Mekaniği (Kırınım, Girişim, Doppler ve EM Dalgalar)',
    '12',
    'klasik',
    SAY_ONLY,
    13,
    { theme: 'Klasik 12. Sınıf Dalga Mekaniği', weight: 3 },
  ),
  topic(
    'ayt-fiz-12-modern-fizik',
    'ayt-fiz',
    'Atom Fiziği, Radyoaktivite ve Modern Fizik (Fotoelektrik, Compton, De Broglie)',
    '12',
    'both',
    SAY_ONLY,
    14,
    { theme: 'Modern Fizik ve Teknoloji', weight: 3 },
  ),

  // ----- 12. Sınıf Kimya (ayt-kim) -----
  topic(
    'ayt-kim-12-enerji-hiz-denge',
    'ayt-kim',
    'Kimyasal Tepkimelerde Enerji, Hız ve Denge (Asit-Baz ve Kçç)',
    '12',
    'both',
    SAY_ONLY,
    7,
    { theme: 'Enerji, Kinetik ve Denge', weight: 3 },
  ),
  topic(
    'ayt-kim-12-elektrokimya',
    'ayt-kim',
    'Kimya ve Elektrik (Redoks, Galvanik Piller, Elektroliz)',
    '12',
    'both',
    SAY_ONLY,
    8,
    { theme: 'Elektrokimya', weight: 3 },
  ),
  topic(
    'ayt-kim-12-organik-kimya',
    'ayt-kim',
    'Karbon Kimyasına Giriş ve Organik Bileşikler',
    '12',
    'both',
    SAY_ONLY,
    9,
    { theme: 'Organik Kimya', weight: 3 },
  ),

  // ----- 12. Sınıf Biyoloji (ayt-bio) -----
  topic(
    'ayt-bio-12-genden-proteine',
    'ayt-bio',
    'Genden Proteine (DNA, RNA, Protein Sentezi ve Biyoteknoloji)',
    '12',
    'both',
    SAY_ONLY,
    7,
    { theme: 'Moleküler Biyoloji', weight: 3 },
  ),
  topic(
    'ayt-bio-12-solunum-fotosentez',
    'ayt-bio',
    'Hücresel Solunum, Fermantasyon, Fotosentez ve Kemosentez',
    '12',
    'both',
    SAY_ONLY,
    8,
    { theme: 'Canlılarda Enerji Dönüşümleri', weight: 3 },
  ),
  topic(
    'ayt-bio-12-bitki-biyolojisi',
    'ayt-bio',
    'Bitki Biyolojisi',
    '12',
    'both',
    SAY_ONLY,
    9,
    { theme: 'Bitki Biyolojisi', weight: 3 },
  ),

  // ----- 12. Sınıf Edebiyat (ayt-edb) -----
  topic(
    'ayt-edb-12-siir-halk-divan',
    'ayt-edb',
    'Şiir Bilgisi, Edebi Sanatlar, Halk ve Divan Edebiyatı',
    '12',
    'both',
    EA_SOZ,
    5,
    { theme: 'Şiir Geleneği ve Söz Sanatları', weight: 3 },
  ),
  topic(
    'ayt-edb-12-cumhuriyet-akimlar',
    'ayt-edb',
    'Cumhuriyet Dönemi Edebiyatı ve Batı Edebiyatı Akımları',
    '12',
    'both',
    EA_SOZ,
    6,
    { theme: 'Cumhuriyet Edebiyatı', weight: 3 },
  ),

  // ----- 12. Sınıf Tarih (ayt-tar1 & ayt-tar2) -----
  topic(
    'ayt-tar1-12-inkilap-tarihi',
    'ayt-tar1',
    'T.C. İnkılap Tarihi, Millî Mücadele ve Atatürk Dönemi Dış Politika',
    '12',
    'both',
    EA_SOZ,
    3,
    { theme: 'İnkılap Tarihi ve Atatürkçülük', weight: 3 },
  ),
  topic(
    'ayt-tar2-12-cagdas-tarih',
    'ayt-tar2',
    'İki Savaş Arası, II. Dünya Savaşı, Soğuk Savaş ve Küreselleşen Dünya',
    '12',
    'both',
    SOZ_ONLY,
    2,
    { theme: 'Çağdaş Türk ve Dünya Tarihi', weight: 3 },
  ),

  // ----- 12. Sınıf Coğrafya (ayt-cog1 & ayt-cog2) -----
  topic(
    'ayt-cog1-12-turkiye-cografyasi',
    'ayt-cog1',
    'Türkiye Ekonomisi, Bölgesel Kalkınma Projeleri ve Küresel Ortam',
    '12',
    'both',
    EA_SOZ,
    3,
    { theme: 'Türkiye Coğrafyası ve Kalkınma', weight: 3 },
  ),
  topic(
    'ayt-cog2-12-jeopolitik-ticaret',
    'ayt-cog2',
    'Küresel Ticaret, Uluslararası Örgütler, Jeopolitik ve Sürdürülebilir Kalkınma',
    '12',
    'both',
    SOZ_ONLY,
    2,
    { theme: 'Küresel Ticaret ve Jeopolitik', weight: 3 },
  ),

  // ----- 12. Sınıf Felsefe Grubu (ayt-fel) -----
  topic(
    'ayt-fel-12-psikoloji-sosyoloji',
    'ayt-fel',
    'Psikoloji ve Sosyoloji Temel Süreçleri',
    '12',
    'both',
    SOZ_ONLY,
    3,
    { theme: 'Psikoloji ve Sosyoloji', weight: 3 },
  ),
  topic(
    'ayt-fel-12-mantik',
    'ayt-fel',
    'Klasik ve Sembolik Mantık',
    '12',
    'both',
    SOZ_ONLY,
    4,
    { theme: 'Mantık', weight: 3 },
  ),

  // ----- 12. Sınıf Din Kültürü (ayt-din) -----
  topic(
    'ayt-din-12-islam-bilim-guncel',
    'ayt-din',
    'İslam-Bilim İlişkisi, Tasavvuf, Güncel Dini Meseleler ve Hint-Çin Dinleri',
    '12',
    'both',
    SOZ_ONLY,
    3,
    { theme: 'İslam Medeniyeti ve Güncel Meseleler', weight: 3 },
  ),

  // ===========================================================================
  // STAGE 4: YDT (YDT İngilizce — ydt-ing)
  // ===========================================================================
  topic(
    'ydt-ing-vocab-grammar',
    'ydt-ing',
    'Vocabulary, Phrasal Verbs & Core Grammar (Tenses, Modals, Passive)',
    'ydt',
    'both',
    DIL_ONLY,
    1,
    { theme: 'Lexical & Structural Competence', weight: 3 },
  ),
  topic(
    'ydt-ing-clauses-conditionals',
    'ydt-ing',
    'Clauses (Relative, Noun, Adverbial), Conditionals & Conjunctions',
    'ydt',
    'both',
    DIL_ONLY,
    2,
    { theme: 'Complex Structures & Discourse', weight: 3 },
  ),
  topic(
    'ydt-ing-reading-cloze',
    'ydt-ing',
    'Cloze Test, Reading Comprehension, Paragraph Completion & Irrelevant Sentence',
    'ydt',
    'both',
    DIL_ONLY,
    3,
    { theme: 'Academic Reading & Coherence', weight: 3 },
  ),
  topic(
    'ydt-ing-translation-restatement',
    'ydt-ing',
    'Translation, Restatement, Dialogue & Situational Response',
    'ydt',
    'both',
    DIL_ONLY,
    4,
    { theme: 'Functional English & Mediation', weight: 3 },
  ),
];

const SUBJECT_ORDER = new Map<string, number>(SUBJECTS.map((s) => [s.id, s.order]));

export interface GetCurriculumTopicsOptions {
  system: CurriculumSystem;
  stage?: CurriculumStage | 'all';
  field?: YksField | 'ALL';
  subjectId?: string;
}

export function resolveCurriculumSystem(
  yksYear?: number,
  override?: 'auto' | CurriculumSystem,
): CurriculumSystem {
  if (override === 'klasik' || override === 'maarif') {
    return override;
  }
  return typeof yksYear === 'number' && yksYear >= 2028 ? 'maarif' : 'klasik';
}

export function getCurriculumTopics(opts: GetCurriculumTopicsOptions): CurriculumTopic[] {
  const { system, stage = 'all', field = 'ALL', subjectId } = opts;
  return CURRICULUM_TOPICS.filter((item) => {
    if (item.system !== 'both' && item.system !== system) return false;
    if (stage !== 'all' && item.stage !== stage) return false;
    if (field !== 'ALL' && !item.fields.includes(field)) return false;
    if (subjectId && item.subjectId !== subjectId) return false;
    return true;
  }).sort((a, b) => {
    const subjDiff = (SUBJECT_ORDER.get(a.subjectId) ?? 999) - (SUBJECT_ORDER.get(b.subjectId) ?? 999);
    if (subjDiff !== 0) return subjDiff;
    return a.order - b.order;
  });
}

export function getCurriculumTopicById(
  topicId: string,
  system?: CurriculumSystem,
): CurriculumTopic | undefined {
  return CURRICULUM_TOPICS.find((item) => {
    if (item.id !== topicId) return false;
    if (!system) return true;
    return item.system === 'both' || item.system === system;
  });
}

export function getCurriculumSubjects(
  system: CurriculumSystem,
  stage: CurriculumStage | 'all' = 'all',
  field: YksField | 'ALL' = 'ALL',
): string[] {
  const topics = getCurriculumTopics({ system, stage, field });
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of topics) {
    if (!seen.has(item.subjectId)) {
      seen.add(item.subjectId);
      ordered.push(item.subjectId);
    }
  }
  return ordered.sort((a, b) => (SUBJECT_ORDER.get(a) ?? 999) - (SUBJECT_ORDER.get(b) ?? 999));
}
