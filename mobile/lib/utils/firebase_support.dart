import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

/// Firebase is optional: without google-services.json (Android) or
/// GoogleService-Info.plist (iOS) the app runs with crash reporting,
/// analytics and push notifications switched off.
class FirebaseSupport {
  static bool available = false;

  static Future<void> init() async {
    try {
      await Firebase.initializeApp();
      available = true;
    } catch (e) {
      debugPrint('Firebase is not configured; continuing without it.');
    }
  }
}
