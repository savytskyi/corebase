import 'package:corebase/utils/datetime_extensions.dart';
import 'package:corebase/utils/initials.dart';
import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';

part 'venue.g.dart';

@HiveType(typeId: 1)
class Venue extends HiveObject {
  static const boxName = 'venues';

  Venue({
    this.id = 0,
    this.businessId = 0,
    this.displayName,
    this.legalName,
    this.country,
    this.city,
    this.zip,
    this.state,
    this.timezoneName,
    this.timezoneOffset,

    this.address1,
    this.address2,
    this.imageUrl,
    this.latitude,
    this.longitude,

    this.monday1Start,
    this.monday1End,
    this.monday2Start,
    this.monday2End,
    this.monday3Start,
    this.monday3End,
    this.tuesday1Start,
    this.tuesday1End,
    this.tuesday2Start,
    this.tuesday2End,
    this.tuesday3Start,
    this.tuesday3End,
    this.wednesday1Start,
    this.wednesday1End,
    this.wednesday2Start,
    this.wednesday2End,
    this.wednesday3Start,
    this.wednesday3End,
    this.thursday1Start,
    this.thursday1End,
    this.thursday2Start,
    this.thursday2End,
    this.thursday3Start,
    this.thursday3End,
    this.friday1Start,
    this.friday1End,
    this.friday2Start,
    this.friday2End,
    this.friday3Start,
    this.friday3End,
    this.saturday1Start,
    this.saturday1End,
    this.saturday2Start,
    this.saturday2End,
    this.saturday3Start,
    this.saturday3End,
    this.sunday1Start,
    this.sunday1End,
    this.sunday2Start,
    this.sunday2End,
    this.sunday3Start,
    this.sunday3End,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  String? displayName;

  @HiveField(3)
  String? legalName;

  @HiveField(4)
  String? country;

  @HiveField(5)
  String? city;

  @HiveField(6)
  String? zip;

  @HiveField(7)
  String? state;

  @HiveField(8)
  String? address1;

  @HiveField(9)
  String? address2;

  @HiveField(10)
  String? imageUrl;

  @HiveField(11)
  String? monday1Start;

  @HiveField(12)
  String? monday1End;

  @HiveField(13)
  String? monday2Start;

  @HiveField(14)
  String? monday2End;

  @HiveField(15)
  String? monday3Start;

  @HiveField(16)
  String? monday3End;

  @HiveField(17)
  String? tuesday1Start;

  @HiveField(18)
  String? tuesday1End;

  @HiveField(19)
  String? tuesday2Start;

  @HiveField(20)
  String? tuesday2End;

  @HiveField(21)
  String? tuesday3Start;

  @HiveField(22)
  String? tuesday3End;

  @HiveField(23)
  String? wednesday1Start;

  @HiveField(24)
  String? wednesday1End;

  @HiveField(25)
  String? wednesday2Start;

  @HiveField(26)
  String? wednesday2End;

  @HiveField(27)
  String? wednesday3Start;

  @HiveField(28)
  String? wednesday3End;

  @HiveField(29)
  String? thursday1Start;

  @HiveField(30)
  String? thursday1End;

  @HiveField(31)
  String? thursday2Start;

  @HiveField(32)
  String? thursday2End;

  @HiveField(33)
  String? thursday3Start;

  @HiveField(34)
  String? thursday3End;

  @HiveField(35)
  String? friday1Start;

  @HiveField(36)
  String? friday1End;

  @HiveField(37)
  String? friday2Start;

  @HiveField(38)
  String? friday2End;

  @HiveField(39)
  String? friday3Start;

  @HiveField(40)
  String? friday3End;

  @HiveField(41)
  String? saturday1Start;

  @HiveField(42)
  String? saturday1End;

  @HiveField(43)
  String? saturday2Start;

  @HiveField(44)
  String? saturday2End;

  @HiveField(45)
  String? saturday3Start;

  @HiveField(46)
  String? saturday3End;

  @HiveField(47)
  String? sunday1Start;

  @HiveField(48)
  String? sunday1End;

  @HiveField(49)
  String? sunday2Start;

  @HiveField(50)
  String? sunday2End;

  @HiveField(51)
  String? sunday3Start;

  @HiveField(52)
  String? sunday3End;

  @HiveField(53)
  double? latitude;

  @HiveField(54)
  double? longitude;

  @HiveField(55)
  String? timezoneName;

  @HiveField(56)
  int? timezoneOffset;

  Venue fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    displayName = json["display_name"];
    legalName = json["legal_name"];
    country = json["country"];
    city = json["city"];
    zip = json["zip"];
    state = json["state"];
    address1 = json["address1"];
    address2 = json["address2"];
    imageUrl = json["image_url"];
    latitude = jsonDouble(json["latitude"]);
    longitude = jsonDouble(json["longitude"]);
    timezoneName = json["timezone_name"];
    timezoneOffset = jsonIntOrNull(json["timezone_offset"]);
    monday1Start = json["monday1_start"];
    monday1End = json["monday1_end"];
    monday2Start = json["monday2_start"];
    monday2End = json["monday2_end"];
    monday3Start = json["monday3_start"];
    monday3End = json["monday3_end"];
    tuesday1Start = json["tuesday1_start"];
    tuesday1End = json["tuesday1_end"];
    tuesday2Start = json["tuesday2_start"];
    tuesday2End = json["tuesday2_end"];
    tuesday3Start = json["tuesday3_start"];
    tuesday3End = json["tuesday3_end"];
    wednesday1Start = json["wednesday1_start"];
    wednesday1End = json["wednesday1_end"];
    wednesday2Start = json["wednesday2_start"];
    wednesday2End = json["wednesday2_end"];
    wednesday3Start = json["wednesday3_start"];
    wednesday3End = json["wednesday3_end"];
    thursday1Start = json["thursday1_start"];
    thursday1End = json["thursday1_end"];
    thursday2Start = json["thursday2_start"];
    thursday2End = json["thursday2_end"];
    thursday3Start = json["thursday3_start"];
    thursday3End = json["thursday3_end"];
    friday1Start = json["friday1_start"];
    friday1End = json["friday1_end"];
    friday2Start = json["friday2_start"];
    friday2End = json["friday2_end"];
    friday3Start = json["friday3_start"];
    friday3End = json["friday3_end"];
    saturday1Start = json["saturday1_start"];
    saturday1End = json["saturday1_end"];
    saturday2Start = json["saturday2_start"];
    saturday2End = json["saturday2_end"];
    saturday3Start = json["saturday3_start"];
    saturday3End = json["saturday3_end"];
    sunday1Start = json["sunday1_start"];
    sunday1End = json["sunday1_end"];
    sunday2Start = json["sunday2_start"];
    sunday2End = json["sunday2_end"];
    sunday3Start = json["sunday3_start"];
    sunday3End = json["sunday3_end"];
    return this;
  }

  static List<Venue> cacheAll(List<Map<String, dynamic>> records) {
    final venues = [for (final r in records) Venue().fromJson(r['attributes'])];
    Hive.box<Venue>(boxName).putAll({for (final v in venues) v.id: v});
    return venues;
  }

  static Venue? getFromBox(int id) => Hive.box<Venue>(boxName).get(id);

  String initials() => initialsOf(displayName);

  String fullAddress() => _addressParts([address1, address2, _locality, zip, country], '\n');

  String shortAddress() => _addressParts([
        address1,
        address2,
        _addressParts([_locality, zip, country], ', '),
      ], '\n');

  String get _locality => _addressParts([city, state], ' ');

  static String _addressParts(List<String?> parts, String separator) =>
      parts.whereType<String>().map((s) => s.trim()).where((s) => s.isNotEmpty).join(separator);

  /// Minutes ahead of UTC at this moment.
  int timezoneOffsetMinutes() => timezoneName == null
      ? timezoneOffset ?? 0
      : DateTime.now().toCustomTimeZone(timezoneName).timeZoneOffset.inMinutes;
}
