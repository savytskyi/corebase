import 'package:flutter/material.dart';
import 'package:intl_phone_number_input/intl_phone_number_input.dart';

/// A phone number with its country code. [onChanged] receives the number in
/// international format, or null while it is not valid.
class PhoneNumberField extends StatefulWidget {
  /// Prefills the field, also when it arrives after the first build.
  final String? initialNumber;
  final InputDecoration decoration;
  final ValueChanged<String?> onChanged;

  const PhoneNumberField(
      {super.key, this.initialNumber, required this.decoration, required this.onChanged});

  @override
  State<PhoneNumberField> createState() => _PhoneNumberFieldState();
}

class _PhoneNumberFieldState extends State<PhoneNumberField> {
  PhoneNumber _initialValue = PhoneNumber(isoCode: 'US');
  String? _number;
  bool _isValid = false;

  @override
  void initState() {
    super.initState();
    _prefill();
  }

  @override
  void didUpdateWidget(PhoneNumberField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialNumber != widget.initialNumber) _prefill();
  }

  Future<void> _prefill() async {
    final number = widget.initialNumber;
    if (number == null || number.isEmpty) return;
    try {
      final parsed = await PhoneNumber.getRegionInfoFromPhoneNumber(number);
      if (mounted && parsed.isoCode != null) setState(() => _initialValue = parsed);
    } catch (_) {
      // Not a number the library can read: the field stays empty.
    }
  }

  void _notify() => widget.onChanged(_isValid ? _number : null);

  @override
  Widget build(BuildContext context) {
    return InternationalPhoneNumberInput(
      onInputChanged: (value) {
        _number = value.phoneNumber;
        _notify();
      },
      onInputValidated: (isValid) {
        _isValid = isValid;
        _notify();
      },
      selectorConfig: const SelectorConfig(
        selectorType: PhoneInputSelectorType.BOTTOM_SHEET,
        countryComparator: compareCountries,
      ),
      initialValue: _initialValue,
      hintText: widget.decoration.hintText,
      errorMessage: 'Invalid phone number',
      inputDecoration: widget.decoration,
    );
  }
}

const _mainCountries = {
  'United States of America',
  'United Kingdom of Great Britain and Northern Ireland',
  'Canada',
  'Germany',
  'France',
  'Italy',
  'Austria',
  'Australia',
  'Switzerland',
  'Sweden',
  'Japan',
  'Singapore',
  'Belgium',
  'Denmark',
  'Netherlands',
  'New Zealand',
  'China',
  'Norway',
  'Poland',
  'Spain',
};

/// Puts the most used countries first, each group in alphabetical order.
int compareCountries(Country a, Country b) {
  final aName = a.name ?? '';
  final bName = b.name ?? '';
  final aIsMain = _mainCountries.contains(aName);
  if (aIsMain != _mainCountries.contains(bName)) return aIsMain ? -1 : 1;
  return aName.compareTo(bName);
}
