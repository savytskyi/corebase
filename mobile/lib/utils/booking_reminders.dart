import 'package:corebase/models/booking.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/optional_permission.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

/// Notifications this device shows a day before each booking.
class BookingReminders {
  static final _plugin = FlutterLocalNotificationsPlugin();
  static Future<bool?>? _initialization;

  static Future<bool?> _init() => _initialization ??= _plugin.initialize(
    settings: const InitializationSettings(
      android: AndroidInitializationSettings('mipmap/ic_launcher'),
      iOS: DarwinInitializationSettings(
        requestAlertPermission: false,
        requestBadgePermission: false,
        requestSoundPermission: false,
      ),
    ),
  );

  static final _android = _plugin
      .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
  static final _ios = _plugin
      .resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();

  static Future<bool> enabled() async {
    final android = _android;
    if (android != null) return await android.areNotificationsEnabled() == true;
    return (await _ios?.checkPermissions())?.isEnabled == true;
  }

  static Future<bool> requestPermission() => OptionalPermission.request(() async {
    await _init();
    final android = _android;
    if (android != null) return await android.requestNotificationsPermission() == true;
    return await _ios?.requestPermissions(alert: true, badge: true, sound: true) == true;
  });

  static Future<void> cancelAll() => _plugin.cancelAll();

  /// Replaces all reminders with those due for [bookings].
  static Future<void> schedule(List<Booking> bookings) async {
    if (!await enabled()) return;
    await _init();
    await cancelAll();
    final business = Environment().business();
    for (final booking in bookings) {
      final time = timeFor(booking, DateTime.now());
      if (time == null) continue;
      final venueTime = booking.startAt!.toCustomTimeZone(booking.venue()?.timezoneName);
      await _plugin.zonedSchedule(
        id: booking.id,
        title: business == null ? 'Booking Reminder' : '${business.displayName}: Booking Reminder',
        body: 'You have a booking at ${DateFormat('MMMM d, HH:mm').format(venueTime)}',
        scheduledDate: time,
        notificationDetails: const NotificationDetails(
          // The misspelt name is already registered on customers' devices.
          android: AndroidNotificationDetails('1', 'bookings_notificaitons_channel',
              channelDescription: 'Bookings Notifications Channel'),
        ),
        // Inexact: exact alarms are denied by default on Android 14+, and a
        // day-ahead reminder needs no more.
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      );
    }
  }

  /// When to remind of [booking], or null if it is cancelled or too close.
  static tz.TZDateTime? timeFor(Booking booking, DateTime now) {
    final startAt = booking.startAt;
    if (startAt == null || booking.cancelledAt != null) return null;
    final time = startAt.subtract(const Duration(days: 1));
    return now.isBefore(time) ? tz.TZDateTime.from(time, tz.UTC) : null;
  }
}
