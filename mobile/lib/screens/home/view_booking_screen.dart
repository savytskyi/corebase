import 'dart:async';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/requests/booking_payment.dart';
import 'package:corebase/screens/home/booking_successful_screen.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/screens/home/rate_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_sections.dart';
import 'package:corebase/widgets/cell_service_simple.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:corebase/widgets/warning_text.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:intl/intl.dart';

class ViewBookingScreenArguments {
  final Booking booking;

  ViewBookingScreenArguments(this.booking);
}

class ViewBookingScreen extends StatefulWidget {
  const ViewBookingScreen({super.key});
  static const routeName = '/view-booking';

  @override
  State<ViewBookingScreen> createState() => _ViewBookingScreenState();
}

class _ViewBookingScreenState extends State<ViewBookingScreen> with ScreenActions {
  late Booking _booking = routeArguments<ViewBookingScreenArguments>().booking;
  late PaymentMethod? _card = _booking.paymentMethod();

  @override
  void onReady() => _load();

  Future<void> _load() async {
    Analytics.track('View booking Screen: loadBooking');
    final booking = await run(() => Booking.getById(_booking.id),
        failure: 'Failed to download booking details');
    if (booking != null) setState(() => _booking = booking);
  }

  void _openReview() {
    Analytics.track('View booking Screen: openReviewScreen');
    Navigator.pushNamed(context, RateScreen.routeName, arguments: RateScreenArguments(_booking));
  }

