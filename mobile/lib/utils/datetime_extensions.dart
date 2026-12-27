import 'package:timezone/timezone.dart' as tz;

extension DateTimeExtensions on DateTime {
  /// The same instant as read on a clock in [timezoneName] (UTC if unknown).
  tz.TZDateTime toCustomTimeZone(String? timezoneName) =>
      tz.TZDateTime.from(this, locationOrUtc(timezoneName));
}

tz.Location locationOrUtc(String? timezoneName) {
  try {
    return tz.getLocation(timezoneName ?? 'UTC');
  } on tz.LocationNotFoundException {
    return tz.UTC;
  }
}
