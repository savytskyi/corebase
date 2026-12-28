import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:flutter/material.dart';

class SearchField extends StatefulWidget {
  final String hint;

  /// Receives the text as it is typed, ready for [matches].
  final ValueChanged<String> onChanged;

  /// Tapping the cross in an empty field.
  final VoidCallback? onClose;

  const SearchField({super.key, this.hint = 'Search', required this.onChanged, this.onClose});

  /// Whether any of [fields] contains [query], ignoring case.
  static bool matches(String query, List<String?> fields) {
    final wanted = query.trim().toLowerCase();
    return wanted.isEmpty ||
        fields.any((field) => field != null && field.toLowerCase().contains(wanted));
  }

  @override
  State<SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<SearchField> {
  final _controller = TextEditingController();

  static const _border =
      UnderlineInputBorder(borderSide: BorderSide(color: AppColors.almostWhite, width: 0.5));

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String text) {
    setState(() {});
    widget.onChanged(text);
  }

  void _onCross() {
    if (_controller.text.isEmpty) {
      widget.onClose?.call();
    } else {
      _controller.clear();
      _onChanged('');
    }
  }

  @override
  Widget build(BuildContext context) {
    return TextField(
      style: AppTextStyles.searchField,
      cursorColor: Environment().brandColor(),
      controller: _controller,
      onChanged: _onChanged,
      decoration: InputDecoration(
        border: _border,
        enabledBorder: _border,
        focusedBorder: _border,
        hintText: widget.hint,
        hintStyle: AppTextStyles.searchField.copyWith(color: AppColors.almostWhite),
        contentPadding: const EdgeInsets.fromLTRB(16, 5, 16, 16),
        suffixIcon: _controller.text.isEmpty && widget.onClose == null
            ? null
            : IconButton(
                tooltip: _controller.text.isEmpty ? 'Close search' : 'Clear search',
                onPressed: _onCross,
                icon: Icon(
                  Icons.clear,
                  color: _controller.text.isEmpty
                      ? AppColors.textSubtitle
                      : Environment().brandColor(),
                ),
              ),
      ),
    );
  }
}
