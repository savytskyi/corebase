import 'package:corebase/requests/api_service.dart';
import 'package:flutter/foundation.dart';

/// Which optional services the server has, so that the app does not offer what
/// can not work. Until the server has answered, and when it does not, everything
/// counts as available: the server refuses what it can not do.
class Features {
  static Map<String, dynamic> _known = const {};

  static Future<void> load() async {
    try {
      final data = (await ApiService.get('features'))['data'];
      _known = data is Map<String, dynamic> ? data : const {};
    } catch (_) {
      // An older server does not say.
    }
  }

  /// For whoever can not do without the answer, when the first request failed.
  static Future<void> ensureLoaded() async {
    if (_known.isEmpty) await load();
  }

  @visibleForTesting
  static void reset() => _known = const {};

  static bool get email => _known['email'] != false;

  /// Codes by text message. The server wants a security check before each one if it says
  /// so, and this app can only show one that the server has a page for.
  static bool get sms =>
      _known['sms'] != false && (!securityCheck || _known['security_check_page'] == true);
  static bool get securityCheck => _known['security_check'] == true;
  static bool get cardPayments => _known['card_payments'] != false;
  static bool get fileUploads => _known['file_uploads'] != false;
  static bool socialSignIn(String provider, {required bool configuredLocally}) =>
      configuredLocally && _known['${provider}_sign_in'] != false;
}
