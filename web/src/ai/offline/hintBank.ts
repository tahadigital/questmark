import { subjectById } from '../../core/taxonomy/subjects';
import { topicById } from '../../core/taxonomy/topics';
import type { AiHintPack, ErrorType, Question } from '../../core/types';

export interface OfflineHintTemplate {
  microHint: string;
  strategy: string;
  steps: { title: string; body: string }[];
  distractorNote: string;
  takeaway: string;
  concepts: string[];
  likelyErrors: ErrorType[];
}

/**
 * Comprehensive Turkish Socratic offline hint bank covering ALL 23 YKS subjects
 * (10 TYT + 12 AYT + 1 YDT).
 */
export const SUBJECT_HINT_BANK: Record<string, OfflineHintTemplate> = {
  // ===== TYT (10) =====
  'tyt-turkce': {
    microHint:
      'Önce soru kökündeki olumlu/olumsuz vurguya ("değinilmemiştir", "çıkarılabilir") bak; parçanın ana eksenini tek cümlede özetleyebilir misin?',
    strategy:
      'Metni okumadan soru kökünü sabitle, anahtar kavramların altını çiz ve kendi yorumunu katmadan yalnızca metindeki kanıtlarla şıkları ele.',
    steps: [
      {
        title: 'Adım 1: Soru kökünü kilitle',
        body: 'Soru olumsuz mu olumlu mu? Ana düşünce mi, yardımcı düşünce mi yoksa dil bilgisi kuralı mı istiyor netleştir.',
      },
      {
        title: 'Adım 2: Kanıt eşleştir',
        body: 'Her şıkkı metindeki ilgili cümleyle birebir eşleştir; metinde geçmeyen "kesinlikle, yalnızca, tümü" gibi aşırı genellemeleri yakala.',
      },
      {
        title: 'Adım 3: Kalan iki şıkkı kıyasla',
        body: 'Çeldirici genellikle metindeki kelimeleri kullanıp anlamı kaydırır; cümlenin öznesi ve yüklemiyle doğrulama yap.',
      },
    ],
    distractorNote:
      'Türkçe sorularında en güçlü çeldirici, metindeki bir kavramı alıp kapsamını daraltan veya aşırı genelleyen şıktır.',
    takeaway: 'Önce soru kökündeki olumsuz ifadeyi işaretle, sonra şıkları metindeki kanıtla eşleştir.',
    concepts: ['Soru kökü analizi', 'Anlam bütünlüğü', 'Kanıt eşleştirme'],
    likelyErrors: ['dikkat', 'yorum'],
  },

  'tyt-mat': {
    microHint:
      'Bilinmeyene tek bir harf verip sorudaki her cümleyi kısa bir matematiksel bağıntıya dönüştürebilir misin?',
    strategy:
      'Verilenleri ve isteneni tablo veya denklem hâline getir; kesir/oran varsa paydaların ortak katını seçerek kesirsiz ilerle.',
    steps: [
      {
        title: 'Adım 1: Verilen ve isteneni ayır',
        body: 'Sayısal sınırları (tam sayı, pozitif, farklı vb.) daire içine al; istenen büyüklüğü açıkça yaz.',
      },
      {
        title: 'Adım 2: Model kur',
        body: 'Oran veya kesirlerde en küçük ortak katı (ör. 12x, 20x) seç; her bilgiyi tek satırda denkleme dök.',
      },
      {
        title: 'Adım 3: Adım adım çöz',
        body: 'İşlem önceliği, eksi işareti ve parantez açılımlarını satır satır kontrol ederek bilinmeyeni bul.',
      },
      {
        title: 'Adım 4: İsteneni doğrula',
        body: 'Bulduğun x değerini değil, sorunun tam olarak sorduğu ifadeyi (ör. 2x veya kalan miktar) hesapladığından emin ol.',
      },
    ],
    distractorNote:
      'Matematikte çeldirici çoğu zaman x ara değerini ya da "kalan" yerine "harcanan" miktarı verir.',
    takeaway: 'Bulduğun x değerini işaretlemeden önce soru kökünün tam olarak ne sorduğunu tekrar oku.',
    concepts: ['Denklem kurma', 'Sınır koşulları', 'İşlem kontrolü'],
    likelyErrors: ['islem', 'dikkat'],
  },

  'tyt-geo': {
    microHint:
      'Şekildeki eşit kenarları, paralellikleri ve gizli özel açıları (30-60-90, 45-45-90, ikizkenar) işaretledin mi?',
    strategy:
      'Önce tüm verilenleri şekil üzerine aktar; çıkmıyorsa bir ek çizim (dikme indirme, paralel çekme veya köşegen) ile bilinen üçgenlere indirge.',
    steps: [
      {
        title: 'Adım 1: Verileri şekle taşı',
        body: 'Metinde yazıp şekilde görünmeyen eşitlik, paralellik ve diklikleri mutlaka çizim üzerinde işaretle.',
      },
      {
        title: 'Adım 2: Açı ve benzerlik avı',
        body: 'İki dış açı/iç açı eşitliği, Z kuralı veya açı-açı benzerliği arayıp eşkenar/ikizkenar yapıları ortaya çıkar.',
      },
      {
        title: 'Adım 3: Ek çizim stratejisi',
        body: 'İkizkenarda tepe dikmesi, dik üçgende muhteşem üçlü veya orta taban çizerek uzunlukları ilişkilendir.',
      },
      {
        title: 'Adım 4: Birim ve oran kontrolü',
        body: 'Alan sorularında benzerlik oranının karesi (k²) alındığını ve taban×yükseklik/2 formülünü kontrol et.',
      },
    ],
    distractorNote:
      'Geometride sık yapılan hata, benzerlik oranını k yerine k² almayı unutmak veya şekli göz kararı dik varsaymaktır.',
    takeaway: 'Metindeki her veriyi şekle işle; kilitlenince dikme, paralel veya muhteşem üçlü ara.',
    concepts: ['Ek çizim', 'Benzerlik', 'Özel üçgenler'],
    likelyErrors: ['kavram', 'kalip'],
  },

  'tyt-fiz': {
    microHint:
      'Bu olayda hangi fiziksel büyüklük sabit kalıyor, hangisi değişiyor? Birimleri ve yönleri (vektörel/skaler) ayırdın mı?',
    strategy:
      'Sistemi basit bir serbest cisim veya ışın şemasıyla çiz; korunum yasalarını ve doğru/ters orantıları formül üzerinden kontrol et.',
    steps: [
      {
        title: 'Adım 1: Sisteme etki edenleri çiz',
        body: 'Kuvvetleri, akım yönünü veya ışın yolunu şema üzerinde göster; sürtünme ve ortam koşullarını not et.',
      },
      {
        title: 'Adım 2: Temel bağıntıyı yaz',
        body: 'İlgili yasayı (F=m·a, V=I·R, λ=v/f, P=h·d·g vb.) yazıp hangi terimin sabit kaldığını işaretle.',
      },
      {
        title: 'Adım 3: Yorumla ve sınır test et',
        body: 'Öncüllü (I-II-III) sorularda "kesinlikle" ile "olabilir" ifadelerini ayırarak ters örnek dene.',
      },
    ],
    distractorNote:
      'TYT Fizik öncüllerinde kaynağa bağlı büyüklükler (ör. frekans) ile ortama bağlı büyüklükler (ör. hız) sıkça karıştırılır.',
    takeaway: 'Öncüllü fizik sorularında sabit kalan büyüklüğü belirle ve "kesinlikle" kelimesine dikkat et.',
    concepts: ['Temel fizik yasaları', 'Sabit/değişken ayrımı', 'Öncül analizi'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'tyt-kim': {
    microHint:
      'Soruda geçen maddelerin fiziksel hâli (k, s, g, suda) ve kimyasal/fiziksel türleri neler? Tepkime denk mi?',
    strategy:
      'Periyodik özellik, etkileşim türü veya mol-katsayı oranını netleştir; atom sayısı ve yük korunumunu kontrol ederek ilerle.',
    steps: [
      {
        title: 'Adım 1: Tür ve hâl kontrolü',
        body: 'İyonik, kovalent veya metalik bağı; molekül polarlığını ve maddelerin hâl sembollerini belirle.',
      },
      {
        title: 'Adım 2: Denklem ve mol oranı',
        body: 'Hesaplama varsa önce tepkimeyi denkleştir, verilen kütle/hacmi mole çevir ve sınırlayıcı bileşeni bul.',
      },
      {
        title: 'Adım 3: İstisnaları yokla',
        body: 'Hidrojen bağı (F-O-N), amfoter metaller, soy gazlar ve yarı metaller gibi istisnaları kontrol et.',
      },
    ],
    distractorNote:
      'Kimyada çeldiriciler çoğunlukla molekül içi bağ ile moleküller arası etkileşimi karıştırmaktan doğar.',
    takeaway: 'Önce madde türünü ve tepkime denkliğini doğrula, sonra istisnaları kontrol et.',
    concepts: ['Kimyasal türler', 'Mol-katsayı ilişkisi', 'İstisnalar'],
    likelyErrors: ['kavram', 'islem'],
  },

  'tyt-bio': {
    microHint:
      'Söz konusu olay hangi canlı grubunda (prokaryot/ökaryot, bitki/hayvan) ve hücrenin hangi bölümünde gerçekleşiyor?',
    strategy:
      'Biyolojide yapıyı işlevle eşleştir; "tüm canlılarda ortak", "yalnızca ökaryotlarda" gibi sınırlayıcı ifadeleri tek tek sorgula.',
    steps: [
      {
        title: 'Adım 1: Canlı ve yapı kapsamı',
        body: 'Organelin zar yapısını (zarsız, tek zarlı, çift zarlı) ve hangi âlemlerde bulunduğunu hatırla.',
      },
      {
        title: 'Adım 2: Süreç ve enerji akışı',
        body: 'Olayda ATP harcanıyor mu, üretiliyor mu? Su açığa çıkıyor mu (dehidrasyon) yoksa harcanıyor mu (hidroliz)?',
      },
      {
        title: 'Adım 3: Kesinlik tuzağını ele',
        body: 'Biyoloji istisna sever: bakteri, arke, mantar ve memeli alyuvarı gibi uç örnekleri kontrol et.',
      },
    ],
    distractorNote:
      'TYT Biyoloji çeldiricileri genellikle prokaryotlarda zarlı organel varmış gibi kurgulanır veya mitoz-mayoz evrelerini karıştırır.',
    takeaway: 'Canlı grubunu (prokaryot/ökaryot) belirlemeden "tüm canlılarda ortaktır" öncülünü onaylama.',
    concepts: ['Yapı-işlev ilişkisi', 'Canlı sınıflandırması', 'Hücresel süreçler'],
    likelyErrors: ['kavram', 'dikkat'],
  },

  'tyt-tar': {
    microHint:
      'Sorunun geçtiği dönem ve neden-sonuç zinciri nedir? Yalnızca verilen paragrafa göre mi yoksa genel bilgiye göre mi cevap isteniyor?',
    strategy:
      'Kronolojik bağlamı (siyasi, ekonomik, toplumsal alan) ayır; "bu bilgilere göre" diyorsa dış bilgi katmadan metinden çıkarım yap.',
    steps: [
      {
        title: 'Adım 1: Kapsam kuralı',
        body: '"Yukarıdaki bilgiye göre" kalıbı varsa yalnızca metindeki ipuçlarını kullan; bilgi sorusuysa dönemin temel özelliklerini çağır.',
      },
      {
        title: 'Adım 2: Kavram eşleştir',
        body: 'Siyasi, hukuki, ekonomik ve dinî kavramları ayır (ör. teokratik, laik, merkeziyetçi, feodal).',
      },
      {
        title: 'Adım 3: Anakronizm kontrolü',
        body: 'Metnin tarihinden sonra ortaya çıkmış bir gelişmeyi içeren şıkları doğrudan ele.',
      },
    ],
    distractorNote:
      'Tarih sorularında tarihsel olarak doğru olsa bile verilen metinde geçmeyen şık en yaygın çeldiricidir.',
    takeaway: '"Bu bilgiye göre" sorularında tarihsel olarak doğru ama metinde olmayan şıkları ele.',
    concepts: ['Neden-sonuç', 'Kronoloji', 'Metin temelli çıkarım'],
    likelyErrors: ['yorum', 'dikkat'],
  },

  'tyt-cog': {
    microHint:
      'Verilen bölge/noktanın enlem, yükselti, denizellik ve yarım küre konumu iklimi veya nüfusu nasıl etkiliyor?',
    strategy:
      'Harita veya grafik sorularında önce ölçek, eksen birimleri ve koordinatları oku; mutlak konum ile göreceli konumu ayır.',
    steps: [
      {
        title: 'Adım 1: Konum tespiti',
        body: 'Kuzey/Güney yarım küre, Ekvator-kutup mesafesi ve kıyı-iç kesim konumunu haritada belirle.',
      },
      {
        title: 'Adım 2: Etken-sonuç bağı',
        body: 'Sıcaklık, basınç, rüzgâr veya yağış rejimi ile yer şekilleri arasındaki fiziksel nedeni kur.',
      },
      {
        title: 'Adım 3: Grafik/tablo doğrulama',
        body: 'Oran (%) ile miktar (sayı) farkına dikkat et; oranın azalması toplam miktarın azaldığı anlamına gelmez.',
      },
    ],
    distractorNote:
      'Coğrafyada nüfus artış hızının düşmesiyle nüfusun azalmasını karıştırmak klasik ÖSYM tuzağıdır.',
    takeaway: 'Oran ile mutlak miktarı ayır; haritada önce enlem ve denizellik etkisini kontrol et.',
    concepts: ['Harita okuma', 'İklim-konum ilişkisi', 'Grafik yorumlama'],
    likelyErrors: ['yorum', 'kavram'],
  },

  'tyt-fel': {
    microHint:
      'Parçada hangi felsefi disiplin (bilgi, varlık, ahlak, sanat, siyaset, bilim) tartışılıyor ve anahtar kavram nedir?',
    strategy:
      'Filozofun/akımın temel tezini tek kelimeye indirge (rasyonalizm=akıl, empirizm=deney, pragmatizm=fayda) ve parçadaki iddiayla eşleştir.',
    steps: [
      {
        title: 'Adım 1: Ana soruyu yakala',
        body: 'Parçanın yanıt aradığı temel problem nedir: Doğru bilgi mümkün mü, varlık nedir, ahlaki eylemin ölçütü ne?',
      },
      {
        title: 'Adım 2: Karşıt akımları ayır',
        body: 'Parçanın eleştirdiği görüş ile savunduğu görüşü karıştırma; "oysa, buna karşın" bağlaçlarından sonraki cümleye odaklan.',
      },
      {
        title: 'Adım 3: Terim eşleştirme',
        body: 'Şıklardaki felsefi terimlerin tanımını kısaca zihninde sınayıp parçadaki vurguyla eşleştir.',
      },
    ],
    distractorNote:
      'Felsefe parçalarında metnin eleştirdiği akım genellikle ilk cümlede geçer ve çeldirici olarak şıklara konur.',
    takeaway: '"Oysa, ancak, buna karşın" sonrası cümle filozofun asıl savunduğu görüşü verir.',
    concepts: ['Felsefi akımlar', 'Kavram analizi', 'Argüman yapısı'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'tyt-din': {
    microHint:
      'Verilen ayet, hadis veya parçada vurgulanan temel kavram (tevhit, tevekkül, ihsan, kul hakkı, akıl-vahiy) hangisidir?',
    strategy:
      'Metindeki ana mesajı kavram bilgisiyle eşleştir; genel geçer doğru ifadeler arasından metinle doğrudan ilişkili olanı seç.',
    steps: [
      {
        title: 'Adım 1: Anahtar kavramı seç',
        body: 'Parçada geçen terimlerin (tevekkül, ihlas, takva, kader, infak vb.) tam anlamını hatırla.',
      },
      {
        title: 'Adım 2: Metinle doğrudan bağ kur',
        body: 'Dinî açıdan doğru olsa da parçada değinilmeyen ifadeleri ele.',
      },
      {
        title: 'Adım 3: Soru kökünü doğrula',
        body: '"Vurgulanmıştır / çıkarılamaz" farkını tekrar kontrol edip en kapsayıcı şıkkı seç.',
      },
    ],
    distractorNote:
      'Kavramlar birbirine yakın olabilir (ör. ihlas vs ihsan, tevekkül vs kadercilik); tanımları ayır.',
    takeaway: 'Benzer dinî kavramların temel ayrımını hatırla ve metin dışı doğru ifadeleri ele.',
    concepts: ['Kavram bilgisi', 'Ayet/metin yorumu', 'İnanç ve ahlak esasları'],
    likelyErrors: ['kavram', 'dikkat'],
  },

  // ===== AYT (12) =====
  'ayt-mat': {
    microHint:
      'Fonksiyonun/denklemin tanım kümesi ve kritik noktaları neler? Soruyu daha basit bir dönüşüm veya grafikle görebilir misin?',
    strategy:
      'AYT Matematikte önce tanım kümesi ve işaret koşullarını yaz; ardından cebirsel özdeşlik, türev-grafik yorumu veya değişken değiştirme uygula.',
    steps: [
      {
        title: 'Adım 1: Tanım ve sınır şartları',
        body: 'Logaritma içi > 0, köklü ifade içi ≥ 0, payda ≠ 0 veya trigonometrik bölge işaretini başa yaz.',
      },
      {
        title: 'Adım 2: Dönüşüm / kural seçimi',
        body: 'Polinomda kalan teoremi, türevde f\'(x) işaret tablosu, integralde uygun u dönüşümü veya geometrik alan yorumunu kur.',
      },
      {
        title: 'Adım 3: Kök ve sınır kontrolü',
        body: 'Bulduğun kökleri tanım kümesine geri koy; integralde değişken değiştirince sınırları da güncellediğinden emin ol.',
      },
    ],
    distractorNote:
      'AYT Matematik çeldiricileri tanım kümesini sağlamayan yalancı kökleri veya işaret değişmeyen teğet kökleri içerir.',
    takeaway: 'AYT Matematikte işlem bittiğinde tanım kümesi ve bölge işaretini mutlaka yeniden sına.',
    concepts: ['Tanım kümesi', 'Grafik ve işaret analizi', 'Dönüşümler'],
    likelyErrors: ['kalip', 'islem', 'dikkat'],
  },

  'ayt-geo': {
    microHint:
      'Koordinat düzleminde eğim, uzaklık veya çember merkezi-yarıçap ilişkisi mi gerekiyor, yoksa trigonometrik bir bağıntı mı?',
    strategy:
      'Analitik sorularda kaba bir koordinat krokisi çiz; diklikte m₁·m₂ = -1, çemberde merkezden teğete/kirişe dikme kuralını uygula.',
    steps: [
      {
        title: 'Adım 1: Kaba şekil / koordinat çiz',
        body: 'Noktaları, doğruları veya katı cismin kesitini sade bir eskizle görselleştir.',
      },
      {
        title: 'Adım 2: Analitik veya çember bağıntısı',
        body: 'Eğim, noktanın doğruya uzaklığı, merkezden kirişe dikme veya kosinüs/sinüs teoremini yaz.',
      },
      {
        title: 'Adım 3: İşaret ve hacim/alan birimi',
        body: 'Bölge işaretlerini, simetri dönüşümlerini ve katı cisimde piramit/koni 1/3 katsayısını kontrol et.',
      },
    ],
    distractorNote:
      'Analitik geometride nokta-doğru uzaklığında mutlak değeri unutmak veya 1/3 hacim katsayısını atlamak sık görülür.',
    takeaway: 'Çemberde merkezden teğete/kirişe dik indir; analitikte şekli kabaca çizip eğimleri kontrol et.',
    concepts: ['Analitik geometri', 'Çember özellikleri', 'Katı cisimler'],
    likelyErrors: ['kavram', 'islem'],
  },

  'ayt-fiz': {
    microHint:
      'Bu problemde hangi vektörel bileşenler etkili ve hangi korunum yasası (enerji, momentum, açısal momentum) geçerli?',
    strategy:
      'Kuvvet/alan/hız vektörlerini dik bileşenlere ayır; korunum yasasını veya indüksiyon/harmonik hareket bağıntısını yönleriyle birlikte yaz.',
    steps: [
      {
        title: 'Adım 1: Vektör ve yön diyagramı',
        body: 'Serbest cisim diyagramını çiz; sin/cos bileşenlerini, sağ el kuralını ve referans yönünü (+/−) sabitle.',
      },
      {
        title: 'Adım 2: Yasa seçimi',
        body: 'F_net = m·a, τ = F·d, ΔE = W, Δp = F·Δt veya ε = -ΔΦ/Δt bağıntılarından hangisinin doğrudan sonuca götürdüğünü belirle.',
      },
      {
        title: 'Adım 3: Birim ve işaret doğrulaması',
        body: 'Hızın/kuvvetin yönünü, sürtünmenin hareket eğilimine zıt olduğunu ve grafik eğimi/alanı anlamını kontrol et.',
      },
    ],
    distractorNote:
      'AYT Fizikte sin/cos bileşenlerini ters almak veya sürtünme kuvvetinin yönünü yanlış belirlemek sık tuzaktır.',
    takeaway: 'Önce eksen yönünü (+/−) belirleyip serbest cisim diyagramını çiz, sonra yasayı yaz.',
    concepts: ['Vektör bileşenleri', 'Korunum yasaları', 'Alan ve indüksiyon'],
    likelyErrors: ['kavram', 'islem'],
  },

  'ayt-kim': {
    microHint:
      'Sistem dengede mi, hız basamağında mı, elektrokimyasal hücrede mi? Hangi büyüklük yalnızca sıcaklığa bağlı?',
    strategy:
      'Tepkime türünü belirle (denge, asit-baz, Kçç, pil, organik); sabitlerin (K, Kc, Ka, Kçç) yalnızca sıcaklıkla değiştiğini hatırla.',
    steps: [
      {
        title: 'Adım 1: Başlangıç-Değişim-Denge / Yarı tepkime',
        body: 'Denge ve çözünürlükte katı/sıvıları ifadeye alma; pillerde anot (yükseltgenme) ve katodu (indirgenme) potansiyelden belirle.',
      },
      {
        title: 'Adım 2: Etki-tepki (Le Chatelier) veya fonksiyonel grup',
        body: 'Dış etkinin yönünü ve organik bileşikte ana zincir-fonksiyonel grup önceliğini kontrol et.',
      },
      {
        title: 'Adım 3: Katsayı ve üs kontrolü',
        body: 'Derişim üslerinin stokiyometrik katsayılara eşit olduğunu ve hacim değişiminde molarite (M = n/V) hesabını doğrula.',
      },
    ],
    distractorNote:
      'AYT Kimyada hacim/basınç değişiminin Kc değerini değiştirdiği yanılgısı en sık çeldiricidir.',
    takeaway: 'Denge sabitleri (Kc, Kp, Ka, Kçç) yalnızca sıcaklıkla değişir; saf katı ve saf sıvılar denge bağıntısına yazılmaz.',
    concepts: ['Kimyasal denge', 'Elektrokimya', 'Organik kimya'],
    likelyErrors: ['kavram', 'islem'],
  },

  'ayt-bio': {
    microHint:
      'Sorulan süreç hangi organ/sistem veya evrede gerçekleşiyor? Hormonun hedef organı veya metabolik evrenin yeri net mi?',
    strategy:
      'Sistemler ve enerji dönüşümlerinde "nerede gerçekleşir – ne girer – ne çıkar" üçlüsünü çıkar; geri bildirim (feedback) yönünü takip et.',
    steps: [
      {
        title: 'Adım 1: Yer ve evre eşleştirme',
        body: 'Fotosentez (tilakoit vs stroma), solunum (sitoplazma, matriks, krista) veya nefron bölümlerini netleştir.',
      },
      {
        title: 'Adım 2: Giren-çıkan ve düzenleme',
        body: 'Hangi molekül tüketiliyor, hangisi üretiliyor? Hormon artışının negatif geri bildirim etkisini izle.',
      },
      {
        title: 'Adım 3: Sıralama ve istisna kontrolü',
        body: 'DNA→mRNA→protein akışı, kan dolaşımı yolu veya sindirim enzimlerinin çalıştığı pH ortamlarını doğrula.',
      },
    ],
    distractorNote:
      'AYT Biyolojide ışığa bağımlı evre ile Calvin döngüsü ürünlerini veya hormonların salgılandığı bezleri karıştırmak yaygındır.',
    takeaway: 'Her biyolojik süreçte "nerede olur, ne harcanır, ne üretilir" üçlüsünü sırayla kontrol et.',
    concepts: ['İnsan fizyolojisi', 'Enerji dönüşümleri', 'Genden proteine'],
    likelyErrors: ['kavram', 'dikkat'],
  },

  'ayt-edb': {
    microHint:
      'Metindeki nazım biçimi, ölçü/uyak düzeni, dönem zihniyeti veya sanatçı-eser ipucu hangi edebî döneme işaret ediyor?',
    strategy:
      'Şiir sorularında önce nazım birimi (beyit/dörtlük), ölçü ve söz sanatlarını tara; dönem sorularında anahtar eser/akım ipuçlarını ele.',
    steps: [
      {
        title: 'Adım 1: Biçim ve dil ipuçları',
        body: 'Aruz/hece, Arapça-Farsça tamlamalar, sade dil veya serbest ölçü dönem aralığını hemen daraltır.',
      },
      {
        title: 'Adım 2: Sanatçı–eser–akım bağlantısı',
        body: 'Verilen anahtar eseri veya üslup özelliğini (ör. mahallîleşme, toplumcu gerçekçilik, İkinci Yeni) sanatçıyla eşleştir.',
      },
      {
        title: 'Adım 3: Söz sanatlarında ana unsur',
        body: 'Benzeyen/kendisine benzetilen (teşbih/istiare), mecazımürsel ve tezat ayrımını dizedeki anlamla kontrol et.',
      },
    ],
    distractorNote:
      'Edebiyatta aynı yüzyıl veya aynı topluluktaki iki sanatçı (ör. Baki vs Fuzuli, Tanzimat I vs II) çeldirici olarak yan yana verilir.',
    takeaway: 'Önce dil ve nazım birimiyle dönemi daralt, sonra anahtar eser/akım ipucuyla sanatçıyı kilitle.',
    concepts: ['Dönem özellikleri', 'Sanatçı-eser', 'Şiir ve söz sanatları'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'ayt-tar1': {
    microHint:
      'Bu olay hangi tarihsel kırılma döneminde (Kuruluş, Islahat, Millî Mücadele vb.) gerçekleşti ve temel amacı neydi?',
    strategy:
      'Tarih-1 sorularında kronolojik sıralama, antlaşma/kongre kararları ve devlet teşkilatı kavramlarını birbirinden ayırarak ele.',
    steps: [
      {
        title: 'Adım 1: Dönem ve aktör tespiti',
        body: 'Olayın hangi yüzyılda, hangi devlet/meclis veya padişah döneminde geçtiğini yerleştir.',
      },
      {
        title: 'Adım 2: Belge / karar ayrımı',
        body: 'Amasya-Erzurum-Sivas-TBMM veya Tanzimat-Islahat-Meşrutiyet gibi yakın belgelerin özgün maddelerini ayır.',
      },
      {
        title: 'Adım 3: Sebep-sonuç eşleştirmesi',
        body: 'Olayın nedeni ile sonucunu ters çeviren şıkları eleyerek doğru ilişkiyi doğrula.',
      },
    ],
    distractorNote:
      'Tarih-1 çeldiricileri ardışık iki gelişmenin (ör. Erzurum vs Sivas Kongresi) maddelerini birbirine karıştırır.',
    takeaway: 'Yakın tarihsel belgeleri ayıran tek özgün maddeyi (ilk kez ne oldu?) zihninde sabitle.',
    concepts: ['Kronoloji', 'Devlet teşkilatı', 'Millî Mücadele'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'ayt-cog1': {
    microHint:
      'Soruda ekosistem, nüfus politikası, Türkiye ekonomisi veya küresel örgütlerden hangisinin mekânsal dağılışı inceleniyor?',
    strategy:
      'Bölgesel kalkınma projeleri, üretim-tüketim merkezleri ve biyom özelliklerini harita dağılışıyla birlikte eşleştir.',
    steps: [
      {
        title: 'Adım 1: Mekânsal dağılış',
        body: 'Haritadaki işaretli bölgelerin iklim, yer şekli ve gelişmişlik düzeyini belirle.',
      },
      {
        title: 'Adım 2: Ekonomik / ekolojik neden',
        body: 'Hammaddeye yakınlık, ulaşım, enerji kaynağı veya madde döngüsü aşamalarını bağla.',
      },
      {
        title: 'Adım 3: İstisna bölge kontrolü',
        body: 'Türkiye\'de sanayi/maden dağılışındaki özel merkezleri (ör. demir-çelikte enerjiye yakınlık) kontrol et.',
      },
    ],
    distractorNote:
      'Coğrafya-1 sorularında bölgesel kalkınma projelerinin (GAP, KOP, DOKAP, DAP) kapsadığı iller sıkça karıştırılır.',
    takeaway: 'Haritada bölgeyi iklim + yer şekli + ekonomik fonksiyon üçlüsüyle oku.',
    concepts: ['Biyom ve ekosistem', 'Türkiye ekonomisi', 'Kalkınma projeleri'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'ayt-tar2': {
    microHint:
      'Bu gelişme hangi siyasal/diplomatik süreçte ortaya çıktı ve çağdaşı olan Avrupa/Dünya olaylarıyla nasıl kesişiyor?',
    strategy:
      'Tarih-2 yüksek bilgi hassasiyeti ister: teşkilat terimleri, antlaşma maddeleri ve 20. yüzyıl bloklaşmalarını dönemine göre ayır.',
    steps: [
      {
        title: 'Adım 1: Kurum ve kavram tanımı',
        body: 'Osmanlı/Türk-İslam teşkilat terimlerinin (divan, tımar, iltizam, lonca vb.) görev alanını netleştir.',
      },
      {
        title: 'Adım 2: Küresel bağlam',
        body: 'I./II. Dünya Savaşı ve Soğuk Savaş dönemlerindeki paktlar, konferanslar ve doktrinleri eşleştir.',
      },
      {
        title: 'Adım 3: Kronolojik eleme',
        body: 'Dönem dışı kavram veya antlaşmaları eleyip en doğrudan tarihsel eşleşmeyi seç.',
      },
    ],
    distractorNote:
      'Tarih-2\'de aynı dönemin farklı konferans ve doktrinleri (ör. Truman vs Marshall, Yalta vs Potsdam) sık çeldiricidir.',
    takeaway: 'Teşkilat terimleri ve uluslararası konferanslarda her biri için tek ayırt edici anahtar kelime tut.',
    concepts: ['Devlet teşkilatı', 'Diplomatik tarih', 'Çağdaş dünya tarihi'],
    likelyErrors: ['kavram', 'dikkat'],
  },

  'ayt-cog2': {
    microHint:
      'Soruda küresel ticaret, stratejik su yolları, kültür bölgeleri veya sürdürülebilir kalkınma açısından hangi etken öne çıkıyor?',
    strategy:
      'Dünya haritasında boğaz/kanalları, ilk kültür merkezlerini ve gelişmişlik göstergelerini konumlarıyla birlikte sına.',
    steps: [
      {
        title: 'Adım 1: Stratejik konum / kültür merkezi',
        body: 'Haritadaki su yolunun (Süveyş, Panama, Hürmüz, Malakka vb.) hangi denizleri bağladığını doğrula.',
      },
      {
        title: 'Adım 2: Gelişmişlik ve çevre analizi',
        body: 'Ülkelerin ekonomik yapı göstergelerini ve küresel çevre/atık politikalarını karşılaştır.',
      },
      {
        title: 'Adım 3: Doğal vs beşerî ayrım',
        body: 'Doğal boğaz ile insan yapımı kanal farkını ve bölgesel örgütlerin kuruluş amacını (ekonomik/askerî) kontrol et.',
      },
    ],
    distractorNote:
      'Coğrafya-2\'de doğal boğazlar ile insan yapımı kanallar (Süveyş, Panama, Kiel, Korint) sıkça karıştırılır.',
    takeaway: 'Su yollarında doğal/yapay ayrımını ve örgütlerde kuruluş amacını (ekonomik/siyasi/askerî) netleştir.',
    concepts: ['Jeopolitik ve su yolları', 'Küresel ticaret', 'Sürdürülebilirlik'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'ayt-fel': {
    microHint:
      'Bu soru Felsefe, Psikoloji, Sosyoloji ya da Mantık alt alanlarından hangisine ait ve hangi teknik kavramı ölçüyor?',
    strategy:
      'Alt alanı belirle: Psikolojide öğrenme/algı türü, Sosyolojide toplumsal kurum/statü, Mantıkta önerme/kıyas doğruluk tablosunu kur.',
    steps: [
      {
        title: 'Adım 1: Alt disiplin ve kavram',
        body: 'Sorunun hangi disipline ait olduğunu ayırıp ilgili teknik terimlerin (klasik/edimsel koşullanma, rol çatışması, tümdengelim vb.) tanımını çağır.',
      },
      {
        title: 'Adım 2: Örnek–kural eşleştirme',
        body: 'Psikoloji ve sosyolojide verilen günlük yaşam örneğini kavrama bağla; mantıkta doğruluk değerini sembolik olarak sına.',
      },
      {
        title: 'Adım 3: Yakın kavram elemesi',
        body: 'Benzer kavramlar arasındaki ince farkı (ör. olumsuz pekiştirme vs ceza; statü vs rol) kontrol et.',
      },
    ],
    distractorNote:
      'Felsefe Grubunda olumsuz pekiştirme ile ceza, ya da toplumsal statü ile rol en sık karıştırılan ikililerdir.',
    takeaway: 'Yakın psikoloji/sosyoloji terimlerini örnek üzerinden ayır; mantıkta önerme bağlaçlarını tabloyla doğrula.',
    concepts: ['Psikoloji süreçleri', 'Sosyoloji kavramları', 'Klasik ve sembolik mantık'],
    likelyErrors: ['kavram', 'yorum'],
  },

  'ayt-din': {
    microHint:
      'Soruda İslam düşüncesindeki itikadi/fıkhi yorumlar, Anadolu tasavvuf geleneği veya yaşayan dinlerden hangisinin özgün özelliği soruluyor?',
    strategy:
      'Mezhep ve akımlarda kurucu isim + temel yaklaşım (akıl/nakil dengesi) ikilisini hatırla; yaşayan dinlerde kutsal kitap ve ibadet ayrımını yap.',
    steps: [
      {
        title: 'Adım 1: Kategori belirle',
        body: 'Konu itikadi yorum mu (Maturidilik, Eşarilik), fıkhi yorum mu (Hanefilik, Şafiilik vb.) yoksa tasavvufi yorum mu ayır.',
      },
      {
        title: 'Adım 2: Ayırt edici bilgi',
        body: 'Kurucu şahsiyet, coğrafi yayılım ve temel ilkeyi parçadaki ipucuyla eşleştir.',
      },
      {
        title: 'Adım 3: Terim doğrulama',
        body: 'Dinler tarihinde kavramları (ör. karma, reenkarnasyon, monoteizm) ilgili dinle doğru eşlediğinden emin ol.',
      },
    ],
    distractorNote:
      'AYT Din sorularında itikadi mezheplerle fıkhi mezheplerin veya tasavvufi akımların temsilcileri çeldirici olarak yer değiştirir.',
    takeaway: 'İtikadi, fıkhi ve tasavvufi yorumları kategori + kurucu isim eşleşmesiyle ayır.',
    concepts: ['İtikadi ve fıkhi yorumlar', 'Tasavvuf', 'Yaşayan dinler'],
    likelyErrors: ['kavram', 'dikkat'],
  },

  // ===== YDT (1) =====
  'ydt-ing': {
    microHint:
      'Cümledeki zaman/bağlaç ipucu (contrast, cause-effect, time clause) veya boşluğun sözcük türü (noun/verb/adj/adv) ne?',
    strategy:
      'YDT\'de önce yapısal eleme yap (tense uyumu, active/passive, bağlaç yönü: zıtlık mı paralellik mi); ardından anlam/collocation kontrolüyle son seçimi yap.',
    steps: [
      {
        title: 'Adım 1: İpucu ve sözcük türü',
        body: 'Zaman zarflarını (since, by the time, until), bağlaçları (although, whereas, therefore) ve özne-fiil uyumunu işaretle.',
      },
      {
        title: 'Adım 2: Yapısal eleme',
        body: 'Active/Passive, Tense uyumu veya preposition/clause yapısına uymayan şıkları anlama geçmeden ele.',
      },
      {
        title: 'Adım 3: Bağlam ve ton kontrolü',
        body: 'Paragraf/restatement sorularında "must/may, all/some, never/rarely" gibi derece farklarını birebir karşılaştır.',
      },
    ],
    distractorNote:
      'YDT çeldiricileri genellikle doğru bağlaç anlamını bozan zıt yönlü yapılar veya restatement sorularında modal gücünü (can vs must) değiştiren ifadelerdir.',
    takeaway: 'Önce tense/voice ve bağlaç yönüyle yapısal eleme yap, sonra modal/derece uyumunu kontrol et.',
    concepts: ['Grammar & Tenses', 'Conjunctions & Clauses', 'Reading & Restatement'],
    likelyErrors: ['dikkat', 'yorum', 'kavram'],
  },
};

/**
 * High-yield topic-level overrides for sharper Socratic hints offline.
 */
export const TOPIC_HINT_OVERRIDES: Record<string, Partial<OfflineHintTemplate>> = {
  'tyt-mat-sayi-kesir-problemleri': {
    microHint:
      'Paydaların ortak katını bütüne (ör. 20x) atayıp "kalanın" ifadesini her adımda güncel miktar üzerinden hesaplayabilir misin?',
    strategy:
      'Kesir problemlerinde bütüne paydaların çarpımı kadar bilinmeyen ver; "kalanın" sözcüğünde yeni tabanı kullanmayı unutma.',
    takeaway: '"Kalanın a/b\'si" ifadesi başlangıç bütünü değil, bir önceki adımdan arta kalan miktardır.',
  },
  'tyt-mat-hareket-problemleri': {
    microHint:
      'Ortalama hız sorusunda aritmetik ortalama yerine "Toplam Yol / Toplam Süre" bağıntısını kurabilir misin?',
    strategy:
      'Aynı yol farklı hızlarla gidilip dönülüyorsa yola hızların ortak katı bir sayı ver; süreleri ayrı ayrı bulup toplam yola böl.',
    takeaway: 'Ortalama hız = Toplam Yol / Toplam Süre (eşit yolda 2·v₁·v₂ / (v₁ + v₂)).',
  },
  'tyt-mat-mutlak-deger': {
    microHint:
      '|x - a| ifadesini sayı doğrusunda x\'in a noktasına olan uzaklığı olarak düşünebilir misin?',
    strategy:
      'Kritik noktaları (mutlak değer içini sıfır yapan değerleri) bul; toplamın en küçük değeri için uzaklık yorumunu kullan.',
    takeaway: '|x - a| + |x - b| toplamının minimum değeri a ve b arasındaki uzaklık |a - b|\'dir.',
  },
  'tyt-turkce-paragrafta-anlam': {
    microHint:
      'Soru kökü ana düşünceyi mi, yardımcı düşünceyi mi soruyor? Olumsuz bir ifade ("değinilmemiştir/çıkarılamaz") var mı?',
    strategy:
      'Olumsuz köklü paragrafta önce şıklardaki anahtar kelimelere göz at, ardından parçayı okurken gördüğün şıkları anında ele.',
  },
  'tyt-turkce-yazim-kurallari': {
    microHint:
      'Birleşik sözcükte anlam kayması, ses düşmesi/türemesi ya da TDK\'nin kalıplaşmış bitişik-ayrı kuralı hangisini gerektiriyor?',
    strategy:
      'Belgisiz sıfat/zamirleri (birçok, birkaç, hiçbir bitişik; herhangi bir, pek çok, hiç kimse ayrı) ve -de/-ki yazımını cümleden çıkararak test et.',
  },
  'tyt-geo-ozel-ucgenler': {
    microHint:
      'İkizkenar üçgende tepe açısını, taban açılarını ve dış açı = iki iç açı toplamı özelliğini yazdın mı?',
    strategy:
      'Eşit kenarları işaretle; gerekirse tepe noktasından tabana dikme (ya da kenarortay) indirerek gizli dik üçgen oluştur.',
  },
  'tyt-fiz-optik': {
    microHint:
      'Işık ortam değiştirirken hızı, dalga boyu ve frekansından hangisi yalnızca kaynağa bağlı olduğu için sabit kalır?',
    strategy:
      'Frekans sadece kaynağa bağlıdır; az yoğundan çok yoğuna geçişte ışın normale yaklaşır, hız ve dalga boyu (λ = v/f) azalır.',
  },
  'tyt-fiz-elektrik-akimi': {
    microHint:
      'Devrede aynı harfle adlandırabileceğin eş potansiyel düğümleri belirleyip seri-paralel kolları ayırabilir misin?',
    strategy:
      'Harflendirme yöntemiyle paralel ve seri dirençleri sadeleştir; paralel kollarda gerilim (V), seri kollarda akım (I) eşittir.',
  },
  'tyt-kim-mol-hesaplamalar': {
    microHint:
      'Tepkime denklemini denkleştirdikten sonra hangi tepkimeye giren maddenin önce tükeneceğini (sınırlayıcı bileşen) buldun mu?',
    strategy:
      'Verilen mol sayılarını tepkime katsayılarına böl; en küçük oranı veren madde sınırlayıcıdır ve ürün miktarı ona göre hesaplanır.',
  },
  'ayt-mat-turev': {
    microHint:
      'Verilen grafik f(x)\'e mi yoksa f\'(x)\'e mi ait? Ekstremum için türevin sıfır olması tek başına yeterli mi?',
    strategy:
      'Ekstremum noktasında f\'(x) işaret değiştirmelidir; f\'(x) x eksenine teğet geçiyorsa işaret değişmez ve orada ekstremum oluşmaz.',
    takeaway: 'f\'(x) = 0 noktasında işaret değişmiyorsa (teğet kök) yerel ekstremum yoktur.',
  },
  'ayt-mat-integral': {
    microHint:
      'İntegrandın içinde bir fonksiyon ve onun türevini (ör. f\'(u) ve du) görebiliyor musun? Sınırları dönüştürdün mü?',
    strategy:
      'Uygun u = g(x) dönüşümüyle du = g\'(x)dx yaz; belirli integralde alt ve üst sınırları da u cinsinden güncellemeyi unutma.',
    takeaway: 'Belirli integralde değişken değiştirince alt ve üst sınırları da yeni değişkene çevir.',
  },
  'ayt-mat-trigonometri': {
    microHint:
      'Açının bulunduğu bölge (I, II, III, IV) sin, cos, tan işaretlerini nasıl belirliyor? Yarım açı veya toplam-fark formülü hangisi?',
    strategy:
      'Dik üçgen çizip mutlak değerleri bul, ardından açının bölgesine göre artı/eksi işaretini mutlaka ekle.',
    takeaway: 'Trigonometride üçgenden oran bulduktan sonra açının bölge işaretini mutlaka ekle.',
  },
  'ayt-mat-logaritma': {
    microHint:
      'Logaritma tabanı (>0, ≠1) ve logaritmanın içi (>0) şartlarını çözümü bitirmeden not aldın mı?',
    strategy:
      'Tabanları eşitle, çarpım/bölüm özellikleriyle tek logaritmaya indirge ve çıkan her kökü tanım kümesinde doğrula.',
  },
  'ayt-fiz-newton-yasalari': {
    microHint:
      'Eğik düzlemde ağırlığın düzleme paralel (mg·sinα) ve dik (mg·cosα) bileşenleri ile sürtünme yönünü doğru çizdin mi?',
    strategy:
      'Önce normal kuvvet N = mg·cosα üzerinden f_s = k·N hesapla, sürtünmeyi hareket yönüne ters alıp F_net = m·a uygula.',
  },
  'ayt-kim-kimyasal-denge': {
    microHint:
      'Yapılan etki (hacim, derişim, sıcaklık) dengeyi hangi yöne kaydırıyor ve Kc değeri bundan etkilenir mi?',
    strategy:
      'Hacim azalınca tüm gaz derişimleri artar, denge mol sayısının az olduğu tarafa kayar; ancak sıcaklık sabitken Kc değişmez.',
  },
  'ayt-bio-fotosentez-kemosentez': {
    microHint:
      'Bu tepkime kloroplastın tilakoit zarlarında (ışığa bağımlı) mı yoksa stromada (ışıktan bağımsız) mı gerçekleşiyor?',
    strategy:
      'Işığa bağımlı evrede su fotoliz olur, O₂, ATP ve NADPH üretilir; CO₂ tüketimi ve besin sentezi stromada (Calvin) gerçekleşir.',
  },
};

const GENERIC_FALLBACK: OfflineHintTemplate = {
  microHint:
    'Soru kökünde tam olarak ne sorulduğunu kendi cümlenle özetle; verilen ipuçlarından hangisini henüz kullanmadın?',
  strategy:
    'Soruyu küçük parçalara ayır: verilenleri listele, ilgili temel kuralı/kavramı belirle ve çeldiricileri tek tek ele.',
  steps: [
    {
      title: 'Adım 1: Soruyu anla',
      body: 'Soru kökündeki koşul, sınır veya olumsuz ifadeleri belirginleştir.',
    },
    {
      title: 'Adım 2: Yöntem planla',
      body: 'Bu konudaki temel ilke, formül veya sınıflandırma kuralını hatırla.',
    },
    {
      title: 'Adım 3: Uygula ve kontrol et',
      body: 'Adım adım ilerleyip sonucu soru kökündeki istenenle karşılaştır.',
    },
  ],
  distractorNote:
    'Çeldirici şıklar genellikle ara sonucu, ters işareti veya metinde geçmeyen bir genellemeyi içerir.',
  takeaway: 'Soruyu çözmeden önce verilenleri ve soru kökündeki kesinlik ifadelerini ayır.',
  concepts: ['Problem çözme', 'Aktif hatırlama'],
  likelyErrors: ['kavram', 'dikkat'],
};

function inferLikelyErrors(q: Question, baseErrors: ErrorType[]): ErrorType[] {
  const result: ErrorType[] = [];
  const push = (e: ErrorType) => {
    if (!result.includes(e)) result.push(e);
  };

  // §8.4 heuristics
  if (q.subjectId === 'tyt-turkce' || q.subjectId === 'ayt-edb' || q.subjectId === 'ydt-ing') {
    push('dikkat');
    push('yorum');
  } else if (
    (q.subjectId.includes('mat') ||
      q.subjectId.includes('geo') ||
      q.subjectId.includes('fiz') ||
      q.subjectId.includes('kim')) &&
    q.userAnswer &&
    q.correctAnswer &&
    q.userAnswer !== q.correctAnswer
  ) {
    push('islem');
    push('kavram');
  } else if (!q.userAnswer) {
    push('kavram');
  }

  if (q.intent === 'kalip_tuzak') {
    push('kalip');
  }

  for (const e of baseErrors) push(e);
  return result.slice(0, 3);
}

/**
 * Generates a complete, zero-network Turkish Socratic AiHintPack for any YKS question.
 */
export function buildOfflineHintPack(q: Question, now: number = Date.now()): AiHintPack {
  const subjectTemplate = SUBJECT_HINT_BANK[q.subjectId] ?? GENERIC_FALLBACK;
  const topicOverride = q.topicId ? TOPIC_HINT_OVERRIDES[q.topicId] : undefined;

  const subject = subjectById(q.subjectId);
  const topic = topicById(q.topicId);

  const microHint = topicOverride?.microHint ?? subjectTemplate.microHint;
  const strategy = topicOverride?.strategy ?? subjectTemplate.strategy;
  const baseSteps = topicOverride?.steps ?? subjectTemplate.steps;
  const steps = baseSteps.map((s) => ({ ...s }));

  // §8.4: if the card has a solution image or personal note, add a final self-check step
  if (q.solutionImageIds.length > 0 || q.note.trim().length > 0) {
    steps.push({
      title: `Adım ${steps.length + 1}: Kendi çözüm notunu aç`,
      body: q.note.trim()
        ? `Kaydettiğin notu ve çözüm görselini kendi denemenle karşılaştır: "${q.note.trim().slice(0, 120)}${q.note.trim().length > 120 ? '…' : ''}"`
        : 'Kaydettiğin çözüm fotoğrafını açıp hangi adımda takıldığını işaretle.',
    });
  }

  const concepts = [
    ...(topic ? [topic.name] : []),
    ...(subject ? [subject.short] : []),
    ...(topicOverride?.concepts ?? subjectTemplate.concepts),
  ].slice(0, 5);

  const distractorNote = topicOverride?.distractorNote ?? subjectTemplate.distractorNote;
  const takeaway = topicOverride?.takeaway ?? subjectTemplate.takeaway;
  const likelyErrorTypes = inferLikelyErrors(q, topicOverride?.likelyErrors ?? subjectTemplate.likelyErrors);

  return {
    id: `${q.id}:offline:hintbank-v1`,
    questionId: q.id,
    providerId: 'offline',
    model: 'hintbank-v1',
    createdAt: now,
    microHint,
    strategy,
    steps,
    finalAnswer: q.correctAnswer ? `${q.correctAnswer} şıkkı` : null,
    distractorNote,
    takeaway,
    likelyErrorTypes,
    concepts,
  };
}
