import 'package:corebase/models/payment_method.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:flutter/material.dart';
import 'package:flutter_stripe/flutter_stripe.dart' as stripe;

class AddCardScreen extends StatefulWidget {
  const AddCardScreen({super.key});
  static const routeName = '/add-card';

  @override
  State<AddCardScreen> createState() => _AddCardScreenState();
}

class _AddCardScreenState extends State<AddCardScreen> with ScreenActions {
  @override
  void initState() {
    super.initState();
    PaymentMethod.setupStripe();
  }

  Future<void> _save() async {
    Analytics.track('Add Card Screen: saveCardData');
    final user = await Session.currentUser();
    if (!mounted) return;
    if (user == null) {
      showMessage('Cannot get current user');
      return;
    }

    // The card number goes straight to Stripe; the app only sees a reference.
    final card = await run(() async {
      try {
        return await PaymentMethod.setupStripe().createPaymentMethod(
          params: stripe.PaymentMethodParams.card(
            paymentMethodData: stripe.PaymentMethodData(
              billingDetails: stripe.BillingDetails(
                  email: user.email, phone: user.phoneNumber, name: user.fullName),
            ),
          ),
          options: const stripe.PaymentMethodOptions(
              setupFutureUsage: stripe.PaymentIntentsFutureUsage.OffSession),
        );
      } on stripe.StripeException catch (e, stack) {
        Analytics.logCrash(e, stack);
        return null;
      }
    },
        progress: 'Checking the card',
        failure: 'Failed to confirm the payment method. Please try again');
    if (card == null) return;

    final saved = await run(
      () => PaymentMethod(
        businessId: Environment().businessId(),
        userId: user.id,
        stripePaymentMethodId: card.id,
        lastDigits: card.card.last4 ?? '',
      ).post(),
      progress: 'Saving the card',
      failure: 'Failed to save payment method. Please try again',
    );
    if (saved != null && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          physics: const ClampingScrollPhysics(),
          child: Column(
            children: [
              const BackHeader(title: 'Add a Card'),
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 20, 20, 0),
                child: stripe.CardField(),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 77, 20, 32),
                child: ActionButton(text: 'Save Card Data', onTap: _save),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
