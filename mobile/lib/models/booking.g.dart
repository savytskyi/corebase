// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'booking.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class BookingAdapter extends TypeAdapter<Booking> {
  @override
  final int typeId = 6;

  @override
  Booking read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Booking(
      id: fields[0] as int,
      businessId: fields[1] as int,
      venueId: fields[2] as int,
      customerId: fields[3] as int,
      amountInCents: fields[14] as int,
      comments: fields[4] as String?,
      paymentMethodType: fields[5] as String?,
      stripePaymentMethodId: fields[6] as String?,
      paymentMethodId: fields[7] as int?,
      transactionId: fields[8] as int?,
      startAt: fields[9] as DateTime?,
      endAt: fields[10] as DateTime?,
      cancelledAt: fields[11] as DateTime?,
      cancelledByUserId: fields[12] as int?,
      paymentStatus: fields[15] as String?,
      paymentDueAt: fields[16] as DateTime?,
    )..bookingItemsIds = (fields[13] as List).cast<int>();
  }

  @override
  void write(BinaryWriter writer, Booking obj) {
    writer
      ..writeByte(17)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.venueId)
      ..writeByte(3)
      ..write(obj.customerId)
      ..writeByte(4)
      ..write(obj.comments)
      ..writeByte(5)
      ..write(obj.paymentMethodType)
      ..writeByte(6)
      ..write(obj.stripePaymentMethodId)
      ..writeByte(7)
      ..write(obj.paymentMethodId)
      ..writeByte(8)
      ..write(obj.transactionId)
      ..writeByte(9)
      ..write(obj.startAt)
      ..writeByte(10)
      ..write(obj.endAt)
      ..writeByte(11)
      ..write(obj.cancelledAt)
      ..writeByte(12)
      ..write(obj.cancelledByUserId)
      ..writeByte(13)
      ..write(obj.bookingItemsIds)
      ..writeByte(14)
      ..write(obj.amountInCents)
      ..writeByte(15)
      ..write(obj.paymentStatus)
      ..writeByte(16)
      ..write(obj.paymentDueAt);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BookingAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
