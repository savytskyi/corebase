// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'venue.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class VenueAdapter extends TypeAdapter<Venue> {
  @override
  final int typeId = 1;

  @override
  Venue read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Venue(
      id: fields[0] as int,
      businessId: fields[1] as int,
      displayName: fields[2] as String?,
      legalName: fields[3] as String?,
      country: fields[4] as String?,
      city: fields[5] as String?,
      zip: fields[6] as String?,
      state: fields[7] as String?,
      timezoneName: fields[55] as String?,
      timezoneOffset: fields[56] as int?,
      address1: fields[8] as String?,
      address2: fields[9] as String?,
      imageUrl: fields[10] as String?,
      latitude: fields[53] as double?,
      longitude: fields[54] as double?,
      monday1Start: fields[11] as String?,
      monday1End: fields[12] as String?,
      monday2Start: fields[13] as String?,
      monday2End: fields[14] as String?,
      monday3Start: fields[15] as String?,
      monday3End: fields[16] as String?,
      tuesday1Start: fields[17] as String?,
      tuesday1End: fields[18] as String?,
      tuesday2Start: fields[19] as String?,
      tuesday2End: fields[20] as String?,
      tuesday3Start: fields[21] as String?,
      tuesday3End: fields[22] as String?,
      wednesday1Start: fields[23] as String?,
      wednesday1End: fields[24] as String?,
      wednesday2Start: fields[25] as String?,
      wednesday2End: fields[26] as String?,
      wednesday3Start: fields[27] as String?,
      wednesday3End: fields[28] as String?,
      thursday1Start: fields[29] as String?,
      thursday1End: fields[30] as String?,
      thursday2Start: fields[31] as String?,
      thursday2End: fields[32] as String?,
      thursday3Start: fields[33] as String?,
      thursday3End: fields[34] as String?,
      friday1Start: fields[35] as String?,
      friday1End: fields[36] as String?,
      friday2Start: fields[37] as String?,
      friday2End: fields[38] as String?,
      friday3Start: fields[39] as String?,
      friday3End: fields[40] as String?,
      saturday1Start: fields[41] as String?,
      saturday1End: fields[42] as String?,
      saturday2Start: fields[43] as String?,
      saturday2End: fields[44] as String?,
      saturday3Start: fields[45] as String?,
      saturday3End: fields[46] as String?,
      sunday1Start: fields[47] as String?,
      sunday1End: fields[48] as String?,
      sunday2Start: fields[49] as String?,
      sunday2End: fields[50] as String?,
      sunday3Start: fields[51] as String?,
      sunday3End: fields[52] as String?,
    );
  }

  @override
  void write(BinaryWriter writer, Venue obj) {
    writer
      ..writeByte(57)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.displayName)
      ..writeByte(3)
      ..write(obj.legalName)
      ..writeByte(4)
      ..write(obj.country)
      ..writeByte(5)
      ..write(obj.city)
      ..writeByte(6)
      ..write(obj.zip)
      ..writeByte(7)
      ..write(obj.state)
      ..writeByte(8)
      ..write(obj.address1)
      ..writeByte(9)
      ..write(obj.address2)
      ..writeByte(10)
      ..write(obj.imageUrl)
      ..writeByte(11)
      ..write(obj.monday1Start)
      ..writeByte(12)
      ..write(obj.monday1End)
      ..writeByte(13)
      ..write(obj.monday2Start)
      ..writeByte(14)
      ..write(obj.monday2End)
      ..writeByte(15)
      ..write(obj.monday3Start)
      ..writeByte(16)
      ..write(obj.monday3End)
      ..writeByte(17)
      ..write(obj.tuesday1Start)
      ..writeByte(18)
      ..write(obj.tuesday1End)
      ..writeByte(19)
      ..write(obj.tuesday2Start)
      ..writeByte(20)
      ..write(obj.tuesday2End)
      ..writeByte(21)
      ..write(obj.tuesday3Start)
      ..writeByte(22)
      ..write(obj.tuesday3End)
      ..writeByte(23)
      ..write(obj.wednesday1Start)
      ..writeByte(24)
      ..write(obj.wednesday1End)
      ..writeByte(25)
      ..write(obj.wednesday2Start)
      ..writeByte(26)
      ..write(obj.wednesday2End)
      ..writeByte(27)
      ..write(obj.wednesday3Start)
      ..writeByte(28)
      ..write(obj.wednesday3End)
      ..writeByte(29)
      ..write(obj.thursday1Start)
      ..writeByte(30)
      ..write(obj.thursday1End)
      ..writeByte(31)
      ..write(obj.thursday2Start)
      ..writeByte(32)
      ..write(obj.thursday2End)
      ..writeByte(33)
      ..write(obj.thursday3Start)
      ..writeByte(34)
      ..write(obj.thursday3End)
      ..writeByte(35)
      ..write(obj.friday1Start)
      ..writeByte(36)
      ..write(obj.friday1End)
      ..writeByte(37)
      ..write(obj.friday2Start)
      ..writeByte(38)
      ..write(obj.friday2End)
      ..writeByte(39)
      ..write(obj.friday3Start)
      ..writeByte(40)
      ..write(obj.friday3End)
      ..writeByte(41)
      ..write(obj.saturday1Start)
      ..writeByte(42)
      ..write(obj.saturday1End)
      ..writeByte(43)
      ..write(obj.saturday2Start)
      ..writeByte(44)
      ..write(obj.saturday2End)
      ..writeByte(45)
      ..write(obj.saturday3Start)
      ..writeByte(46)
      ..write(obj.saturday3End)
      ..writeByte(47)
      ..write(obj.sunday1Start)
      ..writeByte(48)
      ..write(obj.sunday1End)
      ..writeByte(49)
      ..write(obj.sunday2Start)
      ..writeByte(50)
      ..write(obj.sunday2End)
      ..writeByte(51)
      ..write(obj.sunday3Start)
      ..writeByte(52)
      ..write(obj.sunday3End)
      ..writeByte(53)
      ..write(obj.latitude)
      ..writeByte(54)
      ..write(obj.longitude)
      ..writeByte(55)
      ..write(obj.timezoneName)
      ..writeByte(56)
      ..write(obj.timezoneOffset);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VenueAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
