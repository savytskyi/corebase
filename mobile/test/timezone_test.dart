import 'package:corebase/utils/datetime_extensions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:timezone/data/latest_all.dart' as tz_data;

void main() {
  setUpAll(tz_data.initializeTimeZones);

  String venueTime(String instant, String zone) {
    final t = DateTime.parse(instant).toCustomTimeZone(zone);
    return '${t.hour}:${t.minute.toString().padLeft(2, '0')}';
  }

  test('keeps the instant', () {
    final instant = DateTime.parse('2027-06-01T12:00:00Z');
    expect(instant.toCustomTimeZone('Asia/Tokyo').isAtSameMomentAs(instant), true);
  });

  test('shows the venue clock next to a clock change', () {
    // New York springs forward at 07:00 UTC on 14 March 2027.
    expect(venueTime('2027-03-14T06:59:00Z', 'America/New_York'), '1:59');
    expect(venueTime('2027-03-14T07:30:00Z', 'America/New_York'), '3:30');
    // Kyiv falls back at 01:00 UTC on 31 October 2027.
    expect(venueTime('2027-10-31T00:30:00Z', 'Europe/Kyiv'), '3:30');
    expect(venueTime('2027-10-31T01:30:00Z', 'Europe/Kyiv'), '3:30');
  });

  test('falls back to UTC without a usable zone', () {
    expect(DateTime.parse('2027-06-01T12:00:00Z').toCustomTimeZone(null).hour, 12);
    expect(DateTime.parse('2027-06-01T12:00:00Z').toCustomTimeZone('Nowhere/City').hour, 12);
  });
}
