import 'dart:io' show Platform;

/// Build-time configuration. Values come from
/// `--dart-define-from-file=config.json` (see config.example.json).
/// Nothing here may hold a value that belongs to a particular operator.
class AppConfig {
  static const String _apiBaseUrl = String.fromEnvironment('API_BASE_URL');

  /// API host and prefix, always ending with a slash. Defaults to a backend
  /// running on the development machine.
  static String get apiBaseUrl {
    if (_apiBaseUrl.isEmpty) {
      final host = Platform.isAndroid ? '10.0.2.2' : 'localhost';
      return 'http://$host:3000/api/v1/';
    }
    return _apiBaseUrl.endsWith('/') ? _apiBaseUrl : '$_apiBaseUrl/';
  }

  /// The business this build of the app belongs to.
  static const int businessId = int.fromEnvironment('BUSINESS_ID', defaultValue: 1);

  static const String brandName = String.fromEnvironment('BRAND_NAME', defaultValue: 'Corebase');
  static const String supportEmail = String.fromEnvironment('SUPPORT_EMAIL');

  /// Optional corner ribbon, for example "Staging". Empty shows nothing.
  static const String environmentLabel = String.fromEnvironment('ENVIRONMENT_LABEL');

  static const String stripePublishableKey = String.fromEnvironment('STRIPE_PUBLISHABLE_KEY');

  // Optional third-party services. Each one stays off while its value is empty.
  static const String mixpanelToken = String.fromEnvironment('MIXPANEL_TOKEN');
  static const String googleMapsApiKey = String.fromEnvironment('GOOGLE_MAPS_API_KEY');
  static const String facebookAppId = String.fromEnvironment('FACEBOOK_APP_ID');
  static const String facebookClientToken = String.fromEnvironment('FACEBOOK_CLIENT_TOKEN');
  static const bool _googleSignIn = bool.fromEnvironment('GOOGLE_SIGN_IN_ENABLED');
  static const String googleIosClientId = String.fromEnvironment('GOOGLE_IOS_CLIENT_ID');
  static const String appleServiceId = String.fromEnvironment('APPLE_SERVICE_ID');
  static const bool _nativeAppleSignIn = bool.fromEnvironment('APPLE_SIGN_IN_ENABLED');
  static const String _appleRedirectUri = String.fromEnvironment('APPLE_REDIRECT_URI');

  static bool get mapsEnabled => googleMapsApiKey.isNotEmpty;

  static bool get facebookLoginEnabled =>
      facebookAppId.isNotEmpty && facebookClientToken.isNotEmpty;

  /// iOS cannot start Google sign-in without a client ID.
  static bool get googleLoginEnabled =>
      _googleSignIn && (!Platform.isIOS || googleIosClientId.isNotEmpty);

  static bool get appleLoginEnabled => hasAppleConfiguration(
    ios: Platform.isIOS,
    android: Platform.isAndroid,
    nativeEnabled: _nativeAppleSignIn,
    serviceId: appleServiceId,
  );

  static bool hasAppleConfiguration({
    required bool ios,
    required bool android,
    required bool nativeEnabled,
    required String serviceId,
  }) => (ios && nativeEnabled) || (android && serviceId.trim().isNotEmpty);

  static String get appleRedirectUri =>
      _appleRedirectUri.isNotEmpty ? _appleRedirectUri : '${apiBaseUrl}apple';
}
