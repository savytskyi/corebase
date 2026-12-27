import 'dart:async';

import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/authorization/login_verification_screen.dart';
import 'package:corebase/screens/home/booking_calendar_screen.dart';
import 'package:corebase/screens/home/booking_confirmation_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/services_list_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/booking_slots.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_sections.dart';
import 'package:corebase/widgets/cell_service_simple.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:corebase/widgets/snapping_row.dart';
import 'package:corebase/widgets/venue_map.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:intl/intl.dart';

class BookingScreenArguments {
  final Venue venue;
  final Service? service;
  final User? employee;

  BookingScreenArguments(this.venue, {this.service, this.employee});
}

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, this.now = DateTime.now});
  final DateTime Function() now;
  static const routeName = '/booking';

  @override
  State<BookingScreen> createState() => _BookingScreenState();

  /// Starts a booking, once the customer has a verified phone number. A server that can
  /// not send a code takes bookings without one.
  static Future<void> open(BuildContext context, Venue venue,
      {Service? service, User? employee}) async {
    // The calling screen may be gone by the time the server answers.
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    void showMessage(String message) {
      if (messenger.mounted) messenger.showSnackBar(SnackBar(content: Text(message)));
    }

    try {
      final userId = await Session.userId();
      final user = userId == null ? null : await User.getById(userId);
      final isVerified = (user?.phoneNumber ?? '').isNotEmpty && user!.isPhoneVerified;
      if (!isVerified) await Features.ensureLoaded();
      if (!navigator.mounted) return;
      if (user == null) {
        showMessage('Could not load your details. Please try again.');
      } else if (!isVerified && Features.sms) {
        navigator.pushNamed(LoginVerificationScreen.routeName,
            arguments: LoginVerificationScreenArguments(
                mode: VerificationMode.phone, venue: venue, service: service, employee: employee));
      } else if (Environment().business() == null) {
        showMessage('Could not load the business details. Please try again.');
      } else {
        navigator.pushNamed(routeName,
            arguments: BookingScreenArguments(venue, service: service, employee: employee));
      }
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      showMessage(errorMessage(e));
    }
  }
}

