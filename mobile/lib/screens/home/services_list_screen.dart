import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/cell_service_simple.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';

class ServicesListScreenArguments {
  final Venue venue;

  /// Picking services for a booking: the screen returns the chosen ones.
  final bool isSelectable;
  final List<Service> selectedServices;

  /// Only this employee's services can be picked.
  final User? selectedEmployee;

  ServicesListScreenArguments(this.venue,
      {this.isSelectable = false, this.selectedServices = const [], this.selectedEmployee});
}

class ServicesListScreen extends StatefulWidget {
  const ServicesListScreen({super.key});
  static const routeName = '/services-list';

  @override
  State<ServicesListScreen> createState() => _ServicesListScreenState();
}

class _ServicesListScreenState extends State<ServicesListScreen> with ScreenActions, LoadsData {
  late final ServicesListScreenArguments _arguments = routeArguments();
  late final Set<int> _selectedIds = {for (final s in _arguments.selectedServices) s.id};
  List<Service> _services = [];
  String _query = '';

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Services List Screen: loadServices');
    return load(() => Service.getAll(Environment().businessId(), _arguments.venue.id),
        (services) => _services = services);
  }

  /// Leaves with the selection. Unless the list has loaded there is nothing to
  /// pick from, and the booking keeps what it had.
  void _leave() => Navigator.pop(
      context,
      loadStatus == LoadStatus.done
          ? _services.where((service) => _selectedIds.contains(service.id)).toList()
          : null);

  void _onTap(Service service, String? unavailableReason) {
    if (!_arguments.isSelectable) {
      Analytics.track('Services List Screen: openServiceDetails');
      Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
          arguments: ServiceDetailsScreenArguments(service, _arguments.venue));
    } else if (unavailableReason != null) {
      showMessage(unavailableReason);
    } else {
      setState(() {
        if (!_selectedIds.remove(service.id)) _selectedIds.add(service.id);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final employee = _arguments.selectedEmployee;
    final shown = _services
        .where((s) => SearchField.matches(_query, [s.displayName, s.description]))
        .toList();
    return LeavesWith(
      onBack: _leave,
      child: wrapWithBanner(Scaffold(
        body: Column(
          children: [
            BackHeader(onBack: _leave),
            SearchField(
                hint: 'Search Services', onChanged: (query) => setState(() => _query = query)),
            if (employee != null)
              Container(
                width: double.infinity,
                color: AppColors.separatorGrey,
                padding: const EdgeInsets.fromLTRB(15, 8, 15, 8),
                child: Text('Filtered for ${employee.fullName ?? 'selected employee'}',
                    textAlign: TextAlign.center, style: AppTextStyles.subtitle),
              ),
            Expanded(
              child: shown.isEmpty
                  ? ListStatus(status: loadStatus, emptyText: 'No services found', onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: shown.length,
                      itemBuilder: (_, i) {
                        final service = shown[i];
                        final reason = employee == null || employee.worksWithServices([service])
                            ? null
                            : 'Not available with ${employee.fullName ?? ''}';
                        return InkWell(
                          onTap: () => _onTap(service, reason),
                          child: CellServiceSimple(
                            service: service,
                            selected: _selectedIds.contains(service.id),
                            unavailableReason: reason,
                          ),
                        );
                      },
                    ),
            ),
            if (_arguments.isSelectable)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 36),
                child: ActionButton(text: 'Save', onTap: _leave),
              ),
          ],
        ),
      )),
    );
  }
}
