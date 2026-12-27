import 'dart:async';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/requests/booking_payment.dart';
import 'package:corebase/screens/home/booking_successful_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/view_booking_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_sections.dart';
import 'package:corebase/widgets/cell_service_simple.dart';
import 'package:corebase/widgets/confirm_dialog.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class BookingConfirmationScreenArguments {
  /// Not created on the server yet. Its times are in the venue's time zone.
  final Booking booking;
  final List<BookingItem> items;
  final List<Service> services;
  final User employee;
  final Venue venue;
  final DateTime Function() now;

  BookingConfirmationScreenArguments({
    required this.booking,
    required this.items,
    required this.services,
    required this.employee,
    required this.venue,
    this.now = DateTime.now,
  });
}

class BookingConfirmationScreen extends StatefulWidget {
  const BookingConfirmationScreen({super.key});
  static const routeName = '/booking-confirmation';

  @override
  State<BookingConfirmationScreen> createState() => _BookingConfirmationScreenState();
}

class _BookingConfirmationScreenState extends State<BookingConfirmationScreen> with ScreenActions {
  late final BookingConfirmationScreenArguments _arguments = routeArguments();

  // Read once: creating the booking replaces the time with one in UTC.
  late final _startAt = DateFormat('MMMM dd, HH:mm').format(_arguments.booking.startAt!);

  /// The price on the screen. Nothing else is charged without asking.
  late int _amountInCents = _arguments.booking.amountInCents;
  bool _finalizing = false;
  bool _hasRevisedQuote = false;

  // Kept, because an answer of the server replaces what the booking says.
  late final _card = _arguments.booking.paymentMethod();

  @override
  void onReady() => Analytics.track('Booking Confirmation Screen: build');

  /// The booking on the server: made now, or by an earlier attempt to pay for it.
  Future<Booking?> _book() async {
    final id = _arguments.booking.id;
    if (id > 0) {
      // It may have been cancelled, changed or paid for in the meantime.
      final existing = await run(() => Booking.getById(id),
          progress: 'Loading the booking', failure: 'Failed to download booking details');
      if (existing == null || existing.cancelledAt == null) return existing;
    }
    final draft = _arguments.booking;
    while (mounted) {
      if (draft.startAt?.isBefore(_arguments.now()) == true) {
        _chooseAnotherTime();
        return null;
      }
      ApiException? conflict;
      final result = await run(
        () async {
          try {
            return (booking: await draft.post(_arguments.items));
          } on ApiException catch (error) {
            if (error.appointmentUnavailable ||
                (draft.paymentMethodType == 'cash' &&
                    error.statusCode == 409 &&
                    error.code == 'booking_price_changed' &&
                    error.revisedPriceInCents != null)) {
              conflict = error;
              return (booking: null);
            }
            rethrow;
          }
        },
        progress: 'Creating a booking',
        failure: 'Could not create the booking. Please try again.',
      );
      if (!mounted || conflict == null) return result?.booking;
      if (conflict!.appointmentUnavailable) {
        _chooseAnotherTime();
        return null;
      }
      final cents = conflict!.revisedPriceInCents!;
      final price = _formatPrice(cents);
      final agreed = await confirm(
        context,
        title: 'The price has changed',
        message: 'The new total is $price (previously ${_formatPrice(_amountInCents)}). '
            'Confirm to book at the new price.',
        action: 'Confirm $price',
      );
      if (!mounted) return null;
      if (!agreed) {
        Navigator.pop(context);
        return null;
      }
      setState(() {
        draft.amountInCents = _amountInCents = cents;
        _hasRevisedQuote = true;
      });
    }
    return null;
  }

  void _chooseAnotherTime() {
    showMessage('The time or employee is no longer available. Choose another appointment.');
    Navigator.pop(context, true);
  }

  Future<void> _finalize() async {
    if (_finalizing) return;
    _finalizing = true;
    try {
      await _finalizeBooking();
    } finally {
      _finalizing = false;
    }
  }

