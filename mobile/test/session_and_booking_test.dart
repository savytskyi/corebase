import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/message.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/notification.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/transaction.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/local_storage.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart'
    show FlutterLocalNotificationsPlatform;
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Reminders extends FlutterLocalNotificationsPlatform {
  @override
  Future<void> cancelAll() async {}
}

class _LegacyItemReader implements BinaryReader {
  final _bytes = List.generate(11, (index) => index == 0 ? 10 : index - 1).iterator;
  final _values = <dynamic>[60, 1, 2, 50, 10, 7, 30, null, null, null].iterator;

  @override
  int readByte() {
    _bytes.moveNext();
    return _bytes.current;
  }

  @override
  dynamic read([int? typeId]) {
    _values.moveNext();
    return _values.current;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late Directory dir;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('session_test');
    Hive.init(dir.path);
    await LocalStorage.open();
    FlutterLocalNotificationsPlatform.instance = _Reminders();
    FlutterSecureStorage.setMockInitialValues({'access_token': 'token'});
    SharedPreferences.setMockInitialValues({
      'user_id': 3,
      'user_full_name': 'Jane Doe',
      'device_token': 'device',
    });
  });

  tearDown(() async {
    await Hive.close();
    await dir.delete(recursive: true);
  });

  test('CB-09 legacy booking items load with an absent price and zero survives a Hive reopen', () async {
    final old = BookingItemAdapter().read(_LegacyItemReader());
    expect(BookingItemAdapter().typeId, 7);
    expect(old.id, 60);
    expect(old.priceInCents, isNull);
    final box = Hive.box<BookingItem>(BookingItem.boxName);
    await box.put(old.id, old);
    await box.put(61, BookingItem(id: 61).fromJson({'id': 61, 'price_in_cents': 0}));
    await box.close();
    final reopened = await Hive.openBox<BookingItem>(BookingItem.boxName);
    expect(reopened.get(60)!.priceInCents, isNull);
    expect(reopened.get(61)!.priceInCents, 0);
  });

  test('cancelling a booking removes it, not the card with the same id', () async {
    final bookings = await Hive.openBox<Booking>(Booking.boxName);
    final cards = await Hive.openBox<PaymentMethod>(PaymentMethod.boxName);
    await bookings.put(5, Booking(id: 5));
    await cards.put(5, PaymentMethod(id: 5));

    final client = MockClient((request) async => http.Response('', 204));
    await http.runWithClient(() => bookings.get(5)!.cancel(), () => client);

    expect(bookings.containsKey(5), false);
    expect(cards.containsKey(5), true);
  });

  test('bookings are asked for page by page, on either side of now', () async {
    final queries = <Map<String, String>>[];
    final client = MockClient((request) async {
      queries.add(request.url.queryParameters);
      return http.Response(
          jsonEncode({
            'data': [
              {
                'type': 'booking',
                'id': 7,
                'attributes': {'id': 7, 'business_id': 1, 'customer_id': 3},
              }
            ],
            'meta': {'page': 2, 'page_size': 50, 'total': 151},
          }),
          200);
    });
    final now = DateTime.utc(2030, 5, 6, 12);
    await http.runWithClient(() async {
      final upcoming = await Booking.getPage(3, 1, past: false, now: now, page: 2);
      expect(upcoming.bookings.single.id, 7);
      expect(upcoming.total, 151);
      await Booking.getPage(3, 1, past: true, now: now);
    }, () => client);

    expect(queries, hasLength(2));
    expect(queries[0], containsPair('page', '2'));
    expect(queries[0], containsPair('end_from', '2030-05-06T12:00:00.000Z'));
    expect(queries[0], containsPair('order', 'asc'));
    expect(queries[1], containsPair('end_to', '2030-05-06T12:00:00.000Z'));
    expect(queries[1], containsPair('order', 'desc'));
  });

  test('what the server took off a booking is forgotten', () async {
    final items = await Hive.openBox<BookingItem>(BookingItem.boxName);
    final transactions = await Hive.openBox<Transaction>(Transaction.boxName);
    await items.putAll({
      1: BookingItem(id: 1, bookingId: 5),
      2: BookingItem(id: 2, bookingId: 6),
    });
    await transactions.put(1, Transaction(id: 1, bookingId: 5, stripeStatus: 'processing'));

    final client = MockClient((request) async => http.Response(
        jsonEncode({
          'data': {
            'type': 'booking',
            'attributes': {'id': 5, 'payment_method_type': 'card', 'payment_state': 'unpaid'}
          },
          'included': [
            {
              'type': 'booking_item',
              'attributes': {'id': 3, 'booking_id': 5}
            }
          ],
        }),
        200));
    final booking = (await http.runWithClient(() => Booking.getById(5), () => client))!;
    expect(booking.bookingItemsIds, [3]);
    expect(items.keys, [2, 3]);
    expect(transactions.keys, isEmpty);
    expect(booking.paymentState(), PaymentState.unpaid);
  });

  Map<String, dynamic> bookingResponse({bool malformed = false}) => {
        'data': {'type': 'booking', 'attributes': {'id': 5, 'comments': 'from server'}},
        'included': [
          {'type': 'user', 'attributes': {'id': 17}},
          {'type': 'booking_item', 'attributes': {'id': 23, 'booking_id': 5}},
          {'type': 'review', 'attributes': {'id': 9, 'booking_id': 5, 'comments': malformed ? [] : 'OK'}},
        ],
      };

  test('a malformed related record leaves the old cache untouched', () async {
    final parents = Hive.box<Booking>(Booking.boxName);
    await parents.put(5, Booking(id: 5, comments: 'original'));
    final client = MockClient((_) async => http.Response(jsonEncode(bookingResponse(malformed: true)), 200));
    await expectLater(http.runWithClient(() => Booking.getById(5), () => client), throwsA(isA<TypeError>()));
    expect(parents.get(5)?.comments, 'original');
    expect(User.getFromBox(17), isNull);
    expect(BookingItem.getFromBox(23), isNull);
  });

  test('a failed child write is repairable and a successful POST keeps its server ID', () async {
    final parents = Hive.box<Booking>(Booking.boxName);
    await parents.put(5, Booking(id: 5, comments: 'original'));
    await Hive.box<BookingItem>(BookingItem.boxName).close();
    final client = MockClient((_) async => http.Response(jsonEncode(bookingResponse()), 200));
    await http.runWithClient(() async {
      await expectLater(Booking.getById(5), throwsA(isA<HiveError>()));
      expect(parents.get(5), isNull);

      final draft = Booking();
      expect(await draft.post([]), same(draft));
      expect(draft.id, 5);
      expect(draft.bookingItems().single.id, 23);
      expect(parents.get(5), isNull);

      await Hive.openBox<BookingItem>(BookingItem.boxName);
      final fetched = await Booking.getById(5);
      expect(fetched?.bookingItemsIds, [23]);
      expect(parents.get(5)?.comments, 'from server');
    }, () => client);
  });

  for (final switchAccount in [false, true]) {
    final transition = switchAccount ? 'switching accounts' : 'logout';
    test('a delayed booking reply is discarded after $transition', () async {
      final started = Completer<void>();
      final reply = Completer<http.Response>();
      final client = MockClient((_) {
        started.complete();
        return reply.future;
      });
      await Hive.box<Review>(Review.boxName).put(11, Review(id: 11, bookingId: 5));
      final pending = http.runWithClient(() => Booking.getById(5), () => client);
      await started.future;
      if (switchAccount) {
        await Session.start(User(id: 4), accessToken: 'replacement');
      } else {
        await Session.clear();
      }
      final discarded = expectLater(pending, throwsA(isA<ApiException>()));
      reply.complete(http.Response(jsonEncode(bookingResponse()), 200));
      await discarded;
      expect(Booking.getFromBox(5), isNull);
      expect(BookingItem.getFromBox(23), isNull);
      expect(User.getFromBox(17), isNull);
      expect(Hive.box<Review>(Review.boxName).isEmpty, true);
      expect(await Session.userId(), switchAccount ? 4 : null);
    });
  }

  test('delayed room and notification responses cannot repopulate boxes after logout', () async {
    final started = Completer<void>();
    final reply = Completer<void>();
    final roomPayload = {
      'attributes': {'id': 5},
      'relationships': {
        'users': {'data': [{'attributes': {'id': 17}}]},
        'messages': {'data': [{'attributes': {'id': 23, 'room_id': 5}}]},
      },
    };
    var requests = 0;
    final client = MockClient((request) async {
      if (++requests == 3) started.complete();
      await reply.future;
      return http.Response(jsonEncode({
        'data': request.url.path.contains('message-rooms') ? roomPayload : {'attributes': {'id': 6}},
      }), 200);
    });
    final pending = http.runWithClient(() => Future.wait([
      MessageRoom.getAll(1),
      MessageRoom.createFor(1, User(id: 17)),
      Notification.getAll(1),
    ]), () => client);
    final discarded = expectLater(pending, throwsA(isA<ApiException>()));
    await started.future;
    await Session.clear();
    reply.complete();
    await discarded;
    expect(Hive.box<MessageRoom>(MessageRoom.boxName).isEmpty, true);
    expect(Hive.box<Message>(Message.boxName).isEmpty, true);
    expect(Hive.box<User>(User.boxName).isEmpty, true);
    expect(Hive.box<Notification>(Notification.boxName).isEmpty, true);
  });

  test('delayed card list and delete cannot change cards of the next account', () async {
    final started = Completer<void>();
    final reply = Completer<void>();
    var requests = 0;
    final client = MockClient((request) async {
      if (++requests == 2) started.complete();
      await reply.future;
      if (request.method == 'DELETE') return http.Response('', 204);
      return http.Response(jsonEncode({
        'data': [{'attributes': {'id': 6, 'user_id': 3, 'business_id': 1}}],
      }), 200);
    });
    final pending = http.runWithClient(() => Future.wait([
      PaymentMethod.getAll(1),
      PaymentMethod(id: 5).remove(),
    ]), () => client);
    final discarded = expectLater(pending, throwsA(isA<ApiException>()));
    await started.future;
    await Session.start(User(id: 4), accessToken: 'replacement');
    final box = Hive.box<PaymentMethod>(PaymentMethod.boxName);
    await box.put(5, PaymentMethod(id: 5, businessId: 1, userId: 4));
    reply.complete();
    await discarded;
    expect(box.get(5)?.userId, 4);
    expect(box.get(6), isNull);
  });

  Future<MessageRoom> cacheUnreadRoom(int userId) async {
    final room = MessageRoom(id: 5, messages: [23]);
    await Hive.box<MessageRoom>(MessageRoom.boxName).put(5, room);
    await Hive.box<Message>(Message.boxName).put(23, Message(id: 23, roomId: 5, status: 1));
    await Hive.box<User>(User.boxName).put(userId, User(id: userId, unreadRooms: 1));
    return room;
  }

  test('opening a cached room offline marks it read locally', () async {
    final room = await cacheUnreadRoom(3);
    await http.runWithClient(
        () => expectLater(room.markAsRead(), throwsA(isA<ApiException>())),
        () => MockClient((_) async => throw http.ClientException('offline')));

    expect(room.unreads(), 0);
    expect((await Session.currentUser())?.unreadRooms, 0);
  });

  for (final switchAccount in [false, true]) {
    final transition = switchAccount ? 'account switch' : 'logout';
    test('a delayed room read acknowledgement cannot change cache after $transition', () async {
      final room = await cacheUnreadRoom(3);
      final started = Completer<void>();
      final response = Completer<http.Response>();
      final pending = http.runWithClient(() => room.markAsRead(), () => MockClient((_) {
            started.complete();
            return response.future;
          }));
      final finished = switchAccount ? pending : expectLater(pending, throwsA(isA<ApiException>()));
      await started.future;
      final localReads = (room.unreads(), (await Session.currentUser())?.unreadRooms);
      if (switchAccount) {
        await Session.start(User(id: 4), accessToken: 'replacement');
        await cacheUnreadRoom(4);
      } else {
        await Session.clear();
      }
      response.complete(switchAccount ? http.Response('{}', 200) : http.Response('Unavailable', 503));
      await finished;
      expect(localReads, (0, 0));
      expect(Message.getFromBox(23)?.status, switchAccount ? 1 : null);
      expect((await Session.currentUser())?.unreadRooms, switchAccount ? 1 : null);
    });
  }

  test('switching accounts before acknowledgement sends no read with the new token', () async {
    final room = await cacheUnreadRoom(3);
    late Future<void> switching;
    var requests = 0;
    await http.runWithClient(
        () => expectLater(
            room.markAsRead(onLocalRead: () {
              switching = Session.start(User(id: 4, unreadRooms: 1), accessToken: 'replacement');
            }),
            throwsA(isA<ApiException>())),
        () => MockClient((_) async {
              requests++;
              return http.Response('{}', 200);
            }));
    await switching;
    expect(requests, 0);
    expect(Message.getFromBox(23), isNull);
    expect((await Session.currentUser())?.unreadRooms, 1);
  });

  test('a read marker from an old screen cannot change the new account', () async {
    final notifications = Hive.box<Notification>(Notification.boxName);
    final original = Notification(id: 7);
    await notifications.put(7, original);
    await Session.start(User(id: 4, unreadNotifications: 1), accessToken: 'replacement');
    final current = Notification(id: 7);
    await notifications.put(7, current);

    await original.markAsRead();
    expect(notifications.get(7), same(current));
    expect(current.isRead, false);
    expect((await Session.currentUser())?.unreadNotifications, 1);

    await current.markAsRead();
    expect(current.isRead, true);
    expect((await Session.currentUser())?.unreadNotifications, 0);
  });

  test('logout waits for a cache write that already started and clears it', () async {
    final started = Completer<void>();
    final resume = Completer<void>();
    final pending = Session.writePrivateCache(Session.cacheGeneration, () async {
      started.complete();
      await resume.future;
      await Hive.box<Booking>(Booking.boxName).put(5, Booking(id: 5));
    });
    final discarded = expectLater(pending, throwsA(isA<ApiException>()));
    await started.future;
    final clearing = Session.clear();
    resume.complete();
    await discarded;
    await clearing;
    expect(Booking.getFromBox(5), isNull);
  });

  test('the server says where the payment for a booking stands', () {
    for (final (name, state) in [
      ('cash', PaymentState.cash),
      ('unpaid', PaymentState.unpaid),
      ('processing', PaymentState.processing),
      ('paid', PaymentState.paid),
      ('refund_pending', PaymentState.refundPending),
      ('refunded', PaymentState.refunded),
      ('refund_failed', PaymentState.refundFailed),
      ('not_charged', PaymentState.notCharged),
      // Of an older cache, or a newer server: nobody is asked to pay on a guess.
      (null, PaymentState.unknown),
      ('something_new', PaymentState.unknown),
    ]) {
      expect(Booking().fromJson({'id': 5, 'payment_state': name}).paymentState(), state);
    }
  });

  test('logout revokes the token and forgets the customer', () async {
    final users = await Hive.openBox<User>(User.boxName);
    await users.put(3, User(id: 3, fullName: 'Jane Doe'));
    final requests = <http.Request>[];

    await http.runWithClient(
        AuthService.signOut,
        () => MockClient((request) async {
              requests.add(request);
              return http.Response('{}', 200);
            }));

    expect(requests.single.url.path, endsWith('users/logout'));
    expect(requests.single.headers['Authorization'], 'Bearer token');
    expect(jsonDecode(requests.single.body), {'device_token': 'device'});
    expect(users.isEmpty, true);
    expect(await Session.fullName(), null);
    // The push token belongs to the device, not to the customer.
    expect(await Session.deviceToken(), 'device');
  });

  for (final failure in {
    'rejects the token': (http.Request r) async => http.Response('Unauthorized', 401),
    'is unreachable': (http.Request r) async => throw http.ClientException('offline'),
  }.entries) {
    test('logout ends the local session when the server ${failure.key}', () async {
      await http.runWithClient(AuthService.signOut, () => MockClient(failure.value));

      expect(await Session.isLoggedIn(), false);
      expect(await Session.userId(), null);
    });
  }
}
