// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'message_room.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class MessageRoomAdapter extends TypeAdapter<MessageRoom> {
  @override
  final int typeId = 12;

  @override
  MessageRoom read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return MessageRoom(
      id: fields[0] as int,
      businessId: fields[1] as int,
      userId: fields[2] as int,
      title: fields[3] as String?,
      description: fields[4] as String?,
      createdAt: fields[5] as DateTime?,
      updatedAt: fields[6] as DateTime?,
    )
      ..userIds = (fields[7] as List).cast<int>()
      ..messageIds = (fields[8] as List).cast<int>();
  }

  @override
  void write(BinaryWriter writer, MessageRoom obj) {
    writer
      ..writeByte(9)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.userId)
      ..writeByte(3)
      ..write(obj.title)
      ..writeByte(4)
      ..write(obj.description)
      ..writeByte(5)
      ..write(obj.createdAt)
      ..writeByte(6)
      ..write(obj.updatedAt)
      ..writeByte(7)
      ..write(obj.userIds)
      ..writeByte(8)
      ..write(obj.messageIds);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MessageRoomAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
