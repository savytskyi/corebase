import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';

part 'legal_document.g.dart';

@HiveType(typeId: 10)
class LegalDocument extends HiveObject {
  static const boxName = 'legal_documents';

  LegalDocument({
    this.id = 0,
    this.businessId = 0,
    this.privacyPolicy,
    this.termsOfService,
    this.aboutBusiness,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  String? privacyPolicy;

  @HiveField(3)
  String? termsOfService;

  @HiveField(4)
  String? aboutBusiness;

  LegalDocument fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    privacyPolicy = json["privacy_policy"];
    termsOfService = json["terms_of_service"];
    aboutBusiness = json["about_business"];
    return this;
  }

  /// The texts the business published, or null when it has none.
  static Future<LegalDocument?> getForBusiness(int businessId) async {
    final json = await ApiService.get(
      'legal-documents?business_id=$businessId',
    );
    final record = jsonRecords(json['data'] ?? []).firstOrNull;
    if (record == null) return null;
    final document = LegalDocument().fromJson(record['attributes']);
    await Hive.box<LegalDocument>(boxName).put(document.id, document);
    return document;
  }
}
