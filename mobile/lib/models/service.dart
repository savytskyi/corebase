import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/initials.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'service.g.dart';

@HiveType(typeId: 3)
class Service extends HiveObject {
  static const boxName = 'services';

  Service({
    this.id = 0,
    this.businessId = 0,
    this.displayName,
    this.description,
    this.imageUrl,
    this.priceInCents = 0,
    this.durationInMinutes = 0,
    List<int>? employees,
    List<int>? venues,
  }) :
        employeesIds = employees ?? [],
        venuesIds = venues ?? [];

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  String? displayName;

  @HiveField(3)
  String? description;

  @HiveField(4)
  String? imageUrl;

  @HiveField(5)
  int priceInCents;

  @HiveField(6)
  int durationInMinutes;

  @HiveField(7)
  List<int> employeesIds;

  @HiveField(8)
  List<int> venuesIds;

  Service fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    displayName = json["display_name"];
    description = json["description"];
    priceInCents = jsonInt(json["price_in_cents"]);
    durationInMinutes = jsonInt(json["duration_in_minutes"]);
    imageUrl = json["image_url"];
    return this;
  }

  /// Parses and caches services sent as part of another record.
  static List<Service> cacheAll(List<Map<String, dynamic>> records) {
    final services = [for (final r in records) Service().fromJson(r['attributes'])];
    Hive.box<Service>(boxName).putAll({for (final s in services) s.id: s});
    return services;
  }

  static Future<List<Service>> getAll(int businessId, int venueId) async {
    final json = await ApiService.get('services?business_id=$businessId&venue_id=$venueId');
    return cacheAll(jsonRecords(json['data']));
  }

  static Future<Service?> getById(int serviceId) async {
    final session = Session.cacheGeneration;
    final json =
        await ApiService.get('services/$serviceId?include[]=employees&include[]=venues');
    final record = jsonRecords(json['data']).firstOrNull;
    if (record == null) return null;

    final service = Service().fromJson(record['attributes']);
    final employees = User.parseRecords(jsonRelated(record, 'employees') ?? []);
    final venues = [
      for (final entry in jsonRelated(record, 'venues') ?? <Map<String, dynamic>>[])
        Venue().fromJson(entry['attributes'])
    ];
    service.employeesIds = employees.users.map((employee) => employee.id).toList();
    service.venuesIds = venues.map((venue) => venue.id).toList();
    await Session.writePrivateCache(session, () async {
      await employees.persist();
      if (venues.isNotEmpty) {
        await Hive.box<Venue>(Venue.boxName).putAll({for (final venue in venues) venue.id: venue});
      }
      await Hive.box<Service>(boxName).put(service.id, service);
    });
    return service;
  }

  String initials() => initialsOf(displayName);

  String shortDesc(int maxSymbols) {
    final text = description ?? '';
    return text.length > maxSymbols ? '${text.substring(0, maxSymbols)}...' : text;
  }

  List<User> employees() => employeesIds.map(User.getFromBox).nonNulls.toList();

  static Service? getFromBox(int id) => Hive.box<Service>(boxName).get(id);

  /// The price without a currency symbol, such as "12.50".
  String formattedPrice() => (priceInCents / 100).toStringAsFixed(2);
}
