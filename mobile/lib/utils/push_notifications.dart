import 'dart:io' show Platform;

import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/firebase_support.dart';
import 'package:corebase/utils/session.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

/// Tells the server where to push notifications for the signed-in user.
class PushNotifications {
  static bool _listening = false;

  static Future<void> register() async {
    if (!FirebaseSupport.available) return;
    if (!_listening) {
      _listening = true;
      FirebaseMessaging.instance.onTokenRefresh
          .listen(_upload, onError: (Object e, StackTrace stack) => Analytics.logCrash(e, stack));
    }
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _upload(token);
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }

  static Future<void> _upload(String token) async {
    final userId = await Session.userId();
    if (userId == null) return;
    await Session.setDeviceToken(token);
    final businessId = Environment().businessId();
    try {
      await ApiService.post('device-tokens', {
        'data': {
          'attributes': {
            'user_id': userId,
            'business_id': businessId,
            'platform': Platform.isAndroid ? 'android' : 'ios',
            'token': token,
          }
        },
        'business_id': businessId,
      });
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }
}
