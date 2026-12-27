// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'user.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class UserAdapter extends TypeAdapter<User> {
  @override
  final int typeId = 2;

  @override
  User read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return User(
      id: fields[0] as int,
      fullName: fields[1] as String?,
      email: fields[2] as String?,
      password: fields[3] as String?,
      phoneNumber: fields[4] as String?,
      isEmailVerified: fields[6] as bool,
      isPhoneVerified: fields[7] as bool,
      imageUrl: fields[8] as String?,
      employeeShortDescription: fields[9] as String?,
      employeeLongDescription: fields[10] as String?,
      stripeCustomerId: fields[11] as String?,
      facebookId: fields[17] as String?,
      appleId: fields[15] as String?,
      googleId: fields[16] as String?,
      unreadRooms: fields[18] as int,
      unreadNotifications: fields[19] as int,
    )
      ..servicesIds = (fields[12] as List).cast<int>()
      ..imagesIds = (fields[13] as List).cast<int>()
      ..reviewsIds = (fields[14] as List).cast<int>();
  }

  @override
  void write(BinaryWriter writer, User obj) {
    writer
      ..writeByte(19)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.fullName)
      ..writeByte(2)
      ..write(obj.email)
      ..writeByte(3)
      ..write(obj.password)
      ..writeByte(4)
      ..write(obj.phoneNumber)
      ..writeByte(6)
      ..write(obj.isEmailVerified)
      ..writeByte(7)
      ..write(obj.isPhoneVerified)
      ..writeByte(8)
      ..write(obj.imageUrl)
      ..writeByte(9)
      ..write(obj.employeeShortDescription)
      ..writeByte(10)
      ..write(obj.employeeLongDescription)
      ..writeByte(11)
      ..write(obj.stripeCustomerId)
      ..writeByte(12)
      ..write(obj.servicesIds)
      ..writeByte(13)
      ..write(obj.imagesIds)
      ..writeByte(14)
      ..write(obj.reviewsIds)
      ..writeByte(15)
      ..write(obj.appleId)
      ..writeByte(16)
      ..write(obj.googleId)
      ..writeByte(17)
      ..write(obj.facebookId)
      ..writeByte(18)
      ..write(obj.unreadRooms)
      ..writeByte(19)
      ..write(obj.unreadNotifications);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UserAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
