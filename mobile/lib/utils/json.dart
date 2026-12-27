/// Tolerant readers for API payloads. The API leaves fields out of records the
/// caller may not see in full, so a missing value must not break parsing.
int jsonInt(dynamic value, [int fallback = 0]) => jsonIntOrNull(value) ?? fallback;

int? jsonIntOrNull(dynamic value) {
  if (value is num) return value.toInt();
  if (value is String) return int.tryParse(value);
  return null;
}

/// JSON has one number type: a latitude of exactly 52 arrives as an int.
double? jsonDouble(dynamic value) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value);
  return null;
}

DateTime? jsonDate(dynamic value) => value is String ? DateTime.tryParse(value) : null;

/// The `attributes` of each record in a JSON:API style `data` list or object.
List<Map<String, dynamic>> jsonRecords(dynamic data) {
  final records = data is List ? data : [data];
  return [
    for (final record in records)
      if (record is Map<String, dynamic> && record['attributes'] is Map<String, dynamic>) record,
  ];
}

/// Records of relationship [name] on [record].
List<Map<String, dynamic>>? jsonRelated(Map<String, dynamic> record, String name) {
  final relationships = record['relationships'];
  final relation = relationships is Map ? relationships[name] : null;
  final data = relation is Map ? relation['data'] : null;
  return data == null ? null : jsonRecords(data);
}
