import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'frontend/tests/helpers';

module('Integration | Component | Booking display', function (hooks) {
  setupRenderingTest(hooks);

  test('service duration includes partial hours', async function (assert) {
    await render(hbs`<Durations::show @duration={{75}} />`);
    assert.dom(this.element).hasText('1h 15m');
  });

  test('CB-09 service card uses the recorded item price after a catalog change', async function (assert) {
    this.set('business', { currencySymbol: '$' });
    this.set('item', {
      priceInCents: 2999,
      service: { displayName: 'Precision Cut', priceInCents: 3995 },
      employee: { fullName: 'Erin Finch' },
    });
    await render(
      hbs`<Services::ServiceCard @bookingItem={{this.item}} @business={{this.business}} />`,
    );
    assert.dom(this.element).includesText('$29.99');
    assert.dom(this.element).doesNotIncludeText('$39.95');
  });

  test('zero and legacy item prices leave a negotiated booking total independent', async function (assert) {
    this.set('business', { currencySymbol: '$' });
    this.set('booking', {
      totalPrice: 1200,
      bookingItems: [
        {
          priceInCents: 0,
          service: { displayName: 'Free consultation', priceInCents: 900 },
        },
        {
          priceInCents: null,
          service: { displayName: 'Legacy service', priceInCents: 2300 },
        },
      ],
    });
    await render(
      hbs`<Booking::ServicesCard @booking={{this.booking}} @business={{this.business}} />`,
    );
    assert.dom(this.element).includesText('$0.00');
    assert.dom(this.element).includesText('$23.00');
    assert.dom(this.element).includesText('$12.00');
    assert.dom(this.element).doesNotIncludeText('$9.00');
  });

  test('CB-10 unselected times do not show invalid dates in the confirmation', async function (assert) {
    this.set('business', { currencySymbol: '$' });
    this.set('booking', {
      startAt: null,
      endAt: null,
      venue: { displayName: 'Orchid Studio', get: () => 'Europe/Ljubljana' },
      bookingItems: [{}],
    });
    await render(
      hbs`<Booking::Confirmation @booking={{this.booking}} @business={{this.business}} @total={{2999}} />`,
    );
    assert.dom(this.element).doesNotIncludeText('Invalid date');
    assert.dom(this.element).includesText('Choose an appointment time');
    this.set('booking', {
      ...this.booking,
      startAt: new Date('2030-05-04T08:00:00Z'),
      endAt: new Date('2030-05-04T08:30:00Z'),
    });
    assert.dom(this.element).includesText('10:00 - 10:30');
    assert.dom(this.element).doesNotIncludeText('Choose an appointment time');
    this.set('booking', { ...this.booking, startAt: null, endAt: null });
    assert.dom(this.element).includesText('Choose an appointment time');
  });
});
