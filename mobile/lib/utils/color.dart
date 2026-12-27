import 'dart:ui';

extension HexColor on Color {
  /// Reads "aabbcc" or "ffaabbcc", with or without a leading "#". The value is
  /// typed in by the business, so anything else gives null.
  static Color? tryParse(String? hex) {
    final digits = hex?.trim().replaceFirst('#', '') ?? '';
    if (digits.length != 6 && digits.length != 8) return null;
    final value = int.tryParse(digits, radix: 16);
    if (value == null) return null;
    return Color(digits.length == 6 ? 0xFF000000 | value : value);
  }
}
