import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:corebase/utils/session.dart';
import 'package:hive/hive.dart';

part 'business.g.dart';

@HiveType(typeId: 0)
class Business extends HiveObject {

  static const boxName = 'businesses';

  Business({
    this.id = 0,
    this.userId = 0,
    this.displayName,
    this.companyLegalName,
    this.businessType,
    this.country,
    this.city,
    this.zip,
    this.state,

    this.address1,
    this.address2,
    this.imageUrl,
    this.currencySymbol,
    this.currencyCode,
    this.androidPackageName,
    this.mobileAppColor1,
    this.mobileAppColor2,
    this.mobileAppColor3,
    this.mobileAppColor4,
    this.businessDescription,

    this.stripeAccountId,

    this.stripeAccountVerified = false,
    this.googleMerchantId,
    this.appleMerchantId,
    this.website,
    this.isCashPaymentsAvailable = true,
    this.isCardPaymentsAvailable = false,
    this.venuesIds,

  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int userId;

  @HiveField(2)
  String? displayName;

  @HiveField(3)
  String? companyLegalName;

  @HiveField(4)
  String? businessType;

  @HiveField(5)
  String? country;

  @HiveField(6)
  String? city;

  @HiveField(7)
  String? zip;

  @HiveField(8)
  String? state;

  @HiveField(9)
  String? address1;

  @HiveField(10)
  String? address2;

  @HiveField(11)
  String? imageUrl;

  @HiveField(12)
  String? currencySymbol;

  @HiveField(13)
  String? currencyCode;

  @HiveField(14)
  String? androidPackageName;

  // Field numbers 15-17, 23-24 and 27-29 belonged to removed properties. Do not reuse
  // them: devices may still hold them in the local cache.

  @HiveField(18)
  String? mobileAppColor1;

  @HiveField(19)
  String? mobileAppColor2;

  @HiveField(20)
  String? mobileAppColor3;

  @HiveField(21)
  String? mobileAppColor4;

  @HiveField(22)
  String? businessDescription;

  @HiveField(25)
  String? stripeAccountId;

  @HiveField(26)
  bool stripeAccountVerified;

  @HiveField(30)
  String? googleMerchantId;

  @HiveField(31)
  String? appleMerchantId;

  @HiveField(32)
  String? website;

  /// Whether customers can pay at the venue.
  @HiveField(33, defaultValue: true)
  bool isCashPaymentsAvailable;

  /// The venues the server has last listed. Null until it has, and in caches of older versions.
  @HiveField(34)
  List<int>? venuesIds;

  @HiveField(35, defaultValue: false)
  bool isCardPaymentsAvailable;

  Business fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    userId = jsonInt(json["user_id"]);
    displayName = json["display_name"];
    companyLegalName = json["company_legal_name"];
    businessType = json["business_type"];
    country = json["country"];
    city = json["city"];
    zip = json["zip"];
    state = json["state"];
    address1 = json["address1"];
    address2 = json["address2"];
    imageUrl = json["image_url"];
    currencySymbol = json["currency_symbol"];
    currencyCode = json["currency_code"];
    androidPackageName = json["android_package_name"];
    mobileAppColor1 = json["mobile_app_color_1"];
    mobileAppColor2 = json["mobile_app_color_2"];
    mobileAppColor3 = json["mobile_app_color_3"];
    mobileAppColor4 = json["mobile_app_color_4"];
    businessDescription = json["business_description"];
    website = json["website"];
    stripeAccountId = json["stripe_account_id"];
    stripeAccountVerified = json["stripe_account_verified"] == true;
    googleMerchantId = json["google_merchant_id"];
    appleMerchantId = json["apple_merchant_id"];
    isCashPaymentsAvailable = json["is_cash_payments_available"] != false;
    isCardPaymentsAvailable = json["is_card_payments_available"] == true;
    return this;
  }

  /// Loads and caches the business. Its venues come along for signed-in users
  /// unless only the public [mainDetailsOnly] are wanted.
  static Future<Business?> getById(int businessId, {bool mainDetailsOnly = false}) async {
    final publicOnly = mainDetailsOnly || !await Session.isLoggedIn();
    final json = await ApiService.get(publicOnly
        ? 'businesses/$businessId/main-details'
        : 'businesses/$businessId?include[]=venues');
    final record = jsonRecords(json['data']).firstOrNull;
    if (record == null) return null;

    final business = Business().fromJson(record['attributes']);
    final venues = jsonRelated(record, 'venues');
    // The details for everybody come without the venues.
    business.venuesIds = venues == null
        ? getFromBox(business.id)?.venuesIds
        : [for (final venue in Venue.cacheAll(venues)) venue.id];
    await Hive.box<Business>(boxName).put(business.id, business);
    PaymentMethod.setupStripe();
    return business;
  }

  static Business? getFromBox(int id) => Hive.box<Business>(boxName).get(id);

  int calculateTotalInCents(List<Service> services) =>
      services.fold(0, (total, service) => total + service.priceInCents);

  /// The price of [services] with the currency symbol.
  String calculateTotal(List<Service> services) =>
      formatPrice(calculateTotalInCents(services));

  String formatPrice(int cents) => '${currencySymbol ?? ''}${(cents / 100).toStringAsFixed(2)}';

  String priceOf(Service service) => '${currencySymbol ?? ''}${service.formattedPrice()}';

  /// Those that can be booked. The box also keeps deleted ones, which earlier bookings show.
  List<Venue> venues() =>
      venuesIds?.map(Venue.getFromBox).nonNulls.toList() ??
      Hive.box<Venue>(Venue.boxName).values.where((venue) => venue.businessId == id).toList();
}
