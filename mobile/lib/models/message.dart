import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter_chat_types/flutter_chat_types.dart' as types;
import 'package:hive/hive.dart';

part 'message.g.dart';

@HiveType(typeId: 13)
class Message extends HiveObject {
  static const boxName = 'messages';

  Message({
    this.id = 0,
    this.businessId = 0,
    this.roomId = 0,
    this.userId = 0,
    this.status = 0,
    this.messageBody = '',
    this.createdAt,
    this.updatedAt,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int roomId;

  @HiveField(3)
  int userId;

  @HiveField(4)
  int status;

  @HiveField(5)
  String? messageBody;

  @HiveField(6)
  DateTime? createdAt;

  @HiveField(7)
  DateTime? updatedAt;

  Message fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    roomId = jsonInt(json["room_id"]);
    userId = jsonInt(json["user_id"]);
    status = jsonInt(json["status"]);
    messageBody = json["message_body"];
    createdAt = jsonDate(json['created_at']);
    updatedAt = jsonDate(json['updated_at']);
    return this;
  }

  static Future<({List<Message> messages, bool hasMore})> getPage(
      int businessId, int roomId, {int? afterId, int? beforeId}) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get('messages?business_id=$businessId&room_id=$roomId&page_size=50'
        '${afterId == null ? '' : '&after_id=$afterId'}'
        '${beforeId == null ? '' : '&before_id=$beforeId'}');
    final messages = [
      for (final record in jsonRecords(json['data'])) Message().fromJson(record['attributes'])
    ];
    return Session.writePrivateCache(session, () async {
      await Hive.box<Message>(boxName).putAll({for (final message in messages) message.id: message});
      return (messages: messages, hasMore: json['meta']?['has_more'] == true);
    });
  }

  static Future<Message?> createFor(int businessId, int roomId, String messageBody) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.post('messages/', {
      "data": {
        "attributes": {
          'business_id': businessId,
          'room_id': roomId,
          'status': 0,
          'message_body': messageBody,
        },
      }
    });
    final record = jsonRecords(json['data']).firstOrNull;
    if (record == null) return null;
    final message = Message().fromJson(record['attributes']);
    return Session.writePrivateCache(session, () async {
      await Hive.box<Message>(boxName).put(message.id, message);
      return message;
    });
  }

  types.TextMessage toChatMessage() {
    final user = User.getFromBox(userId);
    return types.TextMessage(
      author: types.User(id: '$userId', firstName: user?.fullName, imageUrl: user?.imageUrl),
      createdAt: createdAt?.millisecondsSinceEpoch ?? 0,
      id: '$id',
      text: messageBody ?? '',
    );
  }

  static Message? getFromBox(int id) => Hive.box<Message>(boxName).get(id);
}
