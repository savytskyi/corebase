import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';

part 'transaction.g.dart';

@HiveType(typeId: 8)
class Transaction extends HiveObject {
  static const boxName = 'transactions';

  Transaction({
    this.id = 0,
    this.businessId = 0,
    this.userId = 0,
    this.bookingId = 0,
    this.paymentMethodId = 0,
    this.amountInCents = 0,
    this.stripeCleared = false,
    this.stripeStatus,
    this.stripePaymentIntentId,
    this.stripePaymentMethodId,
    this.stripeReceiptUrl,
    this.stripeChargeId,
    this.createdAt,
    this.clearedAt,
    this.paymentMethodType,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int userId;

  @HiveField(3)
  int bookingId;

  @HiveField(4)
  int paymentMethodId;

  @HiveField(5)
  int amountInCents;

  @HiveField(6)
  bool stripeCleared;

  @HiveField(7)
  String? stripeStatus;

  @HiveField(8)
  String? stripePaymentIntentId;

  @HiveField(9)
  String? stripePaymentMethodId;

  @HiveField(10)
  String? stripeReceiptUrl;

  @HiveField(11)
  String? stripeChargeId;

  @HiveField(12)
  DateTime? createdAt;

  @HiveField(13)
  DateTime? clearedAt;

  @HiveField(14)
  String? paymentMethodType;

  Transaction fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    userId = jsonInt(json["user_id"]);
    bookingId = jsonInt(json["booking_id"]);
    paymentMethodId = jsonInt(json["payment_method_id"]);
    amountInCents = jsonInt(json["amount_in_cents"]);
    stripeCleared = json['stripe_cleared'] == true;
    stripeStatus = json['stripe_status'];
    stripePaymentIntentId = json['stripe_payment_intent_id'];
    stripePaymentMethodId = json['stripe_payment_method_id'];
    stripeReceiptUrl = json['stripe_receipt_url'];
    stripeChargeId = json['stripe_charge_id'];
    createdAt = jsonDate(json['created_at']);
    clearedAt = jsonDate(json['cleared_at']);
    paymentMethodType = json['payment_method_type'];
    return this;
  }
}
