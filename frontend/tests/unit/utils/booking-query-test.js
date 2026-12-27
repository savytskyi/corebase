import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';
import { bookingQuery } from 'frontend/utils/booking-query';

module('Unit | Utility | booking-query', function (hooks) {
  setupTest(hooks);

  const query = (...args) => {
    const { include, ...rest } = bookingQuery({ business_id: '1' }, ...args);
    return include && rest;
  };

  test('without a filter, the latest booking comes first', function (assert) {
    assert.deepEqual(query(), {
      business_id: '1',
      sort: 'date',
      order: 'desc',
    });
    assert.deepEqual(query({ payment: 'All', venue: null }, 'venue', true), {
      business_id: '1',
      sort: 'venue',
      order: 'desc',
    });
  });

  test('payment, related records and a day', function (assert) {
    const record = (id) =>
      this.owner
        .lookup('service:store')
        .push({ data: { type: 'venue', id, attributes: {} } });
    assert.deepEqual(
      query({
        payment: 'Waiting',
        venue: record('4'),
        service: record('5'),
        date: new Date(2030, 4, 6, 15),
      }),
      {
        business_id: '1',
        payment: 'waiting',
        venue_id: '4',
        service_id: '5',
        // The server knows when that day is at each venue.
        date: '2030-05-06',
        sort: 'date',
        order: 'desc',
      },
    );
  });

  test('the total of a booking is what was agreed, until it is saved that of its services', function (assert) {
    const store = this.owner.lookup('service:store');
    const service = store.push({
      data: { type: 'service', id: '7', attributes: { priceInCents: 1999 } },
    });
    const draft = store.createRecord('booking', {
      bookingItems: [
        store.createRecord('bookingItem', { serviceId: 7, service }),
      ],
    });
    assert.strictEqual(draft.totalPrice, 1999);
    const saved = store.push({
      data: { type: 'booking', id: '1', attributes: { amountInCents: 1500 } },
    });
    assert.strictEqual(saved.totalPrice, 1500);
  });
});
