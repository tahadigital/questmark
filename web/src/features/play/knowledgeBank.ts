import type { Exam } from '../../core/types';

export interface TrapStatement {
  id: string;
  exam: Exam;
  subject: string;
  subjectId: string;
  statement: string;
  isTrue: boolean;
  explanation: string;
  trapTag: string;
}

export const TRAP_STATEMENTS: TrapStatement[] = [
  // ===== TYT TÜRKÇE (8: 4 Doğru, 4 Tuzak) =====
  {
    id: 'tr-01',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "TDK'ye göre 'hiçbir', 'birçok' ve 'birkaç' bitişik; 'herhangi bir', 'pek çok' ve 'hiç kimse' ayrı yazılır.",
    isTrue: true,
    explanation:
      "Doğru. Kalıplaşmış belgisiz sıfatlar olan 'hiçbir, birçok, birkaç' bitişik; 'herhangi bir, pek çok, hiç kimse' ise daima ayrı yazılır.",
    trapTag: 'Yazım Kuralları',
  },
  {
    id: 'tr-02',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "TDK'ye göre şart eki (-se/-sa) alan bir sözcükten hemen sonra virgül konulabilir.",
    isTrue: false,
    explanation:
      "Tuzak! TDK Noktalama Kuralları gereği şart eki (-se/-sa) almış sözcükten sonra virgül konmaz (ör. 'Düzenli çalışırsa başarır').",
    trapTag: 'Noktalama',
  },
  {
    id: 'tr-03',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "Büyük harfle yapılan 'TDK' kısaltmasına getirilen ek 'TDK'nın' biçiminde değil, 'TDK'nin' biçiminde yazılır.",
    isTrue: true,
    explanation:
      "Doğru. Türkçede 'k' ünsüzü 'ke' diye okunur; harf harf okunan büyük harfli kısaltmalarda ek son harfin okunuşuna göre gelir (TDK'nin, THY'nin, TRT'den).",
    trapTag: 'Kısaltma Yazımı',
  },
  {
    id: 'tr-04',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      'İkilemeler arasına anlamı pekiştirmek için virgül veya kısa çizgi konulabilir.',
    isTrue: false,
    explanation:
      "Tuzak! TDK'ye göre ikilemeler ayrı yazılır ve aralarına hiçbir noktalama işareti (virgül, kısa çizgi vb.) konmaz ('el ele', 'adım adım', 'ağır ağır').",
    trapTag: 'Noktalama',
  },
  {
    id: 'tr-05',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "'Oysaki', 'mademki', 'halbuki', 'meğerki' ve 'illaki' sözcüklerinde 'ki' bağlacı kalıplaşmış olduğu için bitişik yazılır.",
    isTrue: true,
    explanation:
      "Doğru. Bağlaç olan 'ki' kural olarak ayrı yazılır; ancak SOMBAHÇEMİ (sanki, oysaki, mademki, belki, halbuki, çünkü, meğerki, illaki) kalıplaştığı için bitişik yazılır.",
    trapTag: 'Ki Bağlacı',
  },
  {
    id: 'tr-06',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "Etmek, eylemek, olmak yardımcı fiilleriyle kurulan 'fark etmek' ve 'terk etmek' sözcükleri bitişik yazılır.",
    isTrue: false,
    explanation:
      "Tuzak! Yardımcı fiillerle kurulan birleşik fiillerde ilk kelimede ses düşmesi (hapsetmek) veya ses türemesi (hissetmek) yoksa ayrı yazılır: 'fark etmek', 'terk etmek', 'arz etmek'.",
    trapTag: 'Birleşik Fiiller',
  },
  {
    id: 'tr-07',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "Belirli bir tarih bildiren ay ve gün adları büyük harfle başlar; '19 Haziran 2027 Cumartesi' yazımı doğrudur.",
    isTrue: true,
    explanation:
      "Doğru. Yanında gün veya yıl sayısı bulunan ay ve gün adları büyük harfle, belirli bir tarih bildirmeyenler ('haziran ayında') küçük harfle başlar.",
    trapTag: 'Büyük Harfler',
  },
  {
    id: 'tr-08',
    exam: 'TYT',
    subject: 'Türkçe',
    subjectId: 'tyt-turkce',
    statement:
      "'Şey' sözcüğü önceki kelimeyle kalıplaştığı için 'herşey' ve 'birşey' biçiminde bitişik yazılır.",
    isTrue: false,
    explanation:
      "Tuzak! 'Şey' sözcüğü kendinden önceki sözcükten daima ayrı yazılır: 'her şey', 'bir şey', 'hiçbir şey', 'çok şey'.",
    trapTag: 'Yazım Kuralları',
  },

  // ===== MATEMATİK & GEOMETRİ (8: 4 Doğru, 4 Tuzak) =====
  {
    id: 'mat-01',
    exam: 'TYT',
    subject: 'Matematik',
    subjectId: 'tyt-mat',
    statement:
      "x bir gerçel sayı olmak üzere √(x²) ifadesi her zaman x'e eşittir.",
    isTrue: false,
    explanation:
      "Tuzak! Çift dereceli kök dışına ifade mutlak değerle çıkar: √(x²) = |x|. Örneğin x = −3 için √((−3)²) = 3 ≠ −3.",
    trapTag: 'Köklü Sayılar',
  },
  {
    id: 'mat-02',
    exam: 'TYT',
    subject: 'Matematik',
    subjectId: 'tyt-mat',
    statement:
      'Aynı yolu farklı v₁ hızıyla gidip v₂ hızıyla dönen bir aracın ortalama hızı (v₁ + v₂)/2 değil, 2·v₁·v₂ / (v₁ + v₂) olur.',
    isTrue: true,
    explanation:
      'Doğru. Ortalama hız = Toplam Yol / Toplam Süre bağıntısından eşit gidiş-dönüş yolunda harmonik ortalama 2·v₁·v₂ / (v₁ + v₂) elde edilir.',
    trapTag: 'Hareket Problemi',
  },
  {
    id: 'mat-03',
    exam: 'TYT',
    subject: 'Matematik',
    subjectId: 'tyt-mat',
    statement:
      '0 sayısı hem çift tam sayıdır hem de pozitif bir tam sayıdır.',
    isTrue: false,
    explanation:
      'Tuzak! 0 sayısı 2·0 şeklinde yazıldığı için çift tam sayıdır; ancak işaretsizdir, ne pozitif ne de negatiftir.',
    trapTag: 'Temel Kavramlar',
  },
  {
    id: 'mat-04',
    exam: 'TYT',
    subject: 'Geometri',
    subjectId: 'tyt-geo',
    statement:
      'Benzerlik oranı k olan iki üçgenin alanları oranı k değil, k² olur.',
    isTrue: true,
    explanation:
      'Doğru. Çevre, yükseklik, kenarortay ve açıortay oranları k iken alanlar oranı benzerlik oranının karesi (k²) olur.',
    trapTag: 'Üçgende Benzerlik',
  },
  {
    id: 'mat-05',
    exam: 'AYT',
    subject: 'AYT Matematik',
    subjectId: 'ayt-mat',
    statement:
      "Gerçel sayılarda türevlenebilir bir f fonksiyonu için f'(a) = 0 olması, x = a noktasında kesinlikle yerel ekstremum bulunduğu anlamına gelir.",
    isTrue: false,
    explanation:
      "Tuzak! Ekstremum için f'(x) işaret değiştirmelidir. Örneğin f(x) = x³ için f'(0) = 0'dır ama işaret değişmediğinden x = 0 ekstremum değildir.",
    trapTag: 'Türev Ekstremum',
  },
  {
    id: 'mat-06',
    exam: 'AYT',
    subject: 'AYT Matematik',
    subjectId: 'ayt-mat',
    statement:
      'log_a(b) ifadesinin gerçel sayılarda tanımlı olması için a > 0, a ≠ 1 ve b > 0 koşullarının üçü birden sağlanmalıdır.',
    isTrue: true,
    explanation:
      'Doğru. Logaritma denklemlerinde bulunan köklerin hem taban (a > 0, a ≠ 1) hem de iç (b > 0) şartını sağladığı mutlaka kontrol edilmelidir.',
    trapTag: 'Logaritma Tanım',
  },
  {
    id: 'mat-07',
    exam: 'AYT',
    subject: 'AYT Matematik',
    subjectId: 'ayt-mat',
    statement:
      'Bir f fonksiyonunun x = a noktasında limiti varsa, fonksiyon o noktada kesinlikle süreklidir.',
    isTrue: false,
    explanation:
      'Tuzak! Süreklilik için limitin var olması yetmez; f(a) tanımlı olmalı ve lim(x→a) f(x) = f(a) eşitliği sağlanmalıdır (içi boş nokta süreksizdir).',
    trapTag: 'Limit ve Süreklilik',
  },
  {
    id: 'mat-08',
    exam: 'AYT',
    subject: 'AYT Geometri',
    subjectId: 'ayt-geo',
    statement:
      'Dik koordinat düzleminde eksenlere paralel olmayan iki doğrunun birbirine dik olması için eğimleri çarpımı m₁·m₂ = −1 olmalıdır.',
    isTrue: true,
    explanation:
      'Doğru. Eksenlere paralel olmayan d₁ ve d₂ doğruları için d₁ ⊥ d₂ ⇔ m₁·m₂ = −1 bağıntısı geçerlidir.',
    trapTag: 'Analitik Geometri',
  },

  // ===== FİZİK (TYT + AYT) (6: 3 Doğru, 3 Tuzak) =====
  {
    id: 'fiz-01',
    exam: 'TYT',
    subject: 'Fizik',
    subjectId: 'tyt-fiz',
    statement:
      'Bir dalga farklı yoğunlukta veya derinlikte bir ortama geçerken frekansı yalnızca kaynağa bağlı olduğu için sabit kalır; hızı ve dalga boyu değişir.',
    isTrue: true,
    explanation:
      'Doğru. Frekans ve periyot sadece kaynağa bağlıdır; ortam değişince hız (v) ve buna bağlı olarak dalga boyu (λ = v/f) değişir.',
    trapTag: 'Dalgalar ve Optik',
  },
  {
    id: 'fiz-02',
    exam: 'TYT',
    subject: 'Fizik',
    subjectId: 'tyt-fiz',
    statement:
      'Sıcaklığı 40 °C olan bir cismin sıcaklığı, 20 °C olan bir cismin sıcaklığının tam 2 katıdır.',
    isTrue: false,
    explanation:
      'Tuzak! Sıcaklıkta kat oranı yalnızca mutlak sıcaklık birimi Kelvin üzerinden kurulabilir: 40 °C = 313 K, 20 °C = 293 K olduğundan 2 katı değildir.',
    trapTag: 'Isı ve Sıcaklık',
  },
  {
    id: 'fiz-03',
    exam: 'TYT',
    subject: 'Fizik',
    subjectId: 'tyt-fiz',
    statement:
      'Sıvı içinde yüzen ve askıda kalan bir cisme etki eden kaldırma kuvveti, cismin ağırlığına büyüklükçe eşittir.',
    isTrue: true,
    explanation:
      'Doğru. Yüzen ve askıda kalan cisimler tabana temas etmeden dengede olduğundan F_k = G olur; yalnızca batan cisimlerde F_k < G olur.',
    trapTag: 'Kaldırma Kuvveti',
  },
  {
    id: 'fiz-04',
    exam: 'AYT',
    subject: 'AYT Fizik',
    subjectId: 'ayt-fiz',
    statement:
      'Düzgün çembersel hareket yapan bir cismin sürati sabit olduğu için net kuvveti ve ivmesi sıfırdır.',
    isTrue: false,
    explanation:
      'Tuzak! Sürat sabit olsa da hız vektörünün yönü sürekli değişir; bu yüzden merkeze yönelik sıfırdan farklı merkezcil ivme (v²/r) ve net kuvvet vardır.',
    trapTag: 'Çembersel Hareket',
  },
  {
    id: 'fiz-05',
    exam: 'AYT',
    subject: 'AYT Fizik',
    subjectId: 'ayt-fiz',
    statement:
      "Elektromanyetik indüksiyon emk'sinin oluşabilmesi için devreden geçen manyetik akının sabit değil, zamanla değişmesi gerekir.",
    isTrue: true,
    explanation:
      'Doğru. Faraday Yasasına göre ε = −N·(ΔΦ/Δt) olduğundan manyetik akı ne kadar büyük olursa olsun değişmiyorsa (ΔΦ = 0) indüksiyon akımı oluşmaz.',
    trapTag: 'Manyetik İndüksiyon',
  },
  {
    id: 'fiz-06',
    exam: 'AYT',
    subject: 'AYT Fizik',
    subjectId: 'ayt-fiz',
    statement:
      'Fotoelektrik olayda metal yüzeye düşürülen ışığın şiddeti (parlaklığı) artırıldığında kopan elektronların maksimum kinetik enerjisi artar.',
    isTrue: false,
    explanation:
      'Tuzak! Işık şiddeti birim zamandaki foton sayısını ve maksimum fotoelektrik akımı artırır; elektronların maksimum kinetik enerjisi yalnızca ışığın frekansına ve metalin bağlanma enerjisine bağlıdır.',
    trapTag: 'Fotoelektrik Olay',
  },

  // ===== KİMYA (TYT + AYT) (6: 3 Doğru, 3 Tuzak) =====
  {
    id: 'kim-01',
    exam: 'TYT',
    subject: 'Kimya',
    subjectId: 'tyt-kim',
    statement:
      'HCl, H₂S ve CH₄ gibi hidrojen içeren tüm moleküller kendi molekülleri arasında hidrojen bağı oluşturur.',
    isTrue: false,
    explanation:
      'Tuzak! Hidrojen bağı için H atomunun doğrudan F, O veya N atomlarına bağlı olması gerekir (HF, H₂O, NH₃). HCl ve H₂S dipol-dipol, CH₄ yalnızca London etkileşimi yapar.',
    trapTag: 'Zayıf Etkileşimler',
  },
  {
    id: 'kim-02',
    exam: 'TYT',
    subject: 'Kimya',
    subjectId: 'tyt-kim',
    statement:
      'Aynı ortamda kaynayan tüm saf sıvıların buhar basınçları birbirine eşittir ve dış atmosfer basıncına eşit olur.',
    isTrue: true,
    explanation:
      'Doğru. Kaynama, sıvının buhar basıncının dış basınca eşit olduğu andır; kaynama noktaları farklı olsa bile aynı dış basınçta kaynayan tüm saf sıvıların buhar basınçları eşittir.',
    trapTag: 'Buhar Basıncı',
  },
  {
    id: 'kim-03',
    exam: 'TYT',
    subject: 'Kimya',
    subjectId: 'tyt-kim',
    statement:
      'Periyodik sistemde aynı grupta yukarıdan aşağıya doğru atom yarıçapı (hacmi) artarken birinci iyonlaşma enerjisi genellikle azalır.',
    isTrue: true,
    explanation:
      'Doğru. Grupta aşağı inildikçe enerji katmanı sayısı artar, çekirdeğin değerlik elektronlarına çekimi zayıflar ve elektron koparmak kolaylaşır.',
    trapTag: 'Periyodik Sistem',
  },
  {
    id: 'kim-04',
    exam: 'AYT',
    subject: 'AYT Kimya',
    subjectId: 'ayt-kim',
    statement:
      "Dengedeki bir gaz tepkimesine pozitif katalizör eklenmesi, denge sabiti Kc'nin sayısal değerini büyütür.",
    isTrue: false,
    explanation:
      "Tuzak! Katalizör ileri ve geri tepkime hız sabitlerini aynı oranda artırır, dengeye ulaşma süresini kısaltır; ancak denge yönünü ve Kc değerini değiştirmez (Kc yalnızca sıcaklıkla değişir).",
    trapTag: 'Kimyasal Denge',
  },
  {
    id: 'kim-05',
    exam: 'AYT',
    subject: 'AYT Kimya',
    subjectId: 'ayt-kim',
    statement:
      'Galvanik (elektrokimyasal) pillerde anot elektrodunda yükseltgenme, katot elektrodunda indirgenme gerçekleşir ve elektronlar dış devrede anottan katoda akar.',
    isTrue: true,
    explanation:
      'Doğru. "KİMYA" kodlamasıyla Katot İndirgenme, Anot Yükseltgenme yeridir; dış devrede elektron akışı her zaman anottan katoda doğrudur.',
    trapTag: 'Elektrokimya',
  },
  {
    id: 'kim-06',
    exam: 'AYT',
    subject: 'AYT Kimya',
    subjectId: 'ayt-kim',
    statement:
      'Karbon atomunun organik bileşiklerde yaptığı tüm pi (π) bağları hibritleşmiş orbitallerin uç uca örtüşmesiyle oluşur.',
    isTrue: false,
    explanation:
      'Tuzak! Hibritleşmiş orbitallerin uç uca örtüşmesi sigma (σ) bağını oluşturur; pi (π) bağları hibritleşmeye katılmayan p orbitallerinin yan yana örtüşmesiyle oluşur.',
    trapTag: 'Hibritleşme',
  },

  // ===== BİYOLOJİ (TYT + AYT) (6: 3 Doğru, 3 Tuzak) =====
  {
    id: 'bio-01',
    exam: 'TYT',
    subject: 'Biyoloji',
    subjectId: 'tyt-bio',
    statement:
      'Enzimler tepkimenin aktivasyon enerjisini düşürerek tepkimeyi hızlandırır ancak tepkimeden değişmeden çıkar ve tepkimeyi sıfırdan başlatmaz.',
    isTrue: true,
    explanation:
      'Doğru. Enzimler biyolojik katalizörlerdir; başlayabilecek tepkimelerin aktivasyon enerjisini düşürür, tepkime sonunda tüketilmeden çıkarlar.',
    trapTag: 'Enzimler',
  },
  {
    id: 'bio-02',
    exam: 'TYT',
    subject: 'Biyoloji',
    subjectId: 'tyt-bio',
    statement:
      'Tüm prokaryot canlılar (bakteriler ve arkeler) fotosentez yapabilmek için kloroplast organeline sahiptir.',
    isTrue: false,
    explanation:
      'Tuzak! Prokaryot hücrelerde zarlı organel (kloroplast, mitokondri, çekirdek zarı) bulunmaz; fotosentetik bakterilerde klorofil pigmenti sitoplazmada/zar kıvrımlarında yer alır.',
    trapTag: 'Hücre ve Organeller',
  },
  {
    id: 'bio-03',
    exam: 'TYT',
    subject: 'Biyoloji',
    subjectId: 'tyt-bio',
    statement:
      "Kardeş kromatitlerin ayrılması hem mitozun anafaz evresinde hem de mayoz II'nin anafaz II evresinde gerçekleşir.",
    isTrue: true,
    explanation:
      'Doğru. Homolog kromozomlar Mayoz I (Anafaz I) evresinde ayrılırken, kardeş kromatitler hem Mitoz Anafaz hem de Mayoz Anafaz II evresinde ayrılır.',
    trapTag: 'Mitoz ve Mayoz',
  },
  {
    id: 'bio-04',
    exam: 'AYT',
    subject: 'AYT Biyoloji',
    subjectId: 'ayt-bio',
    statement:
      'İnsanlarda bir sinir hücresinde (nöronda) impuls iletim hızı, uyarının şiddeti arttıkça doğru orantılı olarak artar.',
    isTrue: false,
    explanation:
      'Tuzak! Uyarı şiddeti eşik değerin üzerine çıktıkça impulsun hızı ve genliği değişmez; impuls frekansı (sayısı) ve uyarılan nöron sayısı artar. Hızı miyelin kılıf ve akson çapı belirler.',
    trapTag: 'Sinir Sistemi',
  },
  {
    id: 'bio-05',
    exam: 'AYT',
    subject: 'AYT Biyoloji',
    subjectId: 'ayt-bio',
    statement:
      'Fotosentezde atmosfere verilen oksijenin kaynağı CO₂ değil, ışığa bağımlı evrede fotolize uğrayan sudur (H₂O).',
    isTrue: true,
    explanation:
      'Doğru. Ağır oksijen (¹⁸O) deneyleriyle kanıtlandığı üzere atmosfere salınan O₂ tamamen suyun fotolizinden gelir; CO₂ yapısındaki oksijen besin ve tepkime suyuna katılır.',
    trapTag: 'Fotosentez',
  },
  {
    id: 'bio-06',
    exam: 'AYT',
    subject: 'AYT Biyoloji',
    subjectId: 'ayt-bio',
    statement:
      'İnsanda tüm atardamarlar yalnızca oksijence zengin (temiz) kan, tüm toplardamarlar ise yalnızca oksijence fakir (kirli) kan taşır.',
    isTrue: false,
    explanation:
      'Tuzak! Akciğer atardamarı oksijence fakir (kirli) kanı akciğerlere götürürken, akciğer toplardamarı oksijence zengin (temiz) kanı kalbin sol kulakçığına getirir.',
    trapTag: 'Dolaşım Sistemi',
  },

  // ===== TARİH (TYT + AYT) (5: 3 Doğru, 2 Tuzak) =====
  {
    id: 'tar-01',
    exam: 'TYT',
    subject: 'Tarih',
    subjectId: 'tyt-tar',
    statement:
      "İslamiyet öncesi Türk devletlerinde 'kut' anlayışı, kağana yönetme yetkisinin Gök Tanrı tarafından verildiğine inanılmasıdır.",
    isTrue: true,
    explanation:
      'Doğru. Kut anlayışı hanedana siyasi meşruiyet kazandırırken, kan yoluyla tüm hanedan erkeklerine geçtiği için taht kavgalarına da zemin hazırlamıştır.',
    trapTag: 'İslam Öncesi Türk Tarihi',
  },
  {
    id: 'tar-02',
    exam: 'TYT',
    subject: 'Tarih',
    subjectId: 'tyt-tar',
    statement:
      "Manda ve himaye fikri Türk tarihinde ilk kez Sivas Kongresi'nde reddedilmiştir.",
    isTrue: false,
    explanation:
      "Tuzak! Manda ve himaye İLK KEZ Erzurum Kongresi'nde reddedilmiş, Sivas Kongresi'nde ise KESİN OLARAK reddedilip gündemden çıkarılmıştır.",
    trapTag: 'Millî Mücadele',
  },
  {
    id: 'tar-03',
    exam: 'AYT',
    subject: 'Tarih-1',
    subjectId: 'ayt-tar1',
    statement:
      "Osmanlı Devleti'nde Tımar Sistemi, devlet hazinesinden nakit para çıkmadan taşrada hem asker (cebelü) yetiştirilmesini hem de üretimin sürekliliğini sağlamıştır.",
    isTrue: true,
    explanation:
      'Doğru. Tımar (Dirlik) Sistemi ile vergi toplanması, taşra güvenliği, toprağın ekili kalması ve hazineye yük olmadan güçlü bir atlı ordunun beslenmesi sağlanmıştır.',
    trapTag: 'Osmanlı Teşkilatı',
  },
  {
    id: 'tar-04',
    exam: 'AYT',
    subject: 'Tarih-1',
    subjectId: 'ayt-tar1',
    statement:
      "1839 Tanzimat Fermanı ile Osmanlı Devleti'nde ilk kez halkın seçtiği temsilcilerden oluşan Mebusan Meclisi açılmıştır.",
    isTrue: false,
    explanation:
      "Tuzak! Tanzimat Fermanı kanun üstünlüğü ve temel hakları ilan etmiştir; Mebusan Meclisi ve anayasal yönetim 1876'da I. Meşrutiyet (Kanun-ı Esasi) ile başlamıştır.",
    trapTag: '19. Yüzyıl Islahatları',
  },
  {
    id: 'tar-05',
    exam: 'AYT',
    subject: 'Tarih-1',
    subjectId: 'ayt-tar1',
    statement:
      "1921 Teşkilat-ı Esasiye Kanunu'nda yer alan 'Egemenlik kayıtsız şartsız milletindir' ilkesi, güçler birliği anlayışıyla birlikte benimsenmiştir.",
    isTrue: true,
    explanation:
      'Doğru. 1921 Anayasası hem ulusal egemenliği ilk kez anayasal güvenceye almış hem de savaş şartları nedeniyle yasama ve yürütmeyi TBMM bünyesinde (güçler birliği) toplamıştır.',
    trapTag: 'TBMM ve Anayasalar',
  },

  // ===== COĞRAFYA (TYT + AYT) (4: 2 Doğru, 2 Tuzak) =====
  {
    id: 'cog-01',
    exam: 'TYT',
    subject: 'Coğrafya',
    subjectId: 'tyt-cog',
    statement:
      "Bir ülkenin yıllık nüfus artış hızı binde 15'ten binde 8'e düşerse, o ülkenin toplam nüfus miktarı azalmış olur.",
    isTrue: false,
    explanation:
      'Tuzak! Nüfus artış hızı sıfırın üzerinde (pozitif) kaldığı sürece toplam nüfus artmaya devam eder; yalnızca artış temposu yavaşlar. Toplam nüfus ancak artış hızı eksinin altına inerse azalır.',
    trapTag: 'Nüfus Grafiği',
  },
  {
    id: 'cog-02',
    exam: 'TYT',
    subject: 'Coğrafya',
    subjectId: 'tyt-cog',
    statement:
      "Türkiye Kuzey Yarım Küre'de ve Yengeç Dönencesi'nin kuzeyinde yer aldığı için yıl boyunca dağların güney yamaçları bakı etkisindedir.",
    isTrue: true,
    explanation:
      'Doğru. Mutlak konum (36°–42° K) gereği güneş ışınları yıl boyunca güneyden gelir; dağların güney yamaçları bakı yönündedir ve gölge yönü öğle vakti daima kuzeyi gösterir.',
    trapTag: 'Mutlak Konum',
  },
  {
    id: 'cog-03',
    exam: 'TYT',
    subject: 'Coğrafya',
    subjectId: 'tyt-cog',
    statement:
      'İzohips (eş yükselti) haritalarında eğrilerin birbirine yaklaştığı yerlerde eğim azalır, seyrekleştiği yerlerde eğim artar.',
    isTrue: false,
    explanation:
      'Tuzak! Tam tersi geçerlidir: izohipslerin sıklaştığı yerlerde eğim artar (dik yamaç/falez), seyrekleştiği yerlerde eğim azalır (düzlük/ova).',
    trapTag: 'Harita ve İzohips',
  },
  {
    id: 'cog-04',
    exam: 'AYT',
    subject: 'Coğrafya-2',
    subjectId: 'ayt-cog2',
    statement:
      'Süveyş, Panama ve Kiel insan yapımı kanallardır; Cebelitarık, Hürmüz ve Malakka ise doğal boğazlardır.',
    isTrue: true,
    explanation:
      'Doğru. Süveyş, Panama, Kiel ve Korint beşerî (insan yapımı) kanallar; Cebelitarık, Hürmüz, Babülmendep, Malakka, İstanbul ve Çanakkale doğal boğazlardır.',
    trapTag: 'Stratejik Su Yolları',
  },

  // ===== AYT TÜRK DİLİ VE EDEBİYATI (5: 3 Doğru, 2 Tuzak) =====
  {
    id: 'edb-01',
    exam: 'AYT',
    subject: 'Türk Dili ve Edebiyatı',
    subjectId: 'ayt-edb',
    statement:
      "Türk edebiyatında ilk yerli roman Şemsettin Sami'nin 'Taaşşuk-ı Talat ve Fitnat', ilk edebî roman ise Namık Kemal'in 'İntibah' adlı eseridir.",
    isTrue: true,
    explanation:
      'Doğru. Tanzimat I. Dönem ilklerindendir: ilk yerli roman Taaşşuk-ı Talat ve Fitnat (1872), ilk edebî roman İntibah (1876).',
    trapTag: 'Tanzimat İlkleri',
  },
  {
    id: 'edb-02',
    exam: 'AYT',
    subject: 'Türk Dili ve Edebiyatı',
    subjectId: 'ayt-edb',
    statement:
      "Divan edebiyatında 'Şikâyetname' adlı mektubu ve 'Leylâ vü Mecnûn' mesnevisini kaleme alan şair Baki'dir.",
    isTrue: false,
    explanation:
      "Tuzak! Şikâyetname ve Leylâ vü Mecnûn 16. yüzyıl şairi Fuzûlî'ye aittir. Bâkî'nin hiç mesnevisi yoktur; Kanuni Mersiyesi ve rindane gazelleriyle tanınır.",
    trapTag: 'Divan Şairleri',
  },
  {
    id: 'edb-03',
    exam: 'AYT',
    subject: 'Türk Dili ve Edebiyatı',
    subjectId: 'ayt-edb',
    statement:
      "Servetifünun (Edebiyat-ı Cedide) sanatçıları 'sanat toplum içindir' anlayışıyla son derece sade ve konuşma diline yakın bir dil kullanmıştır.",
    isTrue: false,
    explanation:
      "Tuzak! Servetifünun sanatçıları 'sanat sanat içindir' anlayışını benimsemiş, Arapça-Farsça tamlamalarla yüklü ağır ve süslü bir dil kullanmıştır.",
    trapTag: 'Dönem Özellikleri',
  },
  {
    id: 'edb-04',
    exam: 'AYT',
    subject: 'Türk Dili ve Edebiyatı',
    subjectId: 'ayt-edb',
    statement:
      'Garip (Birinci Yeni) hareketi — Orhan Veli, Melih Cevdet ve Oktay Rifat — ölçü, uyak ve şairaneliğe karşı çıkarak sıradan insanı ve sade dili savunmuştur.',
    isTrue: true,
    explanation:
      'Doğru. 1941 Garip bildirisiyle geleneksel ölçü, kafiye ve edebî sanatlara cephe alınmış; sokaktaki insanın yaşamı yalın bir dille şiire taşınmıştır.',
    trapTag: 'Cumhuriyet Şiiri',
  },
  {
    id: 'edb-05',
    exam: 'AYT',
    subject: 'Türk Dili ve Edebiyatı',
    subjectId: 'ayt-edb',
    statement:
      "Türk edebiyatında ilk psikolojik roman Mehmet Rauf'un yazdığı 'Eylül', ilk köy romanı ise Nabizade Nazım'ın 'Karabibik' adlı eseridir.",
    isTrue: true,
    explanation:
      "Doğru. Mehmet Rauf'un Eylül'ü (Servetifünun) ilk psikolojik roman; Nabizade Nazım'ın Karabibik'i (Tanzimat II) ilk köy romanı olarak kabul edilir.",
    trapTag: 'Roman İlkleri',
  },
];