class _BookingScreenState extends State<BookingScreen>
    with ScreenActions, LoadsData, WidgetsBindingObserver {
  late final BookingScreenArguments _arguments = routeArguments();
  late List<Service> _services = [if (_arguments.service != null) _arguments.service!];
  late User? _employee = _arguments.employee;
  List<User> _employees = [];
  BookingSlot? _slot;
  PaymentChoice? _payment;
  Timer? _slotExpiry;

  Venue get _venue => _arguments.venue;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    _slotExpiry?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _revalidateTime();
  }

  void _revalidateTime() {
    _slotExpiry?.cancel();
    final slot = _slot;
    if (slot == null) return;
    final now = widget.now();
    if (slot.hasStarted(now)) {
      setState(() => _slot = null);
    } else {
      _slotExpiry = Timer(
        slot.startAt.difference(now) + const Duration(milliseconds: 1),
        _revalidateTime,
      );
    }
  }

  @override
  void onReady() {
    Analytics.track('Booking Screen: build');
    _load();
  }

  Future<void> _load() {
    Analytics.track('Booking Screen: loadEmployee');
    return load(() => User.getStaff('employee', Environment().businessId(), venueId: _venue.id),
        (employees) => _employees = employees);
  }

  Future<void> _pickServices() async {
    Analytics.track('Booking Screen: openServicesList');
    final services = await Navigator.pushNamed(context, ServicesListScreen.routeName,
        arguments: ServicesListScreenArguments(_venue,
            isSelectable: true,
            selectedServices: _services,
            selectedEmployee: _employee)) as List<Service>?;
    if (services == null || !mounted) return;
    setState(() {
      final before = {for (final s in _services) s.id};
      final after = {for (final s in services) s.id};
      // The picked time was only known to fit the services picked before it.
      if (before.length != after.length || !before.containsAll(after)) _slot = null;
      _services = services;
    });
  }

  void _openService(Service service) {
    Analytics.track('Booking Screen: openServiceDetails');
    Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
        arguments: ServiceDetailsScreenArguments(service, _venue, bookingMode: true));
  }

  void _pickEmployee(User employee) {
    if (!employee.worksWithServices(_services)) {
      showMessage('Selected employee does not provide selected services');
      return;
    }
    setState(() {
      _employee = employee;
      if (_slot?.employeeId != employee.id) _slot = null;
    });
  }

  Future<void> _pickTime() async {
    if (_services.isEmpty) {
      showMessage('Please select services first');
      return;
    }
    _revalidateTime();
    Analytics.track('Booking Screen: openCalendarScreen');
    final slot = await Navigator.pushNamed(
      context,
      BookingCalendarScreen.routeName,
      arguments: BookingCalendarScreenArguments(
        venue: _venue,
        services: _services,
        employee: _employee,
        selected: _slot,
        now: widget.now,
      ),
    ) as BookingSlot?;
    if (!mounted) return;
    setState(() {
      _slot = slot;
      // Without a preference, the employee comes with the time.
      if (slot != null) {
        _employee ??= _employees.where((employee) => employee.id == slot.employeeId).firstOrNull ??
            User.getFromBox(slot.employeeId);
      }
    });
    _revalidateTime();
  }

  Future<void> _pickPayment() async {
    Analytics.track('Booking Screen: openPaymentMethods');
    final payment = await Navigator.pushNamed(context, YourCardsScreen.routeName,
        arguments: YourCardsScreenArguments(true)) as PaymentChoice?;
    if (payment != null && mounted) setState(() => _payment = payment);
  }

  Future<void> _proceed() async {
    _revalidateTime();
    final employee = _employee;
    final slot = _slot;
    final business = Environment().business();
    final amount = business?.calculateTotalInCents(_services) ?? 0;
    // There is nothing to charge a card with.
    final payment = business != null && amount == 0 ? const PaymentChoice.cash() : _payment;
    if (_services.isEmpty) {
      showMessage('Please select services first');
    } else if (slot == null) {
      showMessage('Please choose an available appointment time.');
    } else if (employee == null) {
      showMessage('Please select an employee first.');
    } else if (payment == null) {
      final unavailable = business != null &&
          !business.isCashPaymentsAvailable &&
          !(Features.cardPayments && business.isCardPaymentsAvailable);
      showMessage(unavailable
          ? 'Online payment is unavailable. Please contact the business to book.'
          : 'Please select the payment method first.');
    } else if (business == null) {
      showMessage('Could not load the business details. Please try again.');
    } else {
      Analytics.track('Booking Screen: openBookingConfirmation');
      final booking = Booking(
        businessId: business.id,
        venueId: _venue.id,
        customerId: await Session.userId() ?? 0,
        startAt: slot.startAt,
        endAt: slot.endAt,
        amountInCents: amount,
        paymentMethodType: payment.card?.paymentMethodType ?? 'cash',
        paymentMethodId: payment.card?.id,
        stripePaymentMethodId: payment.card?.stripePaymentMethodId,
      );
      if (!mounted) return;
      final chooseAnotherTime = await Navigator.pushNamed<bool>(
        context,
        BookingConfirmationScreen.routeName,
        arguments: BookingConfirmationScreenArguments(
          booking: booking,
          items: _bookingItems(business.id, employee, slot),
          services: _services,
          employee: employee,
          venue: _venue,
          now: widget.now,
        ),
      );
      if (!mounted) return;
      if (chooseAnotherTime == true) {
        setState(() {
          _slot = null;
          _employee = null;
        });
        await _load();
      }
      if (mounted) _revalidateTime();
    }
  }

  /// One item per service, one after another.
  List<BookingItem> _bookingItems(int businessId, User employee, BookingSlot slot) {
    var startAt = slot.startAt;
    final items = <BookingItem>[];
    for (final service in _services) {
      final endAt = startAt.add(Duration(minutes: service.durationInMinutes));
      items.add(BookingItem(
        businessId: businessId,
        venueId: _venue.id,
        serviceId: service.id,
        employeeId: employee.id,
        durationInMinutes: service.durationInMinutes,
        startAt: startAt,
        endAt: endAt,
      ));
      startAt = endAt;
    }
    return items;
  }

  @override
  Widget build(BuildContext context) {
    final total = Environment().business()?.calculateTotal(_services) ?? '';
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              BackHeader(
                title:
                    _services.length == 1 ? _services.single.displayName ?? 'Booking' : 'Booking',
                subtitle: _services.length == 1 ? _services.single.shortDesc(90) : null,
              ),
              ..._servicesSection(),
              ..._employeesSection(),
              ..._timeSection(),
              const Separator(padding: EdgeInsets.fromLTRB(25, 0, 25, 12)),
              SectionHeader('Payment Type',
                  padding: const EdgeInsets.fromLTRB(25, 6, 25, 5),
                  action: _payment == null ? 'Select' : 'Change',
                  onAction: _pickPayment),
              PaymentRow(choice: _payment, total: total),
              const Separator(padding: EdgeInsets.symmetric(horizontal: 25)),
              const SectionHeader('Location', padding: EdgeInsets.fromLTRB(25, 18, 25, 4)),
              SectionText(_venue.shortAddress().replaceAll('\n', ', ')),
              if (VenueMap.canShow(_venue)) VenueMap(venue: _venue, height: 200),
              TotalRow(total: total, bottomPadding: 10),
              Padding(
                padding: const EdgeInsets.fromLTRB(25, 8, 25, 47),
                child: ActionButton(text: 'Proceed', onTap: _proceed),
              ),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _servicesSection() => [
        SectionHeader('Services: (${_services.length})',
            padding: const EdgeInsets.fromLTRB(25, 6, 25, 5),
            action: _services.isEmpty ? '+ Select a service' : 'Add more',
            onAction: _pickServices),
        if (_services.isEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(0, 20, 0, 15),
            child: Center(child: Text('None selected', style: AppTextStyles.regular)),
          )
        else if (_services.length == 1)
          InkWell(
            onTap: () => _openService(_services.single),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 25, vertical: 6),
              child: Row(children: [
                Expanded(
                    child: Text(_services.single.displayName ?? '', style: AppTextStyles.subtitle)),
                Text(Environment().business()?.formatPrice(_services.single.priceInCents) ?? '',
                    style: AppTextStyles.subtitle),
                const Icon(Icons.chevron_right, size: 18, color: AppColors.textSubtitle),
              ]),
            ),
          )
        else
          for (final service in _services)
            Material(
              color: AppColors.white,
              child: InkWell(
                onTap: () => _openService(service),
                child: CellServiceSimple(service: service),
              ),
            ),
      ];

  List<Widget> _employeesSection() => [
        SectionHeader('Specialists',
            padding: const EdgeInsets.fromLTRB(25, 16, 25, 6),
            action: _employee == null ? null : 'Reset',
            actionIcon: FontAwesomeIcons.circleXmark,
            onAction: () => setState(() => _employee = null)),
        if (_employees.isEmpty)
          ListStatus(status: loadStatus, emptyText: 'No employees found', onRetry: _load)
        else
          Container(
            color: AppColors.white,
            padding: const EdgeInsets.only(top: 10),
            child: SnappingRow(
              height: 115,
              itemCount: _employees.length,
              itemBuilder: (i, _) {
                final employee = _employees[i];
                final selected = employee.id == _employee?.id;
                return Transform.scale(
                  scale: selected ? 1 : 0.93,
                  child: Opacity(
                    opacity: employee.worksWithServices(_services) ? 1 : 0.5,
                    child: AvatarCard(
                      imageUrl: employee.imageUrl,
                      initials: employee.initials(),
                      name: employee.fullName ?? '',
                      selected: selected,
                      onTap: () => _pickEmployee(employee),
                    ),
                  ),
                );
              },
            ),
          ),
      ];

  List<Widget> _timeSection() {
    final slot = _slot;
    return [
      SectionHeader('Service date and time',
          padding: const EdgeInsets.fromLTRB(25, 12, 25, 4),
          action: slot == null ? 'Select' : 'Change',
          onAction: _pickTime),
      Padding(
        padding: const EdgeInsets.fromLTRB(25, 0, 25, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
                slot == null
                    ? 'Choose date and time'
                    : DateFormat('MMMM dd, HH:mm').format(slot.startAt),
                style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
            if (_services.isEmpty) ...[
              const SizedBox(height: 6),
              Text('Please select Services first',
                  style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
            ],
          ],
        ),
      ),
    ];
  }
}
