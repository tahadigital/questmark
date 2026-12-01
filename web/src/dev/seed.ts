import { deleteOrphanBlobs, putBlob } from '../core/db/blobs';
import { db } from '../core/db/db';
import { computeOsymNet } from '../core/db/repos';
import { emit } from '../core/events';
import { subjectById } from '../core/taxonomy/subjects';
import { DAY_MS, toLocalDayKey } from '../core/time';
import type {
  Choice,
  Deneme,
  ErrorLogEntry,
  ErrorType,
  Exam,
  Flag,
  Intent,
  MiniExamRecord,
  Question,
  ReviewLog,
  Understanding,
} from '../core/types';
import {
  renderSeedQuestionImage,
  renderSeedSolutionImage,
  type SeedDiagramKind,
} from './seedImages';

const SEED_PREFIX = 'seed-';
const SEED_KV_KEY = 'seedMeta';

interface SeedQuestionBlueprint {
  id: string;
  exam: Exam;
  subjectId: string;
  topicId: string;
  intent: Intent;
  denemeId: string | null;
  questionNo: number;
  source: string;
  correctAnswer: Choice;
  userAnswer: Choice | null;
  note: string;
  aiNote?: string;
  goldenRule?: string;
  tags: string[];
  errorTypes: ErrorType[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  bookmarked: Flag;
  favorite: Flag;
  stuckCount: number;
  diagram: SeedDiagramKind;
  lines: string[];
  choices: [string, string, string, string, string];
  solutionSteps?: string[];
  // Scheduling profile
  profile: 'blindspot' | 'overdue' | 'due_today' | 'new' | 'leech' | 'recent_partial';
  daysBack: number;
}

const BLUEPRINTS: SeedQuestionBlueprint[] = [
  // ===== 4 Backdated 'tam' cards (32-44 days ago) with blindSpotDueAt in the past =====
  {
    id: 'seed-q-01',
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-sayi-kesir-problemleri',
    intent: 'kalip_tuzak',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 14,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'C',
    userAnswer: 'B',
    note: 'Kalanın 2/5 ifadesini baştaki bütünden değil kalan miktardan almak gerekiyor.',
    goldenRule:
      'Kesir problemlerinde "kalanın" ifadesi varsa başlangıç miktarını paydaların EKOK\'u (ör. 20x) seç; her adımı kalan üzerinden yürüt.',
    tags: ['problemler', 'kesir', 'tuzak'],
    errorTypes: ['dikkat'],
    difficulty: 3,
    bookmarked: 1,
    favorite: 1,
    stuckCount: 1,
    diagram: 'none',
    lines: [
      'Bir depodaki suyun önce 1/4\'ü, sonra kalan suyun 2/5\'i kullanılıyor.',
      'Depoda son durumda 27 litre su kaldığına göre, başlangıçta kaç litre su vardır?',
    ],
    choices: ['A) 48', 'B) 54', 'C) 60', 'D) 72', 'E) 80'],
    solutionSteps: [
      '1. Başlangıçtaki suya 20x diyelim (4 ve 5\'in ortak katı).',
      '2. 1/4\'ü gidince 15x kalır. 15x\'in 2/5\'i = 6x kullanılır, geriye 9x kalır.',
      '3. 9x = 27 ⇒ x = 3 ⇒ Başlangıç = 20 · 3 = 60 litre.',
    ],
    profile: 'blindspot',
    daysBack: 42,
  },
  {
    id: 'seed-q-02',
    exam: 'TYT',
    subjectId: 'tyt-geo',
    topicId: 'tyt-geo-ozel-ucgenler',
    intent: 'yanlis',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 33,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'D',
    userAnswer: 'C',
    note: 'Eşkenar üçgende iç açılar 60°\'dir; dış açı kendisine komşu olmayan iki iç açının toplamına eşittir.',
    tags: ['üçgen', 'ikizkenar', 'eşkenar', 'açı'],
    errorTypes: ['kavram'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'triangle',
    lines: [
      'ABC üçgeninde D ∈ [BC] ve |AB| = |AD| = |DC| olarak veriliyor.',
      'm(ABC) = 60° olduğuna göre m(DAC) = α açısı kaç derecedir?',
    ],
    choices: ['A) 15°', 'B) 20°', 'C) 25°', 'D) 30°', 'E) 35°'],
    solutionSteps: [
      '1. |AB| = |AD| ve m(ABC) = 60° olduğundan ABD eşkenar üçgendir: m(ADB) = 60°.',
      '2. |AD| = |DC| olduğundan ADC ikizkenar üçgendir: m(DAC) = m(ACD) = α.',
      '3. Dış açı özelliğinden α + α = m(ADB) = 60° ⇒ α = 30° bulunur.',
    ],
    profile: 'blindspot',
    daysBack: 38,
  },
  {
    id: 'seed-q-03',
    exam: 'AYT',
    subjectId: 'ayt-mat',
    topicId: 'ayt-mat-turev',
    intent: 'kalip_tuzak',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 26,
    source: '3D AYT Deneme 2',
    correctAnswer: 'B',
    userAnswer: 'A',
    note: 'Türev grafiği verildiğinde x eksenini kestiği noktada işaret değişmiyorsa ekstremum yoktur!',
    goldenRule:
      'Türev grafiğinde f\'(x) = 0 olduğu noktada işaret (+ ↔ -) değişmiyorsa (teğet kök) yerel ekstremum yoktur.',
    tags: ['türev', 'ekstremum', 'grafik'],
    errorTypes: ['kalip', 'dikkat'],
    difficulty: 4,
    bookmarked: 1,
    favorite: 1,
    stuckCount: 2,
    diagram: 'graph',
    lines: [
      'Gerçel sayılarda tanımlı f fonksiyonunun türevi olan f\'(x) grafiği şekilde verilmiştir.',
      'Buna göre f(x) fonksiyonunun yerel ekstremum noktalarının apsisleri toplamı kaçtır?',
    ],
    choices: ['A) -2', 'B) 1', 'C) 3', 'D) 4', 'E) 6'],
    solutionSteps: [
      '1. Ekstremum için f\'(x) = 0 olmalı ve o noktada işaret değiştirmelidir.',
      '2. Teğet olduğu kökte işaret değişmediği için sadece kesen kökler alınır: toplam = 1.',
    ],
    profile: 'blindspot',
    daysBack: 35,
  },
  {
    id: 'seed-q-04',
    exam: 'TYT',
    subjectId: 'tyt-fiz',
    topicId: 'tyt-fiz-optik',
    intent: 'yanlis',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 7,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'E',
    userAnswer: 'D',
    note: 'Işık az yoğun ortamdan çok yoğun ortama geçerken normale yaklaşarak kırılır; frekans değişmez.',
    goldenRule:
      'Işık ortam değiştirirken frekans yalnızca kaynağa bağlı olduğu için sabittir; yoğun ortamda hız ve dalga boyu azalır.',
    tags: ['optik', 'ışık', 'kırılma'],
    errorTypes: ['kavram'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'wave',
    lines: [
      'Tek renkli bir ışık ışını havadan suya geçerken hızı, dalga boyu ve frekansı nasıl değişir?',
      'I. Hızı azalır   II. Dalga boyu azalır   III. Frekansı değişmez',
    ],
    choices: ['A) Yalnız I', 'B) Yalnız II', 'C) I ve II', 'D) II ve III', 'E) I, II ve III'],
    solutionSteps: [
      '1. Frekans yalnızca kaynağa bağlıdır; ortam değişse de sabit kalır.',
      '2. Su havadan daha yoğun olduğundan ışık hızı ve λ = v/f dalga boyu azalır.',
    ],
    profile: 'blindspot',
    daysBack: 33,
  },

  // ===== 3 Chronic Leeches (lapses >= 4, stuckCount >= 3) =====
  {
    id: 'seed-q-05',
    exam: 'AYT',
    subjectId: 'ayt-mat',
    topicId: 'ayt-mat-integral',
    intent: 'yanlis',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 29,
    source: '3D AYT Deneme 2',
    correctAnswer: 'A',
    userAnswer: 'C',
    note: 'Değişken değiştirmede sınırları da yeni değişkene çevirmeyi unutma!',
    aiNote: '[14.11.2026] Takıldım: İşlem Hatası — u = x²+1 dönüşümünde üst sınırı değiştirmeyi unuttum.',
    goldenRule:
      'Belirli integralde u = g(x) dönüşümü yaptığında alt ve üst sınırları da mutlaka yeni u değerlerine çevir.',
    tags: ['integral', 'değişken değiştirme'],
    errorTypes: ['islem', 'kalip'],
    difficulty: 5,
    bookmarked: 1,
    favorite: 1,
    stuckCount: 4,
    diagram: 'graph',
    lines: [
      '∫₀² 2x · f\'(x² + 1) dx integrali, f(1) = 3 ve f(5) = 11 olduğuna göre kaçtır?',
    ],
    choices: ['A) 8', 'B) 10', 'C) 12', 'D) 14', 'E) 16'],
    solutionSteps: [
      '1. u = x² + 1 ⇒ du = 2x dx.',
      '2. x = 0 ⇒ u = 1 ve x = 2 ⇒ u = 5.',
      '3. ∫₁⁵ f\'(u) du = f(5) - f(1) = 11 - 3 = 8.',
    ],
    profile: 'leech',
    daysBack: 12,
  },
  {
    id: 'seed-q-06',
    exam: 'AYT',
    subjectId: 'ayt-fiz',
    topicId: 'ayt-fiz-newton-yasalari',
    intent: 'yanlis',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 4,
    source: '3D AYT Deneme 2',
    correctAnswer: 'D',
    userAnswer: 'B',
    note: 'Eğik düzlemde sürtünme yönü hareket eğilimine zıttır; normal kuvvet mg·cos37° alınır.',
    goldenRule:
      'Eğik düzlemde normal kuvvet N = m·g·cos(α), sürtünme f_s = k·N olur ve yönü daima hareket eğilimine zıttır.',
    tags: ['dinamik', 'sürtünme', 'eğik düzlem'],
    errorTypes: ['kavram', 'islem'],
    difficulty: 4,
    bookmarked: 1,
    favorite: 0,
    stuckCount: 3,
    diagram: 'forces',
    lines: [
      '37° eğimli sürtünmeli (k = 0,5) düzlemde 2 kg kütleli cisim F = 24 N kuvvetle yukarı çekiliyor.',
      'Cismin ivmesi kaç m/s² olur? (g = 10 m/s², sin37° = 0,6, cos37° = 0,8)',
    ],
    choices: ['A) 0,5', 'B) 1', 'C) 1,5', 'D) 2', 'E) 3'],
    solutionSteps: [
      '1. mg·sin37° = 20 · 0,6 = 12 N (aşağı).',
      '2. f_s = k · mg·cos37° = 0,5 · 20 · 0,8 = 8 N (aşağı).',
      '3. F_net = 24 - 12 - 8 = 4 N ⇒ a = 4 / 2 = 2 m/s².',
    ],
    profile: 'leech',
    daysBack: 10,
  },
  {
    id: 'seed-q-07',
    exam: 'AYT',
    subjectId: 'ayt-kim',
    topicId: 'ayt-kim-kimyasal-denge',
    intent: 'kalip_tuzak',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 19,
    source: '3D AYT Deneme 2',
    correctAnswer: 'C',
    userAnswer: 'A',
    note: 'Kc sadece sıcaklıkla değişir! Hacim değişimi denge yönünü kaydırır ama Kc sabit kalır.',
    goldenRule:
      'Denge sabiti Kc yalnızca sıcaklıkla değişir; hacim veya derişim değişimi dengeyi kaydırsa da Kc sabit kalır.',
    tags: ['denge', 'le chatelier', 'kc'],
    errorTypes: ['kavram'],
    difficulty: 4,
    bookmarked: 0,
    favorite: 1,
    stuckCount: 4,
    diagram: 'table',
    lines: [
      'X₂(g) + 3Y₂(g) ⇌ 2XY₃(g) + ısı tepkimesi sabit sıcaklıkta dengedeyken kabın hacmi yarıya indiriliyor.',
      'Yeni denge kurulduğunda hangisi kesinlikle artar?',
    ],
    choices: ['A) Kc değeri', 'B) Y₂ mol sayısı', 'C) XY₃ derişimi', 'D) Toplam mol', 'E) Geri hız sabiti'],
    solutionSteps: [
      '1. Hacim yarıya inerse tüm gaz derişimleri önce 2 katına çıkar.',
      '2. Sistem mol sayısının az olduğu ürünlere (sağa) kayar; XY₃ derişimi artar, Kc değişmez.',
    ],
    profile: 'leech',
    daysBack: 9,
  },

  // ===== Overdue / Due today / Recent cards across TYT & AYT =====
  {
    id: 'seed-q-08',
    exam: 'TYT',
    subjectId: 'tyt-turkce',
    topicId: 'tyt-turkce-paragrafta-anlam',
    intent: 'yanlis',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 22,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'B',
    userAnswer: 'E',
    note: '"Değinilmemiştir" kökünü olumlu okudum; şıkları metinle tek tek eşleştir.',
    tags: ['paragraf', 'olumsuz kök'],
    errorTypes: ['dikkat'],
    difficulty: 2,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 2,
    diagram: 'none',
    lines: [
      'Modern mimaride ışığın kullanımı yalnızca estetik bir tercih değil, aynı zamanda enerji verimliliğini belirleyen temel bir unsurdur.',
      'Bu parçadan hareketle aşağıdakilerden hangisine değinilmemiştir?',
    ],
    choices: [
      'A) Işığın işlevsel rolüne',
      'B) Tarihsel malzeme maliyetine',
      'C) Enerji verimliliğine',
      'D) Estetik kaygıya',
      'E) Modern yaklaşımın çok yönlülüğüne',
    ],
    profile: 'overdue',
    daysBack: 5,
  },
  {
    id: 'seed-q-09',
    exam: 'TYT',
    subjectId: 'tyt-turkce',
    topicId: 'tyt-turkce-yazim-kurallari',
    intent: 'kalip_tuzak',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 11,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'D',
    userAnswer: 'A',
    note: 'TDK: "birçok", "birkaç", "hiçbir" bitişik; "herhangi bir", "pek çok", "hiç kimse" ayrı yazılır.',
    goldenRule:
      'TDK Yazım: "birçok", "birkaç", "hiçbir" bitişik; "herhangi bir", "pek çok" ve "hiç kimse" daima ayrı yazılır.',
    tags: ['yazım', 'tdk', 'bitişik-ayrı'],
    errorTypes: ['kalip'],
    difficulty: 3,
    bookmarked: 1,
    favorite: 0,
    stuckCount: 1,
    diagram: 'none',
    lines: [
      'Aşağıdaki ifadelerin hangisinde birleşik sözcüklerin yazımıyla ilgili yanlışlık yapılmıştır?',
      'I. Pek çok öğrenci  II. Herhangi bir sorun  III. Bir çok örnek  IV. Hiçbir gerekçe',
    ],
    choices: ['A) Yalnız I', 'B) Yalnız II', 'C) II ve III', 'D) Yalnız III', 'E) III ve IV'],
    solutionSteps: [
      '1. "Bir çok" yanlış, doğrusu bitişik "birçok" şeklindedir.',
      '2. "Pek çok" ve "herhangi bir" ayrı, "hiçbir" bitişik yazılır.',
    ],
    profile: 'due_today',
    daysBack: 4,
  },
  {
    id: 'seed-q-10',
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-mutlak-deger',
    intent: 'guzel_cozum',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 9,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'C',
    userAnswer: 'C',
    note: 'Sayı doğrusu uzaklık yorumu ile 10 saniyede çözülüyor! |x-2| + |x+4| en küçük değeri uçlar arası uzaklık = 6.',
    tags: ['mutlak değer', 'pratik çözüm'],
    errorTypes: [],
    difficulty: 3,
    bookmarked: 1,
    favorite: 1,
    stuckCount: 0,
    diagram: 'none',
    lines: [
      'x bir gerçel sayı olmak üzere |x - 2| + |x + 4| ifadesinin alabileceği en küçük değer kaçtır?',
    ],
    choices: ['A) 2', 'B) 4', 'C) 6', 'D) 8', 'E) 10'],
    solutionSteps: [
      '1. |x - 2| + |x - (-4)|, x\'in 2 ve -4 noktalarına uzaklıkları toplamıdır.',
      '2. x ∈ [-4, 2] için toplam minimumdur ve 2 - (-4) = 6 olur.',
    ],
    profile: 'due_today',
    daysBack: 4,
  },
  {
    id: 'seed-q-11',
    exam: 'TYT',
    subjectId: 'tyt-mat',
    topicId: 'tyt-mat-hareket-problemleri',
    intent: 'yanlis',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 21,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'E',
    userAnswer: 'D',
    note: 'Ortalama hız aritmetik ortalama değildir! 2·v₁·v₂ / (v₁ + v₂) formülünü kullan.',
    tags: ['hız', 'ortalama hız'],
    errorTypes: ['islem', 'kavram'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 2,
    diagram: 'none',
    lines: [
      'Bir araç A kentinden B kentine 60 km/sa hızla gidip, hiç durmadan 40 km/sa hızla geri dönüyor.',
      'Aracın gidiş-dönüşteki ortalama hızı kaç km/sa olur?',
    ],
    choices: ['A) 42', 'B) 45', 'C) 50', 'D) 52', 'E) 48'],
    solutionSteps: [
      '1. Yol = 120 km seçelim: gidiş 2 saat, dönüş 3 saat, toplam 5 saat.',
      '2. V_ort = Toplam Yol / Toplam Süre = 240 / 5 = 48 km/sa.',
    ],
    profile: 'overdue',
    daysBack: 18,
  },
  {
    id: 'seed-q-12',
    exam: 'TYT',
    subjectId: 'tyt-kim',
    topicId: 'tyt-kim-mol-hesaplamalar',
    intent: 'yanlis',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 10,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'B',
    userAnswer: 'C',
    note: 'Sınırlayıcı bileşeni bulmadan ürün kütlesine geçme.',
    tags: ['mol', 'sınırlayıcı bileşen'],
    errorTypes: ['islem'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'table',
    lines: [
      '0,4 mol N₂ ve 0,6 mol H₂ gazları tam verimle tepkimeye girerek NH₃ oluşturuyor.',
      'Tepkime sonunda en fazla kaç mol NH₃ gazı oluşur?',
    ],
    choices: ['A) 0,2', 'B) 0,4', 'C) 0,6', 'D) 0,8', 'E) 1,0'],
    profile: 'recent_partial',
    daysBack: 1,
  },
  {
    id: 'seed-q-13',
    exam: 'TYT',
    subjectId: 'tyt-bio',
    topicId: 'tyt-bio-hucre-organeller',
    intent: 'yanlis',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 16,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'A',
    userAnswer: 'B',
    note: 'Ribozom zarsızdır ve tüm prokaryot-ökaryot canlılarda bulunur; mitokondri çift zarlıdır.',
    goldenRule:
      'Ribozom zarsızdır ve tüm prokaryot ile ökaryot hücrelerde ortaktır; mitokondri ve kloroplast çift zarlıdır.',
    tags: ['hücre', 'organeller'],
    errorTypes: ['kavram'],
    difficulty: 2,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'cell',
    lines: [
      'Prokaryot ve ökaryot hücrelerde aşağıdakilerden hangisi ortak olarak bulunur?',
    ],
    choices: ['A) Ribozom', 'B) Mitokondri', 'C) Çekirdek zarı', 'D) Golgi aygıtı', 'E) Lizozom'],
    profile: 'recent_partial',
    daysBack: 2,
  },
  {
    id: 'seed-q-14',
    exam: 'TYT',
    subjectId: 'tyt-fiz',
    topicId: 'tyt-fiz-elektrik-akimi',
    intent: 'yanlis',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 5,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'C',
    userAnswer: 'A',
    note: 'Paralel kollarda gerilim eşit, seri kollarda akım eşittir; eşdeğer direnci adım adım indirge.',
    tags: ['elektrik', 'devre'],
    errorTypes: ['islem'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'circuit',
    lines: [
      'Şekildeki devrede iç direnci önemsiz 24V üretece bağlı R₁ = 4Ω ve paralel 6Ω–3Ω dirençler vardır.',
      'Ana koldan geçen akım şiddeti kaç amperdir?',
    ],
    choices: ['A) 2', 'B) 3', 'C) 4', 'D) 6', 'E) 8'],
    profile: 'due_today',
    daysBack: 3,
  },
  {
    id: 'seed-q-15',
    exam: 'AYT',
    subjectId: 'ayt-mat',
    topicId: 'ayt-mat-trigonometri',
    intent: 'kalip_tuzak',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 18,
    source: '3D AYT Deneme 2',
    correctAnswer: 'D',
    userAnswer: 'B',
    note: '2. bölgede cos(x) negatiftir; karekökten çıkarırken bölge işaretini mutlaka kontrol et!',
    tags: ['trigonometri', 'yarım açı', 'işaret'],
    errorTypes: ['dikkat', 'kalip'],
    difficulty: 4,
    bookmarked: 0,
    favorite: 1,
    stuckCount: 2,
    diagram: 'none',
    lines: [
      'π/2 < x < π ve sin(x) = 3/5 olduğuna göre sin(2x) değeri kaçtır?',
    ],
    choices: ['A) 24/25', 'B) 12/25', 'C) -12/25', 'D) -24/25', 'E) -7/25'],
    solutionSteps: [
      '1. x ikinci bölgede olduğundan cos(x) = -4/5 olur.',
      '2. sin(2x) = 2 · sin(x) · cos(x) = 2 · (3/5) · (-4/5) = -24/25.',
    ],
    profile: 'overdue',
    daysBack: 8,
  },
  {
    id: 'seed-q-16',
    exam: 'AYT',
    subjectId: 'ayt-mat',
    topicId: 'ayt-mat-logaritma',
    intent: 'guzel_cozum',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 15,
    source: '3D AYT Deneme 2',
    correctAnswer: 'A',
    userAnswer: null,
    note: 'Taban > 0, taban ≠ 1 ve içi > 0 tanım kümesi şartlarını çözüm bitince kontrol et.',
    tags: ['logaritma', 'tanım kümesi'],
    errorTypes: ['dikkat'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 0,
    diagram: 'none',
    lines: [
      'log₂(x - 3) + log₂(x + 1) = 5 denklemini sağlayan gerçel x değeri kaçtır?',
    ],
    choices: ['A) 7', 'B) 5', 'C) 4', 'D) 3', 'E) -5'],
    profile: 'new',
    daysBack: 1,
  },
  {
    id: 'seed-q-17',
    exam: 'AYT',
    subjectId: 'ayt-bio',
    topicId: 'ayt-bio-fotosentez-kemosentez',
    intent: 'yanlis',
    denemeId: 'seed-deneme-3d-ayt2',
    questionNo: 37,
    source: '3D AYT Deneme 2',
    correctAnswer: 'C',
    userAnswer: 'E',
    note: 'Işığa bağımlı evrede ATP ve NADPH üretilir, O₂ açığa çıkar; CO₂ tüketimi stromada (ışıktan bağımsız) olur.',
    tags: ['fotosentez', 'kloroplast'],
    errorTypes: ['kavram'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'cell',
    lines: [
      'Kloroplastın tilakoit zarlarında gerçekleşen ışığa bağımlı tepkimelerde hangisi doğrudan tüketilir?',
    ],
    choices: ['A) Karbondioksit', 'B) Glikoz', 'C) Su', 'D) RuBP', 'E) PGAL'],
    profile: 'recent_partial',
    daysBack: 1,
  },
  {
    id: 'seed-q-18',
    exam: 'TYT',
    subjectId: 'tyt-tar',
    topicId: 'tyt-tar-milli-mucadele',
    intent: 'sevdim',
    denemeId: 'seed-deneme-ozdebir-tg3',
    questionNo: 4,
    source: 'Özdebir TYT TG-3',
    correctAnswer: 'B',
    userAnswer: 'B',
    note: 'Amasya Genelgesi: Millî Mücadele\'nin amaç, gerekçe ve yöntemini ilk kez ortaya koymuştur.',
    goldenRule:
      'Amasya Genelgesi, Millî Mücadele\'nin amaç, gerekçe ve yöntemini ilk kez belirleyen ve ulusal egemenliği işaret eden belgedir.',
    tags: ['milli mücadele', 'amasya'],
    errorTypes: [],
    difficulty: 2,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 0,
    diagram: 'none',
    lines: [
      '"Milletin bağımsızlığını yine milletin azim ve kararı kurtaracaktır." maddesi hangi belgede yer alır?',
    ],
    choices: [
      'A) Havza Genelgesi',
      'B) Amasya Genelgesi',
      'C) Erzurum Kongresi',
      'D) Sivas Kongresi',
      'E) Misak-ı Millî',
    ],
    profile: 'new',
    daysBack: 2,
  },
  {
    id: 'seed-q-19',
    exam: 'AYT',
    subjectId: 'ayt-edb',
    topicId: 'ayt-edb-divan-edebiyati',
    intent: 'yanlis',
    denemeId: null,
    questionNo: 12,
    source: 'Limit Edebiyat Soru Bankası',
    correctAnswer: 'E',
    userAnswer: 'A',
    note: 'Fuzuli: Azeri Türkçesi, ıstırap şairi, Leyla vü Mecnun, Şikâyetname. Baki: Sultanü\'ş-Şuara, din dışı gazel.',
    tags: ['divan', 'sanatçı-eser'],
    errorTypes: ['yorum'],
    difficulty: 3,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'none',
    lines: [
      '16. yüzyılda yaşamış, "Şikâyetname" adlı mektubuyla hiciv örneği vermiş ve mesnevisiyle tanınan Divan şairi kimdir?',
    ],
    choices: ['A) Baki', 'B) Nedim', 'C) Nef\'i', 'D) Şeyh Galip', 'E) Fuzuli'],
    profile: 'due_today',
    daysBack: 6,
  },
  {
    id: 'seed-q-20',
    exam: 'TYT',
    subjectId: 'tyt-cog',
    topicId: 'tyt-cog-atmosfer-iklim',
    intent: 'yanlis',
    denemeId: 'seed-deneme-orijinal-tyt1',
    questionNo: 9,
    source: 'Orijinal TYT Deneme 1',
    correctAnswer: 'A',
    userAnswer: 'C',
    note: 'Föhn rüzgârı dağ yamacından alçalırken her 100 m\'de 1 °C ısınır ve bağıl nemi düşürür.',
    tags: ['iklim', 'rüzgar', 'föhn'],
    errorTypes: ['yorum', 'sure'],
    difficulty: 2,
    bookmarked: 0,
    favorite: 0,
    stuckCount: 1,
    diagram: 'none',
    lines: [
      'Bir dağ yamacı boyunca alçalan föhn rüzgârının etkili olduğu bir yörede aşağıdakilerden hangisinin görülmesi beklenir?',
    ],
    choices: [
      'A) Sıcaklığın hızla artıp bağıl nemin düşmesi',
      'B) Orografik yağışların yoğunlaşması',
      'C) Don olaylarının sıklaşması',
      'D) Kalıcı kar sınırının alçalması',
      'E) Nem açığının tamamen kapanması',
    ],
    profile: 'new',
    daysBack: 0,
  },
];

export async function isSeedLoaded(): Promise<boolean> {
  const meta = await db.kv.get(SEED_KV_KEY);
  if (meta?.value) return true;
  const count = await db.questions.filter((q) => q.id.startsWith(SEED_PREFIX) && q.deletedAt === null).count();
  return count > 0;
}

export async function seedDemoData(now: number = Date.now()): Promise<{
  questions: number;
  denemeler: number;
  reviewLogs: number;
  errorLogs: number;
  miniExams: number;
}> {
  const denemeler: Deneme[] = [
    {
      id: 'seed-deneme-ozdebir-tg3',
      createdAt: now - 18 * DAY_MS,
      updatedAt: now - 18 * DAY_MS,
      deletedAt: null,
      name: 'Özdebir TYT TG-3',
      publisher: 'Özdebir',
      date: toLocalDayKey(now - 18 * DAY_MS),
      exam: 'TYT',
      nets: {
        'tyt-turkce': { d: 32, y: 6, b: 2 },
        'tyt-mat': { d: 24, y: 4, b: 2 },
        'tyt-geo': { d: 7, y: 2, b: 1 },
        'tyt-fiz': { d: 5, y: 2, b: 0 },
        'tyt-kim': { d: 6, y: 1, b: 0 },
        'tyt-bio': { d: 4, y: 2, b: 0 },
        'tyt-tar': { d: 4, y: 1, b: 0 },
        'tyt-cog': { d: 4, y: 0, b: 1 },
        'tyt-fel': { d: 3, y: 1, b: 1 },
        'tyt-din': { d: 4, y: 1, b: 0 },
      },
      note: 'Türkçe süre yönetimi iyiydi; Matematik problemlerde 3 dikkatsizlik çıktı.',
    },
    {
      id: 'seed-deneme-3d-ayt2',
      createdAt: now - 10 * DAY_MS,
      updatedAt: now - 10 * DAY_MS,
      deletedAt: null,
      name: '3D AYT Deneme 2',
      publisher: '3D Yayınları',
      date: toLocalDayKey(now - 10 * DAY_MS),
      exam: 'AYT',
      nets: {
        'ayt-mat': { d: 23, y: 5, b: 2 },
        'ayt-geo': { d: 7, y: 1, b: 2 },
        'ayt-fiz': { d: 10, y: 3, b: 1 },
        'ayt-kim': { d: 10, y: 2, b: 1 },
        'ayt-bio': { d: 11, y: 2, b: 0 },
      },
      note: 'Türev-İntegral ve Kimyasal Denge soruları çok öğreticiydi.',
    },
    {
      id: 'seed-deneme-orijinal-tyt1',
      createdAt: now - 4 * DAY_MS,
      updatedAt: now - 4 * DAY_MS,
      deletedAt: null,
      name: 'Orijinal TYT Deneme 1',
      publisher: 'Orijinal',
      date: toLocalDayKey(now - 4 * DAY_MS),
      exam: 'TYT',
      nets: {
        'tyt-turkce': { d: 34, y: 4, b: 2 },
        'tyt-mat': { d: 26, y: 3, b: 1 },
        'tyt-geo': { d: 8, y: 1, b: 1 },
        'tyt-fiz': { d: 6, y: 1, b: 0 },
        'tyt-kim': { d: 6, y: 1, b: 0 },
        'tyt-bio': { d: 5, y: 1, b: 0 },
        'tyt-tar': { d: 4, y: 1, b: 0 },
        'tyt-cog': { d: 4, y: 1, b: 0 },
        'tyt-fel': { d: 4, y: 0, b: 1 },
        'tyt-din': { d: 4, y: 1, b: 0 },
      },
      note: 'Netlerde artış var; yazım kuralları ve elektrik devrelerine tekrar bak.',
    },
  ];

  const questions: Question[] = [];
  const reviewLogs: ReviewLog[] = [];
  const errorLogs: ErrorLogEntry[] = [];

  for (const bp of BLUEPRINTS) {
    const subj = subjectById(bp.subjectId);
    const qImg = await renderSeedQuestionImage({
      id: bp.id,
      header: `${bp.exam} · ${(subj?.name ?? bp.subjectId).toLocaleUpperCase('tr-TR')}`,
      subHeader: bp.source,
      questionNo: bp.questionNo,
      lines: bp.lines,
      choices: bp.choices,
      diagram: bp.diagram,
      accent: subj?.color,
    });
    const qBlob = await putBlob(qImg.blob, 'question', { width: qImg.width, height: qImg.height });

    const solutionImageIds: string[] = [];
    if (bp.solutionSteps && bp.solutionSteps.length > 0) {
      const sImg = await renderSeedSolutionImage(
        bp.id,
        `${bp.exam} ${subj?.short ?? ''} S.${bp.questionNo}`,
        bp.solutionSteps,
        bp.correctAnswer,
      );
      const sBlob = await putBlob(sImg.blob, 'solution', { width: sImg.width, height: sImg.height });
      solutionImageIds.push(sBlob.id);
    }

    const createdAt = now - bp.daysBack * DAY_MS;

    let srs = {
      due: now,
      stability: 0,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      state: 0 as 0 | 1 | 2 | 3,
      lastReview: null as number | null,
    };

    let mastery = {
      lastUnderstanding: null as Understanding | null,
      lastOutcome: null as 'solved' | 'stuck' | 'bookmark' | 'skip' | null,
      tamStreak: 0,
      lastTamAt: null as number | null,
      blindSpotDueAt: null as number | null,
      blindSpotChecks: 0,
      blindSpotCatches: 0,
      avgDurationMs: null as number | null,
    };

    if (bp.profile === 'blindspot') {
      // Backdated 33-42 days ago, mastered 'tam', blindSpotDueAt strictly in the past!
      const lastReview = now - bp.daysBack * DAY_MS;
      srs = {
        due: now + 18 * DAY_MS,
        stability: 36,
        difficulty: 4.5,
        elapsedDays: 14,
        scheduledDays: 50,
        reps: 4,
        lapses: 1,
        state: 2,
        lastReview,
      };
      mastery = {
        lastUnderstanding: 'tam',
        lastOutcome: 'solved',
        tamStreak: 2,
        lastTamAt: lastReview,
        blindSpotDueAt: now - 5 * DAY_MS,
        blindSpotChecks: 1,
        blindSpotCatches: 0,
        avgDurationMs: 54_000,
      };
    } else if (bp.profile === 'leech') {
      const lastReview = now - 2 * DAY_MS;
      srs = {
        due: now - 1 * DAY_MS,
        stability: 1.5,
        difficulty: 8.4,
        elapsedDays: 2,
        scheduledDays: 1,
        reps: 6,
        lapses: 4,
        state: 3,
        lastReview,
      };
      mastery = {
        lastUnderstanding: 'ezber',
        lastOutcome: 'stuck',
        tamStreak: 0,
        lastTamAt: null,
        blindSpotDueAt: null,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: 92_000,
      };
    } else if (bp.profile === 'overdue') {
      const lastReview = now - 6 * DAY_MS;
      srs = {
        due: now - 3 * DAY_MS,
        stability: 3.2,
        difficulty: 6.2,
        elapsedDays: 3,
        scheduledDays: 3,
        reps: 2,
        lapses: 1,
        state: 2,
        lastReview,
      };
      mastery = {
        lastUnderstanding: 'kismen',
        lastOutcome: 'stuck',
        tamStreak: 0,
        lastTamAt: null,
        blindSpotDueAt: null,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: 71_000,
      };
    } else if (bp.profile === 'due_today') {
      const lastReview = now - 3 * DAY_MS;
      srs = {
        due: now - 2 * 3_600_000,
        stability: 3,
        difficulty: 5.4,
        elapsedDays: 3,
        scheduledDays: 3,
        reps: 2,
        lapses: 0,
        state: 2,
        lastReview,
      };
      mastery = {
        lastUnderstanding: 'kismen',
        lastOutcome: 'solved',
        tamStreak: 0,
        lastTamAt: null,
        blindSpotDueAt: null,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: 62_000,
      };
    } else if (bp.profile === 'recent_partial') {
      const lastReview = now - 1 * DAY_MS;
      srs = {
        due: now + 2 * DAY_MS,
        stability: 2.5,
        difficulty: 5.8,
        elapsedDays: 1,
        scheduledDays: 3,
        reps: 1,
        lapses: 0,
        state: 1,
        lastReview,
      };
      mastery = {
        lastUnderstanding: 'kismen',
        lastOutcome: 'solved',
        tamStreak: 0,
        lastTamAt: null,
        blindSpotDueAt: null,
        blindSpotChecks: 0,
        blindSpotCatches: 0,
        avgDurationMs: 58_000,
      };
    }

    const question: Question = {
      id: bp.id,
      createdAt,
      updatedAt: now - Math.min(bp.daysBack, 1) * DAY_MS,
      deletedAt: null,
      exam: bp.exam,
      subjectId: bp.subjectId,
      topicId: bp.topicId,
      intent: bp.intent,
      denemeId: bp.denemeId,
      questionNo: bp.questionNo,
      source: bp.source,
      imageIds: [qBlob.id],
      solutionImageIds,
      audioNoteId: null,
      correctAnswer: bp.correctAnswer,
      userAnswer: bp.userAnswer,
      note: bp.note,
      aiNote: bp.aiNote ?? '',
      ...(bp.goldenRule ? { goldenRule: bp.goldenRule } : {}),
      tags: bp.tags,
      errorTypes: bp.errorTypes,
      difficulty: bp.difficulty,
      bookmarked: bp.bookmarked,
      stuckCount: bp.stuckCount,
      favorite: bp.favorite,
      archived: 0,
      srs,
      mastery,
    };

    questions.push(question);

    // Seed error logs
    bp.errorTypes.forEach((et, idx) => {
      errorLogs.push({
        id: `${SEED_PREFIX}err-${bp.id}-${idx}`,
        questionId: bp.id,
        at: createdAt + (idx + 1) * 3_600_000,
        errorType: et,
        note: bp.note,
        source: idx === 0 ? 'offline' : 'manual',
        deletedAt: null,
      });
    });

    // Seed review logs for activity heatmap & history
    if (srs.lastReview) {
      reviewLogs.push({
        id: `${SEED_PREFIX}log-${bp.id}-1`,
        questionId: bp.id,
        sessionId: `${SEED_PREFIX}session-1`,
        at: srs.lastReview,
        outcome: mastery.lastOutcome ?? 'solved',
        understanding: mastery.lastUnderstanding,
        rating: mastery.lastOutcome === 'stuck' ? 1 : mastery.lastUnderstanding === 'tam' ? 3 : 2,
        durationMs: mastery.avgDurationMs ?? 60_000,
        hintLevel: mastery.lastOutcome === 'stuck' ? 2 : 0,
        isBlindSpot: 0,
        errorType: bp.errorTypes[0] ?? null,
        prevSrs: {
          due: createdAt,
          stability: 0,
          difficulty: 5,
          elapsedDays: 0,
          scheduledDays: 0,
          reps: 0,
          lapses: 0,
          state: 0,
          lastReview: null,
        },
        prevMastery: {
          lastUnderstanding: null,
          lastOutcome: null,
          tamStreak: 0,
          lastTamAt: null,
          blindSpotDueAt: null,
          blindSpotChecks: 0,
          blindSpotCatches: 0,
          avgDurationMs: null,
        },
      });
    }
  }

  // Add a few extra daily review logs over the last 10 days for a lively streak heatmap
  for (let d = 0; d < 10; d++) {
    const targetQ = questions[d % questions.length];
    reviewLogs.push({
      id: `${SEED_PREFIX}log-streak-${d}`,
      questionId: targetQ.id,
      sessionId: `${SEED_PREFIX}session-streak`,
      at: now - d * DAY_MS - 3_600_000,
      outcome: d % 3 === 0 ? 'stuck' : 'solved',
      understanding: d % 3 === 0 ? 'kismen' : 'tam',
      rating: d % 3 === 0 ? 1 : 3,
      durationMs: 45_000 + d * 2_000,
      hintLevel: d % 3 === 0 ? 1 : 0,
      isBlindSpot: 0,
      errorType: d % 3 === 0 ? 'dikkat' : null,
      prevSrs: targetQ.srs,
      prevMastery: targetQ.mastery,
    });
  }

  // Seed 2 completed realistic ÖSYM Mini Deneme records (v2.0)
  const miniExams: MiniExamRecord[] = [
    {
      id: `${SEED_PREFIX}mini-exam-tyt-1`,
      title: 'TYT Hatalarımdan Karma Mini Deneme #1',
      examType: 'TYT',
      questionIds: [
        'seed-q-01',
        'seed-q-02',
        'seed-q-04',
        'seed-q-08',
        'seed-q-09',
        'seed-q-10',
        'seed-q-11',
        'seed-q-12',
        'seed-q-13',
        'seed-q-14',
      ],
      choices: {
        'seed-q-01': 'C', // doğru (C)
        'seed-q-02': 'D', // doğru (D)
        'seed-q-04': 'E', // doğru (E)
        'seed-q-08': 'E', // yanlış (B)
        'seed-q-09': 'D', // doğru (D)
        'seed-q-10': 'C', // doğru (C)
        'seed-q-11': 'D', // yanlış (E)
        'seed-q-12': null, // boş (B)
        'seed-q-13': 'A', // doğru (A)
        'seed-q-14': 'C', // doğru (C)
      },
      timeLimitSec: 750,
      elapsedSec: 642,
      correctCount: 7,
      wrongCount: 2,
      blankCount: 1,
      net: computeOsymNet(7, 2), // 6.5
      wrongQuestionIds: ['seed-q-08', 'seed-q-11'],
      createdAt: now - 3 * DAY_MS,
      updatedAt: now - 3 * DAY_MS,
      deletedAt: null,
    },
    {
      id: `${SEED_PREFIX}mini-exam-ayt-1`,
      title: 'AYT Sayısal Kritik Sorular Mini Deneme',
      examType: 'AYT',
      questionIds: [
        'seed-q-03',
        'seed-q-05',
        'seed-q-06',
        'seed-q-07',
        'seed-q-15',
        'seed-q-16',
        'seed-q-17',
      ],
      choices: {
        'seed-q-03': 'B', // doğru (B)
        'seed-q-05': 'C', // yanlış (A)
        'seed-q-06': 'D', // doğru (D)
        'seed-q-07': 'C', // doğru (C)
        'seed-q-15': 'D', // doğru (D)
        'seed-q-16': 'A', // doğru (A)
        'seed-q-17': null, // boş (C)
      },
      timeLimitSec: 630,
      elapsedSec: 548,
      correctCount: 5,
      wrongCount: 1,
      blankCount: 1,
      net: computeOsymNet(5, 1), // 4.75
      wrongQuestionIds: ['seed-q-05'],
      createdAt: now - 1 * DAY_MS,
      updatedAt: now - 1 * DAY_MS,
      deletedAt: null,
    },
  ];

  await db.transaction(
    'rw',
    [db.denemeler, db.questions, db.reviewLogs, db.errorLog, db.miniExams, db.kv],
    async () => {
      await db.denemeler.bulkPut(denemeler);
      await db.questions.bulkPut(questions);
      await db.reviewLogs.bulkPut(reviewLogs);
      await db.errorLog.bulkPut(errorLogs);
      await db.miniExams.bulkPut(miniExams);
      await db.kv.put({
        key: SEED_KV_KEY,
        value: {
          loadedAt: now,
          questionIds: questions.map((q) => q.id),
          denemeIds: denemeler.map((d) => d.id),
          reviewLogIds: reviewLogs.map((r) => r.id),
          errorLogIds: errorLogs.map((e) => e.id),
          miniExamIds: miniExams.map((m) => m.id),
        },
      });
    },
  );

  emit('question:saved', { id: questions[0]?.id ?? 'seed', isNew: true });

  return {
    questions: questions.length,
    denemeler: denemeler.length,
    reviewLogs: reviewLogs.length,
    errorLogs: errorLogs.length,
    miniExams: miniExams.length,
  };
}

export async function clearSeed(): Promise<{
  questions: number;
  denemeler: number;
  reviewLogs: number;
  errorLogs: number;
  miniExams: number;
  orphanBlobs: number;
}> {
  let deletedQuestions = 0;
  let deletedDenemeler = 0;
  let deletedReviewLogs = 0;
  let deletedErrorLogs = 0;
  let deletedMiniExams = 0;

  await db.transaction(
    'rw',
    [db.denemeler, db.questions, db.reviewLogs, db.errorLog, db.miniExams, db.kv],
    async () => {
      const qIds = (await db.questions.toArray())
        .filter((q) => q.id.startsWith(SEED_PREFIX))
        .map((q) => q.id);
      const dIds = (await db.denemeler.toArray())
        .filter((d) => d.id.startsWith(SEED_PREFIX))
        .map((d) => d.id);
      const rIds = (await db.reviewLogs.toArray())
        .filter((r) => r.id.startsWith(SEED_PREFIX) || r.questionId.startsWith(SEED_PREFIX))
        .map((r) => r.id);
      const eIds = (await db.errorLog.toArray())
        .filter((e) => e.id.startsWith(SEED_PREFIX) || e.questionId.startsWith(SEED_PREFIX))
        .map((e) => e.id);
      const mIds = (await db.miniExams.toArray())
        .filter((m) => m.id.startsWith(SEED_PREFIX))
        .map((m) => m.id);

      if (qIds.length) await db.questions.bulkDelete(qIds);
      if (dIds.length) await db.denemeler.bulkDelete(dIds);
      if (rIds.length) await db.reviewLogs.bulkDelete(rIds);
      if (eIds.length) await db.errorLog.bulkDelete(eIds);
      if (mIds.length) await db.miniExams.bulkDelete(mIds);
      await db.kv.delete(SEED_KV_KEY);

      deletedQuestions = qIds.length;
      deletedDenemeler = dIds.length;
      deletedReviewLogs = rIds.length;
      deletedErrorLogs = eIds.length;
      deletedMiniExams = mIds.length;
    },
  );

  const orphanBlobs = await deleteOrphanBlobs();

  return {
    questions: deletedQuestions,
    denemeler: deletedDenemeler,
    reviewLogs: deletedReviewLogs,
    errorLogs: deletedErrorLogs,
    miniExams: deletedMiniExams,
    orphanBlobs,
  };
}
