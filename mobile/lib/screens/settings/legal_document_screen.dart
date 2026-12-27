import 'package:corebase/models/legal_document.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';

/// A document published by the business.
class LegalDocumentScreen extends StatefulWidget {
  static const aboutRoute = '/about';
  static const termsRoute = '/terms';
  static const privacyRoute = '/privacy';

  final String title;
  final String? Function(LegalDocument document) text;

  const LegalDocumentScreen._(this.title, this.text);

  const LegalDocumentScreen.about() : this._('About', _aboutText);

  const LegalDocumentScreen.terms() : this._('Terms of Service', _termsText);

  const LegalDocumentScreen.privacy() : this._('Privacy Policy', _privacyText);

  static String? _aboutText(LegalDocument document) => document.aboutBusiness;
  static String? _termsText(LegalDocument document) => document.termsOfService;
  static String? _privacyText(LegalDocument document) => document.privacyPolicy;

  @override
  State<LegalDocumentScreen> createState() => _LegalDocumentScreenState();
}

class _LegalDocumentScreenState extends State<LegalDocumentScreen>
    with ScreenActions, LoadsData {
  String _text = '';

  @override
  void onReady() => _load();

  Future<void> _load() => load(
    () async =>
        await LegalDocument.getForBusiness(Environment().businessId()) ??
        LegalDocument(),
    (document) {
      _text = widget.text(document) ?? '';
    },
  );

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          child: BackHeader(
            title: widget.title,
            children: [
              if (_text.isEmpty)
                ListStatus(
                  status: loadStatus,
                  emptyText:
                      'The business has not published this document yet.',
                  onRetry: _load,
                )
              else
                Text(_text, style: AppTextStyles.regular),
              const SizedBox(height: 22),
            ],
          ),
        ),
      ),
    );
  }
}
