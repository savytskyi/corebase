import 'dart:async';
import 'dart:math';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/screens/authorization/signup_profile_screen.dart';
import 'package:corebase/screens/home/view_booking_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/booking_reminders.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/focus_detector.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/picture_header.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:corebase/widgets/warning_text.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:intl/intl.dart';

/// The part of a list that was loaded so far. The rest follows when it is scrolled to.
class _LoadedBookings {
  final bool past;
  List<Booking> bookings = [];
  int total = 0;
  int pages = 1;
  bool loadingMore = false;
  bool failed = false;

  _LoadedBookings({required this.past});

  bool get hasMore => bookings.length < total;
}

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> with ScreenActions, LoadsData {
  bool _showPast = false;
  String? _fullName;
  String? _imageUrl;
  int? _userId;
  final _upcoming = _LoadedBookings(past: false);
  final _past = _LoadedBookings(past: true);
  // The moment that divides them, the same for every page.
  DateTime _now = DateTime.now();
  bool _loading = false;
  bool _requestingReminders = false;
  bool _remindersEnabled = false;

  @override
  void onReady() => _refresh();

  Future<void> _refresh() async {
    // Becoming visible and starting up can both ask for this.
    if (_loading) return;
    _loading = true;
    try {
      await _loadProfile();
      if (mounted) await _loadBookings();
    } finally {
      _loading = false;
    }
  }

  Future<void> _loadProfile() async {
    final (userId, fullName, imageUrl) =
        await (Session.userId(), Session.fullName(), Session.imageUrl()).wait;
    if (!mounted) return;
    setState(() {
      _userId = userId;
      _fullName = fullName;
      _imageUrl = imageUrl;
    });
  }

  Future<void> _loadBookings() async {
    final userId = _userId;
    if (userId == null) return;
    Analytics.track('Bookings Screen: loadBookings');
    _now = DateTime.now();
    final lists = [_upcoming, _past];
    var isLoaded = false;
    // As much as there was, so that coming back does not lose one's place.
    int sizeOf(_LoadedBookings list) => min(list.pages, _maxPagesAtOnce) * Booking.pageSize;
    await load(
        () => Future.wait([for (final list in lists) _fetch(list, pageSize: sizeOf(list))]),
        (results) {
      for (final (i, list) in lists.indexed) {
        list
          ..pages = min(list.pages, _maxPagesAtOnce)
          ..bookings = results[i].bookings
          ..total = results[i].total
          ..failed = false;
      }
      isLoaded = true;
    });
    if (isLoaded) unawaited(_scheduleReminders());
  }

  // The server sends 200 bookings at most.
  static const _maxPagesAtOnce = 4;

  Future<({List<Booking> bookings, int total})> _fetch(_LoadedBookings list,
          {int page = 1, int pageSize = Booking.pageSize}) =>
      Booking.getPage(_userId!, Environment().businessId(),
          past: list.past, now: _now, page: page, pageSize: pageSize);

  Future<void> _loadMore(_LoadedBookings list) async {
    if (list.loadingMore || _loading || !list.hasMore || !mounted) return;
    setState(() {
      list.loadingMore = true;
      list.failed = false;
    });
    final now = _now;
    try {
      final result = await _fetch(list, page: list.pages + 1);
      // The list was loaded anew meanwhile.
      if (!mounted || now != _now) return;
      setState(() {
        // A booking that was made meanwhile moves others to the next page.
        final known = {for (final booking in list.bookings) booking.id};
        list.bookings = [
          ...list.bookings,
          ...result.bookings.where((booking) => !known.contains(booking.id)),
        ];
        list.pages++;
        list.total = result.bookings.isEmpty ? list.bookings.length : result.total;
      });
      if (!list.past) unawaited(_scheduleReminders());
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      if (mounted) setState(() => list.failed = true);
    } finally {
      list.loadingMore = false;
      if (mounted) setState(() {});
    }
  }

  // For the bookings that come next, which are the first ones loaded.
  Future<void> _scheduleReminders() async {
    try {
      final enabled = await BookingReminders.enabled();
      if (!mounted) return;
      if (enabled != _remindersEnabled) setState(() => _remindersEnabled = enabled);
      if (!enabled) return;
      await BookingReminders.schedule(_upcoming.bookings);
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }

  Future<void> _enableReminders() async {
    setState(() => _requestingReminders = true);
    final granted = await BookingReminders.requestPermission();
    if (!mounted) return;
    setState(() {
      _requestingReminders = false;
      _remindersEnabled = granted;
    });
    if (granted) {
      unawaited(_scheduleReminders());
    } else {
      showMessage('To receive reminders, allow notifications in your device settings.');
    }
  }

  void _editProfile() {
    final userId = _userId;
    if (userId == null) return;
    Analytics.track('Bookings Screen: openEditProfile');
    Navigator.pushNamed(context, SignupProfileScreen.routeName,
        arguments: SignupProfileScreenArguments(
            User(id: userId, fullName: _fullName, imageUrl: _imageUrl), false));
  }

  void _open(Booking booking) {
    Analytics.track('Bookings Screen: openBookingDetails');
    Navigator.pushNamed(context, ViewBookingScreen.routeName,
        arguments: ViewBookingScreenArguments(booking));
  }

  @override
  Widget build(BuildContext context) {
    final list = _showPast ? _past : _upcoming;
    final bookings = list.bookings;
    return wrapWithBanner(
      FocusDetector(
        onFocusGained: _refresh,
        child: Scaffold(
          backgroundColor: AppColors.white,
          body: RefreshIndicator(
            onRefresh: _refresh,
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                PictureHeader(height: 350, child: ContainerWithImage(imageUrl: _imageUrl)),
                SliverToBoxAdapter(child: _header()),
                if (!_showPast && !_remindersEnabled)
                  SliverToBoxAdapter(
                    child: TextButton(
                      onPressed: _requestingReminders ? null : _enableReminders,
                      child: const Text('Enable booking reminders'),
                    ),
                  ),
                if (bookings.isEmpty)
                  SliverToBoxAdapter(
                    child: ListStatus(
                      status: loadStatus,
                      emptyText: _showPast ? 'No past bookings' : 'No upcoming bookings',
                      onRetry: _refresh,
                    ),
                  )
                else
                  SliverList.builder(
                    itemCount: bookings.length + (list.hasMore ? 1 : 0),
                    itemBuilder: (_, i) => i == bookings.length
                        ? _more(list)
                        : _BookingCard(
                            booking: bookings[i],
                            rating: _showPast
                                ? Review.getFromBoxForBooking(bookings[i].id, _userId)?.rating
                                : null,
                            onTap: () => _open(bookings[i]),
                          ),
                  ),
                const SliverToBoxAdapter(child: SizedBox(height: 40)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Stands at the end of what is loaded, and loads what follows once it is reached.
  Widget _more(_LoadedBookings list) {
    if (!list.failed) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadMore(list));
    }
    return ListStatus(
      status: list.failed ? LoadStatus.failed : LoadStatus.loading,
      emptyText: '',
      onRetry: () => _loadMore(list),
    );
  }

  Widget _header() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(25, 30, 25, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(_fullName ?? '',
                    style: AppTextStyles.header, maxLines: 2, overflow: TextOverflow.ellipsis),
              ),
              InkWell(
                onTap: _editProfile,
                child:
                    const FaIcon(FontAwesomeIcons.pencil, size: 16, color: AppColors.textSubtitle),
              ),
            ],
          ),
          const SizedBox(height: 15),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 12,
            children: [
              _tab('Upcoming Bookings', _upcoming.total, past: false),
              _tab('Past Bookings', _past.total, past: true),
            ],
          ),
        ],
      ),
    );
  }

  Widget _tab(String title, int count, {required bool past}) {
    final style = _showPast == past ? AppTextStyles.semibold : AppTextStyles.regular;
    return InkWell(
      onTap: () => setState(() => _showPast = past),
      child: Text.rich(TextSpan(
        text: title,
        style: style,
        children: [TextSpan(text: ' ($count)', style: style.copyWith(fontSize: 12))],
      )),
    );
  }
}

