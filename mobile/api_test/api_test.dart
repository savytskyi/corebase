import 'dart:convert';
import 'dart:io';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/notification.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/requests/booking_payment.dart';
import 'package:corebase/utils/booking_slots.dart';
import 'package:corebase/utils/local_storage.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart'
    show AndroidFlutterLocalNotificationsPlugin;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest_all.dart' as tz;

/// The app's requests and models against the real API. Nothing is faked here but
/// the providers behind the API and the native half of the Stripe plugin.
/// Started by `yarn test:integration mobile` in backend/.
const _control = String.fromEnvironment('INTEGRATION_CONTROL');

Future<dynamic> _ask(String method, String path) async {
  final request = http.Request(method, Uri.parse('$_control$path'));
  final response = await http.Response.fromStream(await request.send());
  if (response.statusCode != 200) throw StateError('$method $path: ${response.body}');
  return jsonDecode(response.body);
}

Future<List<String>> _mailTo(String address) async => [
      for (final message in await _ask('GET', '/mail'))
        if (message['to'] == address) message['text']
    ];

Matcher _refusedWith(List<int> statuses) => throwsA(
    isA<ApiException>().having((e) => e.statusCode, 'status', isIn(statuses)));

// ignore_for_file: invalid_use_of_visible_for_testing_member
void main() {
  if (_control.isEmpty) throw StateError('Run these with `yarn test:integration mobile` in backend/');
  final messenger =
      TestWidgetsFlutterBinding.ensureInitialized().defaultBinaryMessenger;
  // The test binding answers every request with a 400 otherwise.
  HttpOverrides.global = null;
  tz.initializeTimeZones();

  late Directory dir;
  late int reminderCancellations;
  late Map<String, dynamic> a, b;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('api_test');
    Hive.init(dir.path);
    await LocalStorage.open();
    FlutterSecureStorage.setMockInitialValues({});
    SharedPreferences.setMockInitialValues({});
    // The test runner has no native plugin registrant. Install the Dart side
    // of the plugin so its calls reach the mocked channel.
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    reminderCancellations = 0;
    messenger.setMockMethodCallHandler(
        const MethodChannel('dexterous.com/flutter/local_notifications'), (call) async {
      if (call.method == 'cancelAll') reminderCancellations++;
      return null;
    });
    final data = await _ask('POST', '/reset');
    a = data['a'];
    b = data['b'];
  });

  tearDown(() async {
    await Hive.close();
    await dir.delete(recursive: true);
  });

  Future<User> signIn(String email) async {
    await AuthService.sendEmailCode(email);
    final code = RegExp(r'\b[a-z1-9]{6}\b(?=\s*$)').firstMatch((await _mailTo(email)).last)![0]!;
    return (await AuthService.confirmEmail(email, code))!;
  }

  /// A booking of [serviceId] at the first free time, as the booking screen makes it.
  Future<(Booking, List<BookingItem>)> newBooking(int serviceId, {PaymentMethod? card}) async {
    final business = (await Business.getById(a['business']))!;
    final venue = business.venues().single;
    final service = (await Service.getAll(business.id, venue.id)).firstWhere((s) => s.id == serviceId);
    final employee = (await User.getStaff('employee', business.id, venueId: venue.id)).single;
    expect(employee.worksWithServices([service]), true);
    final days = await Booking.getAvailableBookingTimes(business.id, venue.id);
    final slots = BookingSlots(days!, venue: venue, services: [service], employee: employee);
    final slot = slots.on(slots.availableDates().last).first;
    return (
      Booking(
        businessId: business.id,
        venueId: venue.id,
        customerId: (await Session.userId())!,
        startAt: slot.startAt,
        endAt: slot.endAt,
        amountInCents: business.calculateTotalInCents([service]),
        paymentMethodType: card?.paymentMethodType ?? 'cash',
        paymentMethodId: card?.id,
        stripePaymentMethodId: card?.stripePaymentMethodId,
      ),
      [
        BookingItem(
          businessId: business.id,
          venueId: venue.id,
          serviceId: service.id,
          employeeId: employee.id,
          durationInMinutes: service.durationInMinutes,
          startAt: slot.startAt,
          endAt: slot.endAt,
        )
      ],
    );
  }

  test('a customer signs in by phone, changes their profile and deletes the account', () async {
    const phone = '+12025550177';
    // The page of the security check posts such a token to the app. Each works once.
    Future<String> passCheck() async => (await _ask('POST', '/security-token'))['token'];
    await expectLater(AuthService.sendPhoneCode(phone), _refusedWith([400]));
    final token = await passCheck();
    await AuthService.sendPhoneCode(phone, securityToken: token);
    await expectLater(AuthService.sendPhoneCode(phone, securityToken: token), _refusedWith([400]));
    // The fixed code of development servers.
    await expectLater(AuthService.confirmPhone(phone, '111111'), throwsA(isA<ApiException>()));
    await expectLater(AuthService.confirmPhone(phone, '000000'), throwsA(isA<ApiException>()));
    expect(await Session.isLoggedIn(), false);

    final user = (await AuthService.confirmPhone(phone, '246810'))!;
    expect(user.phoneNumber, phone);
    expect(user.isPhoneVerified, true);
    user.fullName = 'Casey Customer';
    await user.update(a['business']);
    expect((await User.getMe(a['business']))!.fullName, 'Casey Customer');

    await user.remove();
    // The token went with the account, and signing in again starts a new one.
    await expectLater(User.getMe(a['business']), _refusedWith([401]));
    await AuthService.signOut(notifyServer: false);
    await AuthService.sendPhoneCode(phone, securityToken: await passCheck());
    final again = (await AuthService.confirmPhone(phone, '246810'))!;
    expect(again.id, isNot(user.id));
    expect(again.fullName, isNot('Casey Customer'));
  });

  test('deleting the account cancels its bookings and gives the money back', () async {
    final user = await signIn('a_customer@synthetic.test');
    final card = (await PaymentMethod.getAll(a['business'])).single;
    final (booking, items) = await newBooking(a['short'], card: card);
    await booking.post(items);
    expect(await BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), true);
    final (next, _) = await newBooking(a['short']);
    expect(next.startAt, isNot(booking.startAt));

    await user.remove();
    await AuthService.signOut(notifyServer: false);
    await signIn('a_owner@synthetic.test');
    final cancelled = (await Booking.getById(booking.id))!;
    expect(cancelled.cancelledAt, isNotNull);
    expect(cancelled.hasExpired(), false);
    expect(cancelled.paymentState(), PaymentState.refunded);
    final (free, _) = await newBooking(a['short']);
    expect(free.startAt!.isAtSameMomentAs(booking.startAt!), true);
  });

  test('an account is only deleted soon after signing in', () async {
    await signIn('a_customer@synthetic.test');
    await _ask('POST', '/age-sessions');
    final user = (await User.getMe(a['business']))!;
    await expectLater(user.remove(), _refusedWith([403]));
    // Everything else goes on, and so does the session.
    user.fullName = 'Renamed Customer';
    await user.update(a['business']);
    expect((await User.getMe(a['business']))!.fullName, 'Renamed Customer');
  });

  test('signing out ends the session on the server', () async {
    await signIn('a_customer@synthetic.test');
    final token = await Session.accessToken();
    await AuthService.signOut();
    expect(reminderCancellations, 1);
    expect(await Session.isLoggedIn(), false);
    await Session.start(User(id: a['customer']), accessToken: token);
    await expectLater(User.getMe(a['business']), _refusedWith([401]));
  });

  test('a customer sees neither other people nor other businesses', () async {
    await signIn('a_customer@synthetic.test');
    await expectLater(Booking.getById(b['booking']), _refusedWith([403, 404]));
    await expectLater(Booking(id: b['booking']).cancel(), _refusedWith([403, 404]));
    await expectLater(User(id: b['customer']).remove(), _refusedWith([400, 403, 404]));
    // Asking for somebody else's bookings gives none of them.
    List<Booking> others;
    try {
      others = (await Booking.getPage(b['customer'], b['business'], past: false, now: DateTime.now()))
          .bookings;
    } on ApiException catch (e) {
      expect(e.statusCode, isIn([403, 404]));
      others = [];
    }
    expect(others, isEmpty);
  });

  test('a booking paid at the venue is made and cancelled', () async {
    final me = await signIn('a_customer@synthetic.test');
    final (booking, items) = await newBooking(a['service']);
    DateTime startOf(Booking booking) =>
        DateTime.fromMillisecondsSinceEpoch(booking.startAt!.millisecondsSinceEpoch, isUtc: true);
    final start = startOf(booking);
    expect(await booking.post(items), isNotNull);
    expect(booking.amountInCents, 5000);
    expect(startOf(booking), start);

    // Taken now, for this customer too.
    final (next, _) = await newBooking(a['service']);
    expect(startOf(next), isNot(start));
    final clash = Booking(
      businessId: booking.businessId,
      venueId: booking.venueId,
      customerId: me.id,
      startAt: start,
      endAt: booking.endAt,
      paymentMethodType: 'cash',
    );
    await expectLater(clash.post(items), throwsA(isA<ApiException>()));

    final listed = (await Booking.getPage(me.id, a['business'], past: false, now: DateTime.now()))
        .bookings
        .single;
    expect(listed.id, booking.id);
    expect(listed.serviceId(), a['service']);
    expect(listed.employee()?.fullName, 'a_employee');
    expect(listed.paymentState(), PaymentState.cash);

    await listed.cancel();
    expect((await Booking.getById(booking.id))!.cancelledAt, isNotNull);
    final (free, _) = await newBooking(a['service']);
    expect(startOf(free), start);
  });

  test('CB-04 a cash quote conflict reserves nothing and a confirmed quote becomes history', () async {
    final me = await signIn('a_customer@synthetic.test');
    final (booking, items) = await newBooking(a['short']);
    final start = booking.startAt!;
    expect(booking.amountInCents, 1500);
    await _ask('POST', '/raise-prices');
    await expectLater(booking.post(items), throwsA(isA<ApiException>()
        .having((error) => error.statusCode, 'status', 409)
        .having((error) => error.code, 'code', 'booking_price_changed')
        .having((error) => error.revisedPriceInCents, 'revised price', 2500)));
    expect(booking.id, 0);
    final (stillFree, _) = await newBooking(a['short']);
    expect(stillFree.startAt!.isAtSameMomentAs(start), isTrue);
    expect((await Booking.getPage(me.id, a['business'], past: false, now: DateTime.now()))
        .bookings, isEmpty);

    booking.amountInCents = 2500;
    await booking.post(items);
    await _ask('POST', '/raise-prices');
    final stored = (await Booking.getById(booking.id))!;
    expect(stored.amountInCents, 2500);
    expect(stored.bookingItems().single.priceInCents, 2500);
    expect(stored.cashReceipt(), isNull);
    expect(stored.paymentState(), PaymentState.cash);
  });

  group('paying by card', () {
    var approvals = 0;

    setUp(() => approvals = 0);
    setUp(() => messenger.setMockMethodCallHandler(
            const MethodChannel('flutter.stripe/payments', JSONMethodCodec()), (call) async {
          if (call.method != 'handleNextAction') return null;
          approvals++;
          await _ask('POST', '/approve-payments');
          final secret = call.arguments['paymentIntentClientSecret'] as String;
          return {
            'paymentIntent': {
              'id': secret.split('_secret').first,
              'amount': 1500,
              'created': '0',
              'currency': 'usd',
              'status': 'Succeeded',
              'clientSecret': secret,
              'livemode': false,
              'captureMethod': 'Automatic',
              'confirmationMethod': 'Automatic',
            }
          };
        }));

    test('a new card is saved and charged', () async {
      final me = await signIn('a_customer@synthetic.test');
      final card = (await PaymentMethod(
        businessId: a['business'],
        userId: me.id,
        stripePaymentMethodId: 'pm_a',
        lastDigits: '1881',
      ).post())!;
      expect((await PaymentMethod.getAll(a['business'])).map((c) => c.lastDigits), contains('1881'));

      final (booking, items) = await newBooking(a['short'], card: card);
      await booking.post(items);
      Future<PaymentState> state() async => (await Booking.getById(booking.id))!.paymentState();
      expect(await state(), PaymentState.unpaid);
      expect(await BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), true);
      expect(await state(), PaymentState.processing);
      await _ask('POST', '/stripe-events');
      expect(await state(), PaymentState.paid);
      // Paid already.
      await expectLater(BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), _refusedWith([409]));
    });

    test('the bank asks the customer to approve the payment', () async {
      await _ask('POST', '/ask-bank');
      await signIn('a_customer@synthetic.test');
      final card = (await PaymentMethod.getAll(a['business'])).single;
      final (booking, items) = await newBooking(a['short'], card: card);
      await booking.post(items);
      expect(
          await BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), true);
      expect(approvals, 1);
      expect((await Booking.getById(booking.id))!.paymentState(), PaymentState.processing);
    });

    test('only the price that was seen is charged, and a refund in the dashboard shows', () async {
      await signIn('a_customer@synthetic.test');
      final card = (await PaymentMethod.getAll(a['business'])).single;
      final (booking, items) = await newBooking(a['short'], card: card);
      final seen = booking.amountInCents;
      await _ask('POST', '/raise-prices');
      await booking.post(items);
      expect(booking.amountInCents, seen + 1000);
      Future<PaymentState> state() async => (await Booking.getById(booking.id))!.paymentState();
      await expectLater(
          BookingPayment.pay(booking, card, amountInCents: seen), _refusedWith([409]));
      expect(await state(), PaymentState.unpaid);

      expect(
          await BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), true);
      expect(approvals, 0);
      await _ask('POST', '/stripe-events');
      await _ask('POST', '/refund-in-dashboard');
      await _ask('POST', '/stripe-events');
      expect(await state(), PaymentState.refunded);
    });

    test('cash is refused where the business does not take it', () async {
      await _ask('POST', '/refuse-cash');
      await signIn('a_customer@synthetic.test');
      final (booking, items) = await newBooking(a['short']);
      expect(Business.getFromBox(a['business'])!.isCashPaymentsAvailable, false);
      await expectLater(booking.post(items), _refusedWith([400]));
    });

    test('a declined card leaves the booking unpaid', () async {
      await _ask('POST', '/decline-cards');
      await signIn('a_customer@synthetic.test');
      final card = (await PaymentMethod.getAll(a['business'])).single;
      final (booking, items) = await newBooking(a['short'], card: card);
      await booking.post(items);
      await expectLater(BookingPayment.pay(booking, card, amountInCents: booking.amountInCents), throwsA(isA<ApiException>()));
      expect((await Booking.getById(booking.id))!.paymentState(), PaymentState.unpaid);
      await booking.payInCash();
      expect((await Booking.getById(booking.id))!.paymentState(), PaymentState.cash);
    });
  });

  test('a booking that is not paid in time is cancelled, one paid at the venue is not', () async {
    await signIn('a_customer@synthetic.test');
    final card = (await PaymentMethod.getAll(a['business'])).single;
    final (unpaid, items) = await newBooking(a['short'], card: card);
    await unpaid.post(items);
    expect(unpaid.paymentDueAt!.isAfter(DateTime.now()), true);
    final (cash, cashItems) = await newBooking(a['short']);
    await cash.post(cashItems);
    expect(cash.paymentDueAt, isNull);

    await _ask('POST', '/expire-bookings');
    final expired = (await Booking.getById(unpaid.id))!;
    expect(expired.hasExpired(), true);
    expect(expired.paymentState(), PaymentState.notCharged);
    expect((await Booking.getById(cash.id))!.cancelledAt, isNull);
    await expectLater(BookingPayment.pay(unpaid, card, amountInCents: unpaid.amountInCents), throwsA(isA<ApiException>()));
  });

  test('a long list of bookings comes in pages', () async {
    final me = await signIn('a_customer@synthetic.test');
    await _ask('POST', '/fill-calendar');
    final now = DateTime.now();
    Future<List<int>> page(int number, {bool past = false}) async {
      final result =
          await Booking.getPage(me.id, a['business'], past: past, now: now, page: number);
      expect(result.total, past ? 1 : 60);
      return [for (final booking in result.bookings) booking.id];
    }

    final first = await page(1);
    final second = await page(2);
    expect(first, hasLength(50));
    expect(second, hasLength(10));
    expect({...first, ...second}, hasLength(60));
    // The next booking first.
    expect(Booking.getFromBox(first.first)!.startAt!.difference(now).inDays, lessThan(2));
    expect(await page(1, past: true), hasLength(1));
  });

  test('a notification is listed for the person who received it', () async {
    await signIn('a_customer@synthetic.test');
    expect(await Notification.getAll(a['business']), isEmpty);
    await _ask('POST', '/notify-customer');
    final received = (await Notification.getAll(a['business'])).single;
    expect(received.pushTitle, 'Closed on Friday');
    expect(received.isRead, false);
    expect((await Notification.getById(received.id))!.pushMessage, 'See you on Monday');
    expect((await Notification.getAll(a['business'])).single.isRead, true);

    await AuthService.signOut();
    await signIn('newcomer@synthetic.test');
    expect(await Notification.getAll(a['business']), isEmpty);
    await expectLater(Notification.getById(received.id), _refusedWith([403, 404]));
  });
}
