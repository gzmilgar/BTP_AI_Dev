# BTP CAP + n8n + Claude — Sipariş/Ürün Soru-Cevap Asistanı (Minimal PoC)

SAP BTP **CAP** (Cloud Application Programming Model) uygulaması, **n8n** orkestrasyonu ve
**Claude** (Anthropic) ile doğal-dil sipariş/ürün soru-cevap asistanı. Minimal, yerelde
çalıştırılabilir bir örnek (Proof of Concept).

## Süreç / mimari

```
İstemci (curl/Postman)
   │  POST /assistant/ask   { "question": "Ali'nin açık siparişleri neler?" }
   ▼
CAP  AssistantService.ask  (srv/assistant-service.js)
   │  1) DB'den Products + Orders(+Items) okur → JSON "context" hazırlar
   │  2) n8n webhook'una POST { question, context }
   ▼
n8n  Workflow  (Webhook → HTTP Request[Claude] → Set → Respond)
   │  3) Anthropic Messages API: system + (context + question) → yanıt
   │  4) content[0].text → { answer } olarak döner
   ▼
CAP  handler
   │  5) answer'ı QnALog entity'sine yazar (soru + cevap + zaman)
   │  6) action sonucu { answer } döner
   ▼
İstemci: { "answer": "Ali'nin 2 açık siparişi var: ..." }
```

Neden n8n arada? Claude çağrısını, retry/dallanma/bildirim (e-posta, Slack) gibi işleri CAP
koduna gömmeden düşük-kodla orkestre etmek için. Bu PoC'de yalnızca Claude çağrısı vardır;
n8n'e sonradan kolayca yeni adımlar eklenebilir.

## Proje yapısı

```
.
├── db/
│   ├── schema.cds                     # Products, Orders, OrderItems, QnALog
│   └── data/                          # mock CSV veriler
├── srv/
│   ├── assistant-service.cds          # servis + ask action
│   └── assistant-service.js           # ask handler (veri topla → n8n → logla)
├── n8n/
│   └── assistant-workflow.json        # içe aktarılabilir n8n akışı
├── package.json
├── .env.example
└── README.md
```

## Gereksinimler

- Node.js ≥ 18 (yerleşik `fetch` için)
- n8n (yerel: `npx n8n` veya Docker)
- Anthropic API anahtarı (`ANTHROPIC_API_KEY`) — **n8n tarafında** tanımlanır

## Kurulum & çalıştırma

### 1) CAP bağımlılıkları
```bash
npm install
```

### 2) n8n'i başlat ve akışı içe aktar
```bash
npx n8n
```
- Tarayıcıda n8n'i aç (varsayılan `http://localhost:5678`).
- **Workflows → Import from File** ile `n8n/assistant-workflow.json`'u içe aktar.
- `ANTHROPIC_API_KEY`'i n8n'e tanımla. İki yol:
  - **Ortam değişkeni:** n8n'i başlatırken `ANTHROPIC_API_KEY=sk-ant-... npx n8n`
    (akış `x-api-key: {{ $env.ANTHROPIC_API_KEY }}` kullanır).
  - **Header Auth kimlik bilgisi:** HTTP Request node'una `x-api-key` başlıklı bir kimlik bilgisi bağla.
- Workflow'u **Active** yap ve **Production URL**'yi kopyala
  (ör. `http://localhost:5678/webhook/assistant-ask`).
  > Geliştirme sırasında "Listen for test event" ile **Test URL** de kullanılabilir
  > (`.../webhook-test/assistant-ask`) — her çağrıdan önce dinlemeyi tekrar başlatman gerekir.

### 3) CAP'e webhook URL'sini ver ve çalıştır
```bash
export N8N_WEBHOOK_URL=http://localhost:5678/webhook/assistant-ask
cds watch
```
CAP `http://localhost:4004` üzerinde açılır; SQLite in-memory veritabanına mock CSV verisi
otomatik yüklenir.

## Doğrulama (uçtan uca test)

**Soru sor:**
```bash
curl -s http://localhost:4004/assistant/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"Stoğu 10un altında olan ürünler hangileri?"}'
```
Beklenen: `{"answer":"..."}` (Claude'un mock veriye dayalı yanıtı).

Örnek sorular:
- `"Ali Yılmaz'ın açık siparişlerinde hangi ürünler var?"`
- `"En pahalı ürün nedir?"`
- `"İptal edilen sipariş var mı?"`

**Q&A kaydını doğrula:**
```bash
curl -s "http://localhost:4004/assistant/QnALog?\$orderby=askedAt%20desc"
```
Sorulan soru ve dönen cevabın `QnALog`'a yazıldığını görürsün.

**(İzole) n8n'i tek başına test et** — Claude ayağını CAP olmadan doğrula:
```bash
curl -s http://localhost:5678/webhook/assistant-ask \
  -H "Content-Type: application/json" \
  -d '{"question":"En pahalı ürün nedir?","context":{"products":[{"name":"Monitör","price":7499}]}}'
```

Başarı ölçütü: `ask` anlamlı bir `answer` döndürür **ve** aynı Q&A `QnALog`'da görünür.

## Claude modeli

Akış varsayılan olarak **`claude-haiku-4-5`** kullanır — hızlı ve en maliyet-etkin
(≈ $1/$5 /MTok, 200K bağlam), basit veri-temelli Q&A için yeterli. Daha güçlü akıl yürütme
gerekirse `n8n/assistant-workflow.json` içindeki `model` alanını **`claude-sonnet-5`** yap.
Endpoint/başlık/gövde şekli modelden bağımsız aynıdır:

- `POST https://api.anthropic.com/v1/messages`
- Başlıklar: `x-api-key`, `anthropic-version: 2023-06-01`, `content-type: application/json`
- Gövde: `{ model, max_tokens, system, messages }` → yanıt `content[0].text`

## BTP'ye taşıma (bu PoC'nin ötesi)

- `N8N_WEBHOOK_URL` env var yerine BTP **Destination** (`n8n`) + `@sap-cloud-sdk/http-client`
  (`executeHttpRequest({ destinationName: 'n8n' }, ...)`).
- `ANTHROPIC_API_KEY` yalnızca n8n tarafında (BTP'de Kyma/CF üzerindeki n8n veya harici) tutulur;
  CAP anahtarı hiç görmez.
- Kalıcı veritabanı için SAP HANA Cloud; deploy için `mta.yaml` + `xs-security.json`; kimlik
  doğrulama için XSUAA.
- İleri orkestrasyon: n8n'de duyguya/önceliğe göre dallanma, e-posta/Slack bildirimi, retry.

## Notlar

- Bu bir **minimal PoC**'dir: kimlik doğrulama, çok-kiracılılık ve kalıcı DB dahil değildir.
- Gerçek anahtarları koda/commit'e koymayın. `.env` (git'e girmez) ve n8n kimlik bilgilerini kullanın.
