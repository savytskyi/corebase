import 'dart:convert';
import 'dart:io';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/faq.dart';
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
import 'package:corebase/screens/authorization/login_screen.dart';
import 'package:corebase/screens/authorization/login_verification_screen.dart';
import 'package:corebase/screens/authorization/signup_profile_screen.dart';
import 'package:corebase/screens/chat/chat_list.dart';
import 'package:corebase/screens/chat/chat_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/screens/home/booking_calendar_screen.dart';
import 'package:corebase/screens/home/booking_confirmation_screen.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/booking_successful_screen.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/screens/home/employee_list_screen.dart';
import 'package:corebase/screens/home/home_screen.dart';
import 'package:corebase/screens/home/portfolio_list_screen.dart';
import 'package:corebase/screens/home/rate_screen.dart';
import 'package:corebase/screens/home/reviews_list_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/services_list_screen.dart';
import 'package:corebase/screens/home/venues_list_screen.dart';
import 'package:corebase/screens/home/view_booking_screen.dart';
import 'package:corebase/screens/notifications/notifications_details.dart';
import 'package:corebase/screens/notifications/notifications_list.dart';
import 'package:corebase/screens/settings/bookings_screen.dart';
import 'package:corebase/screens/settings/add_card_screen.dart';
import 'package:corebase/screens/authorization/security_check_screen.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';
import '../fake_web_view.dart';
import 'package:corebase/screens/settings/faq_screen.dart';
import 'package:corebase/screens/settings/legal_document_screen.dart';
import 'package:corebase/screens/settings/settings_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/booking_button.dart';
import 'package:corebase/widgets/cell_service_simple.dart';
import 'package:corebase/widgets/confirm_dialog.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/input_decorations.dart';
import 'package:corebase/widgets/picture_header.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart'
    show AndroidFlutterLocalNotificationsPlugin;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest_all.dart' as zones;
import 'package:visibility_detector/visibility_detector.dart';

final _now = DateTime.utc(2026, 12, 26, 19);
final _slot = DateTime.utc(2026, 12, 28, 8);
const _serviceAttributes = {
  'id': 10,
  'business_id': 1,
  'display_name': 'Haircut',
  'description': 'A wash, cut and finish.',
  'price_in_cents': 2500,
  'duration_in_minutes': 30,
};
const _venueAttributes = {
  'id': 2,
  'business_id': 1,
  'display_name': 'Willow & Finch',
  'address1': '24 Market Street',
  'city': 'New York',
  'state': 'NY',
  'country': 'USA',
  'timezone_name': 'UTC',
};
final _service = Service().fromJson(_serviceAttributes);
final _venue = Venue().fromJson(_venueAttributes);
final _employee = User(id: 7, fullName: 'Rowan Ellis', employeeShortDescription: 'Senior specialist');
final _booking = Booking(
  id: 51,
  businessId: 1,
  venueId: 2,
  customerId: 3,
  startAt: _slot,
  endAt: _slot.add(const Duration(minutes: 30)),
  amountInCents: 2500,
  paymentMethodType: 'cash',
);

Map<String, dynamic> _record(String type, Map<String, dynamic> attributes) => {
      'type': type,
      'attributes': attributes,
    };

final _businessAttributes = <String, dynamic>{
  'id': 1,
  'display_name': 'Willow & Finch Studio',
  'currency_symbol': '\$',
  'mobile_app_color_1': 'E81E62',
};
final _venueRecord = _record('venue', _venueAttributes);
final _otherVenueRecord = _record('venue', {
  ..._venueAttributes,
  'id': 4,
  'display_name': 'Willow & Finch Downtown',
  'address1': '9 Grove Road',
});
final _employeeRecord = _record('user', {'id': 7, 'full_name': 'Rowan Ellis', 'is_employee': true});
final _customer = _record('user', {'id': 3, 'full_name': 'Jane Doe', 'is_phone_verified': true});
final _serviceRecord = _record('service', _serviceAttributes);
final _bookingRecord = _record('booking', {
  'id': 51,
  'business_id': 1,
  'venue_id': 2,
  'customer_id': 3,
  'start_at': _slot.toIso8601String(),
  'end_at': _slot.add(const Duration(minutes: 30)).toIso8601String(),
  'amount_in_cents': 2500,
  'payment_method_type': 'cash',
  'payment_state': 'cash',
});
final _itemRecord = _record('booking_item', {
  'id': 61,
  'booking_id': 51,
  'service_id': 10,
  'employee_id': 7,
  'duration_in_minutes': 30,
  'price_in_cents': 2500,
});
final _notificationAttributes = {
  'id': 71,
  'push_title': 'Booking confirmed',
  'push_message': 'We look forward to seeing you.',
  'email_subject': 'Booking confirmed',
  'email_body': 'We look forward to seeing you at Willow & Finch.',
  'created_at': _now.toIso8601String(),
};

