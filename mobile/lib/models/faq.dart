import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';

part 'faq.g.dart';

@HiveType(typeId: 11)
class Faq extends HiveObject {
  static const boxName = 'faqs';

  Faq({
    this.id = 0,
    this.businessId = 0,
    this.question,
    this.answer,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int businessId;

  @HiveField(2)
  String? question;

  @HiveField(3)
  String? answer;

  Faq fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonInt(json["business_id"]);
    question = json["question"];
    answer = json["answer"];
    return this;
  }

  static Future<List<Faq>> getAll(int businessId) async {
    final json = await ApiService.get('faqs?business_id=$businessId');
    final faqs = [for (final r in jsonRecords(json['data'])) Faq().fromJson(r['attributes'])];
    await Hive.box<Faq>(boxName).putAll({for (final f in faqs) f.id: f});
    return faqs;
  }
}
