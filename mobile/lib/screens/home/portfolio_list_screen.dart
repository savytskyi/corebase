import 'package:corebase/models/image.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';

class PortfolioListScreenArguments {
  final User employee;

  PortfolioListScreenArguments(this.employee);
}

class PortfolioListScreen extends StatefulWidget {
  const PortfolioListScreen({super.key});
  static const routeName = '/portfolio-list';

  @override
  State<PortfolioListScreen> createState() => _PortfolioListScreenState();
}

class _PortfolioListScreenState extends State<PortfolioListScreen> with ScreenActions, LoadsData {
  late final User _employee = routeArguments<PortfolioListScreenArguments>().employee;
  late List<ImageObject> _images = _employee.images();

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Portfolio Screen: loadUser');
    return load(() => User.getById(_employee.id), (employee) => _images = employee.images());
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const BackHeader(title: 'Portfolio'),
            Expanded(
              child: _images.isEmpty
                  ? ListStatus(
                      status: loadStatus,
                      emptyImage: 'assets/images/no_portfolio.png',
                      emptyText: 'No portfolio yet...',
                      onRetry: _load)
                  : GridView.count(
                      padding: const EdgeInsets.fromLTRB(25, 0, 25, 25),
                      crossAxisCount: 2,
                      children: [
                        for (final image in _images)
                          Padding(
                            padding: const EdgeInsets.all(5),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(5),
                              child: ContainerWithImage(imageUrl: image.imageUrl),
                            ),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
