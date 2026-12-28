import 'package:corebase/models/payment_method.dart';
import 'package:corebase/screens/settings/add_card_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/confirm_dialog.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/round_icon_button.dart';
import 'package:flutter/material.dart';
import 'package:flutter_slidable/flutter_slidable.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class YourCardsScreenArguments {
  /// Picking how to pay: the screen returns a [PaymentChoice].
  final bool selectPaymentMethodMode;

  YourCardsScreenArguments(this.selectPaymentMethodMode);
}

/// A saved card, or cash on arrival.
class PaymentChoice {
  final PaymentMethod? card;

  const PaymentChoice.cash() : card = null;
  const PaymentChoice.card(PaymentMethod this.card);

  bool get isCash => card == null;
}

class YourCardsScreen extends StatefulWidget {
  const YourCardsScreen({super.key});
  static const routeName = '/your-cards';

  @override
  State<YourCardsScreen> createState() => _YourCardsScreenState();
}

class _YourCardsScreenState extends State<YourCardsScreen> with ScreenActions, LoadsData {
  late final bool _selecting =
      routeArguments<YourCardsScreenArguments>().selectPaymentMethodMode;
  List<PaymentMethod> _cards = [];

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Your Cards Screen: loadPaymentMethods');
    return load(() async {
      await Features.load();
      return PaymentMethod.getAll(Environment().businessId());
    }, (cards) => _cards = cards);
  }

  bool get _acceptsCards =>
      Features.cardPayments && Environment().business()?.isCardPaymentsAvailable == true;

  bool get _acceptsCash => Environment().business()?.isCashPaymentsAvailable ?? true;

  Future<void> _addCard() async {
    Analytics.track('Your Cards Screen: onAddCardTap');
    final business = Environment().business();
    if (!_acceptsCards || AppConfig.stripePublishableKey.isEmpty) {
      showMessage('Unfortunately ${business?.displayName ?? 'this business'} '
          'can not accept card payments at this time');
      return;
    }
    await Navigator.pushNamed(context, AddCardScreen.routeName);
    if (mounted) _load();
  }

  Future<void> _removeCard(PaymentMethod card) async {
    final confirmed = await confirm(
      context,
      title: 'Remove Payment Method?',
      message: 'This will remove the payment method from your account.\n\nAre you sure?',
      action: 'Remove',
    );
    if (!confirmed || !mounted) return;
    Analytics.track('Your Cards Screen: removeCard');
    final removed = await run(() => card.remove().then((_) => true),
        progress: 'Removing', failure: 'Failed to remove the payment method');
    if (removed == true) setState(() => _cards.remove(card));
  }

  @override
  Widget build(BuildContext context) {
    // Cards can still be removed where they are no longer accepted.
    final cards = _selecting && !_acceptsCards ? const <PaymentMethod>[] : _cards;
    return wrapWithBanner(
      Scaffold(
        body: Column(
          children: [
            BackHeader(
              children: [
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(_selecting ? 'Select Payment\nMethod' : 'Your Cards',
                        style: AppTextStyles.header),
                    if (_acceptsCards)
                      RoundIconButton(label: 'Add card', icon: FontAwesomeIcons.plus, onTap: _addCard),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                    !_acceptsCards
                        ? 'Card payments are not available.'
                            '${_acceptsCash ? ' You can pay with cash on arrival' : ' Please contact the business to book.'}'
                        : _selecting
                            ? 'You can pay by card right away'
                                '${_acceptsCash ? ' or pay with cash on arrival' : ''}'
                            : 'Swipe a card to remove it',
                    style: AppTextStyles.subtitle),
                const SizedBox(height: 24),
              ],
            ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: EdgeInsets.zero,
                  children: [
                    if (_selecting && _acceptsCash) _cashOption(),
                    for (final card in cards) _cardOption(card),
                    if (cards.isEmpty &&
                        !(_selecting && _acceptsCash && loadStatus == LoadStatus.done))
                      if (loadStatus == LoadStatus.done)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(25, 50, 25, 10),
                          child: Column(
                            children: [
                              Text('OOPS, NO CARDS ADDED...',
                                  style: AppTextStyles.bold, textAlign: TextAlign.center),
                              Text('Your credit cards will show up here',
                                  style: AppTextStyles.subtitle, textAlign: TextAlign.center),
                            ],
                          ),
                        )
                      else
                        ListStatus(status: loadStatus, emptyText: '', onRetry: _load),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _option({required Color color, required VoidCallback? onTap, required Widget child}) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(25, 0, 25, 45),
      child: Card(
        elevation: 8,
        color: color,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: InkWell(onTap: onTap, child: child),
      ),
    );
  }

  Widget _cashOption() {
    return _option(
      color: AppColors.white,
      onTap: () => Navigator.pop(context, const PaymentChoice.cash()),
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: Stack(
          alignment: Alignment.center,
          children: [
            Opacity(opacity: 0.2, child: Image.asset('assets/icons/euro.png')),
            Column(
              children: [
                Text('Pay with Cash', style: AppTextStyles.bold.copyWith(fontSize: 22)),
                Text('on arrival', style: AppTextStyles.regular.copyWith(fontSize: 14)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _cardOption(PaymentMethod card) {
    final style = AppTextStyles.regular
        .copyWith(color: AppColors.darkWhite, fontSize: 16, letterSpacing: 3.0);
    return Slidable(
      key: ValueKey(card.id),
      endActionPane: ActionPane(
        motion: const ScrollMotion(),
        children: [
          SlidableAction(
            onPressed: (_) => _removeCard(card),
            backgroundColor: AppColors.red,
            foregroundColor: AppColors.white,
            icon: Icons.delete,
            label: 'Delete',
          ),
        ],
      ),
      child: _option(
        color: AppColors.lightBlack,
        onTap: _selecting ? () => Navigator.pop(context, PaymentChoice.card(card)) : null,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(30, 90, 30, 30),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (final digits in ['****', '****', '****', card.lastDigits])
                Text(digits, style: style),
            ],
          ),
        ),
      ),
    );
  }
}
