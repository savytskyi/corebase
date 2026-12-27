import 'dart:async';

import 'package:corebase/models/payment_method.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/routes.dart';
import 'package:corebase/screens/authorization/login_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/firebase_support.dart';
import 'package:corebase/utils/local_storage.dart';
import 'package:corebase/utils/navigation_service.dart';
import 'package:corebase/utils/session.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:timezone/data/latest_all.dart' as tz;

/// Prepares everything the app needs. Returns whether a user is signed in.
Future<bool> startUp() async {
  await FirebaseSupport.init();
  if (!kDebugMode && FirebaseSupport.available) {
    FlutterError.onError = FirebaseCrashlytics.instance.recordFlutterFatalError;
    PlatformDispatcher.instance.onError = (error, stack) {
      FirebaseCrashlytics.instance.recordError(error, stack, fatal: true);
      return true;
    };
  }
  await Hive.initFlutter();
  await LocalStorage.open();
  await Environment().init();
  await Analytics.init();
  tz.initializeTimeZones();
  PaymentMethod.setupStripe();
  unawaited(Features.load());
  ApiService.onSessionExpired = _onSessionExpired;
  Analytics.track('main.dart: initLibraries done');
  return Session.isLoggedIn();
}

bool _endingSession = false;

Future<void> _onSessionExpired() async {
  // Several requests usually fail at once.
  if (_endingSession) return;
  _endingSession = true;
  try {
    await AuthService.signOut(notifyServer: false);
    openLoginScreen();
  } finally {
    _endingSession = false;
  }
}

/// Leaves the signed-in part of the app.
void openLoginScreen() => NavigationService.navigatorKey.currentState
    ?.pushNamedAndRemoveUntil(LoginScreen.routeName, (_) => false);

class CorebaseApp extends StatefulWidget {
  final Future<bool> Function() onStart;

  const CorebaseApp({super.key, this.onStart = startUp});

  @override
  State<CorebaseApp> createState() => _CorebaseAppState();
}

class _CorebaseAppState extends State<CorebaseApp> {
  late Future<bool> _isLoggedIn = _start();

  Future<bool> _start() async {
    try {
      return await widget.onStart();
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      rethrow;
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<bool>(
      future: _isLoggedIn,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const _StartScreen(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return _StartScreen(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('The app could not start.'),
                TextButton(
                  onPressed: () => setState(() {
                    _isLoggedIn = _start();
                  }),
                  child: const Text('Try again'),
                ),
              ],
            ),
          );
        }
        return MaterialApp(
          navigatorKey: NavigationService.navigatorKey,
          title: AppConfig.brandName,
          theme: AppColors.theme,
          initialRoute: snapshot.data! ? ContainerScreen.routeName : LoginScreen.routeName,
          routes: rootRoutes,
        );
      },
    );
  }
}

class _StartScreen extends StatelessWidget {
  final Widget child;

  const _StartScreen({required this.child});

  @override
  Widget build(BuildContext context) =>
      MaterialApp(title: AppConfig.brandName, home: Scaffold(body: Center(child: child)));
}
