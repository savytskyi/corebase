import 'dart:async';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/booking_slots.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:intl/intl.dart';
import 'package:table_calendar/table_calendar.dart';
import 'package:timezone/timezone.dart' as tz;

class BookingCalendarScreenArguments {
  final Venue venue;
  final List<Service> services;

  /// Offers only this employee's times.
  final User? employee;
  final BookingSlot? selected;
  final DateTime Function()? now;

  BookingCalendarScreenArguments({
    required this.venue,
    required this.services,
    this.employee,
    this.selected,
    this.now,
  });
}

/// Picks a [BookingSlot], which the screen returns.
class BookingCalendarScreen extends StatefulWidget {
  const BookingCalendarScreen({super.key, this.now = DateTime.now});
  final DateTime Function() now;
  static const routeName = '/booking-calendar';

  @override
  State<BookingCalendarScreen> createState() => _BookingCalendarScreenState();
}

class _BookingCalendarScreenState extends State<BookingCalendarScreen>
    with ScreenActions, LoadsData, WidgetsBindingObserver {
  static final _time = DateFormat('HH:mm');

  late final BookingCalendarScreenArguments _arguments = routeArguments();
  late BookingSlot? _selected = _arguments.selected;
  late DateTime _day =
      _arguments.selected == null ? _today : _dateOnly(_arguments.selected!.startAt);
  late DateTime _focusedDay = _day;
  CalendarFormat _calendarFormat = CalendarFormat.month;
  BookingSlots? _slots;
  Set<DateTime> _availableDates = {};
  List<BookingSlot> _daySlots = [];
  Timer? _slotExpiry;
  DateTime get _now => (_arguments.now ?? widget.now)();

  /// At the venue, where it may be another day than here. All days on this screen are.
  DateTime get _today => _dateOnly(_now.toCustomTimeZone(_arguments.venue.timezoneName));

  static DateTime _dateOnly(DateTime date) => DateTime(date.year, date.month, date.day);

  @override
  void onReady() {
    Analytics.track('Booking Calendar Screen: build');
    _load();
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    _slotExpiry?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _slots != null) setState(_refreshSlots);
  }

  Future<void> _load() {
    Analytics.track('Booking Calendar Screen: getBookingTimes');
    return load(
      () => Booking.getAvailableBookingTimes(Environment().businessId(), _arguments.venue.id),
      (days) {
        _slots = BookingSlots(days,
            venue: _arguments.venue,
            services: _arguments.services,
            employee: _arguments.employee);
        _refreshSlots(chooseFirstDay: _selected == null);
      },
    );
  }

  void _refreshSlots({bool chooseFirstDay = false}) {
    _slotExpiry?.cancel();
    final now = _now;
    final calendar = _slots!.calendar(now);
    _availableDates = calendar.dates.toSet();
    if (_selected != null && !_containsSelection(now)) _selected = null;
    if (chooseFirstDay || _day.isBefore(_today)) {
      _day = calendar.dates.firstOrNull ?? _today;
      _focusedDay = _day;
    }
    _daySlots = _slots!.on(_day, now: now);
    var next = calendar.nextStart;
    final retained = _selected;
    if (retained != null) {
      final selectedDay = _dateOnly(retained.startAt);
      _availableDates.add(selectedDay);
      if (_day == selectedDay && !_daySlots.any(retained.matches)) {
        _daySlots.add(retained);
        _daySlots.sort((a, b) => a.startAt.compareTo(b.startAt));
      }
      if (next == null || retained.startAt.isBefore(next)) next = retained.startAt;
    }
    final venueNow = now.toCustomTimeZone(_arguments.venue.timezoneName);
    final midnight = tz.TZDateTime(
      venueNow.location,
      venueNow.year,
      venueNow.month,
      venueNow.day + 1,
    );
    // At the exact start instant the slot is still selectable.
    final wakeAt = next != null && next.isBefore(midnight)
        ? next.add(const Duration(milliseconds: 1))
        : midnight;
    _slotExpiry = Timer(wakeAt.difference(now), () => setState(_refreshSlots));
  }

  bool _containsSelection(DateTime now) {
    final selected = _selected;
    return selected != null && (_slots?.isAvailable(selected, now) ?? false);
  }

  void _onDaySelected(DateTime day, DateTime focusedDay) => setState(() {
    _day = _dateOnly(day);
    if (_selected != null && _day != _dateOnly(_selected!.startAt)) _selected = null;
    _focusedDay = focusedDay;
    _refreshSlots();
  });

  void _leave() {
    Analytics.track('Booking Calendar Screen: saveAndGoBack');
    Navigator.pop(context, _containsSelection(_now) ? _selected : null);
  }

  @override
  Widget build(BuildContext context) {
    return LeavesWith(
      onBack: _leave,
      child: wrapWithBanner(Scaffold(
        body: Column(
          children: [
            BackTitleBar(title: 'Select a Date:', onBack: _leave),
            _calendar(),
            Expanded(
              child: _daySlots.isEmpty
                  ? ListStatus(
                      status: loadStatus,
                      emptyText: 'No available times. Please try another day.',
                      onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: _daySlots.length + 1,
                      itemBuilder: (_, i) => i == 0
                          ? Padding(
                              padding: const EdgeInsets.fromLTRB(25, 10, 25, 4),
                              child: Text('Available times:', style: AppTextStyles.semibold),
                            )
                          : _slotRow(_daySlots[i - 1]),
                    ),
            ),
            if (_slots != null && _selected != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 24),
                child: ActionButton(text: 'Save', onTap: _leave),
              ),
          ],
        ),
      )),
    );
  }

  Widget _calendar() {
    final today = _today;
    final onDark = AppTextStyles.regular.copyWith(color: AppColors.white);
    final disabled = AppTextStyles.regular.copyWith(color: AppColors.blueGray);
    Widget day(DateTime date, TextStyle style, [Color? color]) => Container(
          margin: const EdgeInsets.all(5.0),
          alignment: Alignment.center,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(6.0)),
          child: Text('${date.day}', style: style),
        );

    return ColoredBox(
      color: AppColors.calendarBackground,
      child: Stack(
        children: [
          // Behind the month name and the weekdays.
          Container(color: AppColors.white, height: 86),
          TableCalendar(
            firstDay: today,
            lastDay: DateTime(today.year, today.month + 6, today.day),
            currentDay: today,
            focusedDay: _focusedDay.isBefore(today) ? today : _focusedDay,
            selectedDayPredicate: (day) => isSameDay(_day, day),
            onDaySelected: _onDaySelected,
            calendarFormat: _calendarFormat,
            onFormatChanged: (format) => setState(() => _calendarFormat = format),
            onPageChanged: (focusedDay) => _focusedDay = focusedDay,
            enabledDayPredicate: (day) => _availableDates.contains(_dateOnly(day)),
            calendarStyle: CalendarStyle(
              defaultTextStyle: onDark,
              holidayTextStyle: onDark,
              weekendTextStyle: onDark,
              disabledTextStyle: disabled,
              outsideTextStyle: disabled,
            ),
            headerStyle: HeaderStyle(
              titleTextStyle: AppTextStyles.header.copyWith(fontSize: 18),
              formatButtonShowsNext: false,
              formatButtonTextStyle: AppTextStyles.subtitle.copyWith(fontSize: 12),
              formatButtonDecoration: BoxDecoration(
                color: AppColors.white,
                border: Border.all(color: AppColors.almostWhite),
                borderRadius: BorderRadius.circular(6.0),
              ),
            ),
            calendarBuilders: CalendarBuilders(
              todayBuilder: (_, date, __) =>
                  day(date, AppTextStyles.bold.copyWith(color: AppColors.white)),
              selectedBuilder: (_, date, __) => day(date, onDark, Environment().brandColor()),
            ),
          ),
        ],
      ),
    );
  }

  Widget _slotRow(BookingSlot slot) {
    final employee = User.getFromBox(slot.employeeId);
    final isSelected =
        slot.startAt == _selected?.startAt && slot.employeeId == _selected?.employeeId;
    final count = _arguments.services.length;
    final names = '${employee?.fullName ?? ''}, $count ${count == 1 ? 'service' : 'services'}';
    final localTime = _localTime(slot);
    return InkWell(
      onTap: () => setState(() => _selected = slot),
      child: ListRow(
        title: _range(slot.startAt, slot.endAt),
        leadIn: localTime,
        subtitle: names,
        initials: employee?.initials() ?? '',
        imageUrl: employee?.imageUrl,
        verticalPadding: 10,
        separatorPadding: EdgeInsets.zero,
        trailing: isSelected
            ? Padding(
                padding: const EdgeInsets.only(right: 10),
                child: FaIcon(FontAwesomeIcons.check, color: Environment().brandColor()),
              )
            : null,
      ),
    );
  }

  static String _range(DateTime start, DateTime end) =>
      '${_time.format(start)} - ${_time.format(end)}';

  /// The slot on this device's clock, if that differs from the venue's.
  String? _localTime(BookingSlot slot) {
    final start = DateTime.fromMillisecondsSinceEpoch(slot.startAt.millisecondsSinceEpoch);
    if (start.timeZoneOffset == slot.startAt.timeZoneOffset) return null;
    final end = DateTime.fromMillisecondsSinceEpoch(slot.endAt.millisecondsSinceEpoch);
    return '${_range(start, end)} (your time, ${start.timeZoneName})';
  }
}
