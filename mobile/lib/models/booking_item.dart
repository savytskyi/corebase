import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';

part 'booking_item.g.dart';

@HiveType(typeId: 7)
class BookingItem extends HiveObject {
  static const boxName = 'bookingItems';

  BookingItem({
    this.id = 0,
    this.businessId = 0,
    this.venueId = 0,
    this.bookingId = 0,
    this.serviceId = 0,
    this.employeeId = 0,
    this.durationInMinutes = 0,
    this.comments,
    this.startAt,
    this.endAt,
    this.priceInCents,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int venueId;

  @HiveField(3)
  int bookingId;

  @HiveField(4)
  int serviceId;

  @HiveField(5)
  int employeeId;

  @HiveField(6)
  int durationInMinutes;

  @HiveField(7)
  String? comments;

  @HiveField(8)
  DateTime? startAt;

  @HiveField(9)
  DateTime? endAt;

  @HiveField(10)
  int? priceInCents;

  BookingItem fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    venueId = jsonInt(json["venue_id"]);
    bookingId = jsonInt(json["booking_id"]);
    serviceId = jsonInt(json["service_id"]);
    employeeId = jsonInt(json["employee_id"]);
    durationInMinutes = jsonInt(json["duration_in_minutes"]);
    comments = json["comments"];
    startAt = jsonDate(json["start_at"]);
    endAt = jsonDate(json["end_at"]);
    priceInCents = jsonIntOrNull(json["price_in_cents"]);
    return this;
  }

  Map<String, dynamic> toJson() {
    return {
      "id": id,
      "business_id": businessId,
      "venue_id": venueId,
      "booking_id": bookingId,
      "service_id": serviceId,
      "employee_id": employeeId,
      "duration_in_minutes": durationInMinutes,
      "comments": comments,
      "start_at": startAt?.toIso8601String(),
      "end_at": endAt?.toIso8601String(),
    };
  }

  static BookingItem? getFromBox(int id) => Hive.box<BookingItem>(boxName).get(id);
}
