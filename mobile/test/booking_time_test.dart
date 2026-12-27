import 'package:corebase/models/booking.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/booking_reminders.dart';
import 'package:corebase/utils/booking_slots.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:timezone/data/latest_all.dart' as tz;

void main() {
  setUpAll(tz.initializeTimeZones);

  final venue = Venue(id: 2)..timezoneName = 'Europe/Kyiv';
  final cut = Service(id: 10)..durationInMinutes = 30;
  final colour = Service(id: 11)..durationInMinutes = 45;
  final beforeAll = DateTime.utc(2025);

  /// Employee 7 is free 08:00 - 09:30 UTC, in two services; 8 only in one.
  Map<String, dynamic> day({bool available = true}) => {
        'date': '2026-01-15',
        'venues': {
          '2': {
            'venueHasAvailableEmployee': available,
            'employee': {
              'employeeHasAvailableTimeframes': available,
              if (available)
              '7': {
                'services': [10, 11],
                'availableTimes': [
                  {
                    'startAt': '2026-01-15T08:00:00.000Z',
                    'endAt': '2026-01-15T09:30:00.000Z',
                    'userId': 7
                  }
                ],
              },
              if (available)
              '8': {
                'services': [10],
                'availableTimes': [
                  {
                    'startAt': '2026-01-15T12:00:00.000Z',
                    'endAt': '2026-01-15T12:30:00.000Z',
                    'userId': 8
                  }
                ],
              },
            },
          },
        },
      };

  List<BookingSlot> slots(List<Service> services, {User? employee, DateTime? now}) =>
      BookingSlots([day()], venue: venue, services: services, employee: employee)
          .on(DateTime(2026, 1, 15), now: now ?? beforeAll);

  test('slots start every 15 minutes and fit all services', () {
    final result = slots([cut, colour]);
    expect(result.map((s) => s.startAt.toUtc().toIso8601String()),
        ['2026-01-15T08:00:00.000Z', '2026-01-15T08:15:00.000Z']);
    expect(result.last.endAt.toUtc(), DateTime.utc(2026, 1, 15, 9, 30));
  });

  test("slots are shown on the venue's clock", () {
    expect(slots([cut]).first.startAt.hour, 10);
  });

  test('only employees offering every service are bookable', () {
    expect(slots([cut]).map((s) => s.employeeId).toSet(), {7, 8});
    expect(slots([cut, colour]).map((s) => s.employeeId).toSet(), {7});
    expect(slots([cut], employee: User(id: 8)).map((s) => s.employeeId).toSet(), {8});
  });

  test('times that have passed are left out', () {
    final result = slots([cut, colour], now: DateTime.utc(2026, 1, 15, 8, 5));
    expect(result.single.startAt.toUtc(), DateTime.utc(2026, 1, 15, 8, 15));
  });

  test('days without room are not offered', () {
    BookingSlots of(List<dynamic> days, List<Service> services) =>
        BookingSlots(days, venue: venue, services: services);
    expect(of([day()], [cut]).availableDates(now: beforeAll), [DateTime(2026, 1, 15)]);
    expect(of([day(available: false)], [cut]).availableDates(now: beforeAll), isEmpty);
    expect(of([day()], [Service(id: 10)..durationInMinutes = 120]).availableDates(now: beforeAll), isEmpty);
    expect(of([], [cut]).on(DateTime(2026, 1, 15)), isEmpty);
  });

  test('calendar dates use remaining grid starts on the venue day', () {
    final calendar = BookingSlots([day()], venue: venue, services: [cut, colour]);
    final venueDay = DateTime(2026, 1, 15);
    // The device is still on the 14th at the venue's last usable start.
    final inAnotherZone = DateTime.parse('2026-01-14T22:15:00-10:00');
    expect(calendar.availableDates(now: inAnotherZone), [venueDay]);
    expect(calendar.on(venueDay, now: inAnotherZone), hasLength(1));

    final justMissed = inAnotherZone.add(const Duration(seconds: 1));
    expect(calendar.availableDates(now: justMissed), isEmpty);
    expect(calendar.on(venueDay, now: justMissed), isEmpty);
    expect(calendar.availableDates(now: DateTime.utc(2026, 1, 15, 17)), isEmpty);
  });

  BookingSlots atLjubljana(String date, Map<String, List<(String, String)>> intervals) =>
      BookingSlots([
        {
          'date': date,
          'venues': {
            '1': {
              'employee': {
                for (final entry in intervals.entries)
                  entry.key: {
                    'services': [7],
                    'availableTimes': [
                      for (final (start, end) in entry.value)
                        {'startAt': '${date}T${start}Z', 'endAt': '${date}T${end}Z'},
                    ],
                  },
              },
            },
          },
        },
      ], venue: Venue(id: 1)..timezoneName = 'Europe/Ljubljana',
        services: [Service(id: 7)..durationInMinutes = 30]);

  test('staggered shifts and breaks share the irregular opening grid', () {
    const date = '2030-05-06';
    final slots = atLjubljana(date, {
      '2': [('08:07', '08:37'), ('08:55', '09:37')],
      '3': [('08:17', '09:07')],
    }).on(DateTime.parse(date), now: DateTime.parse('${date}T08:07Z'));
    expect(slots.map((slot) => (DateFormat('HH:mm').format(slot.startAt.toUtc()), slot.employeeId)),
      [('08:07', 2), ('08:22', 3), ('08:37', 3), ('09:07', 2)]);
  });

  for (final (date, localTimes) in [
    ('2026-03-29', ['01:45', '03:00', '03:15']),
    ('2026-10-25', ['02:45', '02:00', '02:15']),
  ]) {
    test('uses elapsed time across the DST transition on $date', () {
      final slots = atLjubljana(date, {'2': [('00:45', '01:45')]})
          .on(DateTime.parse(date), now: beforeAll);
      expect(slots.map((slot) => DateFormat('HH:mm').format(slot.startAt)), localTimes);
      expect(slots.map((slot) => DateFormat('HH:mm').format(slot.startAt.toUtc())),
          ['00:45', '01:00', '01:15']);
      expect(slots.map((slot) => slot.endAt.difference(slot.startAt).inMinutes), [30, 30, 30]);
    });
  }

  test('a reminder comes a day ahead, unless too late or cancelled', () {
    final startAt = DateTime.utc(2026, 1, 15, 8);
    final booking = Booking(id: 1, startAt: startAt);
    expect(BookingReminders.timeFor(booking, DateTime.utc(2026, 1, 13))!.toUtc(),
        DateTime.utc(2026, 1, 14, 8));
    expect(BookingReminders.timeFor(booking, DateTime.utc(2026, 1, 14, 9)), null);
    expect(
        BookingReminders.timeFor(
            Booking(startAt: startAt, cancelledAt: startAt), DateTime.utc(2026, 1, 13)),
        null);
  });
}
