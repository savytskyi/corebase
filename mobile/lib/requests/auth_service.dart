import 'dart:io' show Platform;

import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/booking_reminders.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/utils/social_login.dart';

/// Signing in and out. A successful sign-in starts the [Session].
class AuthService {
  static String get _businessId => '${Environment().businessId()}';

  /// Texts a code to [phoneNumber]. Signed-in users verify a new number.
  /// [securityToken] comes from the SecurityCheckScreen.
  static Future<void> sendPhoneCode(String phoneNumber, {String? securityToken}) async =>
      ApiService.post('users/phone-login${await _authSuffix()}', {
        "phone_number": phoneNumber,
        "business_id": _businessId,
        if (securityToken != null) "turnstile_token": securityToken,
      });

  static Future<User?> confirmPhone(String phoneNumber, String code) async {
    final session = Session.cacheGeneration;
    return _startSession(session, await ApiService.post('users/phone-verification${await _authSuffix()}', {
      "phone_number": phoneNumber,
      "verification_code": code,
      "business_id": _businessId,
      "request_new_token": true,
    }));
  }

  static Future<void> sendEmailCode(String email) =>
      ApiService.post('users/email-login', {"email": email, "business_id": _businessId});

  static Future<User?> confirmEmail(String email, String code) async {
    final session = Session.cacheGeneration;
    return _startSession(session, await ApiService.post('users/email-confirmation', {
      "email": email,
      'one_time_password': code,
      "business_id": _businessId,
    }));
  }

  static Future<User?> loginWithFacebook(User profile, String token) =>
      _socialLogin('facebook', profile, {"facebook_access_token": token});

  static Future<User?> loginWithGoogle(User profile, Map<String, String> authHeaders) =>
      _socialLogin('google', profile, {"google_auth_headers": authHeaders});

  static Future<User?> loginWithApple(User profile, String authorizationCode, String idToken) =>
      _socialLogin('apple', profile, {
        "apple_access_token": authorizationCode,
        "apple_id_token": idToken,
        "bundle_id": Platform.isIOS ? Environment().packageName : AppConfig.appleServiceId,
      });

  static Future<User?> _socialLogin(
      String provider, User profile, Map<String, dynamic> credentials) async {
    final session = Session.cacheGeneration;
    return _startSession(session, await ApiService.post('users/$provider-login', {
      ...credentials,
      "business_id": _businessId,
      'user': profile.toJson(),
    }));
  }

  static Future<String> _authSuffix() async => await Session.isLoggedIn() ? '-auth' : '';

  static Future<User?> _startSession(int? session, Map<String, dynamic> json) async {
    final userJson = json['user'];
    final token = json['access_token'];
    if (userJson is! Map<String, dynamic>) return null;
    if (token == null && !await Session.isLoggedIn()) return null;
    final user = User().fromJson(userJson);
    Session.checkCacheGeneration(session);
    await Session.start(user, accessToken: token?.toString());
    return user;
  }

  /// Signs out on this device whatever the server answers. [notifyServer] is
  /// false when the server has already dropped the token.
  static Future<void> signOut({bool notifyServer = true}) async {
    if (notifyServer) {
      try {
        await ApiService.post('users/logout', {'device_token': await Session.deviceToken()});
      } catch (e, stack) {
        Analytics.logCrash(e, stack);
      }
    }
    await Session.clear();
    try {
      await BookingReminders.cancelAll();
      await SocialLogin.signOut();
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }
}
