import 'dart:async';
import 'dart:convert';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/image.dart';
import 'package:corebase/models/message.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/notification.dart' as app;
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/transaction.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/routes.dart';
import 'package:corebase/screens/authorization/login_screen.dart';
import 'package:corebase/screens/chat/chat_list.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/screens/home/booking_calendar_screen.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/venues_list_screen.dart';
import 'package:corebase/screens/notifications/notifications_list.dart';
import 'package:corebase/screens/settings/bookings_screen.dart';
import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/booking_slots.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/navigation_service.dart';
import 'package:corebase/utils/optional_permission.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart'
    show AndroidFlutterLocalNotificationsPlugin;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:table_calendar/table_calendar.dart';
import 'package:timezone/data/latest_all.dart' as tz;
import 'package:visibility_detector/visibility_detector.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

import 'fake_web_view.dart';

const _myId = 3;
const _employeeId = 7;

Map<String, dynamic> _record(String type, Map<String, dynamic> attributes,
        [Map<String, List<dynamic>> related = const {}]) =>
    {
      'type': type,
      'attributes': attributes,
      'relationships': {
        for (final entry in related.entries) entry.key: {'data': entry.value}
      },
    };

final _haircut = _record('service', {
  'id': 10,
  'business_id': 1,
  'display_name': 'Haircut',
  'price_in_cents': 2500,
  'duration_in_minutes': 30,
});
final _employee = _record(
    'user', {'id': _employeeId, 'full_name': 'Mary Major', 'email': 'mary@example.com'}, {
  'services': [_haircut]
});
final _customer = _record('user', {
  'id': _myId,
  'full_name': 'Jane Doe',
  'phone_number': '+15550100',
  'is_phone_verified': true,
});
final _business = _record('business', {
  'id': 1,
  'display_name': 'Salon',
  'currency_symbol': '\$',
  'stripe_account_id': 'acct_1',
  'is_card_payments_available': true,
}, {
  'venues': [
    _record('venue', {
      'id': 2,
      'business_id': 1,
      'display_name': 'Main street',
      'address1': '1 Main street',
      'timezone_name': 'UTC',
    })
  ]
});

/// Answers like the API does. [overrides] go first.
class _Server {
  final Map<String, FutureOr<http.Response> Function(http.Request)> overrides;
  final requests = <http.Request>[];

  _Server([this.overrides = const {}]);

  static http.Response json(dynamic body) => http.Response(jsonEncode(body), 200);

  Iterable<http.Request> sent(String method, String path) =>
      requests.where((r) => r.method == method && r.url.path.endsWith(path));

  Future<http.Response> call(http.Request request) async {
    requests.add(request);
    final path = request.url.path.replaceFirst('/api/v1/', '').replaceFirst(RegExp(r'/$'), '');
    final override = overrides['${request.method} $path'];
    if (override != null) return override(request);
    return switch ('${request.method} $path') {
      'GET businesses/1' => json({'data': _business}),
      'GET services' => json({'data': [_haircut]}),
      'GET services/10' => json({
          'data': {
            ..._haircut,
            'relationships': {
              'employees': {
                'data': [_employee]
              }
            }
          }
        }),
      'GET users' => json({
          'data': request.url.query.contains('is_employee') ? [_employee] : []
        }),
      'GET users/$_myId' => json({'data': _customer}),
      'GET users/$_employeeId' => json({'data': _employee}),
      _ => json({'data': []}),
    };
  }
}

Future<void> _openBox<T>(String name, TypeAdapter<T> adapter) async {
  if (!Hive.isAdapterRegistered(adapter.typeId)) Hive.registerAdapter<T>(adapter);
  // In memory: file access never completes inside a widget test.
  await Hive.openBox<T>(name, bytes: Uint8List(0));
}

