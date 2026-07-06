using my.assistant as db from '../db/schema';

service AssistantService @(path: '/assistant') {

  @readonly entity Products as projection on db.Products;

  // Items composition'ı OData'da $expand=Items ile gezilebilir.
  @readonly entity Orders as projection on db.Orders;

  @readonly entity OrderItems as projection on db.OrderItems;

  // Asistan Q&A geçmişi (okunur; kayıtlar handler tarafından yazılır)
  @readonly entity QnALog as projection on db.QnALog;

  // Doğal-dil soru → n8n → Claude → yanıt
  action ask(question : String) returns {
    answer : String;
  };
}
