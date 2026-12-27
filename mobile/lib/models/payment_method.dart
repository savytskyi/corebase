import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter_stripe/flutter_stripe.dart' as stripe;
import 'package:hive/hive.dart';

part 'payment_method.g.dart';

@HiveType(typeId: 9)
class PaymentMethod extends HiveObject {
  static const boxName = 'paymentMethods';

  PaymentMethod({
    this.id = 0,
    this.businessId = 0,
    this.userId = 0,
    this.stripePaymentMethodId = '',
    this.lastDigits = '',
    this.paymentMethodType = 'card',
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int userId;

  @HiveField(3)
  String stripePaymentMethodId;

  @HiveField(4)
  String lastDigits;

  @HiveField(5)
  String paymentMethodType;

  // Field number 6 is retired; old local caches may still contain it.

  PaymentMethod fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    userId = jsonInt(json["user_id"]);
    stripePaymentMethodId = json["stripe_payment_method_id"] ?? '';
    lastDigits = json["last_digits"] ?? '';
    paymentMethodType = json["payment_method_type"] ?? 'card';
    return this;
  }

  Map<String, dynamic> toJson() {
    return {
      "business_id": businessId,
      "user_id": userId,
      "stripe_payment_method_id": stripePaymentMethodId,
      "last_digits": lastDigits,
      "payment_method_type": paymentMethodType,
    };
  }

  static stripe.Stripe setupStripe() {
    final business = Environment().business();
    // Without a key only cash payments are offered.
    if (AppConfig.stripePublishableKey.isNotEmpty) {
      stripe.Stripe.publishableKey = AppConfig.stripePublishableKey;
    }
    if (business?.stripeAccountId != null) {
      stripe.Stripe.stripeAccountId = business!.stripeAccountId;
    }
    if (business?.appleMerchantId != null) {
      stripe.Stripe.merchantIdentifier = business!.appleMerchantId;
    }
    return stripe.Stripe.instance;
  }

  static PaymentMethod? getFromBox(int id) => Hive.box<PaymentMethod>(boxName).get(id);

  /// The server charges what the booking costs, and refuses when that is not
  /// [amountInCents], the price the customer has seen.
  Future<Map<String, dynamic>> createPaymentIntent(int bookingId, int amountInCents) =>
      ApiService.post('payment-methods/$id/stripe-create-payment-intent', {
        "booking_id": bookingId,
        "amount_in_cents": amountInCents,
        "payment_method_id": stripePaymentMethodId,
        "business_id": businessId,
      });

  /// Has the server charge the card, unless that was done already, and returns the
  /// status of the payment: 'requires_action' when the bank wants the customer to
  /// approve it first.
  Future<String?> confirmPaymentIntent(String paymentIntentId, int bookingId) async {
    final json = await ApiService.post('payment-methods/$id/stripe-confirm-payment-intent', {
      "payment_intent_id": paymentIntentId,
      "payment_method_id": stripePaymentMethodId,
      "booking_id": bookingId,
      "local_payment_method_id": id,
      "business_id": businessId,
    });
    return json['status'];
  }

  static List<PaymentMethod> _parse(Map<String, dynamic> json) =>
      [for (final record in jsonRecords(json['data'])) PaymentMethod().fromJson(record['attributes'])];

  static Future<List<PaymentMethod>> getAll(int businessId) async {
    final session = Session.cacheGeneration;
    final methods = _parse(await ApiService.get('payment-methods?business_id=$businessId'));
    await Session.writePrivateCache(session, () async {
      final box = Hive.box<PaymentMethod>(boxName);
      final ids = {for (final method in methods) method.id};
      await box.putAll({for (final method in methods) method.id: method});
      // Cards that were removed elsewhere can not be paid with any more.
      await box.deleteAll([
        for (final method in box.values)
          if (method.businessId == businessId && !ids.contains(method.id)) method.id
      ]);
    });
    return methods;
  }

  Future<PaymentMethod?> post() async {
    final session = Session.cacheGeneration;
    final methods = _parse(await ApiService.post('payment-methods/', {
      "data": {"attributes": toJson()},
    }));
    await Session.writePrivateCache(session, () =>
        Hive.box<PaymentMethod>(boxName).putAll({for (final method in methods) method.id: method}));
    return methods.firstOrNull;
  }

  /// Removes the card from the customer's account.
  Future<void> remove() async {
    final session = Session.cacheGeneration;
    await ApiService.delete('payment-methods/$id');
    await Session.writePrivateCache(session, () => Hive.box<PaymentMethod>(boxName).delete(id));
  }
}
