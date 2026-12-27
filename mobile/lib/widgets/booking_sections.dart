import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

/// How a booking is paid, with the amount on the right.
class PaymentRow extends StatelessWidget {
  /// Null until the customer has chosen.
  final PaymentChoice? choice;
  final String cashText;
  final String total;

  const PaymentRow({super.key, required this.choice, this.cashText = 'Cash', required this.total});

  @override
  Widget build(BuildContext context) {
    final choice = this.choice;
    return Padding(
      padding: const EdgeInsets.fromLTRB(25, 0, 25, 16),
      child: Row(
        children: [
          if (choice != null) ...[
            FaIcon(choice.isCash ? FontAwesomeIcons.moneyBill : FontAwesomeIcons.creditCard),
            const SizedBox(width: 12),
          ],
          Expanded(
              child: Text(
            choice == null
                ? 'Choose payment method'
                : choice.isCash
                    ? cashText
                    : '**** **** **** ${choice.card!.lastDigits}',
            style: AppTextStyles.subtitle.copyWith(fontSize: 14),
          )),
          const SizedBox(width: 8),
          Text(total, style: AppTextStyles.semibold),
        ],
      ),
    );
  }
}

class TotalRow extends StatelessWidget {
  final String total;
  final double bottomPadding;

  const TotalRow({super.key, required this.total, this.bottomPadding = 25});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(25, 25, 25, bottomPadding),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text('Total Amount', style: AppTextStyles.semibold),
          Text(total, style: AppTextStyles.header),
        ],
      ),
    );
  }
}

/// A plain text below a section header.
class SectionText extends StatelessWidget {
  final String text;

  const SectionText(this.text, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(25, 0, 25, 16),
        child: Text(text, style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
      );
}
