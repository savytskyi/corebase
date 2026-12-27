import 'dart:convert';

import 'package:corebase/requests/api_service.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  late int expirations;

  setUp(() {
    SharedPreferences.setMockInitialValues({'user_id': 3});
    FlutterSecureStorage.setMockInitialValues({'access_token': 'token'});
    expirations = 0;
    ApiService.onSessionExpired = () => expirations++;
  });

  tearDown(() => ApiService.onSessionExpired = null);

  Future<Map<String, dynamic>> getWith(MockClientHandler handler) =>
      http.runWithClient(() => ApiService.get('services'), () => MockClient(handler));

  Matcher fails(String message, [int? status]) => throwsA(isA<ApiException>()
      .having((e) => e.message, 'message', contains(message))
      .having((e) => e.statusCode, 'statusCode', status));

  test('sends the token and decodes UTF-8 whatever the content type says', () async {
    late http.Request sent;
    final json = await getWith((request) async {
      sent = request;
      return http.Response.bytes(utf8.encode('{"name":"Zoë"}'), 200);
    });
    expect(sent.headers['Authorization'], 'Bearer token');
    expect(json, {'name': 'Zoë'});
  });

  test('an empty reply is an empty map', () async {
    expect(await getWith((_) async => http.Response('', 204)), isEmpty);
  });

  test('a plain text 401 ends the session', () async {
    await expectLater(
        getWith((_) async => http.Response('Unauthorized', 401)), fails('session has expired', 401));
    expect(expirations, 1);
  });

  test('a late 401 for an old token leaves the new session alone', () async {
    await expectLater(getWith((_) async {
      await const FlutterSecureStorage().write(key: 'access_token', value: 'newer');
      return http.Response('Unauthorized', 401);
    }), fails('', 401));
    expect(expirations, 0);
  });

  test('a failed login is not an expired session', () async {
    FlutterSecureStorage.setMockInitialValues({});
    await expectLater(
        getWith((_) async => http.Response('{"error":"Wrong code"}', 401)), fails('Wrong code', 401));
    expect(expirations, 0);
  });

  test("the server's explanation reaches the user", () {
    expect(getWith((_) async => http.Response('{"error":"Slot is taken"}', 400)),
        fails('Slot is taken', 400));
  });

  test('a proxy error page does not', () {
    expect(getWith((_) async => http.Response('<html>Bad gateway</html>', 502)),
        fails('Something went wrong', 502));
  });

  test('a successful reply that is not JSON is an error', () {
    expect(getWith((_) async => http.Response('<html>Wi-Fi login</html>', 200)),
        fails('unexpected response', 200));
  });

  test('no connection has a readable message', () {
    expect(getWith((_) async => throw http.ClientException('offline')),
        fails('Could not reach the server'));
  });
}
