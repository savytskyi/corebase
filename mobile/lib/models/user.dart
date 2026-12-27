import 'package:corebase/models/image.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/initials.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'user.g.dart';

@HiveType(typeId: 2)
class User extends HiveObject {
  static const boxName = 'users';

  User({
    this.id = 0,
    this.fullName,
    this.email,
    this.password,
    this.phoneNumber,
    this.isEmailVerified = false,
    this.isPhoneVerified = false,
    this.imageUrl,
    this.employeeShortDescription,
    this.employeeLongDescription,
    this.stripeCustomerId,
    this.facebookId,
    this.appleId,
    this.googleId,
    this.unreadRooms = 0,
    this.unreadNotifications = 0,
    List<int>? services,
    List<int>? images,
    List<int>? reviews,
  })  : servicesIds = services ?? [],
        imagesIds = images ?? [],
        reviewsIds = reviews ?? [];

  @HiveField(0)
  int id;

  @HiveField(1)
  String? fullName;

  @HiveField(2)
  String? email;

  @HiveField(3)
  String? password;

  @HiveField(4)
  String? phoneNumber;

  @HiveField(6)
  bool isEmailVerified;

  @HiveField(7)
  bool isPhoneVerified;

  @HiveField(8)
  String? imageUrl;

  @HiveField(9)
  String? employeeShortDescription;

  @HiveField(10)
  String? employeeLongDescription;

  @HiveField(11)
  String? stripeCustomerId;

  @HiveField(12)
  List<int> servicesIds;

  @HiveField(13)
  List<int> imagesIds;

  @HiveField(14)
  List<int> reviewsIds;

  @HiveField(15)
  String? appleId;

  @HiveField(16)
  String? googleId;

  @HiveField(17)
  String? facebookId;

  @HiveField(18)
  int unreadRooms;

  @HiveField(19)
  int unreadNotifications;

  User fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    fullName = json["full_name"];
    email = json["email"];
    password = null;
    phoneNumber = json["phone_number"];
    // The API leaves these out of other users' records.
    isEmailVerified = json["is_email_verified"] == true;
    isPhoneVerified = json["is_phone_verified"] == true;
    imageUrl = json["image_url"];
    employeeShortDescription = json["employee_short_description"];
    employeeLongDescription = json["employee_long_description"];
    stripeCustomerId = json["stripe_customer_id"];
    facebookId = json["facebook_id"];
    googleId = json["google_id"];
    appleId = json["apple_id"];
    unreadRooms = jsonInt(json["unread_rooms"]);
    unreadNotifications = jsonInt(json["unread_notifications"]);
    return this;
  }

  Map<String, dynamic> toJson() {
    return {
      "id": id,
      "full_name": fullName,
      "email": email,
      "password": password,
      "phone_number": phoneNumber,
      "is_email_verified": isEmailVerified,
      "is_phone_verified": isPhoneVerified,
      "image_url": imageUrl,
      "employee_short_description": employeeShortDescription,
      "employee_long_description": employeeLongDescription,
      "apple_id": appleId,
      "google_id": googleId,
      "facebook_id": facebookId,
    };
  }

  /// Parse the records and their included relations before entering the cache queue.
  static ({List<User> users, Future<void> Function() persist}) parseRecords(
      List<Map<String, dynamic>> records) {
    final users = <User>[];
    final writeRelations = <Future<void> Function()>[];
    for (final record in records) {
      final attributes = record['attributes'] as Map<String, dynamic>;
      final user = User().fromJson(attributes);
      final services = [
        for (final entry in jsonRelated(record, 'services') ?? <Map<String, dynamic>>[])
          Service().fromJson(entry['attributes'])
      ];
      final images = [
        for (final entry in jsonRelated(record, 'images') ?? <Map<String, dynamic>>[])
          ImageObject().fromJson(entry['attributes'])
      ];
      final reviews = Review.parseRecords(jsonRelated(record, 'reviews') ?? []);
      user.servicesIds = services.map((service) => service.id).toList();
      user.imagesIds = images.map((image) => image.id).toList();
      user.reviewsIds = reviews.reviews.map((review) => review.id).toList();
      users.add(user);
      writeRelations.add(() async {
        user.keepUnreadCounts(attributes);
        if (services.isNotEmpty) {
          await Hive.box<Service>(Service.boxName).putAll({for (final service in services) service.id: service});
        }
        if (images.isNotEmpty) {
          await Hive.box<ImageObject>(ImageObject.boxName).putAll({for (final image in images) image.id: image});
        }
        await reviews.persist();
      });
    }
    return (users: users, persist: () async {
      if (users.isEmpty) return;
      for (final write in writeRelations) {
        await write();
      }
      await Hive.box<User>(boxName).putAll({for (final user in users) user.id: user});
    });
  }

  /// Related users may omit the counters carried by the signed-in profile.
  void keepUnreadCounts(Map<String, dynamic> attributes) {
    final cached = getFromBox(id);
    if (cached != null && !attributes.containsKey('unread_rooms')) {
      unreadRooms = cached.unreadRooms;
      unreadNotifications = cached.unreadNotifications;
    }
  }

  /// Staff of the business. [role] is employee, manager or admin.
  static Future<List<User>> getStaff(String role, int businessId, {int? venueId}) async {
    final query = [
      'business_id=$businessId',
      if (venueId != null) 'venue_id=$venueId',
      'is_$role=true',
      if (role == 'employee') 'include[]=reviews&include[]=services&include[]=images',
    ].join('&');
    return _load('users?$query');
  }

  /// The signed-in customer, with current unread counters.
  static Future<User?> getMe(int businessId) async =>
      (await _load('users?business_id=$businessId&is_customer=true&id=me')).firstOrNull;

  static Future<User?> getById(int userId) async =>
      (await _load('users/$userId?include[]=reviews&include[]=services&include[]=images')).firstOrNull;

  static Future<List<User>> _load(String path) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get(path);
    final response = parseRecords(jsonRecords(json['data']));
    await Session.writePrivateCache(session, response.persist);
    return response.users;
  }

  Future<User?> update(int businessId) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.put('users/$id', {
      'data': {'attributes': toJson()},
      'business_id': businessId,
    });
    final response = parseRecords(jsonRecords(json['data']));
    return Session.writePrivateCache(session, () async {
      await response.persist();
      final user = response.users.firstOrNull;
      if (user != null && user.id == await Session.userId()) await Session.rememberProfile(user);
      return user;
    });
  }

  /// Deletes the account on the server.
  Future<void> remove() => ApiService.delete('users/$id', {
        'data': {'attributes': toJson()}
      });

  static Future<void> createStripeCustomer(int businessId) => ApiService.post(
      'users/create-customer-object', {"business_id": businessId});

  String initials() => initialsOf(fullName);

  bool worksWithServices(List<Service> services) =>
      services.every((service) => servicesIds.contains(service.id));

  List<Service> services() => servicesIds.map(Service.getFromBox).nonNulls.toList();

  List<ImageObject> images() => imagesIds.map(ImageObject.getFromBox).nonNulls.toList();

  List<Review> reviews() => Review.getFromBoxForEmployee(id);

  static User? getFromBox(int id) => Hive.box<User>(boxName).get(id);
}
