import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'review.g.dart';

@HiveType(typeId: 4)
class Review extends HiveObject {
  static const boxName = 'reviews';

  Review({
    this.id = 0,
    this.businessId = 0,
    this.venueId = 0,
    this.serviceId = 0,
    this.bookingId = 0,
    this.employeeId = 0,
    this.customerId = 0,
    this.rating = 0,
    this.comments,
    this.customer,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int venueId;

  @HiveField(3)
  int serviceId;

  @HiveField(4)
  int bookingId;

  @HiveField(5)
  int employeeId;

  @HiveField(6)
  int customerId;

  @HiveField(7)
  int rating;

  @HiveField(8)
  String? comments;

  @HiveField(9)
  User? customer;

  Review fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    venueId = jsonInt(json["venue_id"]);
    serviceId = jsonInt(json["service_id"]);
    bookingId = jsonInt(json["booking_id"]);
    employeeId = jsonInt(json["employee_id"]);
    customerId = jsonInt(json["customer_id"]);
    rating = jsonInt(json["rating"]);
    comments = json["comments"];
    return this;
  }

  Map<String, dynamic> toJson() {
    return {
      "business_id": businessId,
      "venue_id": venueId,
      "service_id": serviceId,
      "booking_id": bookingId,
      "employee_id": employeeId,
      "customer_id": customerId,
      "rating": rating,
      "comments": comments,
    };
  }

  static ({List<Review> reviews, Future<void> Function() persist}) parseRecords(
      List<Map<String, dynamic>> records) {
    final reviews = <Review>[];
    final writeCustomers = <Future<void> Function()>[];
    for (final record in records) {
      final review = Review().fromJson(record['attributes']);
      final customers = User.parseRecords(jsonRelated(record, 'customer') ?? []);
      review.customer = customers.users.firstOrNull;
      reviews.add(review);
      writeCustomers.add(customers.persist);
    }
    return (reviews: reviews, persist: () async {
      if (reviews.isEmpty) return;
      for (final write in writeCustomers) {
        await write();
      }
      await Hive.box<Review>(boxName).putAll({for (final review in reviews) review.id: review});
    });
  }

  static Future<List<Review>> getAll(int employeeId, int businessId) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get('reviews?employee_id=$employeeId&business_id=$businessId');
    final response = parseRecords(jsonRecords(json['data']));
    await Session.writePrivateCache(session, response.persist);
    return response.reviews;
  }

  Future<Review?> post() async {
    final json = await ApiService.post('reviews/', {
      "data": {"attributes": toJson()}
    });
    final record = jsonRecords(json['data']).firstOrNull;
    if (json['status'] != 'success' || record == null) return null;
    return Review().fromJson(record['attributes']);
  }

  /// The review [customerId] left for a booking, if any.
  static Review? getFromBoxForBooking(int bookingId, int? customerId) => Hive.box<Review>(boxName)
      .values
      .where((r) => r.bookingId == bookingId && r.customerId == customerId)
      .firstOrNull;

  static List<Review> getFromBoxForEmployee(int employeeId) =>
      Hive.box<Review>(boxName).values.where((r) => r.employeeId == employeeId).toList();
}
