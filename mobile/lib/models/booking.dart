import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/transaction.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'booking.g.dart';

@HiveType(typeId: 6)
class Booking extends HiveObject {
  static const boxName = 'bookings';
  static const pageSize = 50;

  Booking({
    this.id = 0,
    this.businessId = 0,
    this.venueId = 0,
    this.customerId = 0,
    this.amountInCents = 0,
    this.comments,
    this.paymentMethodType,
    this.stripePaymentMethodId,
    this.paymentMethodId,
    this.transactionId,
    this.startAt,
    this.endAt,
    this.cancelledAt,
    this.cancelledByUserId,
    this.paymentStatus,
    this.paymentDueAt,
    List<int>? bookingItems,
  }) : bookingItemsIds = bookingItems ?? [];

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int venueId;

  @HiveField(3)
  int customerId;

  @HiveField(4)
  String? comments;

  @HiveField(5)
  String? paymentMethodType;

  @HiveField(6)
  String? stripePaymentMethodId;

  @HiveField(7)
  int? paymentMethodId;

  @HiveField(8)
  int? transactionId;

  @HiveField(9)
  DateTime? startAt;

  @HiveField(10)
  DateTime? endAt;

  @HiveField(11)
  DateTime? cancelledAt;

  @HiveField(12)
  int? cancelledByUserId;

  @HiveField(13)
  List<int> bookingItemsIds;

  @HiveField(14)
  int amountInCents;

  /// As the server names it. See [paymentState].
  @HiveField(15)
  String? paymentStatus;

  /// Until when an unpaid booking keeps its time; then the server cancels it.
  @HiveField(16)
  DateTime? paymentDueAt;

