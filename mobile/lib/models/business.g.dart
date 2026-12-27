// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'business.dart';

// **************************************************************************
// TypeAdapterGenerator
// **************************************************************************

class BusinessAdapter extends TypeAdapter<Business> {
  @override
  final int typeId = 0;

  @override
  Business read(BinaryReader reader) {
    final numOfFields = reader.readByte();
    final fields = <int, dynamic>{
      for (int i = 0; i < numOfFields; i++) reader.readByte(): reader.read(),
    };
    return Business(
      id: fields[0] as int,
      userId: fields[1] as int,
      displayName: fields[2] as String?,
      companyLegalName: fields[3] as String?,
      businessType: fields[4] as String?,
      country: fields[5] as String?,
      city: fields[6] as String?,
      zip: fields[7] as String?,
      state: fields[8] as String?,
      address1: fields[9] as String?,
      address2: fields[10] as String?,
      imageUrl: fields[11] as String?,
      currencySymbol: fields[12] as String?,
      currencyCode: fields[13] as String?,
      androidPackageName: fields[14] as String?,
      mobileAppColor1: fields[18] as String?,
      mobileAppColor2: fields[19] as String?,
      mobileAppColor3: fields[20] as String?,
      mobileAppColor4: fields[21] as String?,
      businessDescription: fields[22] as String?,
      stripeAccountId: fields[25] as String?,
      stripeAccountVerified: fields[26] as bool,
      googleMerchantId: fields[30] as String?,
      appleMerchantId: fields[31] as String?,
      website: fields[32] as String?,
      isCashPaymentsAvailable: fields[33] == null ? true : fields[33] as bool,
      isCardPaymentsAvailable: fields[35] == null ? false : fields[35] as bool,
      venuesIds: (fields[34] as List?)?.cast<int>(),
    );
  }

  @override
  void write(BinaryWriter writer, Business obj) {
    writer
      ..writeByte(28)
      ..writeByte(0)
      ..write(obj.id)
      ..writeByte(1)
      ..write(obj.userId)
      ..writeByte(2)
      ..write(obj.displayName)
      ..writeByte(3)
      ..write(obj.companyLegalName)
      ..writeByte(4)
      ..write(obj.businessType)
      ..writeByte(5)
      ..write(obj.country)
      ..writeByte(6)
      ..write(obj.city)
      ..writeByte(7)
      ..write(obj.zip)
      ..writeByte(8)
      ..write(obj.state)
      ..writeByte(9)
      ..write(obj.address1)
      ..writeByte(10)
      ..write(obj.address2)
      ..writeByte(11)
      ..write(obj.imageUrl)
      ..writeByte(12)
      ..write(obj.currencySymbol)
      ..writeByte(13)
      ..write(obj.currencyCode)
      ..writeByte(14)
      ..write(obj.androidPackageName)
      ..writeByte(18)
      ..write(obj.mobileAppColor1)
      ..writeByte(19)
      ..write(obj.mobileAppColor2)
      ..writeByte(20)
      ..write(obj.mobileAppColor3)
      ..writeByte(21)
      ..write(obj.mobileAppColor4)
      ..writeByte(22)
      ..write(obj.businessDescription)
      ..writeByte(25)
      ..write(obj.stripeAccountId)
      ..writeByte(26)
      ..write(obj.stripeAccountVerified)
      ..writeByte(30)
      ..write(obj.googleMerchantId)
      ..writeByte(31)
      ..write(obj.appleMerchantId)
      ..writeByte(32)
      ..write(obj.website)
      ..writeByte(33)
      ..write(obj.isCashPaymentsAvailable)
      ..writeByte(34)
      ..write(obj.venuesIds)
      ..writeByte(35)
      ..write(obj.isCardPaymentsAvailable);
  }

  @override
  int get hashCode => typeId.hashCode;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BusinessAdapter &&
          runtimeType == other.runtimeType &&
          typeId == other.typeId;
}
