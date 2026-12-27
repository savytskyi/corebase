import 'package:corebase/models/booking.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/navigation_service.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class BookingSuccessfulScreenArguments {
  final Booking booking;

  BookingSuccessfulScreenArguments(this.booking);
}

class BookingSuccessfulScreen extends StatefulWidget {
  const BookingSuccessfulScreen({super.key});
  static const routeName = '/booking-success';

  @override
  State<BookingSuccessfulScreen> createState() => _BookingSuccessfulScreenState();
}

class _BookingSuccessfulScreenState extends State<BookingSuccessfulScreen> with ScreenActions {
  @override
  void onReady() => Analytics.track('Booking Successful Screen: build');

  void _close() {
    Analytics.track('Booking Successful Screen: openHomeScreen');
    Navigator.popUntil(context, (route) => route.isFirst);
    NavigationService.navigatorKeyBookings.currentState?.popUntil((route) => route.isFirst);
    NavigationService.selectedTab.value = NavigationService.bookingsTab;
  }

  @override
  Widget build(BuildContext context) {
    final booking = routeArguments<BookingSuccessfulScreenArguments>().booking;
    final venue = booking.venue();
    final startAt = booking.startAt?.toCustomTimeZone(venue?.timezoneName);
    return PopScope(
      // What was just booked can not be gone back to.
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _close();
      },
      child: wrapWithBanner(Scaffold(
        body: CustomScrollView(
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(25, 120, 25, 46),
                child: Column(
                  children: [
                    Image.asset('assets/images/success_2.png', height: 280, width: 280),
                    const SizedBox(height: 16),
                    Text('Done!', style: AppTextStyles.header),
                    const SizedBox(height: 22),
                    Text('Your booking is now confirmed.',
                        style: AppTextStyles.regular, textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    if (startAt != null && venue != null)
                      Text(
                          'We will wait for you on ${DateFormat('MMM d, HH:mm').format(startAt)}'
                          '\nat ${venue.shortAddress()}',
                          style: AppTextStyles.subtitle,
                          textAlign: TextAlign.center),
                    const Spacer(),
                    ActionButton(text: 'Close', onTap: _close),
                  ],
                ),
              ),
            ),
          ],
        ),
      )),
    );
  }
}
