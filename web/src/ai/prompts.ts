import { INTENT_LABELS } from '../core/taxonomy/labels';
import { subjectById } from '../core/taxonomy/subjects';
import { topicById } from '../core/taxonomy/topics';
import type { AiHintPack, Question } from '../core/types';

export const SOCRATIC_SYSTEM_PROMPT = `Sen YKS (TYT, AYT, YDT) öğrencilerine Sokratik yöntemle rehberlik eden sabırlı ve net bir öğretmensin.
KURAL 1: microHint ve strategy alanlarında ASLA doğru şıkkı, nihai sayıyı veya sonucu ele verme; yalnızca öğrencinin düşünmesini tetikleyen yönlendirici ipucu ver.
KURAL 2: Matematiksel ifadelerde LaTeX ($...$, \\frac vb.) KULLANMA; yalnızca okunaklı Unicode karakterler kullan (x², √, π, ≤, ≥, ≠, ·, ×, ÷, α, β, θ, ∫, →).
KURAL 3: Çıktın YALNIZCA aşağıdaki şemaya uyan geçerli bir Türkçe JSON nesnesi olsun; başına veya sonuna açıklama ya da markdown ekleme:
{
  "microHint": "≤ 25 kelime, cevabı ele vermeyen yönlendirici soru veya mikro ipucu",
  "strategy": "≤ 45 kelime, hangi kavram/yöntem kullanılmalı ve neden",
  "steps": [
    { "title": "Adım 1: ...", "body": "≤ 60 kelime, net ara işlem veya akıl yürütme" }
  ],
  "finalAnswer": "Doğru şık veya kısa sonuç (ör. 'C) 60') ya da emin değilsen null",
  "distractorNote": "Çeldirici analizi: en tuzak yanlış şıkkın/yaklaşımın neden yanlış olduğu (≤ 40 kelime) veya null",
  "takeaway": "Altın Kural: başka sorularda da işe yarayacak tek cümlelik özet kural (≤ 25 kelime)",
  "likelyErrorTypes": ["kavram" | "islem" | "dikkat" | "yorum" | "kalip" | "sure" | "diger"],
  "concepts": ["Konu/Kavram 1", "Konu/Kavram 2"]
}
Adım sayısı 3 ile 6 arasında olsun. likelyErrorTypes alanına en olası 1-3 hata tipini yaz.`;

export const JSON_REPAIR_PROMPT =
  'Önceki yanıt geçerli JSON formatında değildi. Lütfen hiçbir açıklama veya markdown bloğu eklemeden YALNIZCA geçerli bir JSON nesnesi döndür.';

export function buildHintPackUserPrompt(q: Question): string {
  const subject = subjectById(q.subjectId);
  const topic = topicById(q.topicId);

  const lines: string[] = [
    `Sınav: ${q.exam}`,
    `Ders: ${subject?.name ?? q.subjectId}`,
    `Konu: ${topic?.name ?? 'Belirtilmemiş'}`,
    `Kayıt niyeti: ${INTENT_LABELS[q.intent]}`,
  ];

  if (q.source) {
    lines.push(`Kaynak: ${q.source}${q.questionNo ? ` (Soru ${q.questionNo})` : ''}`);
  }
  if (q.correctAnswer) {
    lines.push(
      `Bilinen doğru cevap şıkkı: ${q.correctAnswer} (çözüm adımlarının bu şıkla tutarlılığını doğrula; microHint ve strategy içinde bu şıkkı söyleme).`,
    );
  }
  if (q.userAnswer) {
    lines.push(
      `Öğrencinin işaretlediği cevap: ${q.userAnswer}${q.correctAnswer && q.userAnswer !== q.correctAnswer ? ' (yanlış işaretleme; çeldirici analizinde buna değinebilirsin)' : ''}.`,
    );
  }
  if (q.note.trim()) {
    lines.push(`Öğrencinin notu: ${q.note.trim()}`);
  }
  if (q.tags.length > 0) {
    lines.push(`Etiketler: ${q.tags.join(', ')}`);
  }

  lines.push(
    'Lütfen bu YKS sorusu için kademeli Sokratik rehber JSON paketini oluştur. microHint ve strategy içinde cevabı verme.',
  );

  return lines.join('\n');
}

export function buildStepExplainPrompt(
  q: Question,
  pack: AiHintPack,
  stepIndex: number,
  userQuestion: string,
): string {
  const subject = subjectById(q.subjectId);
  const step = pack.steps[stepIndex];
  const stepText = step ? `${step.title}: ${step.body}` : 'Mevcut adım';

  return [
    `Ders: ${q.exam} ${subject?.name ?? q.subjectId}`,
    `İncelenen adım: ${stepText}`,
    `Öğrencinin sorusu: ${userQuestion.trim()}`,
    'Lütfen bu adımı kısa, anlaşılır, Unicode matematik kullanarak (LaTeX olmadan) 2-4 cümlede Türkçe açıkla.',
  ].join('\n');
}
