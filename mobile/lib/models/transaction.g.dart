// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'transaction.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class TransactionAdapter extends TypeAdapter<Transaction> {
  @override
  final int typeId = 8;

  @override
  Transaction read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Transaction(
      id: fields[0] as int,
      businessId: fields[1] as int,
      userId: fields[2] as int,
      bookingId: fields[3] as int,
      paymentMethodId: fields[4] as int,
      amountInCents: fields[5] as int,
      stripeCleared: fields[6] as bool,
      stripeStatus: fields[7] as String?,
      stripePaymentIntentId: fields[8] as String?,
      stripePaymentMethodId: fields[9] as String?,
      stripeReceiptUrl: fields[10] as String?,
      stripeChargeId: fields[11] as String?,
      createdAt: fields[12] as DateTime?,
      clearedAt: fields[13] as DateTime?,
      paymentMethodType: fields[14] as String?,
    );
  }

  @override
  void write(BinaryWriter writer, Transaction obj) {
    writer
      ..writeByte(15)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.userId)
      ..writeByte(3)
      ..write(obj.bookingId)
      ..writeByte(4)
      ..write(obj.paymentMethodId)
      ..writeByte(5)
      ..write(obj.amountInCents)
      ..writeByte(6)
      ..write(obj.stripeCleared)
      ..writeByte(7)
      ..write(obj.stripeStatus)
      ..writeByte(8)
      ..write(obj.stripePaymentIntentId)
      ..writeByte(9)
      ..write(obj.stripePaymentMethodId)
      ..writeByte(10)
      ..write(obj.stripeReceiptUrl)
      ..writeByte(11)
      ..write(obj.stripeChargeId)
      ..writeByte(12)
      ..write(obj.createdAt)
      ..writeByte(13)
      ..write(obj.clearedAt)
      ..writeByte(14)
      ..write(obj.paymentMethodType);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is TransactionAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
