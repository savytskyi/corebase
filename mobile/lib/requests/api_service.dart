import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/session.dart';
import 'package:http/http.dart' as http;

/// A failed request, with a message that can be shown to the user.
class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final String? code;
  final int? revisedPriceInCents;

  const ApiException(this.message, {this.statusCode, this.code, this.revisedPriceInCents});

  bool get appointmentUnavailable =>
      (statusCode == 409 && message.contains('available timeframe')) ||
      (statusCode == 400 && message.contains('start in the past'));

  @override
  String toString() => message;
}

/// The only place that talks HTTP to the Corebase API.
class ApiService {
  static const Duration readTimeout = Duration(seconds: 30);

  /// Longer than reads: giving up on a booking or payment the server is still
  /// working on invites the customer to submit it twice.
  static const Duration writeTimeout = Duration(seconds: 60);

  /// Called when the server no longer accepts the stored access token.
  static void Function()? onSessionExpired;

  static Future<Map<String, dynamic>> get(String path, {int? cacheGeneration}) =>
      _send('GET', path, cacheGeneration: cacheGeneration);

  static Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) =>
      _send('POST', path, body: body);

  static Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) =>
      _send('PUT', path, body: body);

  static Future<Map<String, dynamic>> delete(String path, [Map<String, dynamic> body = const {}]) =>
      _send('DELETE', path, body: body);

  static Future<Map<String, dynamic>> upload(String path, String filePath) async {
    final request = http.MultipartRequest('POST', _uri(path))
      ..files.add(await http.MultipartFile.fromPath('file', filePath));
    return _execute(request, writeTimeout, contentType: null);
  }

  static Uri _uri(String path) => Uri.parse('${AppConfig.apiBaseUrl}$path');

  static Future<Map<String, dynamic>> _send(String method, String path,
      {Map<String, dynamic>? body, int? cacheGeneration}) {
    final request = http.Request(method, _uri(path));
    if (body != null) request.body = jsonEncode(body);
    return _execute(request, method == 'GET' ? readTimeout : writeTimeout,
        cacheGeneration: cacheGeneration);
  }

  static Future<Map<String, dynamic>> _execute(http.BaseRequest request, Duration timeout,
      {String? contentType = 'application/json', int? cacheGeneration}) async {
    Analytics.log('API: ${request.method} ${request.url.path}');
    final token = await Session.accessToken();
    if (cacheGeneration != null) Session.checkCacheGeneration(cacheGeneration);
    request.headers['Accept'] = 'application/json';
    if (contentType != null) request.headers['Content-Type'] = contentType;
    if (token != null) request.headers['Authorization'] = 'Bearer $token';

    final client = http.Client();
    final http.Response response;
    try {
      response = await client.send(request).then(http.Response.fromStream).timeout(timeout);
    } on TimeoutException {
      throw const ApiException('The server took too long to respond. Please try again.');
    } on SocketException {
      throw const ApiException('Could not reach the server. Please check your connection.');
    } on http.ClientException {
      throw const ApiException('Could not reach the server. Please check your connection.');
    } finally {
      client.close();
    }
    return _decode(response, token);
  }

  static Future<Map<String, dynamic>> _decode(http.Response response, String? sentToken) async {
    final status = response.statusCode;
    // Errors raised before a route runs (an expired token, a proxy) are plain text.
    dynamic json;
    try {
      json = response.body.isEmpty ? null : jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      json = null;
    }

    if (status >= 200 && status < 300) {
      if (json == null && response.body.isNotEmpty) {
        throw ApiException('The server sent an unexpected response.', statusCode: status);
      }
      return json is Map<String, dynamic> ? json : <String, dynamic>{};
    }

    if (status == 401 && sentToken != null) {
      // A late reply to an old request must not end a newer session.
      if (await Session.accessToken() == sentToken) onSessionExpired?.call();
      throw ApiException('Your session has expired. Please log in again.', statusCode: status);
    }
    final error = json is Map ? json['error'] : null;
    final code = json is Map ? json['code'] : null;
    final quote = json is Map ? json['quote'] : null;
    final price = quote is Map ? quote['amount_in_cents'] : null;
    throw ApiException(
      error is String && error.isNotEmpty ? error : 'Something went wrong. Please try again.',
      statusCode: status,
      code: code is String ? code : null,
      revisedPriceInCents: price is int && price >= 0 ? price : null,
    );
  }
}
