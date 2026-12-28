import { module, test } from 'qunit';
import { click, currentURL, fillIn, settled, visit } from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import { sampleRecords, setupFakeApi } from 'frontend/tests/helpers/fake-api';
import {
  authenticateSession,
  invalidateSession,
} from 'ember-simple-auth/test-support';
import { selectChoose, selectSearch } from 'ember-power-select/test-support';
import Service from '@ember/service';

const PROFILE = '/app/v1/businesses/1';
const button = (element, text) =>
  [...element.querySelectorAll('button')].find((candidate) =>
    candidate.textContent.includes(text),
  );

const select = (element, title) =>
  [...element.querySelectorAll('.card')].find((card) =>
    card.textContent.trim().startsWith(title),
  );

async function chooseVenueAndService(element) {
  await selectChoose(select(element, 'Venue:'), 'Main venue');
  await click('.form-check-input');
}

module('Acceptance | workflows', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(async function () {
    const { alert, confirm } = window;
    this.restore = () => Object.assign(window, { alert, confirm });
    this.alerts = [];
    window.alert = (text) => this.alerts.push(text);
    window.confirm = () => true;

    this.records = sampleRecords();
    this.server = setupFakeApi(this.owner, this.records);

    // The free time of the employee, or an error.
    const test = this;
    this.availabilityRequests = 0;
    this.availability = async () => ({
      data: [
        {
          date: '2030-05-06',
          venues: {
            1: {
              employee: {
                2: {
                  services: [1],
                  availableTimes: [
                    {
                      startAt: '2030-05-06T14:00:00.000Z',
                      endAt: '2030-05-06T15:00:00.000Z',
                    },
                  ],
                },
              },
            },
          },
        },
      ],
    });
    this.owner.register(
      'service:api',
      class extends Service {
        async get() {
          test.availabilityRequests++;
          return test.availability();
        }
        async post() {
          return {};
        }
      },
    );
    await authenticateSession({ access_token: 'test' });
  });

  hooks.afterEach(function () {
    this.restore();
  });

  test('availability that fails to load is shown and not requested again', async function (assert) {
    const { error } = console;
    console.error = () => {};
    this.availability = async () => {
      throw new Error('Out of order');
    };
    try {
      await visit(`${PROFILE}/bookings/create`);
      await chooseVenueAndService(this.element);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await settled();
    } finally {
      console.error = error;
    }

    assert.strictEqual(this.availabilityRequests, 1);
    assert.dom(this.element).includesText('could not be loaded');
  });

  test('a booking is made for the exact time that was offered', async function (assert) {
    await visit(`${PROFILE}/bookings/create`);
    await chooseVenueAndService(this.element);
    await selectChoose(select(this.element, 'Customer:'), 'Carla Customer');

    const calendar = this.element
      .querySelector('.flatpickr-calendar')
      .parentNode.querySelector('input')._flatpickr;
    calendar.setDate('2030-05-06', true);
    await settled();
    // One hour is free: 30 minutes from 14:00, 14:15 or 14:30.
    const offers = [...this.element.querySelectorAll('td button')];
    assert.strictEqual(offers.length, 3);
    await click(offers[1]);
    await click('button.purple-link-button');

    assert.deepEqual(this.alerts, []);
    const { resource, body } = this.server.requests.find(
      ({ method }) => method === 'POST',
    );
    assert.strictEqual(resource, 'bookings');
    assert.strictEqual(body.attributes.start_at, '2030-05-06T14:15:00.000Z');
    assert.strictEqual(body.attributes.end_at, '2030-05-06T14:45:00.000Z');
    assert.strictEqual(body.attributes.payment_method_type, 'cash');
    assert.strictEqual(this.availabilityRequests, 1);
    assert.strictEqual(currentURL(), `${PROFILE}/bookings`);
  });

  test('a slot from the shared grid is still bookable after selecting its employee', async function (assert) {
    const emil = this.records.users[2];
    this.records.users[4] = {
      ...emil,
      attributes: { ...emil.attributes, full_name: 'Nina Employee' },
    };
    this.records.services[1].relationships.employees.data.push({
      type: 'users',
      id: '4',
    });
    const response = await this.availability();
    const employees = response.data[0].venues[1].employee;
    employees[4] = employees[2];
    employees[2] = {
      services: [1],
      availableTimes: [
        {
          startAt: '2030-05-06T14:02:00.000Z',
          endAt: '2030-05-06T15:00:00.000Z',
        },
      ],
    };
    this.availability = async () => response;

    await visit(`${PROFILE}/bookings/create`);
    await chooseVenueAndService(this.element);
    await selectChoose(select(this.element, 'Customer:'), 'Carla Customer');
    this.element
      .querySelector('input.flatpickr-input')
      ._flatpickr.setDate('2030-05-06', true);
    await settled();
    const offer = [...this.element.querySelectorAll('tbody tr')].find((row) =>
      row.textContent.includes('Emil Employee'),
    );
    assert.ok(offer, 'the form offers Emil the 14:15 UTC appointment');
    await click(offer.querySelector('button'));
    await click('button.purple-link-button');

    const saved = this.server.requests.find(({ method }) => method === 'POST');
    assert.strictEqual(
      saved?.body.attributes.start_at,
      '2030-05-06T14:15:00.000Z',
    );
    assert.deepEqual(this.alerts, []);
    assert.strictEqual(this.availabilityRequests, 1);
  });

  test('an expired selection is cleared and the day is disabled while the calendar is open', async function (assert) {
    const realNow = Date.now;
    const setTimeout = window.setTimeout;
    const clearTimeout = window.clearTimeout;
    const finalStart = Date.parse('2030-05-06T14:30:00Z');
    const nextDayStart = Date.parse('2030-05-07T14:00:00Z');
    const {
      data: [day],
    } = await this.availability();
    this.availability = async () => ({
      data: [
        day,
        {
          date: '2030-05-07',
          venues: {
            1: {
              employee: {
                2: {
                  services: [1],
                  availableTimes: [
                    {
                      startAt: '2030-05-07T14:00:00.000Z',
                      endAt: '2030-05-07T15:00:00.000Z',
                    },
                  ],
                },
              },
            },
          },
        },
      ],
    });
    let now = finalStart - 4321;
    let scheduled;
    const fakeTimer = 987654321;
    try {
      Date.now = () => now;
      window.setTimeout = (work, delay, ...args) => {
        if (
          delay > 0 &&
          [finalStart, nextDayStart].some((start) => delay === start + 1 - now)
        ) {
          scheduled = work;
          return fakeTimer;
        }
        return setTimeout(work, delay, ...args);
      };
      window.clearTimeout = (timer) => {
        if (timer === fakeTimer) scheduled = null;
        else clearTimeout(timer);
      };
      await visit(`${PROFILE}/bookings/create`);
      await chooseVenueAndService(this.element);
      const calendar = this.element
        .querySelector('.flatpickr-calendar')
        .parentNode.querySelector('input')._flatpickr;
      calendar.setDate('2030-05-06', true);
      await settled();
      assert.true(calendar.isEnabled('2030-05-06'));
      assert.dom('td button').exists({ count: 1 });
      await click('td button');
      assert.dom(this.element).doesNotIncludeText('Choose an appointment time');
      assert.strictEqual(typeof scheduled, 'function');
      now = finalStart + 1;
      scheduled();
      await settled();
      assert.false(calendar.isEnabled('2030-05-06'));
      assert.dom('td button').doesNotExist();
      assert.dom(this.element).includesText('Choose an appointment time');
      assert.strictEqual(this.availabilityRequests, 1);

      assert.true(calendar.isEnabled('2030-05-07'));
      assert.strictEqual(typeof scheduled, 'function');
      await visit(`${PROFILE}/bookings`);
      assert.strictEqual(
        scheduled,
        null,
        'leaving the form cancels its pending refresh',
      );
    } finally {
      Date.now = realNow;
      window.setTimeout = setTimeout;
      window.clearTimeout = clearTimeout;
    }
  });

  test('returning to the booking tab clears an expired time without reloading availability', async function (assert) {
    const realNow = Date.now;
    try {
      Date.now = () => Date.parse('2030-05-06T13:59:00Z');
      await visit(`${PROFILE}/bookings/create`);
      await chooseVenueAndService(this.element);
      this.element
        .querySelector('input.flatpickr-input')
        ._flatpickr.setDate('2030-05-06', true);
      await settled();
      await click('td button');
      Date.now = () => Date.parse('2030-05-06T14:01:00Z');
      window.dispatchEvent(new Event('focus'));
      await settled();
      assert.dom(this.element).includesText('Choose an appointment time');
      await click('button.purple-link-button');
      assert.false(
        this.server.requests.some(({ method }) => method === 'POST'),
      );
      assert.strictEqual(this.availabilityRequests, 1);
    } finally {
      Date.now = realNow;
    }
  });

  test('the row of a booking leads to its page', async function (assert) {
    await visit(`${PROFILE}/bookings`);
    await click('.clickable-row .row-link');

    assert.strictEqual(currentURL(), `${PROFILE}/bookings/1/profile`);
  });

  test('bookings are filtered, and shown again without the filter', async function (assert) {
    await visit(`${PROFILE}/bookings`);
    assert.dom('.clickable-row').exists({ count: 1 });

    await selectChoose('th .list-filter', 'Waiting');
    assert.dom('.clickable-row').doesNotExist();
    assert.dom(this.element).includesText('No bookings match');

    await click(button(this.element, 'Clear Filter'));
    assert.dom('.clickable-row').exists({ count: 1 });
  });

  // The requests for lists of `resource` since the last call.
  function lists(server, resource) {
    const found = server.requests
      .filter((r) => r.method === 'GET' && r.resource === resource && !r.id)
      .map(({ query }) => query);
    server.requests.length = 0;
    return found;
  }

  const copies = (record, count, change = () => ({})) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        String(100 + i),
        {
          ...record,
          attributes: { ...record.attributes, ...change(i) },
        },
      ]),
    );

  test('bookings are filtered and sorted by the server, page by page', async function (assert) {
    this.records.bookings = copies(this.records.bookings[1], 120);
    await visit(`${PROFILE}/bookings`);
    assert.dom('.clickable-row').exists({ count: 50 });
    assert.dom('[aria-label=Pages]').includesText('Page 1 of 3');
    lists(this.server, 'bookings');

    await click(button(this.element, 'Next'));
    await click(button(this.element, 'Next'));
    assert.dom('.clickable-row').exists({ count: 20 });
    assert.dom(button(this.element, 'Next')).isDisabled();
    assert.deepEqual(
      lists(this.server, 'bookings').map(({ page }) => page),
      [2, 3],
    );

    // Another order or filter is about all the bookings, so it starts again.
    await click(button(this.element, 'Venue'));
    await selectChoose('th .list-filter', 'Cash');
    const [sorted, filtered] = lists(this.server, 'bookings');
    assert.deepEqual(
      [sorted.sort, sorted.order, sorted.page],
      ['venue', 'asc', 1],
    );
    assert.deepEqual(
      [filtered.sort, filtered.payment, filtered.page],
      ['venue', 'cash', 1],
    );
    assert.dom('[aria-label=Pages]').includesText('Page 1 of 3');
  });

  test('the bookings of a person are asked for by person', async function (assert) {
    await visit(`${PROFILE}/users/3/bookings`);
    const [query] = lists(this.server, 'bookings');
    assert.strictEqual(String(query.customer_id), '3');
    assert.dom('.clickable-row').exists({ count: 1 });
  });

  test('a deleted last page returns to the remaining bookings', async function (assert) {
    const booking = this.records.bookings[1];
    this.records.bookings = copies(booking, 51);
    await visit(`${PROFILE}/bookings`);
    lists(this.server, 'bookings');

    this.records.bookings = copies(booking, 49);
    await click(button(this.element, 'Next'));

    assert.deepEqual(
      lists(this.server, 'bookings').map(({ page }) => page),
      [2, 1],
    );
    assert.dom('.clickable-row').exists({ count: 49 });
    assert.dom('[aria-label=Pages]').doesNotExist();
  });

  test('a page that fails to load is reported', async function (assert) {
    const { error } = console;
    console.error = () => {};
    this.records.bookings = copies(this.records.bookings[1], 60);
    try {
      await visit(`${PROFILE}/bookings`);
      this.server.fail = () => 500;
      await click(button(this.element, 'Next'));
    } finally {
      console.error = error;
    }
    assert.dom('.badge-danger').exists();
    assert.dom('.clickable-row').exists({ count: 50 });
    assert.dom('[aria-label=Pages]').includesText('Page 1 of 2');
  });

  for (const [path, resource, id] of [
    ['users', 'users', '3'],
    ['transactions', 'transactions', '1'],
  ]) {
    test(`the list of ${path} has pages`, async function (assert) {
      Object.assign(
        this.records[resource],
        copies(this.records[resource][id], 60),
      );
      await visit(`${PROFILE}/${path}`);
      assert.dom('.clickable-row').exists({ count: 50 });
      await click(button(this.element, 'Next'));
      assert.dom('.clickable-row').exists({ count: 11 });
    });
  }

  test('a customer who is not among the first is found for a booking', async function (assert) {
    Object.assign(
      this.records.users,
      copies(this.records.users[3], 60, (i) => ({
        full_name: i === 59 ? 'Zoe Last' : `Person ${i}`,
      })),
    );
    await visit(`${PROFILE}/bookings/create`);
    const customers = select(this.element, 'Customer:').querySelector(
      '.ember-power-select-trigger',
    );
    await selectSearch(customers, 'zoe');
    await selectChoose(customers, 'Zoe Last');
    assert.dom(customers).includesText('Zoe Last');
  });

  test('a venue is removed, and comes back when the server refuses', async function (assert) {
    const { error } = console;
    console.error = () => {};
    this.server.fail = ({ method }) => (method === 'DELETE' ? 422 : null);
    try {
      await visit(`${PROFILE}/venues`);
      await click('.clickable-row .row-action');
      assert.dom('.clickable-row').exists({ count: 1 });
      assert.strictEqual(this.alerts.length, 1);

      this.server.fail = () => null;
      await click('.clickable-row .row-action');
      assert.dom('.clickable-row').doesNotExist();
    } finally {
      console.error = error;
    }
  });

  test('the price of a service is saved in whole cents', async function (assert) {
    await visit(`${PROFILE}/services/1/update`);
    await fillIn('#priceInCents', '19.99');
    await click('button[type=submit]');

    const { body } = this.server.requests.find((r) => r.method === 'PATCH');
    assert.strictEqual(body.attributes.price_in_cents, 1999);
    assert.strictEqual(currentURL(), `${PROFILE}/services`);
  });

  test('the schedule of a venue is changed and saved', async function (assert) {
    await visit(`${PROFILE}/venues/1/schedule`);
    await click(button(this.element, 'Edit Schedule'));
    await click('[aria-label="Remove"]');
    await click(button(this.element, 'Save Schedule'));

    const { body } = this.server.requests.find((r) => r.method === 'PATCH');
    assert.strictEqual(body.attributes.monday1_start, '13:00:00');
    assert.strictEqual(body.attributes.monday2_start, null);
    assert.dom(this.element).includesText('Edit Schedule');
  });

  test('a notification goes to the chosen people', async function (assert) {
    await visit(`${PROFILE}/notifications/create`);
    await selectChoose('.wide-select', 'Employee');
    await click('.select-cell input');
    await fillIn('#push-title', 'Title');
    await fillIn('#push-message', 'Message');
    await fillIn('#email-subject', 'Subject');
    await click(button(this.element, 'Send'));
    assert.dom(this.element).includesText('Please specify the email message');

    await fillIn('#email-body', 'Body');
    await click(button(this.element, 'Send'));

    const { body } = this.server.requests.find((r) => r.method === 'POST');
    assert.strictEqual(body.attributes.user_ids, '["1"]');
    // There is nothing to write a text message with.
    assert.false(body.attributes.is_sms);
    assert.ok(currentURL().startsWith(`${PROFILE}/notifications/`));
  });

  test('people who are not listed any more are not notified', async function (assert) {
    await visit(`${PROFILE}/notifications/create`);
    await selectChoose('.wide-select', 'Employee');
    await click('.select-cell input');
    assert.dom(this.element).includesText('Selected: 1');

    await selectChoose('.wide-select', 'Manager');
    assert.dom(this.element).includesText('Selected: 0');
    await click('.select-cell input');
    await visit(`${PROFILE}/notifications`);
    await visit(`${PROFILE}/notifications/create`);
    assert.dom('.select-cell input').doesNotExist();
    assert.dom('#push-title').doesNotExist();
  });

  test('every customer that matches a filter can be chosen', async function (assert) {
    Object.assign(this.records.users, copies(this.records.users[3], 250));
    await visit(`${PROFILE}/notifications/create`);
    await selectChoose('.wide-select', 'Customer');
    const bookings = select(this.element, 'Bookings Number:');
    await selectChoose(bookings, 'More than');
    await fillIn(bookings.querySelector('input.form-control'), '0');
    lists(this.server, 'users');
    await click(button(this.element, 'Find users'));

    assert.dom('.select-cell input').exists({ count: 251 });
    const queries = lists(this.server, 'users');
    assert.deepEqual(
      queries.map(({ page }) => page),
      [1, 2],
    );
    assert.deepEqual(queries[0].user_filter, {
      bookings: { condition: '>', value: '0' },
    });
  });

  test('old and empty addresses lead to a page that works', async function (assert) {
    for (const [from, to] of [
      ['/app/v1/businesses/create', '/app/v1/registration/business-details'],
      [`${PROFILE}/callback/stripe/account/refresh`, `${PROFILE}/verification`],
      ['/customer/fresh/home/services', '/customer/fresh/home/venues'],
      ['/customer/fresh/home/employees', '/customer/fresh/home/venues'],
    ]) {
      await visit(from).catch(() => {}); // a redirect aborts the visit
      await settled();
      assert.strictEqual(currentURL(), to);
    }
  });

  test('only the channels of the server are needed for a notification', async function (assert) {
    this.server.features = { push: false };
    await visit(`${PROFILE}/notifications/create`);
    await selectChoose('.wide-select', 'Employee');
    await click('.select-cell input');
    assert.dom('#push-title').doesNotExist();
    await fillIn('#email-subject', 'Closed');
    await fillIn('#email-body', 'See you on Monday');
    await click(button(this.element, 'Send'));
    const { body } = this.server.requests.find(
      ({ method }) => method === 'POST',
    );
    assert.false(body.attributes.is_push);
    assert.true(body.attributes.is_email);
  });

  test('customers are not offered codes that can not be sent', async function (assert) {
    await invalidateSession();
    this.server.features = { sms: false };
    await visit('/customer/fresh/login');
    assert.notOk(button(this.element, 'Phone Login'));
    assert.dom('#identification').exists('only by email');

    this.server.features = { sms: false, email: false };
    await visit('/signup');
    await visit('/customer/fresh/login');
    assert.notOk(button(this.element, 'SEND'));
    assert.dom(this.element).includesText('customers can not sign in here');
  });
});
