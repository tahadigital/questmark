import type { AiProvider, AiRequest, AiResponse } from '../types';

export const offlineProvider: AiProvider = {
  id: 'offline',
  label: 'Çevrimdışı Rehber',
  shortDesc: 'İnternetsiz, 23 YKS dersine özel Sokratik ipucu ve kontrol listesi',
  supportsVision: false,
  needsKey: false,
  defaultModel: 'hintbank-v1',
  suggestedModels: ['hintbank-v1'],

  async complete(_req: AiRequest): Promise<AiResponse> {
    return {
      text: JSON.stringify({
        microHint: 'Soru kökünde verilenleri ve isteneni tek cümlede ayırabilir misin?',
        strategy: 'Önce temel kavramı belirle, ardından şıkları adım adım ele.',
        steps: [
          { title: 'Adım 1: Verilenleri ayır', body: 'Soru kökündeki koşul ve sınırları işaretle.' },
          { title: 'Adım 2: Yöntem seç', body: 'Konunun ana kuralını uygula ve sonucu doğrula.' },
        ],
        finalAnswer: null,
        distractorNote: 'Ara değerlere veya aşırı genelleyici ifadelere dikkat et.',
        takeaway: 'Soru kökünü tekrar okumadan şık işaretleme.',
        likelyErrorTypes: ['kavram', 'dikkat'],
        concepts: ['Aktif hatırlama'],
      }),
    };
  },

  async test() {
    return {
      ok: true,
      latencyMs: 0,
      message: 'Çevrimdışı rehber her zaman hazır (23 YKS dersi).',
    };
  },
};
