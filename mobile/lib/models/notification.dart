import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'notification.g.dart';

@HiveType(typeId: 14)
class Notification extends HiveObject {
  static const boxName = 'notifications';

  Notification({
    this.id = 0,
    this.userId = 0,
    this.businessId = 0,
    this.contactUserId,
    this.relatedUserId,
    this.relatedServiceId,
    this.relatedVenueId,
    this.pushTitle = '',
    this.pushMessage = '',
    this.emailSubject = '',
    this.emailBody = '',
    this.smsBody = '',
    this.isPush = false,
    this.isEmail = false,
    this.isSms = false,
    this.isRead = false,
    this.status = 0,
    this.createdAt,
    this.updatedAt,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int userId;

  @HiveField(3)
  int? contactUserId;

  @HiveField(4)
  int? relatedUserId;

  @HiveField(5)
  int? relatedServiceId;

  @HiveField(6)
  int? relatedVenueId;

  @HiveField(7)
  String? pushTitle;

  @HiveField(8)
  String? pushMessage;

  @HiveField(9)
  String? emailSubject;

  @HiveField(10)
  String? emailBody;

  @HiveField(11)
  String? smsBody;

  @HiveField(12)
  bool isPush;

  @HiveField(13)
  bool isEmail;

  @HiveField(14)
  bool isSms;

  @HiveField(15)
  int status;

  @HiveField(16)
  DateTime? createdAt;

  @HiveField(17)
  DateTime? updatedAt;

  @HiveField(18)
  bool isRead;

  Notification fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    userId = jsonInt(json["user_id"]);
    contactUserId = jsonIntOrNull(json["contact_user_id"]);
    relatedServiceId = jsonIntOrNull(json["related_service_id"]);
    relatedUserId = jsonIntOrNull(json["related_user_id"]);
    relatedVenueId = jsonIntOrNull(json["related_venue_id"]);
    pushMessage = json["push_message"];
    pushTitle = json["push_title"];
    emailSubject = json["email_subject"];
    emailBody = json["email_body"];
    smsBody = json["sms_body"];
    isPush = json["is_push"] == true;
    isEmail = json["is_email"] == true;
    isSms = json["is_sms"] == true;
    isRead = json["is_read"] == true;
    status = jsonInt(json["status"]);
    createdAt = jsonDate(json['created_at']);
    updatedAt = jsonDate(json['updated_at']);
    return this;
  }

  static Future<List<Notification>> _load(String path) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get(path);
    final notifications = [
      for (final record in jsonRecords(json['data'])) Notification().fromJson(record['attributes'])
    ];
    await Session.writePrivateCache(session, () =>
        Hive.box<Notification>(boxName).putAll({for (final notification in notifications) notification.id: notification}));
    return notifications;
  }

  static Future<List<Notification>> getAll(int businessId) =>
      _load('notifications?business_id=$businessId&received=true');

  /// Requesting a notification also marks it as read on the server.
  static Future<Notification?> getById(int notificationId) async =>
      (await _load('notifications/$notificationId')).firstOrNull;

  Future<void> markAsRead() async {
    final session = Session.cacheGeneration;
    await Session.writePrivateCache(session, () async {
      final box = Hive.box<Notification>(boxName);
      if (isRead || !identical(box.get(id), this)) return;
      isRead = true;
      await box.put(id, this);
      final user = await Session.currentUser();
      if (user != null && user.unreadNotifications > 0) {
        user.unreadNotifications -= 1;
        await Hive.box<User>(User.boxName).put(user.id, user);
      }
    });
  }
}
