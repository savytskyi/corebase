import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

class BookingSlot {
  final tz.TZDateTime startAt;
  final tz.TZDateTime endAt;
  final int employeeId;

  const BookingSlot(this.startAt, this.endAt, this.employeeId);

  bool hasStarted(DateTime now) => startAt.isBefore(now);

  bool matches(BookingSlot other) =>
      employeeId == other.employeeId &&
      startAt.isAtSameMomentAs(other.startAt) &&
      endAt.isAtSameMomentAs(other.endAt);
}

/// Works out bookable times from the availability sent by the API, a list of
/// `{date, venues: {venueId: {employee: {userId: {services, availableTimes}}}}}`.
class BookingSlots {
  /// Minutes between the starts of two neighbouring slots.
  static const int _step = 15;

  final List<dynamic> _days;
  final Venue venue;
  final List<Service> services;

  /// Only this employee's times, or everyone's when null.
  final User? employee;

  BookingSlots(this._days, {required this.venue, required this.services, this.employee});

  int get _duration => services.fold(0, (total, service) => total + service.durationInMinutes);

  /// Venue dates with at least one selectable start on the slot grid.
  List<DateTime> availableDates({DateTime? now}) => calendar(now ?? DateTime.now()).dates;

  /// Venue dates with a selectable start, and the next start the clock will pass.
  ({List<DateTime> dates, DateTime? nextStart}) calendar(DateTime now) {
    final dates = <DateTime>[];
    DateTime? nextStart;
    for (final day in _days) {
      final first = _slots(day, now).firstOrNull;
      if (first == null) continue;
      dates.add(DateTime.parse(day['date']));
      if (nextStart == null || first.startAt.isBefore(nextStart)) nextStart = first.startAt;
    }
    return (dates: dates, nextStart: nextStart);
  }

  /// Slots on [date] that have not started by [now].
  List<BookingSlot> on(DateTime date, {DateTime? now}) =>
      _slots(_dayOf(date), now ?? DateTime.now()).toList();

  /// A selection can still fit even when a new set of employees shifts the grid.
  bool isAvailable(BookingSlot slot, DateTime now) {
    if (slot.hasStarted(now) ||
        slot.endAt.difference(slot.startAt) != Duration(minutes: _duration)) {
      return false;
    }
    final day = _dayOf(slot.startAt.toCustomTimeZone(venue.timezoneName));
    return _freeTimes(day).any((free) =>
        free.employeeId == slot.employeeId &&
        !slot.startAt.isBefore(free.startAt) &&
        !slot.endAt.isAfter(free.endAt));
  }

  dynamic _dayOf(DateTime date) {
    final key = DateFormat('yyyy-MM-dd').format(date);
    return _days.where((day) => day['date'] == key).firstOrNull;
  }

  Iterable<BookingSlot> _slots(dynamic day, DateTime cutoff) sync* {
    final freeTimes = _freeTimes(day);
    if (freeTimes.isEmpty) return;
    final duration = Duration(minutes: _duration);
    const step = Duration(minutes: _step);
    final anchor = freeTimes.map((free) => free.startAt)
        .reduce((a, b) => a.isBefore(b) ? a : b);
    final lastEnd = freeTimes.map((free) => free.endAt)
        .reduce((a, b) => a.isAfter(b) ? a : b);
    // An employee can appear in more than one overlapping interval.
    final seen = <(int, int)>{};
    for (var start = anchor; !start.add(duration).isAfter(lastEnd); start = start.add(step)) {
      if (start.isBefore(cutoff)) continue;
      final end = start.add(duration);
      for (final free in freeTimes) {
        if (!start.isBefore(free.startAt) && !end.isAfter(free.endAt)) {
          if (seen.add((start.millisecondsSinceEpoch, free.employeeId))) {
            yield BookingSlot(start, end, free.employeeId);
          }
        }
      }
    }
  }

  /// Unbroken free time of suitable employees, long enough for all services.
  List<BookingSlot> _freeTimes(dynamic day) {
    final venueDay = day?['venues']?['${venue.id}'];
    final employees = venueDay?['employee'];
    if (_duration <= 0 || employees is! Map<String, dynamic>) return [];

    final result = <BookingSlot>[];
    employees.forEach((userId, data) {
      // Flags such as employeeHasAvailableTimeframes sit next to the employees.
      if (data is! Map<String, dynamic>) return;
      if (employee != null && '${employee!.id}' != userId) return;
      final offered = data['services'];
      final times = data['availableTimes'];
      if (offered is! List || times is! List) return;
      if (!services.every((service) => offered.contains(service.id))) return;
      for (final time in times) {
        final start = DateTime.parse(time['startAt']).toCustomTimeZone(venue.timezoneName);
        final end = DateTime.parse(time['endAt']).toCustomTimeZone(venue.timezoneName);
        if (end.difference(start).inMinutes >= _duration) {
          final id = int.tryParse(userId);
          if (id != null) result.add(BookingSlot(start, end, id));
        }
      }
    });
    return result;
  }
}