export interface MatchPair {
  id: string;
  left: string;
  right: string;
  hint?: string;
}

export interface MatchDeck {
  id: string;
  title: string;
  subtitle: string;
  exam: Exam;
  subjectId: string;
  leftLabel: string;
  rightLabel: string;
  pairs: MatchPair[];
}

export const MATCH_DECKS: MatchDeck[] = [
  {
    id: 'edebiyat-eser-yazar',
    title: 'Edebiyat Eser ↔ Yazar',
    subtitle: 'ÖSYM AYT Edebiyat kanonundan 10 klasik eşleştirme',
    exam: 'AYT',
    subjectId: 'ayt-edb',
    leftLabel: 'Eser',
    rightLabel: 'Yazar',
    pairs: [
      { id: 'edb-m1', left: 'Kutadgu Bilig', right: 'Yusuf Has Hacip', hint: 'İlk siyasetname ve mesnevi' },
      { id: 'edb-m2', left: "Divânu Lugâti't-Türk", right: 'Kaşgarlı Mahmut', hint: 'İlk Türkçe sözlük' },
      { id: 'edb-m3', left: 'Hüsn ü Aşk', right: 'Şeyh Galip', hint: '18. yy Sebk-i Hindî mesnevisi' },
      { id: 'edb-m4', left: 'Araba Sevdası', right: 'Recaizade Mahmut Ekrem', hint: 'İlk realist roman' },
      { id: 'edb-m5', left: 'Mai ve Siyah', right: 'Halit Ziya Uşaklıgil', hint: 'Servetifünun dönemi romanı' },
      { id: 'edb-m6', left: 'Kiralık Konak', right: 'Yakup Kadri Karaosmanoğlu', hint: 'Kuşak çatışması romanı' },
      { id: 'edb-m7', left: 'Çalıkuşu', right: 'Reşat Nuri Güntekin', hint: 'Feride öğretmen ve Anadolu' },
      { id: 'edb-m8', left: 'Ateşten Gömlek', right: 'Halide Edip Adıvar', hint: 'Kurtuluş Savaşı romanı' },
      { id: 'edb-m9', left: 'Saatleri Ayarlama Enstitüsü', right: 'Ahmet Hamdi Tanpınar', hint: 'Doğu-Batı ironisi' },
      { id: 'edb-m10', left: 'Tutunamayanlar', right: 'Oğuz Atay', hint: 'İlk postmodern roman' },
    ],
  },
  {
    id: 'fizik-nicelik-birim',
    title: 'Fizik Nicelik ↔ SI Birimi',
    subtitle: 'TYT & AYT Fizikte en çok çıkan 10 SI birimi',
    exam: 'TYT',
    subjectId: 'tyt-fiz',
    leftLabel: 'Nicelik',
    rightLabel: 'SI Birimi',
    pairs: [
      { id: 'fiz-m1', left: 'Kuvvet (F)', right: 'Newton (N = kg·m/s²)' },
      { id: 'fiz-m2', left: 'İş ve Enerji (W, E)', right: 'Joule (J = N·m)' },
      { id: 'fiz-m3', left: 'Güç (P)', right: 'Watt (W = J/s)' },
      { id: 'fiz-m4', left: 'Basınç (P)', right: 'Pascal (Pa = N/m²)' },
      { id: 'fiz-m5', left: 'Elektrik Akım Şiddeti (I)', right: 'Amper (A)', hint: '7 temel büyüklükten biri' },
      { id: 'fiz-m6', left: 'Potansiyel Fark (V)', right: 'Volt (V = J/C)' },
      { id: 'fiz-m7', left: 'Elektrik Direnci (R)', right: 'Ohm (Ω = V/A)' },
      { id: 'fiz-m8', left: 'Frekans (f)', right: 'Hertz (Hz = 1/s)' },
      { id: 'fiz-m9', left: 'Manyetik Alan Şiddeti (B)', right: 'Tesla (T)' },
      { id: 'fiz-m10', left: 'Manyetik Akı (Φ)', right: 'Weber (Wb = T·m²)' },
    ],
  },
  {
    id: 'kimya-bilesik-ad',
    title: 'Kimya Bileşik ↔ Yaygın Adı',
    subtitle: 'MEB 9. Sınıf zorunlu tablosundan 10 ÖSYM favorisi',
    exam: 'TYT',
    subjectId: 'tyt-kim',
    leftLabel: 'Formül',
    rightLabel: 'Yaygın Adı',
    pairs: [
      { id: 'kim-m1', left: 'HCl', right: 'Tuz Ruhu' },
      { id: 'kim-m2', left: 'H₂SO₄', right: 'Zaç Yağı' },
      { id: 'kim-m3', left: 'HNO₃', right: 'Kezzap' },
      { id: 'kim-m4', left: 'CH₃COOH', right: 'Sirke Asidi' },
      { id: 'kim-m5', left: 'CaCO₃', right: 'Kireç Taşı' },
      { id: 'kim-m6', left: 'NaHCO₃', right: 'Yemek Sodası' },
      { id: 'kim-m7', left: 'Na₂CO₃', right: 'Çamaşır Sodası' },
      { id: 'kim-m8', left: 'NH₃', right: 'Amonyak' },
      { id: 'kim-m9', left: 'Ca(OH)₂', right: 'Sönmüş Kireç' },
      { id: 'kim-m10', left: 'NaOH', right: 'Sud Kostik' },
    ],
  },
  {
    id: 'mat-geo-formul',
    title: 'Matematik & Geometri Kural ↔ Formül',
    subtitle: 'TYT & AYT hız kazandıran 10 temel bağıntı',
    exam: 'AYT',
    subjectId: 'ayt-mat',
    leftLabel: 'Kural / Kavram',
    rightLabel: 'Formül',
    pairs: [
      { id: 'mat-m1', left: 'İki Kare Farkı', right: 'a² − b² = (a − b)(a + b)' },
      { id: 'mat-m2', left: 'Kökler Toplamı (ax²+bx+c=0)', right: 'x₁ + x₂ = −b / a' },
      { id: 'mat-m3', left: 'Sinüs Yarım Açı', right: 'sin(2x) = 2·sin(x)·cos(x)' },
      { id: 'mat-m4', left: 'Logaritma Çarpım Kuralı', right: 'log_a(x·y) = log_a(x) + log_a(y)' },
      { id: 'mat-m5', left: 'Aritmetik Dizi Genel Terimi', right: 'aₙ = a₁ + (n − 1)·d' },
      { id: 'mat-m6', left: "Çarpımın Türevi (f·g)'", right: "f'·g + f·g'" },
      { id: 'mat-m7', left: 'Dairenin Alanı', right: 'A = π·r²' },
      { id: 'mat-m8', left: 'Koni Hacmi', right: 'V = (1/3)·π·r²·h' },
      { id: 'mat-m9', left: 'Kürenin Hacmi', right: 'V = (4/3)·π·r³' },
      { id: 'mat-m10', left: 'İki Nokta Arası Uzaklık', right: '√[(x₂ − x₁)² + (y₂ − y₁)²]' },
    ],
  },
  {
    id: 'biyoloji-yapi-gorev',
    title: 'Biyoloji Yapı ↔ Görev',
    subtitle: 'Hücre organelleri ve insan fizyolojisinden 10 temel yapı',
    exam: 'TYT',
    subjectId: 'tyt-bio',
    leftLabel: 'Yapı / Organel',
    rightLabel: 'Temel Görev',
    pairs: [
      { id: 'bio-m1', left: 'Ribozom', right: 'Protein sentezi (zarsız, tüm canlılarda ortak)' },
      { id: 'bio-m2', left: 'Mitokondri', right: 'Oksijenli solunumla ATP üretimi (çift zarlı)' },
      { id: 'bio-m3', left: 'Golgi Aygıtı', right: 'Salgı maddelerini paketleme ve glikoprotein sentezi' },
      { id: 'bio-m4', left: 'Lizozom', right: 'Hücre içi sindirim (hidroliz enzimleri)' },
      { id: 'bio-m5', left: 'Kloroplast', right: 'Işık enerjisiyle fotosentez ve besin üretimi' },
      { id: 'bio-m6', left: 'Sentrozom', right: 'Hayvan hücrelerinde bölünmede iğ iplikleri oluşturma' },
      { id: 'bio-m7', left: 'Hipofiz Bezi', right: 'Diğer endokrin bezleri ve büyümeyi yönetme' },
      { id: 'bio-m8', left: 'Pankreas', right: 'İnsülin ve glukagonla kan şekerini dengeleme' },
      { id: 'bio-m9', left: 'Nefron', right: 'Böbrekte kanı süzerek idrar oluşturma' },
      { id: 'bio-m10', left: 'Alveol', right: 'Akciğerlerde kan ile hava arasında gaz alışverişi' },
    ],
  },
];
