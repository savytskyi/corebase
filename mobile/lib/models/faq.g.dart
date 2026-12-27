// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'faq.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class FaqAdapter extends TypeAdapter<Faq> {
  @override
  final int typeId = 11;

  @override
  Faq read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Faq(
      id: fields[0] as int,
      businessId: fields[1] as int,
      question: fields[2] as String?,
      answer: fields[3] as String?,
    );
  }

  @override
  void write(BinaryWriter writer, Faq obj) {
    writer
      ..writeByte(4)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.businessId)
      ..writeByte(2)
      ..write(obj.question)
      ..writeByte(3)
      ..write(obj.answer);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FaqAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