  Future<void> _finalizeBooking() async {
    Analytics.track('Booking Confirmation Screen: onFinalizeBooking');
    final booking = await _book();
    if (booking == null || !mounted) return;

    final isNewPrice = booking.amountInCents != _amountInCents;
    final price = _formatPrice(booking.amountInCents);
    // Nothing is left to be charged: it is paid at the venue, was paid before, or is free.
    if (booking.paymentState() != PaymentState.unpaid || booking.amountInCents == 0) {
      if (isNewPrice) showMessage('The price has changed. This booking costs $price.');
      _openSuccess(booking);
      return;
    }
    if (isNewPrice) {
      final agreed = await confirm(
        context,
        title: 'The price has changed',
        message: 'This booking costs $price instead of ${_formatPrice(_amountInCents)}.\n\n'
            'Do you want to pay $price by card?',
        action: 'Pay $price',
      );
      if (!mounted) return;
      if (!agreed) {
        showMessage('Your booking is saved, but not paid yet.');
        _openBooking(booking);
        return;
      }
      setState(() => _amountInCents = booking.amountInCents);
    }

    final card = _card;
    final paid = await run(
        () async => card == null
            ? false
            : await BookingPayment.pay(booking, card, amountInCents: _amountInCents),
        progress: 'Payment processing',
        failure: 'Payment failed');
    if (!mounted) return;
    if (paid == true) {
      unawaited(Analytics.trackPurchase(
        bookingId: booking.id,
        amountInCents: booking.amountInCents,
        currencyCode: Environment().business()?.currencyCode,
      ));
      _openSuccess(booking);
    } else {
      showMessage('Booking created. But payment did not go through. Please try again.');
      _openBooking(booking);
    }
  }

  String _formatPrice(int cents) => Environment().business()?.formatPrice(cents) ?? '';

  /// The payment can be tried again from there.
  void _openBooking(Booking booking) => Navigator.pushNamed(context, ViewBookingScreen.routeName,
      arguments: ViewBookingScreenArguments(booking));

  void _openSuccess(Booking booking) =>
      Navigator.pushNamed(context, BookingSuccessfulScreen.routeName,
          arguments: BookingSuccessfulScreenArguments(booking));

  void _openService(Service service) {
    Analytics.track('Booking Confirmation Screen: openServiceDetails');
    Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
        arguments: ServiceDetailsScreenArguments(service, _arguments.venue, bookingMode: true));
  }

  @override
  Widget build(BuildContext context) {
    final services = _arguments.services;
    final employee = _arguments.employee;
    final card = _card;
    final total = _formatPrice(_amountInCents);
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const BackTitleBar(title: 'Review Booking'),
              SectionHeader('Services: (${services.length})',
                  padding: const EdgeInsets.fromLTRB(25, 0, 25, 4)),
              for (final service in services)
                Material(
                  color: AppColors.white,
                  child: InkWell(
                    onTap: () => _openService(service),
                    child: _hasRevisedQuote
                        ? ListRow(
                            title: service.displayName ?? '',
                            subtitle: '',
                            imageUrl: service.imageUrl)
                        : CellServiceSimple(service: service),
                  ),
                ),
              ColoredBox(
                color: AppColors.white,
                child: ListRow(
                  title: employee.fullName ?? '',
                  subtitle: employee.employeeShortDescription ?? '',
                  initials: employee.initials(),
                  imageUrl: employee.imageUrl,
                ),
              ),
              const SectionHeader('Service date and time',
                  padding: EdgeInsets.fromLTRB(25, 18, 25, 4)),
              SectionText(_startAt),
              const Separator(),
              const SectionHeader('Venue', padding: EdgeInsets.fromLTRB(25, 18, 25, 4)),
              SectionText(_arguments.venue.shortAddress().replaceAll('\n', ', ')),
              const Separator(),
              const SectionHeader('Payment Type', padding: EdgeInsets.fromLTRB(25, 18, 25, 4)),
              PaymentRow(
                  choice: card == null ? const PaymentChoice.cash() : PaymentChoice.card(card),
                  total: total),
              const Separator(padding: EdgeInsets.symmetric(horizontal: 25)),
              TotalRow(total: total, bottomPadding: 12),
              Padding(
                padding: const EdgeInsets.fromLTRB(25, 8, 25, 40),
                child: ActionButton(text: 'Finalize Booking', onTap: _finalize),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
