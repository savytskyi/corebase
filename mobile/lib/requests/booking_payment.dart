import 'package:corebase/models/booking.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:flutter_stripe/flutter_stripe.dart' as stripe;

class BookingPayment {
  /// Charges [method] for [booking] and returns whether the payment went
  /// through. [amountInCents] is the price the customer has seen; the server
  /// refuses any other. The customer may be asked to approve the payment with
  /// their bank.
  static Future<bool> pay(Booking booking, PaymentMethod method,
      {required int amountInCents}) async {
    final intent = await method.createPaymentIntent(booking.id, amountInCents);
    final clientSecret = intent['client_secret'];
    final intentId = intent['id'];
    if (clientSecret == null || intentId == null) {
      throw const ApiException('Failed to start payment processing. Please try again');
    }

    var status = await method.confirmPaymentIntent(intentId, booking.id);
    if (status == 'requires_action') {
      if (!await _approve(clientSecret)) return false;
      // Stripe has charged the card by now. The server asks what became of it.
      status = await method.confirmPaymentIntent(intentId, booking.id);
    }
    return status == 'succeeded' || status == 'processing';
  }

  /// Whether the customer approved the payment with their bank.
  static Future<bool> _approve(String clientSecret) async {
    try {
      final result = await PaymentMethod.setupStripe().handleNextAction(clientSecret);
      return result.status != stripe.PaymentIntentsStatus.RequiresPaymentMethod &&
          result.status != stripe.PaymentIntentsStatus.Canceled;
    } on stripe.StripeException catch (e) {
      throw ApiException(
          e.error.localizedMessage ?? 'The payment was not approved. Please try again.');
    }
  }
}
