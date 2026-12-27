// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'notification.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class NotificationAdapter extends TypeAdapter<Notification> {
  @override
  final int typeId = 14;

  @override
  Notification read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Notification(
      id: fields[0] as int,
      userId: fields[2] as int,
      businessId: fields[1] as int,
      contactUserId: fields[3] as int?,
      relatedUserId: fields[4] as int?,
      relatedServiceId: fields[5] as int?,
      relatedVenueId: fields[6] as int?,
      pushTitle: fields[7] as String?,
      pushMessage: fields[8] as String?,
      emailSubject: fields[9] as String?,
      emailBody: fields[10] as String?,
      smsBody: fields[11] as String?,
      isPush: fields[12] as bool,
      isEmail: fields[13] as bool,
      isSms: fields[14] as bool,
      isRead: fields[18] as bool,
      status: fields[15] as int,
      createdAt: fields[16] as DateTime?,
      updatedAt: fields[17] as DateTime?,
    );
  }

  @override
  void write(BinaryWriter writer, Notification obj) {
    writer
      ..writeByte(19)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.userId)
      ..writeByte(3)
      ..write(obj.contactUserId)
      ..writeByte(4)
      ..write(obj.relatedUserId)
      ..writeByte(5)
      ..write(obj.relatedServiceId)
      ..writeByte(6)
      ..write(obj.relatedVenueId)
      ..writeByte(7)
      ..write(obj.pushTitle)
      ..writeByte(8)
      ..write(obj.pushMessage)
      ..writeByte(9)
      ..write(obj.emailSubject)
      ..writeByte(10)
      ..write(obj.emailBody)
      ..writeByte(11)
      ..write(obj.smsBody)
      ..writeByte(12)
      ..write(obj.isPush)
      ..writeByte(13)
      ..write(obj.isEmail)
      ..writeByte(14)
      ..write(obj.isSms)
      ..writeByte(15)
      ..write(obj.status)
      ..writeByte(16)
      ..write(obj.createdAt)
      ..writeByte(17)
      ..write(obj.updatedAt)
      ..writeByte(18)
      ..write(obj.isRead);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
