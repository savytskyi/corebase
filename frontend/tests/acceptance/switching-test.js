import { module, test } from 'qunit';
import { click, fillIn, settled, visit } from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import { sampleRecords, setupFakeApi } from 'frontend/tests/helpers/fake-api';
import { authenticateSession } from 'ember-simple-auth/test-support';
import { selectChoose } from 'ember-power-select/test-support';
import Service from '@ember/service';

const button = (element, text) =>
  [...element.querySelectorAll('button')].find((candidate) =>
    candidate.textContent.includes(text),
  );
const card = (element, title) =>
  [...element.querySelectorAll('.card')].find((candidate) =>
    candidate.textContent.trim().startsWith(title),
  );
const calendarOf = (element) =>
  element.querySelector('.flatpickr-calendar').parentNode.querySelector('input')
    ._flatpickr;

const refs = (type, ...ids) => ({ data: ids.map((id) => ({ type, id })) });
const like = (record, attributes, relationships = {}) => ({
  attributes: { ...record.attributes, ...attributes },
  relationships: { ...record.relationships, ...relationships },
});

// Pages stay when the address changes to another record or business, as with the Back
// button or a link; nothing of the one before may be left on them.
module('Acceptance | switching', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(async function () {
    const { alert, confirm } = window;
    this.restore = () => Object.assign(window, { alert, confirm });
    this.alerts = [];
    window.alert = (text) => this.alerts.push(text);
    window.confirm = () => true;

    const records = sampleRecords();
    records.users[4] = like(records.users[2], { full_name: 'Erna Employee' });
    records.venues[2] = like(records.venues[1], { display_name: 'Side venue' });
    records.businesses[2] = like(records.businesses[1], {
      display_name: 'Other Business',
      url_handle: 'other',
      country: null,
    });
    records.venues[3] = like(records.venues[1], {
      business_id: 2,
      display_name: 'Foreign venue',
    });
    records['legal-documents'][2] = like(records['legal-documents'][1], {
      business_id: 2,
      privacy_policy: 'Open',
    });
    this.records = records;
    this.server = setupFakeApi(this.owner, records);
    this.saved = (resource) =>
      this.server.requests.filter(
        (request) => request.resource === resource && request.method !== 'GET',
      );

    this.days = [];
    const test = this;
    this.owner.register(
      'service:api',
      class extends Service {
        async get(path) {
          return { data: path.includes('available') ? test.days : [] };
        }
        async post() {
          return { url: 'https://stripe.test/first' };
        }
      },
    );
    await authenticateSession({ access_token: 'test' });
  });

  hooks.afterEach(function () {
    this.restore();
  });

  const schedule = (id, business = 1) =>
    `/app/v1/businesses/${business}/employees/${id}/schedule`;
  const venueSelect = '.ember-power-select-trigger';

  test('the schedule of another employee is not touched', async function (assert) {
    await visit(schedule(2));
    await selectChoose(venueSelect, 'Main venue');
    await click(button(this.element, 'Edit Schedule'));
    await click('[aria-label="Remove"]');

    await visit(schedule(4));
    assert.notOk(button(this.element, 'Save Schedule'));
    assert.dom(venueSelect).doesNotIncludeText('Main venue');
    await selectChoose(venueSelect, 'Main venue');
    assert.dom(this.element).includesText('No Schedule was created');
    await click(button(this.element, 'Add Schedule'));
    await click(button(this.element, 'Save Schedule'));
    const [request, ...others] = this.saved('employee-schedules');
    assert.deepEqual(others, []);
    assert.strictEqual(request.method, 'POST');
    assert.strictEqual(request.body.attributes.employee_id, 4);
    assert.strictEqual(request.body.attributes.monday1_start, '08:00:00');

    // What was not saved is forgotten.
    await visit(schedule(2));
    await selectChoose(venueSelect, 'Main venue');
    const record = this.owner
      .lookup('service:store')
      .peekRecord('employee-schedule', '1');
    assert.strictEqual(record.monday1Start, '08:00:00');
    assert.false(record.hasDirtyAttributes);
  });

  test('another venue is not in edit mode, and keeps its own hours', async function (assert) {
    await visit(schedule(2));
    await selectChoose(venueSelect, 'Main venue');
    await click(button(this.element, 'Edit Schedule'));
    await selectChoose(venueSelect, 'Side venue');
    await click(button(this.element, 'Add Schedule'));
    await selectChoose(venueSelect, 'Main venue');
    assert.ok(button(this.element, 'Edit Schedule'));
    await visit(schedule(2, 2));
    assert.dom(venueSelect).doesNotIncludeText('Main venue');
    assert.notOk(button(this.element, 'Edit Schedule'));

    await visit('/app/v1/businesses/1/venues/1/schedule');
    await click(button(this.element, 'Edit Schedule'));
    await click('[aria-label="Remove"]');
    await visit('/app/v1/businesses/1/venues/2/schedule');
    assert.ok(button(this.element, 'Edit Schedule'));
    const venue = this.owner.lookup('service:store').peekRecord('venue', '1');
    assert.strictEqual(venue.monday1Start, '08:00:00');
    assert.deepEqual(this.saved('venues'), []);
  });

  test('drafts of one business do not show in the next', async function (assert) {
    const open = (page, business) =>
      visit(`/app/v1/businesses/${business}/${page}`);
    const { open: openWindow } = window;
    window.open = () => null;
    try {
      await open('legal-documents/faq', 1);
      await fillIn('#question', 'Dogs?');
      await fillIn('#answer', 'Welcome');
      await click(button(this.element, 'Create'));
      assert.dom(this.element).includesText('Dogs?');
      await fillIn('#question', 'Cats?');
      await open('legal-documents/faq', 2);
      assert.dom(this.element).doesNotIncludeText('Dogs?');
      assert.dom('#question').hasValue('');

      await open('legal-documents/privacy-policy', 1);
      await fillIn('textarea', 'Not saved');
      await open('legal-documents/privacy-policy', 2);
      assert.dom('textarea').hasValue('Open');
      await open('legal-documents/privacy-policy', 1);
      assert.dom('textarea').hasValue('Private');

      await open('verification', 1);
      await click(button(this.element, 'Provide additional details'));
      assert.dom('a[href="https://stripe.test/first"]').exists();
      await open('verification', 2);
      assert.dom('a[href="https://stripe.test/first"]').doesNotExist();

      await open('update', 1);
      await fillIn('input', 'Not saved');
      await open('update', 2);
      await open('legal-documents/faq', 1);
      assert.dom(this.element).doesNotIncludeText('Not saved');
    } finally {
      window.open = openWindow;
    }
  });

  // Free from 07:00 to 08:00 UTC, which is a day of its own at each venue.
  function freeOn(date, venue, startAt, endAt) {
    const availableTimes = [{ startAt, endAt }];
    return {
      date,
      venues: {
        [venue]: { employee: { 2: { services: [1], availableTimes } } },
      },
    };
  }

  test('each booking is changed with its own time', async function (assert) {
    const { bookings, 'booking-items': items } = this.records;
    const times = {
      start_at: '2030-06-07T16:00:00.000Z',
      end_at: '2030-06-07T16:30:00.000Z',
    };
    bookings[2] = like(
      bookings[1],
      { ...times, comments: 'Second' },
      { booking_items: refs('booking-items', '2') },
    );
    bookings[2].relationships['booking-items'] = refs('booking-items', '2');
    items[2] = like(
      items[1],
      { ...times, booking_id: 2 },
      { booking: { data: { type: 'bookings', id: '2' } } },
    );
    this.days = [
      freeOn(
        '2030-05-06',
        1,
        '2030-05-06T14:00:00.000Z',
        '2030-05-06T15:00:00.000Z',
      ),
    ];
    await visit('/app/v1/businesses/1/bookings/1/update');
    assert.dom('table').includesText('May 06');
    await click(button(this.element, 'Reset'));
    await visit('/app/v1/businesses/1/bookings/2/update');
    assert.dom('[aria-label=Comments]').hasValue('Second');
    assert.dom('table').includesText('Jun 07');
    assert.dom('table').includesText('12:00');
    assert.ok(button(this.element, 'Reset'), 'its time is still chosen');
    const drafts = this.owner
      .lookup('service:store')
      .peekAll('booking')
      .filter(({ isNew }) => isNew);
    assert.strictEqual(drafts.length, 1);
  });

  test('days are those of the venue, wherever the browser is', async function (assert) {
    // The same moment, on two dates.
    const [startAt, endAt] = ['10:30', '11:30'].map(
      (time) => `2030-05-06T${time}:00.000Z`,
    );
    this.records.venues[1].attributes.timezone_name = 'Pacific/Kiritimati';
    this.records.venues[2].attributes.timezone_name = 'Pacific/Pago_Pago';
    this.records.users[2].relationships.venues = refs('venues', '1', '2');
    this.records.venues[2].relationships.services = refs('services', '1');
    this.days = [
      freeOn('2030-05-05', 2, startAt, endAt),
      freeOn('2030-05-07', 1, startAt, endAt),
    ];
    const choose = async (venue, date) => {
      await selectChoose(card(this.element, 'Venue:'), venue);
      await click('.form-check-input');
      assert.dom(this.element).includesText('select a date in the calendar');
      const calendar = calendarOf(this.element);
      const open = ['05', '06', '07'].filter((day) =>
        calendar.config.enable[0](
          calendar.parseDate(`2030-05-${day}`, 'Y-m-d'),
        ),
      );
      assert.deepEqual(open, [date.slice(-2)], venue);
      calendar.setDate(date, true);
      await settled();
      assert.dom('td button').exists({ count: 3 });
    };
    await visit('/app/v1/businesses/1/bookings/create');
    await selectChoose(card(this.element, 'Customer:'), 'Carla Customer');
    await choose('Main venue', '2030-05-07');
    assert.dom('table').includesText('May 07');
    assert.dom('table').includesText('00:30');
    await click('td button');
    // A chosen time is given up without moving to another day.
    await click(button(this.element, 'Reset'));
    assert.dom('table').includesText('May 07');
    assert.dom('td button').exists({ count: 3 });
    await choose('Side venue', '2030-05-05');
    assert.dom('table').includesText('May 05');
    assert.dom('table').includesText('23:30');
    await click('td button');
    await click('button.purple-link-button');

    assert.deepEqual(this.alerts, []);
    const [{ body }] = this.saved('bookings');
    assert.strictEqual(body.attributes.start_at, startAt);
    assert.strictEqual(body.attributes.venue_id, 2);
  });

  test('bookings are listed from the latest, and by the day as it is called', async function (assert) {
    await visit('/app/v1/businesses/1/bookings');
    const last = () =>
      this.server.requests
        .filter(
          ({ method, resource }) => `${method} ${resource}` === 'GET bookings',
        )
        .pop().query;
    assert.deepEqual([last().sort, last().order], ['date', 'desc']);
    await click(button(this.element, 'Show Calendar'));
    calendarOf(this.element).setDate('2030-05-06', true);
    await settled();
    assert.strictEqual(last().date, '2030-05-06');
    assert.strictEqual(last().start_from, undefined);
    assert.dom('.badge-secondary').hasText('May 06, 2030');
  });

  const past = {
    start_at: '2020-05-06T14:00:00.000Z',
    end_at: '2020-05-06T14:30:00.000Z',
  };
  test('a review is written for one booking', async function (assert) {
    const { bookings, reviews } = this.records;
    Object.assign(bookings[1].attributes, past);
    bookings[2] = like(bookings[1], {});
    delete reviews[1];
    const page = (id) => `/customer/fresh/home/bookings/${id}/profile`;
    await visit(page(1));
    await click('[aria-label="2 of 5"]');
    await fillIn('#comments', 'So so');
    await visit(page(2));
    assert.dom('#comments').hasValue('');
    await click(button(this.element, 'Send review!'));
    assert.dom(this.element).includesText('Please select a rating');
    assert.deepEqual(this.saved('reviews'), []);
    await visit(page(1));
    assert.dom(this.element).doesNotIncludeText('Please select a rating');
  });

  // Of a customer who signed in by email.
  async function bookWithoutPhone(context) {
    const { users, businesses } = context.records;
    users[1].attributes.is_phone_verified = false;
    users[1].attributes.phone_number = null;
    businesses[1].attributes.is_cash_payments_available = true;
    const hour = ['2030-05-06T14:00:00.000Z', '2030-05-06T15:00:00.000Z'];
    context.days = [freeOn('2030-05-06', 1, ...hour)];
    await visit('/customer/fresh/home/bookings/create');
    await selectChoose(card(context.element, 'Venue:'), 'Main venue');
    await click('.form-check-input');
  }

  test('a customer confirms a phone number where text messages are sent', async function (assert) {
    await bookWithoutPhone(this);
    assert.dom(this.element).includesText('Please confirm your phone number');
  });

  test('a customer needs no phone number where they are not', async function (assert) {
    this.server.features = { sms: false };
    await bookWithoutPhone(this);
    assert.dom(this.element).doesNotIncludeText('confirm your phone number');
    calendarOf(this.element).setDate('2030-05-06', true);
    await settled();
    await click('td button');
    await click(button(this.element, 'Finalize'));
    assert.deepEqual(this.alerts, []);
    assert.strictEqual(this.saved('bookings').length, 1);
  });
});