final _availability = [
  {
    'date': '2026-12-28',
    'venues': {
      '2': {
        'venueHasAvailableEmployee': true,
        'employee': {
          'employeeHasAvailableTimeframes': true,
          '7': {
            'services': [10],
            'availableTimes': [
              {
                'startAt': _slot.toIso8601String(),
                'endAt': _slot.add(const Duration(hours: 1)).toIso8601String(),
                'userId': 7,
              },
            ],
          },
        },
      },
    },
  },
];

Future<http.Response> _respond(
  http.Request request, {
  String? unavailable,
  bool emptyCalendar = false,
  bool singleVenue = false,
}) async {
  final path = request.url.path.replaceFirst('/api/v1/', '').replaceFirst(RegExp(r'/$'), '');
  if (path == unavailable) return http.Response('Service unavailable', 503);
  final data = switch (path) {
    'features' => {'email': true, 'sms': true},
    'businesses/1' => {
        ..._record('business', _businessAttributes),
        'relationships': {
          'venues': {
            'data': [_venueRecord, if (!singleVenue) _otherVenueRecord],
          },
        },
      },
    'services' => [
        _serviceRecord,
        _record('service', {
          ..._serviceAttributes,
          'id': 11,
          'display_name': 'Pedicure',
          'description': 'Care for your feet.'
        })
      ],
    'services/10' => {
        ..._serviceRecord,
        'relationships': {
          'employees': {
            'data': [_employeeRecord],
          },
        },
      },
    'users' => [
        for (final person in [
          (7, 'Rowan Ellis'),
          (8, 'Alex Lee'),
          (9, 'Anna July'),
          (11, 'Taylor West')
        ])
          {
            ..._record('user', {'id': person.$1, 'full_name': person.$2, 'is_employee': true}),
            'relationships': {
              'services': {
                'data': [_serviceRecord]
              }
            }
          }
      ],
    'users/3' => _customer,
    'users/7' => _employeeRecord,
    'bookings/get/available' => emptyCalendar ? <Object>[] : _availability,
    'bookings/51' => _bookingRecord,
    'notifications/71' => _record('notification', _notificationAttributes),
    _ => <Object>[],
  };
  return http.Response(
    jsonEncode({
      'data': data,
      if (path == 'bookings/51') 'included': [_itemRecord, _employeeRecord, _serviceRecord],
    }),
    200,
  );
}

Future<void> _open<T>(String name, TypeAdapter<T> adapter) async {
  if (!Hive.isAdapterRegistered(adapter.typeId)) Hive.registerAdapter<T>(adapter);
  await Hive.openBox<T>(name, bytes: Uint8List(0));
}

Future<void> _loadFonts() async {
  final manifest = jsonDecode(await rootBundle.loadString('FontManifest.json')) as List;
  for (final entry in manifest) {
    final loader = FontLoader(entry['family']);
    for (final font in entry['fonts']) {
      loader.addFont(rootBundle.load(font['asset']));
    }
    await loader.load();
  }

  // Widget tests otherwise use Ahem for unstyled Material text.
  final tester = File(Platform.resolvedExecutable);
  final materialFonts = Directory('${tester.parent.parent.parent.path}/material_fonts');
  final roboto = FontLoader('Roboto');
  for (final weight in ['Regular', 'Medium', 'Bold']) {
    roboto.addFont(
      File('${materialFonts.path}/Roboto-$weight.ttf')
          .readAsBytes()
          .then((bytes) => ByteData.sublistView(bytes)),
    );
  }
  await roboto.load();
}

