import 'package:corebase/models/user.dart';
import 'dart:io';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';

/// Writes records in the layout used before the subscription, app provisioning
/// and root account fields were removed.
class _LegacyAdapter<T> extends TypeAdapter<T> {
  _LegacyAdapter(this.typeId, this.fields);

  @override
  final int typeId;
  final Map<int, dynamic> fields;

  @override
  T read(BinaryReader reader) => throw UnimplementedError();

  @override
  void write(BinaryWriter writer, T obj) {
    writer.writeByte(fields.length);
    fields.forEach((index, value) {
      writer
        ..writeByte(index)
        ..write(value);
    });
  }
}

void main() {
  test('a trimmed record of another user parses', () {
    final user = User(id: 0, isEmailVerified: false, isPhoneVerified: false)
        .fromJson({'id': 2, 'full_name': 'Staff Member'});
    expect(user.isPhoneVerified, false);
  });

  late Directory dir;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('hive_compat');
    Hive.init(dir.path);
  });

  tearDown(() async {
    await Hive.close();
    await dir.delete(recursive: true);
  });

  /// Stores [value] with [legacy], then reads it back with [current].
  Future<T> reread<T>(T value, TypeAdapter<T> legacy, TypeAdapter<T> current) async {
    Hive.registerAdapter<T>(legacy, override: true);
    var box = await Hive.openBox<T>('box');
    await box.put(1, value);
    await box.close();
    Hive.registerAdapter<T>(current, override: true);
    box = await Hive.openBox<T>('box');
    return box.get(1) as T;
  }

  test('a business cached by an older build still loads', () async {
    final fields = <int, dynamic>{
      for (var i = 0; i <= 32; i++) i: 'value $i',
      0: 7,
      1: 3,
      26: true,
      27: DateTime(2023, 1, 1),
      29: true,
    };

    final business = await reread<Business>(
        Business(), _LegacyAdapter<Business>(0, fields), BusinessAdapter());

    expect(business.id, 7);
    expect(business.androidPackageName, 'value 14');
    expect(business.mobileAppColor1, 'value 18');
    expect(business.stripeAccountVerified, true);
    expect(business.website, 'value 32');
    expect(business.venuesIds, null);
  });

  test('a payment method cached by an older build still loads', () async {
    final fields = <int, dynamic>{
      0: 5, 1: 7, 2: 3, 3: 'pm_123', 4: '4242', 5: 'card', 6: false,
    };

    final method = await reread<PaymentMethod>(PaymentMethod(),
        _LegacyAdapter<PaymentMethod>(9, fields), PaymentMethodAdapter());

    expect(method.lastDigits, '4242');
    expect(method.paymentMethodType, 'card');
  });

  test('a booking cached before there was a time to pay still loads', () async {
    final fields = <int, dynamic>{
      0: 5, 1: 1, 2: 2, 3: 3, 11: DateTime(2026, 12, 1), 13: [8], 14: 2500, 15: 'not_charged',
    };

    final booking =
        await reread<Booking>(Booking(), _LegacyAdapter<Booking>(6, fields), BookingAdapter());

    expect(booking.bookingItemsIds, [8]);
    expect(booking.paymentDueAt, null);
    expect(booking.hasExpired(), false);

    final due = DateTime(2027, 1, 5, 14, 30);
    booking.paymentDueAt = due;
    final again = await reread<Booking>(booking, BookingAdapter(), BookingAdapter());
    expect(again.paymentDueAt, due);
    expect(again.hasExpired(), true);
  });

  test('a business from the current API parses', () {
    final business = Business().fromJson({
      'id': 1,
      'user_id': 2,
      'stripe_account_verified': false,
    });

    expect(business.id, 1);
    expect(business.stripeAccountVerified, false);
  });

  test('optional services are off when nothing is configured', () {
    expect(AppConfig.brandName, 'Corebase');
    expect(AppConfig.businessId, 1);
    expect(AppConfig.stripePublishableKey, isEmpty);
    expect(AppConfig.mixpanelToken, isEmpty);
    expect(AppConfig.mapsEnabled, false);
    expect(AppConfig.facebookLoginEnabled, false);
  });
}
