import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';
import {
  draftChanges,
  draftOf,
  draftPrice,
} from 'frontend/utils/booking-draft';

module('Unit | Model | booking', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    this.store = this.owner.lookup('service:store');
    const add = (type, id, attributes) =>
      this.store.push(this.store.normalize(type, { type, id, attributes }));
    add('service', '1', { price_in_cents: 6000, duration_in_minutes: 60 });
    add('service', '2', { price_in_cents: 1500, duration_in_minutes: 30 });
    this.book = (attributes) => {
      const booking = add('booking', '1', {
        amount_in_cents: 5000,
        payment_method_type: 'card',
        venue_id: 1,
        ...attributes,
      });
      booking.bookingItems = [
        add('booking-item', '7', {
          service_id: 1,
          employee_id: 2,
          price_in_cents: 5000,
          duration_in_minutes: 75,
          start_at: '2030-05-06T14:00:00.000Z',
        }),
      ];
      return booking;
    };
  });

  test('a draft keeps the price of what was booked, and leaves the booking alone', function (assert) {
    const booking = this.book();
    const draft = draftOf(this.store, booking);
    // The service costs more by now.
    assert.strictEqual(draftPrice(booking, draft), 5000);
    this.store.createRecord('booking-item', {
      booking: draft,
      serviceId: 2,
      service: this.store.peekRecord('service', '2'),
    });
    assert.strictEqual(draftPrice(booking, draft), 6500);
    assert.strictEqual(booking.bookingItems.length, 1);

    draft.bookingItems = draft.bookingItems.slice(1);
    assert.strictEqual(draftPrice(booking, draft), 1500);
    const { booking_items } = draftChanges(booking, draft).data;
    assert.deepEqual(
      booking_items.map(({ data }) => [data.id, data.attributes.service_id]),
      [[undefined, 2]],
    );
  });
});
