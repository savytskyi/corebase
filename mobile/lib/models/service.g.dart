// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'service.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class ServiceAdapter extends TypeAdapter<Service> {
  @override
  final int typeId = 3;

  @override
  Service read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Service(
      id: fields[0] as int,
      businessId: fields[1] as int,
      displayName: fields[2] as String?,
      description: fields[3] as String?,
      imageUrl: fields[4] as String?,
      priceInCents: fields[5] as int,
      durationInMinutes: fields[6] as int,
    )
      ..employeesIds = (fields[7] as List).cast<int>()
      ..venuesIds = (fields[8] as List).cast<int>();
  }

  @override
  void write(BinaryWriter writer, Service obj) {
    writer
      ..writeByte(9)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.displayName)
      ..writeByte(3)
      ..write(obj.description)
      ..writeByte(4)
      ..write(obj.imageUrl)
      ..writeByte(5)
      ..write(obj.priceInCents)
      ..writeByte(6)
      ..write(obj.durationInMinutes)
      ..writeByte(7)
      ..write(obj.employeesIds)
      ..writeByte(8)
      ..write(obj.venuesIds);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ServiceAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
