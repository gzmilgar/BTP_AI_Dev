namespace my.assistant;

using { cuid, managed } from '@sap/cds/common';

entity Products : cuid {
  name        : String(100);
  description : String(500);
  price       : Decimal(9, 2);
  stock       : Integer;
}

entity Orders : cuid, managed {
  customer  : String(100);
  status    : String(20);        // ör. open, shipped, cancelled
  Items     : Composition of many OrderItems on Items.order = $self;
}

entity OrderItems : cuid {
  order    : Association to Orders;
  product  : Association to Products;
  quantity : Integer;
}

// Asistanın ürettiği yanıtların kalıcı kaydı — "→ CAP" ayağını görünür kılar.
entity QnALog : cuid {
  question  : String(1000);
  answer    : LargeString;
  askedAt   : Timestamp;
}
