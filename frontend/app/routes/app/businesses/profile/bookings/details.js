import BusinessRoute from 'frontend/lib/business-route';

export default class BookingsDetailsRoute extends BusinessRoute {
  currentPage = 'Manage Bookings';
  requiredRole = 'isEmployeeOrAbove';

  async model() {
    let { booking_id } = this.paramsFor(
      'app.businesses.profile.bookings.details',
    );

    const booking = await this.store.findRecord('booking', booking_id, {
      include: [
        'customer',
        'venue',
        'booking_items',
        'transactions',
        'booking_items.employee',
        'booking_items.service',
      ],
    });
    return { business: this.business, user: this.user, booking };
  }
}