  Booking fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    venueId = jsonInt(json["venue_id"]);
    customerId = jsonInt(json["customer_id"]);
    amountInCents = jsonInt(json["amount_in_cents"]);
    comments = json["comments"];
    paymentMethodType = json["payment_method_type"];
    stripePaymentMethodId = json["stripe_payment_method_id"];
    paymentMethodId = jsonIntOrNull(json["payment_method_id"]);
    transactionId = jsonIntOrNull(json["transaction_id"]);
    startAt = jsonDate(json["start_at"]);
    endAt = jsonDate(json["end_at"]);
    cancelledAt = jsonDate(json["cancelled_at"]);
    cancelledByUserId = jsonIntOrNull(json["cancelled_by_user_id"]);
    paymentStatus = json["payment_state"];
    paymentDueAt = jsonDate(json["payment_due_at"]);
    return this;
  }

  Map<String, dynamic> toJson() {
    return {
      "business_id": businessId,
      "venue_id": venueId,
      "customer_id": customerId,
      "comments": comments,
      "payment_method_type": paymentMethodType,
      "stripe_payment_method_id": stripePaymentMethodId,
      "payment_method_id": paymentMethodId,
      "transaction_id": transactionId,
      "start_at": startAt?.toIso8601String(),
      "end_at": endAt?.toIso8601String(),
      "cancelled_at": cancelledAt?.toIso8601String(),
      "cancelled_by_user_id": cancelledByUserId,
      "amount_in_cents": amountInCents,
    };
  }

  static Future<Booking?> getById(int bookingId) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get('bookings/$bookingId?include[]=transactions');
    final response = _BookingResponse(json);
    await Session.writePrivateCache(session, response.persist);
    return response.bookings.firstOrNull;
  }

  /// One page of the bookings that are over at [now], the latest first, or of the
  /// others, the next one first. [total] counts all of them.
  static Future<({List<Booking> bookings, int total})> getPage(int userId, int businessId,
      {required bool past, required DateTime now, int page = 1, int pageSize = Booking.pageSize}) async {
    final session = Session.cacheGeneration;
    final instant =
        DateTime.fromMillisecondsSinceEpoch(now.millisecondsSinceEpoch, isUtc: true).toIso8601String();
    final json = await ApiService.get('bookings?customer_id=$userId&business_id=$businessId'
        '&page=$page&page_size=$pageSize&sort=date'
        '${past ? '&end_to=$instant&order=desc' : '&end_from=$instant&order=asc'}');
    final total = jsonInt((json['meta'] as Map<String, dynamic>?)?['total']);
    final response = _BookingResponse(json);
    await Session.writePrivateCache(session, response.persist);
    return (bookings: response.bookings, total: total);
  }

  /// Days with free slots, as sent by the API. See BookingSlots.
  static Future<List<dynamic>?> getAvailableBookingTimes(int businessId, int venueId) async {
    final json =
        await ApiService.get('bookings/get/available?business_id=$businessId&venue_id=$venueId');
    return json['data'] as List<dynamic>?;
  }

  /// Creates the booking with [items] and takes over the ids the server gave.
  Future<Booking?> post(List<BookingItem> items) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.post('bookings/', {
      "data": {
        "attributes": toJson(),
        'booking_items': [
          for (final item in items)
            {
              "data": {"attributes": item.toJson()..remove("id")}
            }
        ],
      },
    });
    final response = _BookingResponse(json);
    final saved = response.bookings.firstOrNull;
    if (saved == null) return null;
    return Session.writePrivateCache(session, () async {
      try {
        await response.persist();
      } catch (error, stack) {
        // The API already created the booking. Keep its ID so the UI can retry
        // fetching or paying for it without creating a duplicate.
        Analytics.logCrash(error, stack);
        saved._responseItems = response.items.values.toList();
      }
      Session.checkCacheGeneration(session);
      fromJson(jsonRecords(json['data']).first['attributes']);
      bookingItemsIds = saved.bookingItemsIds;
      _responseItems = saved._responseItems;
      return this;
    });
  }

  /// Settles the booking at the venue after all, when a card did not work.
  Future<void> payInCash() async {
    await ApiService.put('bookings/$id', {
      'data': {
        'attributes': {'payment_method_type': 'cash'}
      },
    });
  }

  Future<void> cancel() async {
    final session = Session.cacheGeneration;
    await ApiService.delete('bookings/$id');
    await Session.writePrivateCache(session, () async {
      await Hive.box<Booking>(boxName).delete(id);
    });
  }

  static Booking? getFromBox(int id) => Hive.box<Booking>(boxName).get(id);

  List<BookingItem>? _responseItems;

  List<BookingItem> bookingItems() =>
      _responseItems ?? bookingItemsIds.map(BookingItem.getFromBox).nonNulls.toList();

  List<Service> selectedServices() =>
      bookingItems().map((item) => Service.getFromBox(item.serviceId)).nonNulls.toList();

  int? employeeId() => bookingItems().firstOrNull?.employeeId;

  int? serviceId() => bookingItems().firstOrNull?.serviceId;

  User? employee() => User.getFromBox(employeeId() ?? 0);

  Venue? venue() => Venue.getFromBox(venueId);

  PaymentMethod? paymentMethod() => PaymentMethod.getFromBox(paymentMethodId ?? 0);

  /// The first service, and how many more there are.
  String displayName() {
    const unnamed = 'Booking';
    final service = Service.getFromBox(serviceId() ?? 0);
    if (service == null) return unnamed;
    final others = bookingItems().length - 1;
    final name = service.displayName ?? unnamed;
    return others > 0 ? '$name, +$others' : name;
  }

  String employeeName() => employee()?.fullName ?? 'Specialist name: N/A';

  String? someImage() => bookingItems()
      .map((item) {
        final service = Service.getFromBox(item.serviceId);
        return service != null ? service.imageUrl : User.getFromBox(item.employeeId)?.imageUrl;
      })
      .nonNulls
      .firstOrNull;

  /// Nobody cancelled it: it was not paid in time.
  bool hasExpired() => cancelledAt != null && paymentDueAt != null && cancelledByUserId == null;

  Transaction? cashReceipt() => id == 0
      ? null
      : Hive.box<Transaction>(Transaction.boxName).values
            .where((payment) => payment.bookingId == id && payment.paymentMethodType == 'cash')
            .firstOrNull;

  PaymentState paymentState() {
    final state = PaymentState.values.firstWhere(
      (state) => state.serverName == paymentStatus,
      orElse: () => PaymentState.unknown,
    );
    if (state == PaymentState.unknown && (paymentMethodType == 'cash' || cashReceipt() != null)) {
      return PaymentState.cash;
    }
    return state;
  }
}