class _BookingCard extends StatelessWidget {
  final Booking booking;
  final int? rating;
  final VoidCallback onTap;

  const _BookingCard({required this.booking, required this.rating, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final startAt = booking.startAt?.toCustomTimeZone(booking.venue()?.timezoneName);
    final isCancelled = booking.cancelledAt != null;
    final payment = booking.paymentState();
    return InkWell(
      onTap: onTap,
      child: Opacity(
        opacity: isCancelled ? 0.3 : 1,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(25, 25, 25, 5),
          child: Stack(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(50, 6, 0, 0),
                child: Card(
                  elevation: 8,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(1)),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(65, 15, 25, 23),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(booking.displayName(),
                            style: AppTextStyles.bold.copyWith(fontSize: 16)),
                        const SizedBox(height: 4),
                        if (isCancelled) const WarningText('Booking cancelled!'),
                        if (payment == PaymentState.unpaid) const WarningText('Not paid yet'),
                        if (payment == PaymentState.refundFailed)
                          const WarningText('The refund failed'),
                        if (payment == PaymentState.refunded ||
                            payment == PaymentState.refundPending)
                          Text('Payment refunded',
                              style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
                        if (payment == PaymentState.processing)
                          Text('Payment is being processed',
                              style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
                        if (payment == PaymentState.cash) _cash(),
                        const SizedBox(height: 4),
                        Text(
                            startAt == null
                                ? 'N/A'
                                : DateFormat('MMMM d, HH:mm').format(startAt),
                            style: AppTextStyles.regular.copyWith(fontSize: 14)),
                        const SizedBox(height: 6),
                        if (rating != null && rating != 0) RatingStars(rating: rating!, size: 24),
                        Text(booking.employeeName(),
                            style: AppTextStyles.regular.copyWith(fontSize: 14)),
                      ],
                    ),
                  ),
                ),
              ),
              SizedBox(
                height: 100,
                width: 100,
                child: ContainerWithImage(imageUrl: booking.someImage()),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _cash() => Row(
        children: [
          const FaIcon(FontAwesomeIcons.moneyBill, size: 16),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
                booking.cashReceipt() == null ? 'Cash on arrival' : 'Paid in cash',
                style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
          ),
        ],
      );
}