  void _openService(Service service) {
    final venue = _booking.venue();
    if (venue == null) return;
    Analytics.track('View booking Screen: openServiceDetails');
    Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
        arguments: ServiceDetailsScreenArguments(service, venue));
  }

  void _openEmployee() {
    final employee = _booking.employee();
    final venue = _booking.venue();
    if (employee == null || venue == null) return;
    Analytics.track('View booking Screen: openEmployeeDetails');
    Navigator.pushNamed(context, EmployeeDetailsScreen.routeName,
        arguments: EmployeeDetailsScreenArguments(employee, venue));
  }

  Future<void> _changeCard() async {
    Analytics.track('View booking Screen: openPaymentMethods');
    final choice = await Navigator.pushNamed(context, YourCardsScreen.routeName,
        arguments: YourCardsScreenArguments(true)) as PaymentChoice?;
    if (choice == null || !mounted) return;
    if (choice.isCash) {
      await _payInCash();
    } else {
      setState(() => _card = choice.card);
    }
  }

  Future<void> _payInCash() async {
    Analytics.track('View booking Screen: payInCash');
    final changed = await run(() => _booking.payInCash().then((_) => true),
        progress: 'Saving', failure: 'Failed to change the payment type');
    if (changed == true) await _load();
  }

  Future<void> _cancel() async {
    Analytics.track('View booking Screen: cancelBooking');
    final cancelled = await run(() async {
      await _booking.cancel();
      return true;
    }, progress: 'Cancelling', failure: 'Failed to cancel the booking');
    if (cancelled != true || !mounted) return;
    showMessage('Booking has been cancelled!');
    // The list of bookings reloads once it is visible again.
    Navigator.pop(context);
  }

  /// Cancelling again finishes a refund that did not work out.
  Future<void> _retryRefund() async {
    Analytics.track('View booking Screen: retryRefund');
    await run(() => _booking.cancel().then((_) => true),
        progress: 'Refunding', failure: 'Failed to refund the payment');
    if (mounted) await _load();
  }

  Future<void> _retryPayment() async {
    Analytics.track('View booking Screen: retryPayment');
    final card = _card;
    if (card == null) {
      showMessage('Please select the payment method first.');
      return;
    }
    final paid = await run(
        () => BookingPayment.pay(_booking, card, amountInCents: _booking.amountInCents),
        progress: 'Payment processing', failure: 'Payment failed');
    if (!mounted) return;
    // Shows what the server knows by now, also after a payment that failed.
    unawaited(_load());
    if (paid == null) return;
    if (paid) {
      Navigator.pushNamed(context, BookingSuccessfulScreen.routeName,
          arguments: BookingSuccessfulScreenArguments(_booking));
    } else {
      showMessage('Payment did not go through. Please try again.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _booking.bookingItems();
    final venue = _booking.venue();
    final employee = _booking.employee();
    final startAt = _booking.startAt;
    final endAt = _booking.endAt;
    final isCancelled = _booking.cancelledAt != null;
    final isOver = endAt != null && !endAt.isAfter(DateTime.now());
    // The price it was booked for, whatever its services cost by now.
    final total = Environment().business()?.formatPrice(_booking.amountInCents) ?? '';

    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const BackHeader(title: 'Booking Details'),
              if (isCancelled)
                const Padding(
                  padding: EdgeInsets.fromLTRB(25, 25, 25, 10),
                  child: WarningText('Booking cancelled!'),
                ),
              if (isOver && !isCancelled) ..._reviewSection(),
              SectionHeader('Services: (${items.length})',
                  padding: const EdgeInsets.fromLTRB(25, 10, 25, 10)),
              for (final item in items) _serviceRow(item),
              const SectionHeader('Specialist:'),
              Material(
                color: AppColors.white,
                child: InkWell(
                  onTap: _openEmployee,
                  child: ListRow(
                    title: employee?.fullName ?? 'NA',
                    subtitle: employee?.employeeShortDescription ?? 'NA',
                    initials: employee?.initials() ?? 'NA',
                    imageUrl: employee?.imageUrl,
                  ),
                ),
              ),
              const SectionHeader('Date and Time'),
              SectionText(startAt == null
                  ? 'N/A'
                  : DateFormat('MMMM d, HH:mm')
                      .format(startAt.toCustomTimeZone(venue?.timezoneName))),
              const Separator(),
              const SectionHeader('Venue'),
              SectionText(venue?.fullAddress() ?? ''),
              const Separator(),
              ..._paymentSection(total),
              TotalRow(total: total),
              if (!isCancelled)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 80, 20, 31),
                  child: Center(
                    child: InkWell(
                      onTap: _cancel,
                      child: const Text('Cancel Booking', style: AppTextStyles.redRegular),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _serviceRow(BookingItem item) {
    final service = Service.getFromBox(item.serviceId);
    return Material(
      color: AppColors.white,
      child: InkWell(
        onTap: service == null ? null : () => _openService(service),
        child: CellServiceSimple(service: service, priceInCents: item.priceInCents),
      ),
    );
  }

  List<Widget> _reviewSection() {
    final review = Review.getFromBoxForBooking(_booking.id, _booking.customerId);
    return [
      const SectionHeader('Your Review:'),
      if (review != null) ...[
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 10, 25, 35),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              RatingStars(rating: review.rating, size: 40),
              const SizedBox(height: 6),
              Text(review.comments ?? '', style: AppTextStyles.subtitle),
            ],
          ),
        ),
        const Separator(padding: EdgeInsets.fromLTRB(25, 0, 25, 10)),
      ] else
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 10, 25, 35),
          child: Column(
            children: [
              Text('You did not leave a review yet.', style: AppTextStyles.subtitle),
              const SizedBox(height: 16),
              ActionButton(text: 'Leave a Review', onTap: _openReview),
            ],
          ),
        ),
    ];
  }

  List<Widget> _paymentSection(String total) {
    final state = _booking.paymentState();
    if (state == PaymentState.cash) {
      final receipt = _booking.cashReceipt();
      return [
        const SectionHeader('Payment Type'),
        PaymentRow(
          choice: const PaymentChoice.cash(),
          cashText: receipt == null ? 'Cash on arrival' : 'Paid in cash',
          total: receipt == null
              ? total
              : Environment().business()?.formatPrice(receipt.amountInCents) ?? total,
        ),
      ];
    }

    final canPay = state == PaymentState.unpaid;
    final business = Environment().business();
    final takesCash = business?.isCashPaymentsAvailable ?? true;
    final takesCards = Features.cardPayments && business?.isCardPaymentsAvailable == true;
    final card = _card;
    final style = AppTextStyles.subtitle.copyWith(fontSize: 14);
    final due = _booking.paymentDueAt;
    final done = switch (state) {
      PaymentState.paid => 'Payment Successful!',
      PaymentState.refunded => 'Payment Refunded',
      PaymentState.refundPending => 'The refund is on its way',
      PaymentState.notCharged => _booking.hasExpired()
          ? 'Cancelled, because it was not paid in time. Nothing was charged'
          : 'Nothing was charged',
      PaymentState.processing => 'The payment is being processed',
      _ => null,
    };
    return [
      SectionHeader('Payment Type',
          action: canPay && (takesCash || takesCards) ? (card == null ? 'Select' : 'Change') : null,
          onAction: _changeCard),
      PaymentRow(
          choice: card == null && canPay
              ? null
              : PaymentChoice.card(card ?? PaymentMethod(lastDigits: '****')),
          total: total),
      if (done != null)
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 0, 25, 25),
          child: Row(
            children: [
              FaIcon(state == PaymentState.processing || state == PaymentState.refundPending
                  ? FontAwesomeIcons.clock
                  : FontAwesomeIcons.check),
              const SizedBox(width: 12),
              Flexible(child: Text(done, style: style)),
            ],
          ),
        ),
      if (state == PaymentState.refundFailed)
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 0, 25, 25),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const WarningText('The refund failed'),
              TextButton(onPressed: _retryRefund, child: const Text('Try the refund again')),
            ],
          ),
        ),
      if (canPay)
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 0, 25, 25),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const WarningText('Not paid yet'),
              const SizedBox(height: 6),
              Text(
                  'Your booking is saved, but it has not been paid for. '
                  '${takesCards ? 'You can pay by card. ' : 'Card payments are unavailable. '}'
                  '${takesCash ? 'You can pay in cash when you arrive.' : takesCards ? '' : 'Please contact the business.'}'
                  '${due == null ? '' : ' We keep your time until ${DateFormat('MMMM d, HH:mm').format(due.toLocal())}; after that the booking is cancelled.'}',
                  style: style),
              const SizedBox(height: 50),
              if (takesCards) ActionButton(text: 'Pay by card', onTap: _retryPayment),
              if (takesCash)
                Center(
                  child: TextButton(
                      onPressed: _payInCash, child: const Text('Pay in cash on arrival')),
                ),
            ],
          ),
        ),
    ];
  }
}
