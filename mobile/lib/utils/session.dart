import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/message.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/notification.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/transaction.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:hive/hive.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Who is signed in on this device.
class Session {
  // Stored on customers' devices: renaming a key signs everyone out. The access token is
  // in secure storage, the rest in the preferences.
  static const _accessToken = 'access_token';
  static const _userId = 'user_id';
  static const _fullName = 'user_full_name';
  static const _imageUrl = 'user_image_url';
  static const _deviceToken = 'device_token';
  static const _retiredKeys = ['fb_access_token', 'google_access_token', 'apple_access_token'];

  // Keystore on Android, Keychain on iOS. The token stays on this device; one that can
  // no longer be decrypted is dropped, and the user signs in again.
  static const _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(resetOnError: true),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  static int _generation = 0;
  static int _transitions = 0;
  static Future<void>? _cacheQueue;

  /// Capture before sending a request. Responses from an old session are discarded.
  static int? get cacheGeneration => _transitions == 0 ? _generation : null;

  static Future<T> _queue<T>(Future<T> Function() work) {
    final result = (_cacheQueue ?? Future<void>.value()).then((_) => work());
    final settled = result.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    _cacheQueue = settled;
    settled.then((_) {
      if (identical(_cacheQueue, settled)) _cacheQueue = null;
    });
    return result;
  }

  static Future<T> writePrivateCache<T>(int? generation, Future<T> Function() write) =>
      _queue(() async {
        checkCacheGeneration(generation);
        final result = await write();
        checkCacheGeneration(generation);
        return result;
      });

  static void checkCacheGeneration(int? generation) {
    if (generation == null || cacheGeneration != generation) {
      throw const ApiException('The signed-in account changed. Please try again.');
    }
  }

  static Future<void> _transition(Future<void> Function() work) async {
    _generation++;
    _transitions++;
    try {
      await _queue(work);
    } finally {
      _transitions--;
    }
  }

  static Future<String?> accessToken() async {
    final prefs = await SharedPreferences.getInstance();
    try {
      await _secureLegacyTokens(prefs);
      if (prefs.containsKey(_userId)) return await _secureStorage.read(key: _accessToken);
      // iOS keeps the Keychain when the app is removed. A new installation starts signed out.
      await _secureStorage.delete(key: _accessToken);
      return null;
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      // Only set while the move to secure storage has not succeeded yet.
      return prefs.getString(_accessToken);
    }
  }

  /// Earlier versions kept tokens in plain text.
  static Future<void> _secureLegacyTokens(SharedPreferences prefs) async {
    for (final key in _retiredKeys) {
      if (prefs.containsKey(key)) await prefs.remove(key);
    }
    final token = prefs.getString(_accessToken);
    if (token == null) return;
    await _secureStorage.write(key: _accessToken, value: token);
    await prefs.remove(_accessToken);
  }

  static Future<bool> isLoggedIn() async => await accessToken() != null;

  static Future<int?> userId() async => (await SharedPreferences.getInstance()).getInt(_userId);

  static Future<String?> fullName() async =>
      (await SharedPreferences.getInstance()).getString(_fullName);

  static Future<String?> imageUrl() async =>
      (await SharedPreferences.getInstance()).getString(_imageUrl);

  static Future<String?> deviceToken() async =>
      (await SharedPreferences.getInstance()).getString(_deviceToken);

  static Future<void> setDeviceToken(String token) async =>
      (await SharedPreferences.getInstance()).setString(_deviceToken, token);

  /// The signed-in user as last seen by this device.
  static Future<User?> currentUser() async {
    final id = await userId();
    return id == null ? null : User.getFromBox(id);
  }

  /// Signs [user] in. Without a new [accessToken] the current one is kept.
  static Future<void> start(User user, {String? accessToken}) => _transition(() async {
    final prefs = await SharedPreferences.getInstance();
    final previous = prefs.getInt(_userId);
    if (previous != user.id) {
      if (previous != null) await _forgetAccount(prefs);
      await _clearPrivateBoxes();
    }
    if (accessToken != null) {
      await _secureStorage.write(key: _accessToken, value: accessToken);
      await prefs.remove(_accessToken);
    }
    await prefs.setInt(_userId, user.id);
    await Hive.box<User>(User.boxName).put(user.id, user);
    await rememberProfile(user);
  });

  static Future<void> rememberProfile(User user) async {
    final prefs = await SharedPreferences.getInstance();
    if (user.fullName != null) await prefs.setString(_fullName, user.fullName!);
    if (user.imageUrl != null) await prefs.setString(_imageUrl, user.imageUrl!);
  }

  /// Forgets the user and everything cached for them. Business, venue and
  /// service data stays: the login screen needs it for branding.
  static Future<void> clear() => _transition(() async {
    await _forgetAccount(await SharedPreferences.getInstance());
    await _clearPrivateBoxes();
  });

  static Future<void> _forgetAccount(SharedPreferences prefs) async {
    for (final key in [_accessToken, _userId, _fullName, _imageUrl, ..._retiredKeys]) {
      await prefs.remove(key);
    }
    try {
      await _secureStorage.delete(key: _accessToken);
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }

  static Future<void> _clearPrivateBoxes() async {
    // Reviews can be public, but this box also holds booking-scoped records.
    await Future.wait([
      _clearBox<Booking>(Booking.boxName),
      _clearBox<BookingItem>(BookingItem.boxName),
      _clearBox<Transaction>(Transaction.boxName),
      _clearBox<Review>(Review.boxName),
      _clearBox<PaymentMethod>(PaymentMethod.boxName),
      _clearBox<Message>(Message.boxName),
      _clearBox<MessageRoom>(MessageRoom.boxName),
      _clearBox<Notification>(Notification.boxName),
      _clearBox<User>(User.boxName),
    ]);
  }

  static Future<void> _clearBox<T>(String name) async {
    if (Hive.isBoxOpen(name)) await Hive.box<T>(name).clear();
  }
}
