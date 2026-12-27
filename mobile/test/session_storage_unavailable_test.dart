import 'package:corebase/utils/session.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Its own file: the storage mock used elsewhere can not be taken back.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
        (_) async => throw PlatformException(code: 'unavailable'));
  });

  test('a signed-in user is asked to sign in instead of the app failing', () async {
    SharedPreferences.setMockInitialValues({'user_id': 3});
    expect(await Session.isLoggedIn(), false);
  });

  test('a token that can not be moved yet keeps its owner signed in', () async {
    SharedPreferences.setMockInitialValues({'access_token': 'old', 'user_id': 3});
    expect(await Session.accessToken(), 'old');
    expect((await SharedPreferences.getInstance()).getString('access_token'), 'old');
  });
}
