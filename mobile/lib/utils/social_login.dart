import 'dart:io' show Platform;

import 'package:app_tracking_transparency/app_tracking_transparency.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/optional_permission.dart';
import 'package:flutter_facebook_auth/flutter_facebook_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

/// Gets an identity from a provider's SDK and signs in to Corebase with it.
class SocialLogin {
  static GoogleSignIn _googleSignIn() => GoogleSignIn(
        scopes: ['email'],
        clientId: Platform.isIOS ? AppConfig.googleIosClientId : null,
      );

  static Future<User?> facebook() async {
    if (Platform.isIOS &&
        await OptionalPermission.request(
          () async => await AppTrackingTransparency.requestTrackingAuthorization() ==
              TrackingStatus.authorized,
        )) {
      await FacebookAuth.i.autoLogAppEventsEnabled(true);
    }
    final result = await FacebookAuth.instance.login(loginTracking: LoginTracking.enabled);
    final token = result.accessToken;
    if (result.status != LoginStatus.success || token == null) {
      throw ApiException(
          'Facebook login failed (${result.status.name}). ${result.message ?? ''}'.trim());
    }

    if (token is! ClassicToken) {
      throw const ApiException('Facebook returned a limited login token. Use another sign-in method.');
    }
    final data = await FacebookAuth.instance.getUserData();
    final picture = data['picture']?['data'];
    // Everyone has a picture; a silhouette is the default one.
    final hasPicture = picture != null && [0, false].contains(picture['is_silhouette']);
    final profile = User(
      email: data['email'],
      facebookId: data['id'],
      fullName: data['name'],
      imageUrl: hasPicture ? picture['url'] : null,
    );
    return AuthService.loginWithFacebook(profile, token.tokenString);
  }

  static Future<User?> google() async {
    final googleSignIn = _googleSignIn();
    // Signing out first lets the user pick another account.
    if (await googleSignIn.isSignedIn()) await googleSignIn.signOut();
    final account = await googleSignIn.signIn();
    if (account == null) throw const ApiException('Google login was cancelled.');

    final profile = User(
      googleId: account.id,
      email: account.email,
      fullName: account.displayName,
      imageUrl: account.photoUrl,
    );
    return AuthService.loginWithGoogle(profile, await account.authHeaders);
  }

  static Future<User?> apple() async {
    final credential = await SignInWithApple.getAppleIDCredential(
      scopes: [AppleIDAuthorizationScopes.email, AppleIDAuthorizationScopes.fullName],
      webAuthenticationOptions: WebAuthenticationOptions(
        clientId: AppConfig.appleServiceId,
        // On Android the API server redirects back into the app via a deep link.
        redirectUri: Uri.parse(AppConfig.appleRedirectUri),
      ),
    );
    final idToken = credential.identityToken;
    if (idToken == null) return null;

    final names = [credential.givenName, credential.familyName].nonNulls;
    final profile = User(
      appleId: credential.userIdentifier,
      email: credential.email,
      fullName: names.isEmpty ? null : names.join(' '),
    );
    return AuthService.loginWithApple(profile, credential.authorizationCode, idToken);
  }

  static Future<void> signOut() async {
    if (AppConfig.facebookLoginEnabled) await FacebookAuth.instance.logOut();
    if (!AppConfig.googleLoginEnabled) return;
    final googleSignIn = _googleSignIn();
    if (await googleSignIn.isSignedIn()) await googleSignIn.signOut();
  }
}
