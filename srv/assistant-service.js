const cds = require('@sap/cds');

/**
 * AssistantService handler.
 *
 * Akış (CAP → n8n → Claude → CAP):
 *   1) Sorulan doğal-dil sorusu için CAP veritabanından Products + Orders(+Items)
 *      okunur ve kompakt bir JSON "context" hazırlanır.
 *   2) Bu context ve soru, n8n webhook'una POST edilir.
 *   3) n8n Claude (Anthropic Messages API) çağrısını yapar ve { answer } döner.
 *   4) Yanıt QnALog entity'sine yazılır.
 *   5) Aksiyon sonucu olarak { answer } döndürülür.
 */
module.exports = class AssistantService extends cds.ApplicationService {
  init() {
    const { Products, Orders, QnALog } = this.entities;

    this.on('ask', async (req) => {
      const question = req.data.question?.trim();
      if (!question) return req.error(400, 'question alanı zorunludur.');

      const webhookUrl = process.env.N8N_WEBHOOK_URL;
      if (!webhookUrl) {
        return req.error(
          500,
          'N8N_WEBHOOK_URL tanımlı değil. Örn: export N8N_WEBHOOK_URL=http://localhost:5678/webhook/assistant-ask'
        );
      }

      // 1) İlgili veriyi topla → context
      const [products, orders] = await Promise.all([
        SELECT.from(Products),
        SELECT.from(Orders).columns((o) => {
          o('*'), o.Items((i) => i('*'));
        }),
      ]);
      const context = { products, orders };

      // 2) n8n webhook'unu çağır
      let answer;
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, context }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          return req.error(502, `n8n webhook hatası (${res.status}): ${text.slice(0, 300)}`);
        }
        const payload = await res.json().catch(() => ({}));
        answer = payload.answer;
      } catch (e) {
        return req.error(502, `n8n webhook'una ulaşılamadı: ${e.message}`);
      }

      if (!answer) return req.error(502, 'n8n boş yanıt döndürdü (answer yok).');

      // 4) Yanıtı logla
      await INSERT.into(QnALog).entries({
        question,
        answer,
        askedAt: new Date().toISOString(),
      });

      // 5) Sonucu döndür
      return { answer };
    });

    return super.init();
  }
};
