import 'dart:io';

import 'package:corebase/models/user.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _secure = FlutterSecureStorage();

void main() {
  late Directory dir;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('session_storage_test');
    Hive.init(dir.path);
    Hive.registerAdapter(UserAdapter(), override: true);
    await Hive.openBox<User>(User.boxName);
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  tearDown(() async {
    await Hive.close();
    await dir.delete(recursive: true);
  });

  Future<Set<Object?>> plainValues() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getKeys().map(prefs.get).toSet();
  }

  test('signing in keeps the token out of the plain preferences', () async {
    await Session.start(User(id: 3), accessToken: 'secret');
    expect(await plainValues(), isNot(contains('secret')));
    expect(await _secure.read(key: 'access_token'), 'secret');
    expect(await Session.accessToken(), 'secret');
    expect(await Session.isLoggedIn(), true);
  });

  test('a token from an earlier version is moved and the user stays signed in', () async {
    SharedPreferences.setMockInitialValues(
        {'access_token': 'old', 'user_id': 3, 'google_access_token': 'provider'});
    expect(await Session.isLoggedIn(), true);
    expect(await Session.accessToken(), 'old');
    expect(await plainValues(), {3});
  });

  test('signing out removes the token', () async {
    await Session.start(User(id: 3), accessToken: 'secret');
    await Session.clear();
    expect(await _secure.read(key: 'access_token'), null);
    expect(await Session.isLoggedIn(), false);
  });

  test('a token left in the Keychain by a removed app is not used', () async {
    FlutterSecureStorage.setMockInitialValues({'access_token': 'previous owner'});
    expect(await Session.isLoggedIn(), false);
    expect(await _secure.read(key: 'access_token'), null);
  });
}
