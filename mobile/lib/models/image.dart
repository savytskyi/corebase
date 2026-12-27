import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/json.dart';
import 'package:hive/hive.dart';
import 'package:image_picker/image_picker.dart';

part 'image.g.dart';

@HiveType(typeId: 5)
class ImageObject extends HiveObject {
  static const boxName = 'imageObjects';

  ImageObject({
    this.id = 0,
    this.businessId,
    this.venueId,
    this.serviceId,
    this.reviewId,
    this.userId,
    this.uploaderId = 0,
    this.imageUrl,
  });

  @HiveField(0)
  int id;

  @HiveField(1)
  int? businessId;

  @HiveField(2)
  int? venueId;

  @HiveField(3)
  int? serviceId;

  @HiveField(4)
  int? reviewId;

  @HiveField(5)
  int? userId;

  @HiveField(6)
  int uploaderId;

  @HiveField(7)
  String? imageUrl;

  ImageObject fromJson(Map<String, dynamic> json) {
    id = jsonInt(json["id"]);
    businessId = jsonIntOrNull(json["business_id"]);
    venueId = jsonIntOrNull(json["venue_id"]);
    serviceId = jsonIntOrNull(json["service_id"]);
    reviewId = jsonIntOrNull(json["review_id"]);
    userId = jsonIntOrNull(json["user_id"]);
    uploaderId = jsonInt(json["uploader_id"]);
    imageUrl = json["image_url"];
    return this;
  }

  static List<ImageObject> cacheAll(List<Map<String, dynamic>> records) {
    final images = [for (final r in records) ImageObject().fromJson(r['attributes'])];
    Hive.box<ImageObject>(boxName).putAll({for (final i in images) i.id: i});
    return images;
  }

  static Future<List<ImageObject>> getForService(int serviceId) async {
    final json = await ApiService.get('images?service_id=$serviceId');
    return cacheAll(jsonRecords(json['data']));
  }

  static ImageObject? getFromBox(int id) => Hive.box<ImageObject>(boxName).get(id);

  /// Uploads [file] and returns its address.
  static Future<String?> upload(XFile file) async =>
      (await ApiService.upload('images/upload', file.path))['url'];

  static Future<XFile?> pickFromGallery() => ImagePicker().pickImage(source: ImageSource.gallery);
}