/// Owns the cached booking projection. A GET supplies a complete snapshot of
/// its children, while POST supplies only the new items.
class _BookingResponse {
  final bookings = <Booking>[];
  final items = <int, BookingItem>{};
  final transactions = <int, Transaction>{};
  final reviews = <int, Review>{};
  final users = <int, (User, Map<String, dynamic>)>{};
  final services = <int, Service>{};
  final venues = <int, Venue>{};

  _BookingResponse(Map<String, dynamic> json) {
    for (final record in _records(json['data'])) {
      final booking = Booking().fromJson(record['attributes']);
      bookings.add(booking);
    }
    for (final record in _records(json['included'])) {
      final Map<String, dynamic> attributes = record['attributes'];
      switch (record['type']) {
        case 'booking_item':
          final item = BookingItem().fromJson(attributes);
          items[item.id] = item;
        case 'transaction':
          final transaction = Transaction().fromJson(attributes);
          transactions[transaction.id] = transaction;
        case 'review':
          final review = Review().fromJson(attributes);
          final customer = jsonRelated(record, 'customer')?.firstOrNull;
          if (customer != null) {
            final Map<String, dynamic> userAttributes = customer['attributes'];
            final user = User().fromJson(userAttributes);
            users[user.id] = (user, userAttributes);
            review.customer = user;
          }
          reviews[review.id] = review;
        case 'user':
          final user = User().fromJson(attributes);
          users[user.id] = (user, attributes);
        case 'service':
          final service = Service().fromJson(attributes);
          services[service.id] = service;
        case 'venue':
          final venue = Venue().fromJson(attributes);
          venues[venue.id] = venue;
      }
    }
    final itemIds = <int, List<int>>{};
    for (final item in items.values) {
      itemIds.putIfAbsent(item.bookingId, () => []).add(item.id);
    }
    for (final booking in bookings) {
      booking.bookingItemsIds = itemIds[booking.id] ?? [];
    }
  }

  static List<Map<String, dynamic>> _records(dynamic value) {
    if (value == null) return [];
    final records = jsonRecords(value);
    if (records.length != (value is List ? value.length : 1)) {
      throw const FormatException('Invalid booking response record');
    }
    return records;
  }

  // Hive writes are atomic per box. Invalidate the affected parents first
  // and publish them last, after all child writes and removals have succeeded.
  // A read failure leaves a cache miss so the next refresh can repair it.
  Future<void> persist() async {
    if (bookings.isEmpty) return;
    final parents = Hive.box<Booking>(Booking.boxName);
    final ids = {for (final booking in bookings) booking.id};
    await parents.deleteAll(ids);

    await Hive.box<User>(User.boxName).putAll({
      for (final (user, attributes) in users.values) user.id: user..keepUnreadCounts(attributes),
    });
    await Hive.box<Service>(Service.boxName).putAll(services);
    await Hive.box<Venue>(Venue.boxName).putAll(venues);
    final itemBox = Hive.box<BookingItem>(BookingItem.boxName);
    await itemBox.putAll(items);
    await itemBox.deleteAll([
      for (final item in itemBox.values)
        if (ids.contains(item.bookingId) && !items.containsKey(item.id)) item.id,
    ]);
    final transactionBox = Hive.box<Transaction>(Transaction.boxName);
    await transactionBox.putAll(transactions);
    await transactionBox.deleteAll([
      for (final transaction in transactionBox.values)
        if (ids.contains(transaction.bookingId) && !transactions.containsKey(transaction.id))
          transaction.id,
    ]);
    final reviewBox = Hive.box<Review>(Review.boxName);
    await reviewBox.putAll(reviews);
    await reviewBox.deleteAll([
      for (final review in reviewBox.values)
        if (ids.contains(review.bookingId) && !reviews.containsKey(review.id)) review.id,
    ]);
    await parents.putAll({for (final booking in bookings) booking.id: booking});
  }
}

/// Where the payment for a booking stands. The server works it out.
enum PaymentState {
  /// Cash on arrival or a recorded cash receipt.
  cash('cash'),
  unpaid('unpaid'),

  /// Charged, but Stripe has not reported it to the server yet.
  processing('processing'),
  paid('paid'),
  refundPending('refund_pending'),
  refunded('refunded'),
  refundFailed('refund_failed'),

  /// Cancelled before it was paid.
  notCharged('not_charged'),

  /// Not loaded since the app was updated.
  unknown(null);

  final String? serverName;

  const PaymentState(this.serverName);
}
