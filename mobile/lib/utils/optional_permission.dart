import 'dart:async';

/// Native permission dialogs share the foreground activity. Keep the native
/// request claimed even if its Dart caller has stopped waiting for an answer.
class OptionalPermission {
  static bool _pending = false;

  static Future<bool> request(Future<bool> Function() prompt) async {
    if (_pending) return false;
    _pending = true;
    final request = Future.sync(prompt).whenComplete(() => _pending = false);
    try {
      return await request.timeout(const Duration(seconds: 30));
    } catch (_) {
      return false;
    }
  }
}
