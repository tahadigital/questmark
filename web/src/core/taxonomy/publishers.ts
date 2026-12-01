export interface PublisherGroup {
  id: string;
  label: string;
  items: string[];
}

export const PUBLISHER_GROUPS: PublisherGroup[] = [
  {
    id: 'osym',
    label: 'Resmî & ÖSYM',
    items: ['ÖSYM Çıkmış', 'MEB 3 Adım', 'MEB OGM Materyal', 'MEB Dört Dörtlük'],
  },
  {
    id: 'tg',
    label: 'Türkiye Geneli (TG) Kurumsal',
    items: [
      'Özdebir',
      'TÖDER',
      '3D TG',
      'Bilgi Sarmal TG',
      '345 TG',
      'Paraf TG',
      'Limit TG',
      'Krallar Karması',
      'BES / Ulti',
    ],
  },
  {
    id: 'mainstream',
    label: 'Ana Akım & Yüksek ÖSYM Uyumu',
    items: [
      '345 (ÜçDörtBeş)',
      'Bilgi Sarmal',
      '3D Yayınları',
      'Toprak',
      'Hız ve Renk',
      'Paraf',
      'Karekök',
      'Yayın Denizi',
      'Kafa Dengi',
    ],
  },
  {
    id: 'advanced',
    label: 'Derece & İleri Zorluk',
    items: [
      'Orijinal',
      'Apotemi',
      'Barış Yayınları',
      'Acil Yayınları',
      'Eyüp B.',
      'Metin Yayınları',
      'Endemik',
      'Supara',
    ],
  },
  {
    id: 'subject',
    label: 'Branş Uzmanları',
    items: [
      'Aydın',
      'Miray',
      'Orbital',
      'Biyotik',
      'Palme',
      'Çap',
      'Limit',
      'Kronometre',
      'Modadil',
      'YDS Publishing',
    ],
  },
  {
    id: 'personal',
    label: 'Kişisel / Okul',
    items: ['Dershane / Okul Denemesi', 'Kendi Notum / Hoca Sorusu'],
  },
];

export const PUBLISHERS: string[] = Array.from(
  new Set(PUBLISHER_GROUPS.flatMap((g) => g.items)),
);
