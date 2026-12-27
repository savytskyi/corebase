import 'package:corebase/models/message.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'message_room.g.dart';

@HiveType(typeId: 12)
class MessageRoom extends HiveObject {
  static const boxName = 'message_rooms';

  MessageRoom({
    this.id = 0,
    this.businessId = 0,
    this.userId = 0,
    this.title = '',
    this.description = '',
    this.createdAt,
    this.updatedAt,
    List<int>? users,
    List<int>? messages,
  }) : userIds = users ?? [],
        messageIds = messages ?? [];

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  int userId;

  @HiveField(3)
  String? title;

  @HiveField(4)
  String? description;

  @HiveField(5)
  DateTime? createdAt;

  @HiveField(6)
  DateTime? updatedAt;

  @HiveField(7)
  List<int> userIds;

  @HiveField(8)
  List<int> messageIds;

  MessageRoom fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    userId = jsonInt(json["user_id"]);
    title = json["title"];
    description = json["description"];
    createdAt = jsonDate(json['created_at']);
    updatedAt = jsonDate(json['updated_at']);
    return this;
  }

  static Future<List<MessageRoom>> _cacheResponse(int? session, List<Map<String, dynamic>> records) {
    final rooms = <MessageRoom>[];
    final messages = <Message>[];
    final writeUsers = <Future<void> Function()>[];
    for (final record in records) {
      final room = MessageRoom().fromJson(record['attributes']);
      final users = User.parseRecords(jsonRelated(record, 'users') ?? []);
      final latest = [
        for (final entry in jsonRelated(record, 'messages') ?? <Map<String, dynamic>>[])
          Message().fromJson(entry['attributes'])
      ];
      room.userIds = users.users.map((user) => user.id).toList();
      room.messageIds = latest.map((message) => message.id).toList();
      rooms.add(room);
      messages.addAll(latest);
      writeUsers.add(users.persist);
    }
    return Session.writePrivateCache(session, () async {
      for (final write in writeUsers) {
        await write();
      }
      await Hive.box<Message>(Message.boxName).putAll({for (final message in messages) message.id: message});
      await Hive.box<MessageRoom>(boxName).putAll({for (final room in rooms) room.id: room});
      return rooms;
    });
  }

  static Future<List<MessageRoom>> getAll(int businessId) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.get('message-rooms?business_id=$businessId');
    return _cacheResponse(session, jsonRecords(json['data']));
  }

  static Future<MessageRoom?> createFor(int businessId, User user) async {
    final session = Session.cacheGeneration;
    final json = await ApiService.post('message-rooms/', {
      "data": {
        "attributes": {'business_id': businessId},
        "relationships": {
          "users": {
            "data": [
              {"id": user.id, "attributes": user.toJson()}
            ]
          }
        }
      }
    });
    return (await _cacheResponse(session, jsonRecords(json['data']))).firstOrNull;
  }

  /// Marks the room as read here and on the server, which does so whenever the
  /// room is requested.
  Future<void> markAsRead({void Function()? onLocalRead}) async {
    final session = Session.cacheGeneration;
    if (!identical(Hive.box<MessageRoom>(boxName).get(id), this)) return;
    await Session.writePrivateCache(session, () async {
      final room = Hive.box<MessageRoom>(boxName).get(id);
      if (room == null || room.unreads() == 0) return;
      for (final message in room._messages().where((message) => messageIds.contains(message.id))) {
        message.status = _readStatus;
        await Hive.box<Message>(Message.boxName).put(message.id, message);
      }
      if (room.unreads() > 0) return;
      final user = await Session.currentUser();
      if (user != null && user.unreadRooms > 0) {
        user.unreadRooms -= 1;
        await Hive.box<User>(User.boxName).put(user.id, user);
      }
    });
    Session.checkCacheGeneration(session);
    onLocalRead?.call();
    await ApiService.get('message-rooms/$id', cacheGeneration: session);
  }

  static const _readStatus = 2;

  List<Message> _messages() => messageIds.map(Message.getFromBox).nonNulls.toList();

  /// The API sends only the newest message along with a room.
  Message? lastMessage() => _messages().fold(null, (latest, message) {
        final isNewer = latest?.createdAt == null ||
            (message.createdAt?.isAfter(latest!.createdAt!) ?? false);
        return isNewer ? message : latest;
      });

  int lastMessageTime() => lastMessage()?.createdAt?.millisecondsSinceEpoch ?? 0;

  int unreads() => (lastMessage()?.status ?? _readStatus) < _readStatus ? 1 : 0;

  User? otherUser(int currentUserId) =>
      userIds.where((id) => id != currentUserId).map(User.getFromBox).nonNulls.firstOrNull;
}