void main() {
  setUpAll(() {
    tz.initializeTimeZones();
    VisibilityDetectorController.instance.updateInterval = Duration.zero;
  });

  setUp(() async {
    Features.reset();
    FlutterSecureStorage.setMockInitialValues({'access_token': 'token'});
    SharedPreferences.setMockInitialValues({'user_id': _myId, 'user_full_name': 'Jane Doe'});
    await _openBox(Booking.boxName, BookingAdapter());
    await _openBox(BookingItem.boxName, BookingItemAdapter());
    await _openBox(Business.boxName, BusinessAdapter());
    await _openBox(ImageObject.boxName, ImageObjectAdapter());
    await _openBox(Review.boxName, ReviewAdapter());
    await _openBox(Service.boxName, ServiceAdapter());
    await _openBox(User.boxName, UserAdapter());
    await _openBox(Venue.boxName, VenueAdapter());
    await _openBox(PaymentMethod.boxName, PaymentMethodAdapter());
    await _openBox(Transaction.boxName, TransactionAdapter());
    await _openBox(Message.boxName, MessageAdapter());
    await _openBox(MessageRoom.boxName, MessageRoomAdapter());
    await _openBox(app.Notification.boxName, app.NotificationAdapter());
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    // Location and notification permissions are denied.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('flutter.baseflow.com/permissions/methods'),
        (call) async => <int, int>{});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('dexterous.com/flutter/local_notifications'),
        (call) async => switch (call.method) {
              'initialize' => true,
              'requestNotificationsPermission' => false,
              _ => null,
            });
  });

  tearDown(Hive.close);

  testWidgets('a permanent search offers clear only when there is text', (tester) async {
    final queries = <String>[];
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SearchField(onChanged: queries.add))));
    expect(find.byType(IconButton), findsNothing);
    await tester.enterText(find.byType(TextField), 'Mary');
    await tester.pump();
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pump();
    expect(queries, ['Mary', '']);
    expect(find.byType(IconButton), findsNothing);
  });

  /// Opens [home] in a tab and runs [body] against [server].
  void screenTest(String name, _Server server, Widget home,
          Future<void> Function(WidgetTester tester) body, {VoidCallback? beforeMount}) =>
      testWidgets(name, (tester) async {
        tester.view
          ..physicalSize = const Size(500, 1800)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await http.runWithClient(() async {
          beforeMount?.call();
          await tester.pumpWidget(MaterialApp(
            home: Scaffold(
              body: ProgressHUD(
                  child: TabNavigator(navigatorKey: GlobalKey<NavigatorState>(), home: home)),
            ),
          ));
          await tester.pumpAndSettle();
          await body(tester);
          // Lets the polling timers go.
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
        }, () => MockClient(server.call));
      });

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).first);
    await tester.tap(find.text(text).first);
    await tester.pumpAndSettle();
  }

  final slotStart = DateTime.now().toUtc().add(const Duration(days: 2)).copyWith(
      hour: 8, minute: 0, second: 0, millisecond: 0, microsecond: 0);
  final slotEnd = slotStart.add(const Duration(minutes: 30));

  final multipleVenues = _Server({
    'GET businesses/1': (_) => _Server.json({
      'data': _record('business', _business['attributes'], {
        'venues': [
          ..._business['relationships']['venues']['data'],
          _record('venue', {'id': 3, 'business_id': 1, 'display_name': 'Salon'}),
        ],
      }),
    }),
  });
  screenTest('venue search distinguishes clearing from closing', multipleVenues,
      const VenuesListScreen(), (tester) async {
    await tester.tap(find.bySemanticsLabel('Search venues'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Salon');
    await tester.pumpAndSettle();
    expect(find.text('Main street'), findsNothing);
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();
    expect(find.text('Main street'), findsOneWidget);
    await tester.tap(find.byTooltip('Close search'));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Search venues'), findsOneWidget);
  });

  screenTest('CB-15 provider-free sign-in explains how to book', _Server({
    'GET features': (_) => _Server.json({'data': {
      'email': false, 'sms': false, 'apple_sign_in': false,
      'google_sign_in': false, 'facebook_sign_in': false,
    }}),
  }), const LoginScreen(), (tester) async {
    expect(find.text('Customer sign-in is unavailable. Contact the business to book.'), findsOneWidget);
    expect(find.text('Login with Apple'), findsNothing);
  });

  test('CB-15 Apple sign-in requires local settings and honours discovery on older servers', () async {
    expect(AppConfig.hasAppleConfiguration(
        ios: true, android: false, nativeEnabled: false, serviceId: ''), isFalse);
    expect(AppConfig.hasAppleConfiguration(
        ios: true, android: false, nativeEnabled: true, serviceId: ''), isTrue);
    expect(AppConfig.hasAppleConfiguration(
        ios: false, android: true, nativeEnabled: false, serviceId: 'com.example.corebase.web'), isTrue);
    for (final (flag, expected) in [(null, true), (true, true), (false, false)]) {
      await http.runWithClient(Features.load, () => MockClient((_) async => _Server.json({
        'data': {if (flag != null) 'apple_sign_in': flag},
      })));
      expect(Features.socialSignIn('apple', configuredLocally: true), expected);
      expect(Features.socialSignIn('apple', configuredLocally: false), isFalse);
    }
  });

  final booked = {
    'id': 50,
    'business_id': 1,
    'venue_id': 2,
    'customer_id': _myId,
    'payment_method_type': 'cash',
    'payment_state': 'cash',
    'amount_in_cents': 2500,
    'start_at': slotStart.toIso8601String(),
    'end_at': slotEnd.toIso8601String(),
  };
  final bookedItem = _record('booking_item', {
    'id': 60,
    'booking_id': 50,
    'service_id': 10,
    'employee_id': _employeeId,
    'duration_in_minutes': 30,
  });

  final bookingServer = _Server({
    'GET bookings/get/available': (_) => _Server.json({
          'data': [
            {
              'date': slotStart.toIso8601String().substring(0, 10),
              'venues': {
                '2': {
                  'venueHasAvailableEmployee': true,
                  'employee': {
                    'employeeHasAvailableTimeframes': true,
                    '$_employeeId': {
                      'services': [10],
                      'availableTimes': [
                        {
                          'startAt': slotStart.toIso8601String(),
                          'endAt': slotEnd.toIso8601String(),
                          'userId': _employeeId,
                        }
                      ],
                    },
                  },
                },
              },
            }
          ]
        }),
    'POST bookings': (_) => _Server.json({
          'data': _record('booking', booked),
          'included': [bookedItem],
        }),
  });

  final pendingPermission = Completer<bool>();
  const permissions = MethodChannel('corebase.test/optional-permissions');
  late Future<bool> permissionRequest;
  var prompted = false;
  screenTest('CB-13 the catalogue completes while a native permission callback never answers',
      _Server(), const VenuesListScreen(), (tester) async {
    expect(prompted, isTrue);
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Book a service by date'), findsOneWidget);
    expect(find.text('Haircut'), findsWidgets);
    await tester.pump(const Duration(seconds: 30));
    expect(await permissionRequest, isFalse);
    expect(await OptionalPermission.request(() async {
      fail('A second native prompt must not start while the first is unresolved');
    }), isFalse);
    expect(find.text('Book a service by date'), findsOneWidget);
    pendingPermission.complete(false); // Release the native claim for later tests.
    await tester.pump();
  }, beforeMount: () {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        permissions, (_) {
      prompted = true;
      return pendingPermission.future;
    });
    permissionRequest =
        OptionalPermission.request(() async => await permissions.invokeMethod<bool>('request') == true);
  });

  for (final (quote, accept) in [(3900, false), (1250, true)]) {
    final submitted = <int>[];
    final server = _Server({
      ...bookingServer.overrides,
      'POST bookings': (request) {
        final cents = jsonDecode(request.body)['data']['attributes']['amount_in_cents'] as int;
        submitted.add(cents);
        if (cents != quote) {
          return http.Response(jsonEncode({
            'code': 'booking_price_changed',
            'error': 'The booking price changed',
            'quote': {'amount_in_cents': quote, 'currency_code': 'usd'},
          }), 409);
        }
        return _Server.json({
          'data': _record('booking', {...booked, 'amount_in_cents': quote}),
          'included': [bookedItem],
        });
      },
    });
    screenTest('CB-04 cash quote ${accept ? 'confirmed' : 'declined'}', server,
        const VenuesListScreen(), (tester) async {
      await tap(tester, 'Book a service by date');
      await tap(tester, '+ Select a service');
      await tap(tester, 'Haircut');
      await tap(tester, 'Save');
      await tap(tester, 'Select');
      await tap(tester, '08:00 - 08:30');
      await tap(tester, 'Save');
      await tap(tester, 'Select');
      await tap(tester, 'Pay with Cash');
      await tap(tester, 'Proceed');
      await tap(tester, 'Finalize Booking');
      expect(submitted, [2500]);
      expect(find.text('Done!'), findsNothing);
      expect(find.textContaining('The new total is'), findsOneWidget);
      final price = '\$${(quote / 100).toStringAsFixed(2)}';
      expect(find.text('Confirm $price'), findsOneWidget);
      await tap(tester, accept ? 'Confirm $price' : 'Cancel');
      expect(submitted, accept ? [2500, quote] : [2500]);
      expect(find.text('Done!'), accept ? findsOneWidget : findsNothing);
    });
  }

  screenTest('a customer books a service and pays with cash', bookingServer,
      const VenuesListScreen(), (tester) async {
    // The only venue is opened right away.
    await tap(tester, 'Book a service by date');
    await tap(tester, 'Proceed');
    expect(find.text('Please select services first'), findsWidgets);

    await tap(tester, '+ Select a service');
    await tap(tester, 'Haircut');
    await tap(tester, 'Save');
    expect(find.text('Services: (1)'), findsOneWidget);

    await tap(tester, 'Select');
    await tap(tester, '08:00 - 08:30');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, 'Pay with Cash');
    await tap(tester, 'Proceed');
    expect(find.text('Review Booking'), findsOneWidget);

    await tap(tester, 'Finalize Booking');
    expect(find.text('Done!'), findsOneWidget);
    final body = jsonDecode(bookingServer.sent('POST', 'bookings/').single.body)['data'];
    expect(DateTime.parse(body['attributes']['start_at']).toUtc(), slotStart);
    expect(body['attributes']['amount_in_cents'], 2500);
    expect(body['booking_items'].single['data']['attributes']['employee_id'], _employeeId);

    await tap(tester, 'Close');
    expect(NavigationService.selectedTab.value, NavigationService.bookingsTab);
    expect(find.text('Book a service by date'), findsOneWidget);
  });

  final byCard = {
    ...booked,
    'payment_method_type': 'card',
    'payment_method_id': 9,
    'payment_state': 'unpaid',
  };
  final bookedByCard = _record('booking', byCard);
  bool cardBookingCancelled = false;
  final cardServer = _Server({
    ...bookingServer.overrides,
    'POST bookings': (_) {
      cardBookingCancelled = false;
      return _Server.json({'data': bookedByCard, 'included': [bookedItem]});
    },
    'GET payment-methods': (_) => _Server.json({
          'data': [
            _record('payment_method',
                {'id': 9, 'last_digits': '4242', 'stripe_payment_method_id': 'pm_1'})
          ]
        }),
    'POST payment-methods/9/stripe-create-payment-intent': (_) =>
        http.Response('{"error":"Card declined"}', 400),
    'GET bookings/50': (_) => _Server.json({
          'data': cardBookingCancelled
              ? _record('booking', {...byCard, 'cancelled_at': slotStart.toIso8601String()})
              : bookedByCard,
          'included': [bookedItem],
        }),
    'DELETE bookings/50': (_) {
      cardBookingCancelled = true;
      return http.Response('', 204);
    },
  });
  screenTest('a failed payment keeps the booking until it is cancelled', cardServer,
      const VenuesListScreen(), (tester) async {
    Future<void> finalize() async {
      // Lets earlier messages go, which cover the bottom of the screen.
      for (var i = 0; i < 3; i++) {
        await tester.pump(const Duration(seconds: 5));
        await tester.pumpAndSettle();
      }
      await tap(tester, 'Finalize Booking');
      expect(find.text('Not paid yet'), findsOneWidget);
    }

    await tap(tester, 'Book a service by date');
    await tap(tester, '+ Select a service');
    await tap(tester, 'Haircut');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, '08:00 - 08:30');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, '4242');
    await tap(tester, 'Proceed');
    await finalize();
    expect(cardServer.sent('POST', 'bookings/'), hasLength(1));

    // Paying again must not book the slot twice.
    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await tester.pumpAndSettle();
    await finalize();
    expect(cardServer.sent('POST', 'bookings/'), hasLength(1));

    // Once cancelled there is nothing left to pay for, so it is booked anew.
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await tap(tester, 'Cancel Booking');
    await finalize();
    expect(cardServer.sent('POST', 'bookings/'), hasLength(2));
  });

  final unverified = _Server({
    'GET users/$_myId': (_) => _Server.json({
          'data': _record('user', {'id': _myId, 'full_name': 'Jane Doe'})
        }),
  });
  screenTest('booking asks for a phone number first', unverified, const VenuesListScreen(),
      (tester) async {
    await tap(tester, 'Book a service by date');
    expect(find.text('Booking'), findsNothing);
    expect(find.byType(TextField), findsWidgets);
  });

  screenTest('services and employees lead to each other', _Server(), const VenuesListScreen(),
      (tester) async {
    await tap(tester, 'Haircut');
    expect(find.text('30 min'), findsOneWidget);
    await tap(tester, 'Mary Major');
    expect(find.text('About Me'), findsOneWidget);
    expect(find.text('No reviews yet...'), findsOneWidget);
  });

  var isCancelled = false;
  final myBookings = _Server({
    'GET bookings': (_) => _Server.json({
          'data': [
            _record('booking', {
              ...booked,
              if (isCancelled) 'cancelled_at': slotStart.toIso8601String(),
            })
          ],
          'included': [bookedItem, _employee, _haircut],
        }),
    'GET bookings/50': (_) =>
        _Server.json({'data': _record('booking', booked), 'included': [bookedItem]}),
    'DELETE bookings/50': (_) {
      isCancelled = true;
      return http.Response('', 204);
    },
  });
  screenTest('a cancelled booking shows as cancelled in the list', myBookings,
      const BookingsScreen(), (tester) async {
    expect(find.text('Cash on arrival'), findsOneWidget);
    await tap(tester, 'Haircut');
    await tap(tester, 'Cancel Booking');
    expect(find.text('Booking cancelled!'), findsOneWidget);
  });

  final cashReceipt = _record('transaction', {
    'id': 64, 'booking_id': 50, 'payment_method_type': 'cash', 'amount_in_cents': 1600,
  });
  final settledInCash = _record('booking', {
    ...booked, 'payment_method_type': 'card', 'amount_in_cents': 1600,
  });
  final historicalItems = [
    for (final (id, price) in [(60, 0), (61, 1800)])
      _record('booking_item', {...bookedItem['attributes'], 'id': id, 'price_in_cents': price}),
    _haircut, _employee, cashReceipt,
  ];
  screenTest('F09 and CB-09 cash settlement and historical prices agree across history and details',
      _Server({
        'GET bookings': (_) => _Server.json({
          'data': [settledInCash], 'included': historicalItems,
        }),
        'GET bookings/50': (_) => _Server.json({
          'data': settledInCash, 'included': historicalItems,
        }),
      }), const BookingsScreen(), (tester) async {
    await Business.getById(1);
    await tester.pumpAndSettle();
    expect(find.text('Paid in cash'), findsOneWidget);
    expect(find.text('Cash on arrival'), findsNothing);
    await tap(tester, 'Haircut, +1');
    expect(find.text('Paid in cash'), findsOneWidget);
    expect(find.text(r'$0.00'), findsOneWidget);
    expect(find.text(r'$18.00'), findsOneWidget);
    expect(find.text(r'$16.00'), findsWidgets);
    expect(find.text(r'$25.00'), findsNothing);
  });

  var hasExpired = false;
  Map<String, dynamic> awaitingPayment() => {
        ...booked,
        'payment_method_type': 'card',
        'payment_state': hasExpired ? 'not_charged' : 'unpaid',
        'payment_due_at': DateTime(2027, 1, 5, 14, 30).toUtc().toIso8601String(),
        if (hasExpired) 'cancelled_at': slotStart.toIso8601String(),
      };
  final unpaidBookings = _Server({
    'GET bookings': (_) => _Server.json({
          'data': [_record('booking', awaitingPayment())],
          'included': [bookedItem, _employee, _haircut],
        }),
    'GET bookings/50': (_) =>
        _Server.json({'data': _record('booking', awaitingPayment()), 'included': [bookedItem]}),
  });
  screenTest('an unpaid booking says until when it is kept', unpaidBookings, const BookingsScreen(),
      (tester) async {
    hasExpired = false;
    await Hive.box<Business>(Business.boxName).put(1, Business(id: 1, isCardPaymentsAvailable: true));
    await tap(tester, 'Haircut');
    expect(find.textContaining('We keep your time until January 5, 14:30'), findsOneWidget);
    expect(find.text('Pay by card'), findsOneWidget);
  });
  screenTest('an unpaid booking with no available payment method directs customers to the business',
      unpaidBookings, const BookingsScreen(), (tester) async {
    hasExpired = false;
    await Hive.box<Business>(Business.boxName).put(1, Business(id: 1, isCashPaymentsAvailable: false));
    await tap(tester, 'Haircut');
    expect(find.textContaining('Please contact the business.'), findsOneWidget);
    expect(find.text('Pay by card'), findsNothing);
    expect(find.text('Pay in cash on arrival'), findsNothing);
  });
  screenTest('a booking that was not paid in time says so', unpaidBookings, const BookingsScreen(),
      (tester) async {
    hasExpired = true;
    await tap(tester, 'Haircut');
    expect(find.textContaining('it was not paid in time'), findsOneWidget);
    expect(find.text('Pay by card'), findsNothing);
  });

  final offline = _Server({'GET bookings': (_) => http.Response('Bad gateway', 502)});
  screenTest('bookings that fail to load can be retried', offline, const BookingsScreen(),
      (tester) async {
    expect(find.text('No upcoming bookings'), findsNothing);
    final before = offline.sent('GET', 'bookings').length;
    await tap(tester, 'Try again');
    expect(offline.sent('GET', 'bookings').length, greaterThan(before));
  });

  var sendFails = true;
  Completer<http.Response>? pendingPoll;
  final chatServer = _Server({
    'GET messages': (request) {
      if (request.url.queryParameters.containsKey('after_id')) {
        return (pendingPoll ??= Completer<http.Response>()).future;
      }
      return _Server.json({
        'data': [
          _record('message', {'id': 1, 'user_id': _employeeId, 'message_body': 'Hello Jane'})
        ],
      });
    },
    'GET message-rooms': (_) => _Server.json({
          'data': [
            _record('message_room', {
              'id': 5
            }, {
              'users': [_customer, _employee],
              'messages': [
                _record('message', {
                  'id': 1,
                  'room_id': 5,
                  'user_id': _employeeId,
                  'status': 0,
                  'message_body': 'Hello Jane',
                  'created_at': '2026-01-01T10:00:00Z',
                })
              ],
            })
          ]
        }),
    'POST messages': (_) => sendFails
        ? http.Response('{"error":"Try later"}', 500)
        : _Server.json({
            'data': _record('message', {
              'id': 2,
              'room_id': 5,
              'user_id': _myId,
              'message_body': 'Hi Mary',
              'created_at': '2026-01-01T10:01:00Z',
            })
          }),
  });
  screenTest('chat: unread rooms, and messages that fail to send', chatServer,
      const ChatListScreen(), (tester) async {
    expect(find.byType(UnreadDot), findsOneWidget);
    await tap(tester, 'Mary Major');

    Future<void> send() async {
      await tester.enterText(find.byType(TextField).last, 'Hi Mary');
      await tester.testTextInput.receiveAction(TextInputAction.send);
      await tester.pumpAndSettle();
      final button = find.byTooltip('Send');
      if (button.evaluate().isNotEmpty) {
        await tester.tap(button);
        await tester.pumpAndSettle();
      }
    }

    await send();
    expect(find.text('Try later'), findsOneWidget);
    expect(find.textContaining('Hi Mary', findRichText: true), findsWidgets);
    expect(chatServer.sent('POST', 'messages/'), hasLength(1));

    sendFails = false;
    // Lets the error message go, which covers the input.
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await send();
    expect(chatServer.sent('POST', 'messages/'), hasLength(2));

    await tester.pump(const Duration(seconds: 10));
    final reads = chatServer.sent('GET', 'messages').toList();
    expect(reads.first.url.queryParameters, containsPair('page_size', '50'));
    expect(reads.last.url.queryParameters, containsPair('after_id', '1'));
    // Sending ID 2 did not skip messages in flight, and the next tick cannot
    // start a second request while this one is still waiting for its reply.
    await tester.pump(const Duration(seconds: 10));
    expect(chatServer.sent('GET', 'messages'), hasLength(reads.length));
    pendingPoll!.complete(_Server.json({'data': []}));
    await tester.pumpAndSettle();
  });

  final notifications = _Server({
    'GET notifications': (_) => _Server.json({
          'data': [
            for (final (id, title) in [(1, 'Older'), (2, 'Newer')])
              _record('notification', {
                'id': id,
                'push_title': title,
                'created_at': '2026-01-0${id}T10:00:00Z',
              })
          ]
        }),
    'GET notifications/2': (_) => _Server.json({
          'data': _record('notification',
              {'id': 2, 'email_subject': 'Subject', 'email_body': 'Body', 'is_read': true})
        }),
  });
  screenTest('notifications: newest first, read once opened', notifications,
      const NotificationsListScreen(), (tester) async {
    expect(tester.getTopLeft(find.text('Newer')).dy,
        lessThan(tester.getTopLeft(find.text('Older')).dy));
    expect(find.byType(UnreadDot), findsNWidgets(2));
    await tap(tester, 'Newer');
    expect(find.text('Body'), findsOneWidget);
  });

  final manyBookings = _Server({
    'GET bookings': (request) {
      final query = request.url.queryParameters;
      final size = int.parse(query['page_size']!);
      final skipped = (int.parse(query['page']!) - 1) * size;
      final total = query.containsKey('end_from') ? 120 : 1;
      return _Server.json({
        'data': [
          for (var id = skipped + 1; id <= skipped + size && id <= total; id++)
            _record('booking', {...booked, 'id': total == 1 ? 500 : id})
        ],
        'meta': {'total': total},
      });
    },
  });
  screenTest('bookings are loaded as far as one scrolls', manyBookings, const BookingsScreen(),
      (tester) async {
    Iterable<String?> pages() =>
        manyBookings.sent('GET', 'bookings').map((r) => r.url.queryParameters['page']);
    expect(find.text('Upcoming Bookings (120)', findRichText: true), findsOneWidget);
    expect(find.text('Past Bookings (1)', findRichText: true), findsOneWidget);
    // One page of either list.
    expect(pages(), ['1', '1']);

    for (var i = 0; i < 30 && pages().length < 3; i++) {
      await tester.drag(find.byType(CustomScrollView), const Offset(0, -1500));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
    }
    expect(pages(), ['1', '1', '2']);
  });

  /// Books a haircut, as far as the review of the booking.
  Future<void> review(WidgetTester tester) async {
    await tap(tester, 'Book a service by date');
    await tap(tester, '+ Select a service');
    await tap(tester, 'Haircut');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, '08:00 - 08:30');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, '4242');
    await tap(tester, 'Proceed');
  }

  /// The haircut costs 30 by the time it is booked, not 25. [answers] go first.
  _Server dearerServer(Map<String, dynamic> booking,
          [Map<String, http.Response Function(http.Request)> answers = const {}]) =>
      _Server({
        ...cardServer.overrides,
        for (final request in ['POST bookings', 'GET bookings/50'])
          request: (_) => _Server.json({
                'data': _record('booking', {...booking, 'amount_in_cents': 3000}),
                'included': [bookedItem],
              }),
        'POST payment-methods/9/stripe-create-payment-intent': (_) =>
            _Server.json({'id': 'pi_1', 'client_secret': 'pi_1_secret'}),
        'POST payment-methods/9/stripe-confirm-payment-intent': (_) =>
            _Server.json({'id': 'pi_1', 'status': 'succeeded'}),
        ...answers,
      });
  const createIntent = 'payment-methods/9/stripe-create-payment-intent';

  final refusedPrice = dearerServer(byCard);
  screenTest('a new price is not charged when the customer does not agree', refusedPrice,
      const VenuesListScreen(), (tester) async {
    await review(tester);
    expect(find.text('\$25.00'), findsWidgets);
    await tap(tester, 'Finalize Booking');
    expect(find.textContaining('costs \$30.00 instead of \$25.00'), findsOneWidget);
    await tap(tester, 'Cancel');
    expect(refusedPrice.sent('POST', createIntent), isEmpty);
    // The booking is there, with its price, and can still be paid.
    expect(find.text('Not paid yet'), findsOneWidget);
    expect(find.text('\$30.00'), findsWidgets);
    await tap(tester, 'Pay by card');
    expect(jsonDecode(refusedPrice.sent('POST', createIntent).single.body)['amount_in_cents'], 3000);
  });

  final agreedPrice = dearerServer(byCard);
  screenTest('a new price is charged once the customer agrees', agreedPrice,
      const VenuesListScreen(), (tester) async {
    await review(tester);
    await tap(tester, 'Finalize Booking');
    await tap(tester, 'Pay \$30.00');
    expect(jsonDecode(agreedPrice.sent('POST', createIntent).single.body)['amount_in_cents'], 3000);
    // Charged at once: the bank has nothing to ask.
    expect(agreedPrice.sent('POST', 'stripe-confirm-payment-intent'), hasLength(1));
    expect(find.text('Done!'), findsOneWidget);
  });

  // Somebody chose cash for the booking after the first attempt to pay for it.
  final cashMeanwhile = _Server({
    ...cardServer.overrides,
    'GET bookings/50': (_) => _Server.json({
          'data': _record('booking', booked),
          'included': [bookedItem],
        }),
  });
  screenTest('a booking that is paid in cash by now is not charged', cashMeanwhile,
      const VenuesListScreen(), (tester) async {
    await review(tester);
    await tap(tester, 'Finalize Booking');
    expect(cashMeanwhile.sent('POST', createIntent), hasLength(1));
    expect(find.text('Cash on arrival'), findsOneWidget);

    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await tester.pumpAndSettle();
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    }
    await tap(tester, 'Finalize Booking');
    expect(find.text('Done!'), findsOneWidget);
    expect(cashMeanwhile.sent('POST', 'bookings/'), hasLength(1));
    expect(cashMeanwhile.sent('POST', createIntent), hasLength(1));
  });

  final cardOnly = _record('business', {
    ..._business['attributes'],
    'is_cash_payments_available': false,
  }, {
    'venues': _business['relationships']['venues']['data'],
  });
  screenTest(
      'cash is not offered where the business does not take it',
      _Server({...cardServer.overrides, 'GET businesses/1': (_) => _Server.json({'data': cardOnly})}),
      const VenuesListScreen(), (tester) async {
    await tap(tester, 'Book a service by date');
    await tap(tester, '+ Select a service');
    await tap(tester, 'Haircut');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    await tap(tester, '08:00 - 08:30');
    await tap(tester, 'Save');
    await tap(tester, 'Select');
    expect(find.text('Pay with Cash'), findsNothing);
    await tap(tester, '4242');
    await tap(tester, 'Proceed');
    await tap(tester, 'Finalize Booking');
    expect(find.text('Not paid yet'), findsOneWidget);
    expect(find.text('Pay by card'), findsOneWidget);
    expect(find.text('Pay in cash on arrival'), findsNothing);
  });

  var refund = 'refund_failed';
  Map<String, dynamic> refundedBooking() => _record('booking', {...byCard, 'payment_state': refund});
  final refundServer = _Server({
    'GET bookings': (request) => _Server.json({
          'data': [if (request.url.queryParameters.containsKey('end_from')) refundedBooking()],
          'included': [bookedItem],
          'meta': {'total': 1},
        }),
    'GET bookings/50': (_) => _Server.json({
          'data': refundedBooking(),
          'included': [bookedItem],
        }),
    'DELETE bookings/50': (_) {
      refund = 'refunded';
      return http.Response('', 204);
    },
  });
  screenTest('a refund that failed is shown and can be tried again', refundServer,
      const BookingsScreen(), (tester) async {
    await tap(tester, 'The refund failed');
    expect(find.text('Pay by card'), findsNothing);
    await tap(tester, 'Try the refund again');
    expect(find.text('Payment Refunded'), findsOneWidget);
    expect(find.text('Payment Successful!'), findsNothing);
  });

  final unpaid = _record(
      'booking', {...booked, 'payment_method_type': 'card', 'payment_state': 'unpaid'});
  var isCash = false;
  final unpaidServer = _Server({
    'GET bookings': (request) => _Server.json({
          'data': [if (request.url.queryParameters.containsKey('end_from')) unpaid],
          'included': [bookedItem],
          'meta': {'total': 1},
        }),
    'GET bookings/50': (_) => _Server.json({
          'data': isCash ? _record('booking', booked) : unpaid,
          'included': [bookedItem],
        }),
    'PUT bookings/50': (request) {
      isCash = true;
      return _Server.json({'data': _record('booking', booked)});
    },
  });
  screenTest('an unpaid booking can be paid in cash instead', unpaidServer, const BookingsScreen(),
      (tester) async {
    await tap(tester, 'Not paid yet');
    await tap(tester, 'Pay in cash on arrival');
    expect(jsonDecode(unpaidServer.sent('PUT', 'bookings/50').single.body), {
      'data': {
        'attributes': {'payment_method_type': 'cash'}
      }
    });
    expect(find.text('Cash on arrival'), findsOneWidget);
    expect(find.text('Not paid yet'), findsNothing);
  });

  screenTest(
      'only the ways to sign in that the server has are offered',
      _Server({
        'GET features': (_) => _Server.json({
              'data': {'sms': false, 'email': true}
            }),
      }),
      const LoginScreen(), (tester) async {
    expect(find.text('Login with Email'), findsOneWidget);
    expect(find.text('Phone'), findsNothing);
  });

  http.Response features(Map<String, dynamic> data) => _Server.json({'data': data});
  final sendsNothing = {'GET features': (http.Request _) => features({'sms': false})};
  // The customer of `unverified` has no phone number.
  final withoutSms = _Server({...unverified.overrides, ...sendsNothing});
  screenTest('booking needs no phone number where no code can be sent', withoutSms,
      const VenuesListScreen(), (tester) async {
    await tap(tester, 'Book a service by date');
    expect(find.text('+ Select a service'), findsOneWidget);
  });

  group('the security check', () {
    late FakeWebViewPlatform page;
    setUp(() => WebViewPlatform.instance = page = FakeWebViewPlatform());

    const secured = {'sms': true, 'security_check': true, 'security_check_page': true};
    _Server server([Map<String, dynamic> known = secured]) => _Server({
          'GET features': (_) => features(known),
          'POST users/phone-login-auth': (_) => _Server.json({}),
        });
    Iterable<dynamic> tokens(_Server server) => server
        .sent('POST', 'users/phone-login-auth')
        .map((request) => jsonDecode(request.body)['turnstile_token']);

    Future<void> enterPhone(WidgetTester tester) async {
      await tester.enterText(find.byType(TextField).last, '2025550143');
      await tester.pumpAndSettle();
      await tap(tester, 'Login with Phone Number');
    }

    final passes = server();
    screenTest('each text message takes a new one', passes, const LoginScreen(), (tester) async {
      await enterPhone(tester);
      expect(find.text('Security check'), findsOneWidget);
      expect(page.loaded.single.path, '/api/v1/security-check');
      expect(tokens(passes), isEmpty);

      page.post('{"token":"first"}');
      // The page may say so twice.
      page.post('{"token":"first"}');
      await tester.pumpAndSettle();
      expect(tokens(passes), ['first']);
      expect(find.text('Resend Code'), findsOneWidget);

      await tester.pump(const Duration(seconds: 60));
      for (var i = 0; i < 60; i++) {
        await tester.pump(const Duration(seconds: 1));
      }
      await tap(tester, 'Resend Code');
      expect(tokens(passes), ['first']);
      page.post('{"token":"second"}');
      await tester.pumpAndSettle();
      expect(tokens(passes), ['first', 'second']);
    });

    final left = server();
    screenTest('sends nothing when it fails or is left', left, const LoginScreen(),
        (tester) async {
      await enterPhone(tester);
      page.post('{"error":"300030"}');
      await tester.pumpAndSettle();
      await tap(tester, 'Try again');
      expect(page.loaded, hasLength(2));
      page.post('not json');
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);

      tester.state<NavigatorState>(find.byType(Navigator).last).pop();
      await tester.pumpAndSettle();
      expect(find.text('Login with Phone Number'), findsOneWidget);
      expect(tokens(left), isEmpty);
    });

    screenTest('leads nowhere else', server(), const LoginScreen(), (tester) async {
      await enterPhone(tester);
      Future<bool> allows(String url, {bool isMainFrame = true}) async =>
          await page.onNavigation(NavigationRequest(url: url, isMainFrame: isMainFrame)) ==
          NavigationDecision.navigate;
      expect(await allows('${page.loaded.single}'), true);
      expect(await allows('https://www.cloudflare.com/privacypolicy/'), false);
      expect(await allows('https://challenges.cloudflare.com/x'), false);
      expect(await allows('https://challenges.cloudflare.com/x', isMainFrame: false), true);
      expect(await allows('about:srcdoc', isMainFrame: false), true);
    });

    final open = server({'sms': true, 'security_check': false, 'security_check_page': false});
    screenTest('is not shown where the server has none', open, const LoginScreen(),
        (tester) async {
      await enterPhone(tester);
      expect(page.loaded, isEmpty);
      expect(tokens(open), [null]);
    });

    screenTest('is needed for the phone login',
        server({'sms': true, 'security_check': true, 'security_check_page': false}),
        const LoginScreen(), (tester) async {
      expect(find.text('Login with Email'), findsOneWidget);
      expect(find.text('Phone'), findsNothing);
    });
  });

  group('the Back button of Android', () {
    /// The whole signed-in app. [body] gets a function that presses Back and returns
    /// whether that left the app.
    void appTest(String name, _Server server,
            Future<void> Function(WidgetTester tester, Future<bool> Function() back) body) =>
        testWidgets(name, (tester) async {
          tester.view
            ..physicalSize = const Size(500, 1800)
            ..devicePixelRatio = 1;
          addTearDown(tester.view.reset);
          var left = false;
          tester.binding.defaultBinaryMessenger
              .setMockMethodCallHandler(SystemChannels.platform, (call) async {
            if (call.method == 'SystemNavigator.pop') left = true;
            return null;
          });
          await http.runWithClient(() async {
            await tester.pumpWidget(MaterialApp(
              navigatorKey: NavigationService.navigatorKey,
              initialRoute: ContainerScreen.routeName,
              routes: rootRoutes,
            ));
            await tester.pumpAndSettle();
            await body(tester, () async {
              left = false;
              await tester.binding.handlePopRoute();
              await tester.pumpAndSettle();
              return left;
            });
            await tester.pumpWidget(const SizedBox());
            await tester.pumpAndSettle();
          }, () => MockClient(server.call));
        });

    appTest('goes back within the visible tab, and leaves from its first screen',
        myBookings, (tester, back) async {
      isCancelled = false;
      await tap(tester, 'Haircut');
      await tap(tester, 'Mary Major');
      expect(find.text('About Me'), findsOneWidget);

      // The other tab has a history of its own.
      NavigationService.selectedTab.value = NavigationService.bookingsTab;
      await tester.pumpAndSettle();
      await tap(tester, 'Haircut');
      expect(find.text('Booking Details'), findsOneWidget);
      expect(await back(), false);
      expect(find.text('Booking Details'), findsNothing);
      expect(await back(), true);

      NavigationService.selectedTab.value = 0;
      await tester.pumpAndSettle();
      expect(find.text('About Me'), findsOneWidget);
      expect(await back(), false);
      expect(find.text('30 min'), findsOneWidget);
      expect(await back(), false);
      expect(find.text('Book a service by date'), findsOneWidget);
      expect(await back(), true);
    });

    appTest('keeps what was picked, as the button on the screen does', bookingServer,
        (tester, back) async {
      await tap(tester, 'Book a service by date');
      await tap(tester, '+ Select a service');
      await tap(tester, 'Haircut');
      expect(await back(), false);
      expect(find.text('Services: (1)'), findsOneWidget);

      await tap(tester, 'Select');
      await tap(tester, '08:00 - 08:30');
      expect(await back(), false);
      expect(find.text('Choose date and time'), findsNothing);

      await tap(tester, 'Select');
      await tap(tester, 'Pay with Cash');
      await tap(tester, 'Proceed');
      await tap(tester, 'Finalize Booking');
      expect(find.text('Done!'), findsOneWidget);
      // Not to the review of a booking that is made.
      expect(await back(), false);
      expect(NavigationService.selectedTab.value, NavigationService.bookingsTab);
    });
  });

  group('venues in other time zones', () {
    // At any moment the date of at least one of them is not that of this device.
    for (final zone in ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      final start = DateTime.now().toUtc().add(const Duration(minutes: 30));
      final server = _Server({
        'GET bookings/get/available': (_) => _Server.json({
              'data': [
                {
                  'date': start.toCustomTimeZone(zone).toIso8601String().substring(0, 10),
                  'venues': {
                    '2': {
                      'venueHasAvailableEmployee': true,
                      'employee': {
                        'employeeHasAvailableTimeframes': true,
                        '$_employeeId': {
                          'services': [10],
                          'availableTimes': [
                            {
                              'startAt': start.toIso8601String(),
                              'endAt': start.add(const Duration(minutes: 40)).toIso8601String(),
                              'userId': _employeeId,
                            }
                          ],
                        },
                      },
                    },
                  },
                }
              ]
            }),
      });
      final service = Service(id: 10, displayName: 'Haircut', durationInMinutes: 30);
      screenTest(
          'the calendar starts today in $zone',
          server,
          Builder(
              builder: (context) => TextButton(
                  onPressed: () => Navigator.pushNamed(context, BookingCalendarScreen.routeName,
                      arguments: BookingCalendarScreenArguments(
                          venue: Venue(id: 2, businessId: 1, timezoneName: zone),
                          services: [service])),
                  child: const Text('Open'))), (tester) async {
        await tap(tester, 'Open');
        final calendar = tester.widget<TableCalendar<dynamic>>(
            find.byWidgetPredicate((widget) => widget is TableCalendar));
        final today = DateTime.now().toCustomTimeZone(zone);
        expect(isSameDay(calendar.firstDay, today), true);
        expect(isSameDay(calendar.currentDay, today), true);
        expect(find.text('Available times:'), findsOneWidget);
      });
    }
  });

  DateTime calendarNow() => TestWidgetsFlutterBinding.instance.clock.now();
  final staggered = _Server({
    'GET bookings/get/available': (_) => _Server.json({
      'data': [
        {
          'date': '2030-05-06',
          'venues': {
            '2': {
              'employee': {
                '$_employeeId': {
                  'services': [10],
                  'availableTimes': [
                    {'startAt': '2030-05-06T08:02Z', 'endAt': '2030-05-06T09:00Z'},
                  ],
                },
              },
            },
          },
        },
      ],
    }),
  });
  final staggeredSelection = BookingSlot(
    DateTime.utc(2030, 5, 6, 8, 15).toCustomTimeZone('UTC'),
    DateTime.utc(2030, 5, 6, 8, 45).toCustomTimeZone('UTC'),
    _employeeId,
  );
  BookingSlot? savedStaggeredSelection;
  screenTest(
      'CB-08 a valid shared-grid choice survives reopening with the selected employee',
      staggered,
      Builder(
        builder: (context) => TextButton(
          onPressed: () async {
            savedStaggeredSelection =
                await Navigator.of(context).push(MaterialPageRoute<BookingSlot>(
              settings: RouteSettings(
                arguments: BookingCalendarScreenArguments(
                  venue: Venue(id: 2, businessId: 1, timezoneName: 'UTC'),
                  services: [Service(id: 10, durationInMinutes: 30)],
                  employee: User(id: _employeeId),
                  selected: staggeredSelection,
                  now: () => DateTime.utc(2030, 5, 6, 8),
                ),
              ),
              builder: (_) => const BookingCalendarScreen(),
            ));
          },
          child: const Text('Reopen calendar'),
        ),
      ), (tester) async {
    await tap(tester, 'Reopen calendar');
    expect(find.text('08:15 - 08:45'), findsOneWidget);
    await tap(tester, 'Save');
    expect(savedStaggeredSelection?.matches(staggeredSelection), isTrue);
    expect(staggered.sent('GET', 'bookings/get/available'), hasLength(1));
  });

  final expiringCalendar = _Server({
    'GET bookings/get/available': (_) {
      final start = calendarNow().toUtc().add(const Duration(seconds: 2));
      return _Server.json({
        'data': [
          for (final instant in [start, start.add(const Duration(days: 1))])
            {
              'date': instant.toIso8601String().substring(0, 10),
              'venues': {
                '2': {
                  'employee': {
                    '$_employeeId': {
                      'services': [10],
                      'availableTimes': [
                        {
                          'startAt': instant.toIso8601String(),
                          'endAt': instant.add(const Duration(minutes: 30)).toIso8601String(),
                        }
                      ],
                    },
                  },
                },
              },
            }
        ]
      });
    },
  });
  screenTest(
      'an open calendar disables a day when its final start expires',
      expiringCalendar,
      Builder(
        builder: (context) => TextButton(
          onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
            settings: RouteSettings(
              arguments: BookingCalendarScreenArguments(
                venue: Venue(id: 2, businessId: 1, timezoneName: 'UTC'),
                services: [Service(id: 10, durationInMinutes: 30)],
              ),
            ),
            builder: (_) => BookingCalendarScreen(now: calendarNow),
          )),
          child: const Text('Open'),
        ),
      ), (tester) async {
    await tap(tester, 'Open');
    TableCalendar<dynamic> calendar() => tester.widget<TableCalendar<dynamic>>(
        find.byWidgetPredicate((widget) => widget is TableCalendar));
    final day = calendar().focusedDay;
    expect(calendar().enabledDayPredicate!(day), true);
    expect(find.text('Available times:'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
    expect(calendar().enabledDayPredicate!(day), false);
    expect(calendar().enabledDayPredicate!(day.add(const Duration(days: 1))), true);
    expect(find.text('Available times:'), findsNothing);
    expect(expiringCalendar.sent('GET', 'bookings/get/available'), hasLength(1));
    // The test disposes the screen with a future slot still scheduled.
  });

  screenTest(
      'CB-08 an expired slot cannot be saved from an open calendar',
      expiringCalendar,
      Builder(
        builder: (context) => TextButton(
          onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
            settings: RouteSettings(
              arguments: BookingCalendarScreenArguments(
                venue: Venue(id: 2, businessId: 1, timezoneName: 'UTC'),
                services: [Service(id: 10, durationInMinutes: 30)],
              ),
            ),
            builder: (_) => BookingCalendarScreen(now: calendarNow),
          )),
          child: const Text('Open'),
        ),
      ), (tester) async {
    await tap(tester, 'Open');
    await tester.tap(find.byType(ListRow).first);
    await tester.pump();
    expect(find.text('Save'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
    expect(find.text('Available times:'), findsNothing);
    expect(find.text('Save'), findsNothing);
  });

  for (final resume in [false, true]) {
    final server = _Server(bookingServer.overrides);
    final before = slotStart.subtract(const Duration(seconds: 5));
    DateTime? now;
    screenTest(
        'CB-08 ${resume ? 'resume' : 'time passing on another screen'} clears the booking selection',
        server,
        Builder(builder: (context) => TextButton(
          onPressed: () async {
            await Business.getById(1);
            if (!context.mounted) return;
            Navigator.of(context).push(MaterialPageRoute<void>(
              settings: RouteSettings(arguments: BookingScreenArguments(
                Venue(id: 2, businessId: 1, timezoneName: 'UTC'),
                service: Service(id: 10, durationInMinutes: 30, priceInCents: 2500),
              )),
              builder: (_) => BookingScreen(now: () => now ?? before),
            ));
          },
          child: const Text('Open booking'),
        )),
        (tester) async {
      await tap(tester, 'Open booking');
      await tap(tester, 'Select');
      await tap(tester, '08:00 - 08:30');
      await tap(tester, 'Save');
      expect(find.textContaining('08:00'), findsOneWidget);
      if (resume) {
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      } else {
        await tap(tester, 'Select');
      }
      now = slotStart.add(const Duration(seconds: 1));
      if (resume) {
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      } else {
        await tester.pump(const Duration(seconds: 6));
        await tap(tester, 'Pay with Cash');
      }
      await tester.pumpAndSettle();
      expect(find.textContaining('08:00'), findsNothing);
      await tap(tester, 'Proceed');
      expect(find.text('Please choose an available appointment time.'), findsOneWidget);
      expect(server.sent('GET', 'bookings/get/available'), hasLength(1));
      expect(server.sent('POST', 'bookings/'), isEmpty);
    });
  }

  group('what the server has deleted', () {
    Map<String, dynamic> venue(int id, [int businessId = 1]) => _record(
        'venue', {'id': id, 'business_id': businessId, 'display_name': 'Venue $id'});
    Map<String, dynamic> business(List<int> venues) => _record(
        'business', {'id': 1, 'display_name': 'Salon'}, {'venues': venues.map(venue).toList()});
    Future<void> with_(_Server server, Future<void> Function() body) =>
        http.runWithClient(body, () => MockClient(server.call));

    test('venues are not listed again, but still name the bookings made there', () async {
      var venues = [2, 3];
      final server = _Server({
        'GET businesses/1': (_) => _Server.json({'data': business(venues)}),
        'GET businesses/1/main-details': (_) => _Server.json({
              'data': _record('business', {'id': 1, 'display_name': 'Salon'})
            }),
        'GET bookings/50': (_) => _Server.json({
              'data': _record('booking', {...booked, 'venue_id': 3}),
              'included': [bookedItem, venue(3)],
            }),
      });
      await with_(server, () async {
        List<int> listed(Business? business) => [for (final v in business!.venues()) v.id];
        expect(listed(await Business.getById(1)), [2, 3]);
        venues = [2];
        expect(listed(await Business.getById(1)), [2]);
        // The booking brings the deleted venue along.
        final booking = (await Booking.getById(50))!;
        expect(booking.venue()!.displayName, 'Venue 3');
        expect(listed(Business.getFromBox(1)), [2]);
        // Refreshing the branding forgets nothing.
        await Business.getById(1, mainDetailsOnly: true);
        expect(listed(Business.getFromBox(1)), [2]);
        venues = [];
        expect(listed(await Business.getById(1)), isEmpty);
      });
    });

    test('reviews and cards are gone, those of others stay', () async {
      final review = _record('review',
          {'id': 70, 'booking_id': 50, 'customer_id': _myId, 'rating': 4});
      var reviews = [review];
      var cards = [9, 10];
      final server = _Server({
        'GET bookings/50': (_) => _Server.json({
              'data': _record('booking', booked),
              'included': [bookedItem, ...reviews],
            }),
        'GET payment-methods': (_) => _Server.json({
              'data': [
                for (final id in cards) _record('payment_method', {'id': id, 'business_id': 1})
              ]
            }),
      });
      await with_(server, () async {
        await Hive.box<Review>(Review.boxName)
            .put(71, Review(id: 71, bookingId: 51, customerId: _myId, rating: 2));
        await Hive.box<PaymentMethod>(PaymentMethod.boxName)
            .put(20, PaymentMethod(id: 20, businessId: 2));
        await Booking.getById(50);
        await PaymentMethod.getAll(1);
        expect(Review.getFromBoxForBooking(50, _myId)!.rating, 4);

        reviews = [];
        cards = [10];
        await Booking.getById(50);
        await PaymentMethod.getAll(1);
        expect(Review.getFromBoxForBooking(50, _myId), null);
        expect(Review.getFromBoxForBooking(51, _myId)!.rating, 2);
        expect([for (final id in [9, 10, 20]) PaymentMethod.getFromBox(id) != null],
            [false, true, true]);
      });
    });
  });
}
