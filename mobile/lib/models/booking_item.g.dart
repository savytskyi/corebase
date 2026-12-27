// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'booking_item.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class BookingItemAdapter extends TypeAdapter<BookingItem> {
  @override
  final int typeId = 7;

  @override
  BookingItem read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return BookingItem(
      id: fields[0] as int,
      businessId: fields[1] as int,
      venueId: fields[2] as int,
      bookingId: fields[3] as int,
      serviceId: fields[4] as int,
      employeeId: fields[5] as int,
      durationInMinutes: fields[6] as int,
      comments: fields[7] as String?,
      startAt: fields[8] as DateTime?,
      endAt: fields[9] as DateTime?,
      priceInCents: fields[10] as int?,
    );
  }

  @override
  void write(BinaryWriter writer, BookingItem obj) {
    writer
      ..writeByte(11)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.venueId)
      ..writeByte(3)
      ..write(obj.bookingId)
      ..writeByte(4)
      ..write(obj.serviceId)
      ..writeByte(5)
      ..write(obj.employeeId)
      ..writeByte(6)
      ..write(obj.durationInMinutes)
      ..writeByte(7)
      ..write(obj.comments)
      ..writeByte(8)
      ..write(obj.startAt)
      ..writeByte(9)
      ..write(obj.endAt)
      ..writeByte(10)
      ..write(obj.priceInCents);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BookingItemAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