void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    zones.initializeTimeZones();
    await _loadFonts();
    VisibilityDetectorController.instance.updateInterval = Duration.zero;
  });

  setUp(() async {
    Features.reset();
    PackageInfo.setMockInitialValues(
      appName: 'Corebase',
      packageName: 'com.example.corebase',
      version: '1.0.2',
      buildNumber: '6',
      buildSignature: '',
      installerStore: null,
    );
    FlutterSecureStorage.setMockInitialValues({'access_token': 'fixture'});
    SharedPreferences.setMockInitialValues({'user_id': 3, 'user_full_name': 'Jane Doe'});
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('dexterous.com/flutter/local_notifications'),
      (_) async => false,
    );
    await _open(Booking.boxName, BookingAdapter());
    await _open(BookingItem.boxName, BookingItemAdapter());
    await _open(Business.boxName, BusinessAdapter());
    await _open(Faq.boxName, FaqAdapter());
    await _open(ImageObject.boxName, ImageObjectAdapter());
    await _open(Message.boxName, MessageAdapter());
    await _open(MessageRoom.boxName, MessageRoomAdapter());
    await _open(app.Notification.boxName, app.NotificationAdapter());
    await _open(PaymentMethod.boxName, PaymentMethodAdapter());
    await _open(Review.boxName, ReviewAdapter());
    await _open(Service.boxName, ServiceAdapter());
    await _open(Transaction.boxName, TransactionAdapter());
    await _open(User.boxName, UserAdapter());
    await _open(Venue.boxName, VenueAdapter());
    await Hive.box<Business>(Business.boxName).put(1, Business().fromJson(_businessAttributes));
    await Hive.box<User>(User.boxName).put(7, User().fromJson(_employeeRecord['attributes']));
    await Hive.box<Service>(Service.boxName).put(10, Service().fromJson(_serviceAttributes));
    await Hive.box<Venue>(Venue.boxName).put(2, Venue().fromJson(_venueAttributes));
  });

  tearDown(Hive.close);

  void golden(
    String name,
    Widget screen, {
    Object? arguments,
    String? unavailable,
    bool emptyCalendar = false,
    Size size = const Size(390, 844),
    Future<void> Function(WidgetTester)? interact,
  }) {
    testWidgets(name, (tester) async {
      debugDisableShadows = false;
      addTearDown(() => debugDisableShadows = true);
      tester.view
        ..physicalSize = size
        ..devicePixelRatio = 1
        ..padding = const FakeViewPadding(top: 47, bottom: 34);
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SystemChannels.platform_views, (_) async => null);
      addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform_views, null));
      final previousPlatform = WebViewPlatform.instance;
      WebViewPlatform.instance = FakeWebViewPlatform();
      addTearDown(() {
        if (previousPlatform != null) WebViewPlatform.instance = previousPlatform;
      });
      addTearDown(tester.view.reset);
      addTearDown(() => debugDefaultTargetPlatformOverride = null);

      const surface = ValueKey('golden surface');
      await http.runWithClient(
        () async {
          await tester.pumpWidget(
            RepaintBoundary(
              key: surface,
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: AppColors.theme,
                onGenerateRoute: (settings) => MaterialPageRoute<void>(
                  settings: RouteSettings(name: settings.name, arguments: arguments),
                  builder: (_) => ProgressHUD(child: screen),
                ),
              ),
            ),
          );
          final context = tester.element(find.byKey(surface).first);
          await tester.runAsync(() async {
            for (final image in [
              'background_gradient.png',
              'tab_home.png',
              'tab_profile.png',
              'tab_settings.png',
              'no_portfolio.png',
              'no_reviews.png',
              'star_empty.png',
              'star_filled.png',
              'success_2.png',
            ]) {
              await precacheImage(AssetImage('assets/images/$image'), context);
            }
            await precacheImage(
                const AssetImage('assets/flags/us.png', package: 'intl_phone_number_input'),
                context);
          });
          await tester.pumpAndSettle();
          await interact?.call(tester);
          await tester.pumpAndSettle();
          await expectLater(find.byKey(surface), matchesGoldenFile('goldens/$name.png'));
          await tester.pumpWidget(const SizedBox());
          await tester.pump();
        },
        () => MockClient(
          (request) => _respond(request,
              singleVenue: name == 'home_tabs',
              unavailable: unavailable,
              emptyCalendar: emptyCalendar),
        ),
      );
    });
  }

  final calendar = BookingCalendarScreenArguments(
    venue: _venue,
    services: [_service],
  );
  golden(
    'service_details',
    const ServiceDetailsScreen(),
    arguments: ServiceDetailsScreenArguments(_service, _venue),
  );
  final calendarScreen = BookingCalendarScreen(now: () => _now);
  golden('calendar_available', calendarScreen, arguments: calendar);
  golden(
    'calendar_selected',
    calendarScreen,
    arguments: calendar,
    interact: (tester) async {
      await tester.tap(find.text('08:00 - 08:30'));
      await tester.pumpAndSettle();
      expect(find.text('Save'), findsOneWidget);
    },
  );
  golden(
    'calendar_error',
    calendarScreen,
    arguments: calendar,
    unavailable: 'bookings/get/available',
  );
  golden('calendar_empty', calendarScreen, arguments: calendar, emptyCalendar: true);
  golden('home_tabs', const ContainerScreen());
  golden('navigation', const ContainerScreen());
  golden('venues', const VenuesListScreen());
  golden(
    'venue_home',
    const HomeScreen(),
    arguments: HomeScreenArguments(_venue, isOnlyVenue: true),
  );
  golden('services', const ServicesListScreen(), arguments: ServicesListScreenArguments(_venue));
  golden('employees', const EmployeeListScreen(), arguments: EmployeeListScreenArguments(_venue));
  golden(
    'employee_details',
    const EmployeeDetailsScreen(),
    arguments: EmployeeDetailsScreenArguments(_employee, _venue),
  );
  golden(
    'portfolio_empty',
    const PortfolioListScreen(),
    arguments: PortfolioListScreenArguments(_employee),
  );
  golden(
    'reviews_empty',
    const ReviewsListScreen(),
    arguments: ReviewsListScreenArguments(_employee),
  );
  golden(
    'booking',
    BookingScreen(now: () => _now),
    arguments: BookingScreenArguments(_venue, service: _service, employee: _employee),
  );
  golden(
    'booking_confirmation',
    const BookingConfirmationScreen(),
    arguments: BookingConfirmationScreenArguments(
      booking: _booking,
      items: [],
      services: [_service],
      employee: _employee,
      venue: _venue,
    ),
  );
  golden(
    'booking_success',
    const BookingSuccessfulScreen(),
    arguments: BookingSuccessfulScreenArguments(_booking),
  );
  golden(
    'booking_details',
    const ViewBookingScreen(),
    arguments: ViewBookingScreenArguments(_booking),
  );
  golden('booking_success_compact', const BookingSuccessfulScreen(),
      arguments: BookingSuccessfulScreenArguments(_booking), size: const Size(320, 568));
  golden('add_card', const AddCardScreen());
  golden('security_check_shell', const SecurityCheckScreen());
  golden('booking_history_empty', const BookingsScreen());
  golden('review', const RateScreen(), arguments: RateScreenArguments(_booking));
  golden('login', const LoginScreen());
  golden('login_keyboard_insets', const LoginScreen(), interact: (tester) async {
    tester.view.viewInsets = const FakeViewPadding(bottom: 320);
    await tester.showKeyboard(find.byType(EditableText).first);
  });
  golden(
    'verification',
    const LoginVerificationScreen(),
    arguments: LoginVerificationScreenArguments(email: 'jane@example.test'),
  );
  golden(
    'profile',
    const SignupProfileScreen(),
    arguments: SignupProfileScreenArguments(User().fromJson(_customer['attributes']), false),
  );
  golden('chat_list', const ChatListScreen());
  golden(
    'chat_empty',
    const ChatScreen(),
    arguments: ChatScreenArguments(MessageRoom(id: 81, businessId: 1, users: [3, 7])),
  );
  golden('notifications_empty', const NotificationsListScreen());
  golden(
    'notification_details',
    const NotificationsDetailsScreen(),
    arguments:
        NotificationsDetailsScreenArguments(app.Notification().fromJson(_notificationAttributes)),
  );
  golden('settings', const SettingsScreen());
  golden('cards_empty', const YourCardsScreen(), arguments: YourCardsScreenArguments(false));
  golden('faq_empty', const FAQScreen());
  golden('about', const LegalDocumentScreen.about());
  golden('privacy', const LegalDocumentScreen.privacy());
  golden('terms', const LegalDocumentScreen.terms());
  golden(
    'single_photo_gallery',
    const Scaffold(
      body: Align(
        alignment: Alignment.topCenter,
        child: SizedBox(height: 400, child: PictureGallery(imageUrls: [null])),
      ),
    ),
  );
  golden('shared_controls', _Controls(service: _service));
  golden('confirmation_dialog', _Controls(service: _service), interact: (tester) async {
    await tester.tap(find.text('Proceed'));
  });
}

class _Controls extends StatelessWidget {
  const _Controls({required this.service});

  final Service service;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: ListView(
        padding: const EdgeInsets.fromLTRB(25, 30, 25, 30),
        children: [
          const Align(alignment: Alignment.centerLeft, child: CustomBackButton(onPicture: true)),
          const SizedBox(height: 20),
          BookingButton(text: 'Book a service by date', onTap: () {}),
          const SizedBox(height: 20),
          ActionButton(
            text: 'Proceed',
            onTap: () => confirm(
              context,
              title: 'Cancel Booking',
              message: 'Cancel your appointment at Willow & Finch?',
              action: 'Cancel Booking',
            ),
          ),
          const SizedBox(height: 20),
          CellServiceSimple(service: service, selected: true),
          CellServiceSimple(service: service, unavailableReason: 'Unavailable with this specialist'),
          const SizedBox(height: 20),
          SearchField(onChanged: (_) {}),
          const SizedBox(height: 20),
          TextField(decoration: roundedInput('Leave a comment?')),
          const SizedBox(height: 20),
          const Center(child: RatingStars(rating: 4, size: 40)),
        ],
      ),
    );
  }
}
