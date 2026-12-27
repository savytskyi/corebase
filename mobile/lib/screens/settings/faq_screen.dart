import 'package:corebase/models/faq.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';

class FAQScreen extends StatefulWidget {
  const FAQScreen({super.key});
  static const routeName = '/faq';

  @override
  State<FAQScreen> createState() => _FAQScreenState();
}

class _FAQScreenState extends State<FAQScreen> with ScreenActions, LoadsData {
  List<Faq> _faqs = [];

  @override
  void onReady() {
    Analytics.track('FAQ Screen: loadFaqs');
    _load();
  }

  Future<void> _load() =>
      load(() => Faq.getAll(Environment().businessId()), (faqs) => _faqs = faqs);

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const BackHeader(title: 'FAQ'),
            Expanded(
              child: _faqs.isEmpty
                  ? ListStatus(status: loadStatus, emptyText: 'No questions yet', onRetry: _load)
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(25, 0, 25, 0),
                      itemCount: _faqs.length,
                      itemBuilder: (_, i) => _card(_faqs[i]),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card(Faq faq) {
    return Card(
      elevation: 8,
      margin: const EdgeInsets.fromLTRB(4, 4, 4, 19),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(10, 15, 10, 15),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(faq.question ?? '', style: AppTextStyles.bold),
            const SizedBox(height: 10),
            Text(faq.answer ?? '', style: AppTextStyles.regular),
          ],
        ),
      ),
    );
  }
}
