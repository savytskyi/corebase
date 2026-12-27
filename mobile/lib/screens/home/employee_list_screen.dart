import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';

class EmployeeListScreenArguments {
  final Venue venue;

  EmployeeListScreenArguments(this.venue);
}

class EmployeeListScreen extends StatefulWidget {
  const EmployeeListScreen({super.key});
  static const routeName = '/employee-list';

  @override
  State<EmployeeListScreen> createState() => _EmployeeListScreenState();
}

class _EmployeeListScreenState extends State<EmployeeListScreen> with ScreenActions, LoadsData {
  late final Venue _venue = routeArguments<EmployeeListScreenArguments>().venue;
  List<User> _employees = [];
  String _query = '';

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Employees List Screen: loadEmployee');
    return load(
        () => User.getStaff('employee', Environment().businessId(), venueId: _venue.id),
        (employees) => _employees = employees);
  }

  void _open(User employee) {
    Analytics.track('Employees List Screen: openEmployeeDetails');
    Navigator.pushNamed(context, EmployeeDetailsScreen.routeName,
        arguments: EmployeeDetailsScreenArguments(employee, _venue));
  }

  @override
  Widget build(BuildContext context) {
    final shown = _employees
        .where((e) => SearchField.matches(
            _query, [e.fullName, e.employeeShortDescription, e.employeeLongDescription]))
        .toList();
    return wrapWithBanner(
      Scaffold(
        body: Column(
          children: [
            const BackHeader(),
            SearchField(onChanged: (query) => setState(() => _query = query)),
            Expanded(
              child: shown.isEmpty
                  ? ListStatus(
                      status: loadStatus, emptyText: 'No employees found', onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: shown.length,
                      itemBuilder: (_, i) {
                        final employee = shown[i];
                        return InkWell(
                          onTap: () => _open(employee),
                          child: ListRow(
                            title: employee.fullName ?? '',
                            subtitle: employee.employeeShortDescription ?? '',
                            initials: employee.initials(),
                            imageUrl: employee.imageUrl,
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
