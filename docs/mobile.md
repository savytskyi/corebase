# Mobile builds

## Toolchain

One customer app per business, built from `mobile/`. FVM pins Flutter 3.50.1
in `mobile/.fvmrc`. Android builds use JDK 25, Android SDK Platform 37.0 and
the Flutter SDK's NDK version. The app targets Java 17 bytecode.
iOS builds use Xcode, Swift Package Manager and
CocoaPods for plugins that still need it. Keep Ruby 3.3 and Bundler available
for those pods.

If Flutter selects a different JDK, point it to your JDK 25 installation or
Android Studio's bundled JDK 25 runtime. Check the selected JDK with
`fvm flutter doctor -v`.

    fvm flutter config --jdk-dir /path/to/jdk-25

Local and CI checks both treat analyzer errors and warnings as failures.
Existing informational diagnostics are reported with
`flutter analyze --no-fatal-infos`.

## Configure

Run these commands from `mobile/`.

    cp -n config.example.json config.json
    fvm flutter pub get --enforce-lockfile
    fvm flutter run --dart-define-from-file=config.json

`config.json` is untracked. `API_BASE_URL` includes the server's `API_PREFIX`;
`BUSINESS_ID` must match a business created on that server. The example uses an Android emulator with the local API on port 3000. Use port 8080 for the default Compose stack and `localhost` for the iOS simulator. Left empty, a third-party service
(Stripe, Mixpanel, Google Maps or social sign-in) is switched off.
Card payments need `STRIPE_PUBLISHABLE_KEY` and a
business with Stripe Connect; cash bookings need neither.

For native Apple sign-in, enable the Sign in with Apple capability on the iOS
App ID, use its bundle identifier in `APP_BUNDLE_IDENTIFIER`, and sign with the team
and provisioning profile for that App ID. Set `APPLE_SIGN_IN_ENABLED` to
`true` in the app's Dart defines. For Android, set `APPLE_SERVICE_ID` and
register the HTTPS callback URL with Apple. Set `APPLE_REDIRECT_URI` if it
differs from `<API_BASE_URL>apple`. Set `APPLE_CLIENT_IDS` on the API to the
comma-separated audiences it accepts, including the iOS bundle identifier
and/or the Android Services ID. The app combines the server's advertised
readiness with its own settings. For older servers that omit capability flags,
explicit local provider configuration controls visibility.

Before a text message is sent, the app opens the server's `security-check` page in a
web view (Cloudflare Turnstile). It needs `TURNSTILE_SITE_KEY` and
`TURNSTILE_SECRET_KEY` on the API, and the API's hostname in the widget's settings
at Cloudflare. Without the site key the app does not offer phone sign-in.

`APP_ID`, `APP_NAME`, `GOOGLE_MAPS_API_KEY` and the Facebook values are also
read by the Android build.

## Develop

    fvm flutter analyze --no-fatal-infos
    fvm flutter test

After changing a `@HiveType` model, regenerate its adapter with
`fvm dart run build_runner build --delete-conflicting-outputs`. Customers have
these records cached: never reuse or renumber a `@HiveField`.

This command also generates `booking.g.dart`. The pinned analyzer can parse the
booking model's Dart records. The generator may warn that it supports an older
Dart language version than the SDK.

Keep access tokens in secure storage (`lib/utils/session.dart`). Facebook
sign-in uses a plugin version compatible with the existing secure-storage
format and the API's classic Facebook token validation. The app still uses
Flutter's original Material library because some UI plugins expect its types.

## Signing

- Android: copy `android/key.properties.example` to `android/key.properties`.
  Without it, release builds are signed with the debug key.
- iOS: copy `ios/Flutter/App.example.xcconfig` to `ios/Flutter/App.xcconfig` and
  set your bundle ID and team. Repeat the Maps and sign-in values there.

## Firebase (optional: push, analytics, crash reports)

- Android: put your `google-services.json` in `android/app/`.
- iOS: add your `GoogleService-Info.plist` to the Runner target in Xcode.

Both are untracked. The app runs without them.

## Android release

Run these commands from `mobile/` with JDK 25 selected and `config.json` in place.

    fvm flutter pub get --enforce-lockfile
    fvm flutter build apk --dart-define-from-file=config.json
    fvm flutter build appbundle --dart-define-from-file=config.json

Set `API_BASE_URL` to `<PUBLIC_URL>/api/v1/`. An Android emulator reaches a
server on your machine through `http://10.0.2.2:<port>/api/v1/`; release builds
need HTTPS. Replace the placeholder launcher icons and images with your own.

## iOS simulator

Run these commands from `mobile/` with `config.json` in place.

    fvm flutter precache --ios
    fvm flutter pub get --enforce-lockfile
    (cd ios && bundle install && bundle exec pod install --deployment)
    BUNDLE_GEMFILE=ios/Gemfile bundle exec fvm flutter build ios --simulator --debug --no-pub --dart-define-from-file=config.json

Swift Package Manager resolves the modern iOS plugins. Bundler pins CocoaPods
and its Ruby dependencies for the remaining plugins. Keep both
`Package.resolved` and `Podfile.lock` with intentional dependency changes.
After changing a CocoaPods dependency, run `bundle exec pod install` from
`ios/` to update its lockfile.

Runner uses the UIKit scene lifecycle and registers Flutter plugins when the
scene's engine initializes. The minimum deployment target is iOS 15.
Xcode 27 shows simulators in
[Device Hub](https://developer.apple.com/documentation/xcode/managing-your-simulated-and-physical-devices-in-device-hub/).

For a signed IPA, configure signing and use the same Bundler prefix with
`fvm flutter build ipa --dart-define-from-file=config.json`.

## Verification and limitations

Android and iOS are the build targets. CI runs Flutter tests, real-API integration
tests, an Android APK build and an iOS simulator build. Validate booking,
configured provider sign-in and signing on each target before distributing an app.

Android keeps AGP's Kotlin compatibility mode while several Flutter plugins
still apply the Kotlin Gradle plugin. Flutter generates the Gradle wrapper launchers and JAR when building from a fresh checkout. Run the separate [visual comparisons](../mobile/test/visual/README.md) when reviewing screen changes.

## Booking cache

A booking response is parsed before the first Hive write. Its item IDs come
from that response. The cache invalidates affected booking entries, awaits
writes and stale child removal, then publishes the booking entries again.
A refresh can repair a failed cache write. If a create already succeeded on
the server, the app keeps its ID so it can load or pay for that booking later.

The booking, item, transaction, review and user entries are cleared on logout
or an account change. Venue and service catalogue data can stay for browsing.
Booking requests capture the account generation before sending and serialize
their cache writes with account changes.
