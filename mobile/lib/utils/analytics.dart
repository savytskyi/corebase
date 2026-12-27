import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/firebase_support.dart';
import 'package:corebase/utils/session.dart';
import 'package:firebase_analytics/firebase_analytics.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:flutter/foundation.dart';
import 'package:mixpanel_flutter/mixpanel_flutter.dart';

/// Crash reports, product analytics and purchases. Every call does nothing
/// while the service behind it is not configured.
class Analytics {
  static Mixpanel? _mixpanel;

  static Future<void> init() async {
    if (AppConfig.mixpanelToken.isEmpty) return;
    _mixpanel = await Mixpanel.init(AppConfig.mixpanelToken,
        optOutTrackingDefault: false, trackAutomaticEvents: true);
  }

  /// Adds a breadcrumb to crash reports.
  static void log(String event) {
    if (kDebugMode || !FirebaseSupport.available) return;
    FirebaseCrashlytics.instance.log(event);
  }

  /// Records a user action, also as a crash report breadcrumb.
  static void track(String event, {Map<String, String>? data}) {
    log(event);
    if (FirebaseSupport.available) {
      FirebaseAnalytics.instance.logEvent(
        name: event.replaceAll(RegExp('[ .:]'), '_'),
        parameters: data,
      );
    }
    _mixpanel?.track(event, properties: data);
  }

  static void logCrash(Object error, [StackTrace? stack]) {
    if (kDebugMode) debugPrint('$error');
    if (kDebugMode || !FirebaseSupport.available) return;
    FirebaseCrashlytics.instance.recordError(error, stack);
  }

  static Future<void> trackPurchase({
    required int bookingId,
    required int amountInCents,
    String? currencyCode,
  }) async {
    final amount = amountInCents / 100;
    _mixpanel
        ?.getPeople()
        .trackCharge(amount, properties: {r'$time': DateTime.now().toIso8601String()});
    if (!FirebaseSupport.available) return;
    await FirebaseAnalytics.instance.logPurchase(
      transactionId: '$bookingId',
      currency: currencyCode ?? 'N/A',
      value: amount,
    );
  }

  /// Ties later events and crash reports to the signed-in user. Contact details go
  /// to Mixpanel only, where they are the purpose; the account's id is enough elsewhere.
  static Future<void> identify() async {
    if (!FirebaseSupport.available && _mixpanel == null) return;
    const missing = 'N/A';
    final isLoggedIn = await Session.isLoggedIn();
    final userId = await Session.userId();
    final userName = await Session.fullName() ?? missing;
    final user = isLoggedIn ? await Session.currentUser() : null;

    if (FirebaseSupport.available) {
      final id = userId?.toString() ?? 'Not Logged In';
      final properties = {
        'user_id': id,
        'is_logged_in': isLoggedIn ? 'YES' : 'NO',
      };
      await FirebaseCrashlytics.instance.setUserIdentifier(id);
      await FirebaseAnalytics.instance.setUserId(id: id);
      for (final property in properties.entries) {
        await FirebaseCrashlytics.instance.setCustomKey(property.key, property.value);
        await FirebaseAnalytics.instance.setUserProperty(name: property.key, value: property.value);
      }
    }

    final mixpanel = _mixpanel;
    if (mixpanel != null && user != null) {
      mixpanel.identify('$userId');
      mixpanel.getPeople()
        ..set(r'$email', user.email ?? missing)
        ..set(r'$phone', user.phoneNumber ?? missing)
        ..set(r'$name', userName)
        ..set('Facebook ID', user.facebookId ?? missing)
        ..set('Google ID', user.googleId ?? missing)
        ..set('Apple ID', user.appleId ?? missing);
    }
  }
}
