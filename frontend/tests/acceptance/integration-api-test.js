import moment from 'moment-timezone';
import { module, test } from 'qunit';
import {
  click,
  currentURL,
  fillIn,
  settled,
  visit,
  waitFor,
  waitUntil,
} from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import {
  ageSessions,
  approvePayments,
  askBank,
  control,
  declineCards,
  expireBookings,
  expireSessions,
  disableServices,
  disableSms,
  findInMail,
  hire,
  mailTo,
  resetApi,
  raisePrices,
  refundInDashboard,
  refuseCash,
  sendStripeEvents,
  sentPushes,
} from 'frontend/tests/helpers/integration-api';
import ENV from 'frontend/config/environment';
import { ForbiddenError, NotFoundError } from '@ember-data/adapter/error';
import { invalidateSession } from 'ember-simple-auth/test-support';
import { selectChoose } from 'ember-power-select/test-support';
import { slotsOn } from 'frontend/utils/booking-slots';

// The pages, authenticators and store of the app against the real API. Nothing
// is faked here but the providers behind the API, such as Stripe and Mailgun.
// Started by `yarn test:integration web` in backend/.
const describe = control ? module : () => {};

const button = (element, text) =>
  [...element.querySelectorAll('button')].find((candidate) =>
    candidate.textContent.includes(text),
  );

const select = (element, title) =>
  [...element.querySelectorAll('.card')].find((card) =>
    card.textContent.trim().startsWith(title),
  );

const refused = (error) =>
  error instanceof ForbiddenError || error instanceof NotFoundError;

// Resolves with the address once the app is there.
async function arrival(url) {
  const matches = () =>
    url instanceof RegExp ? url.test(currentURL()) : currentURL() === url;
  try {
    await waitUntil(matches, { timeout: 5000 });
    await settled();
  } catch {
    // The assertion tells where the app is instead.
  }
  return currentURL();
}

describe('Integration API', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(async function () {
    const { alert, confirm } = window;
    const { error } = console;
    this.restore = () => {
      Object.assign(window, { alert, confirm });
      console.error = error;
    };
    this.alerts = [];
    window.alert = (text) => this.alerts.push(text);
    window.confirm = () => true;

    this.data = await resetApi();
    this.store = this.owner.lookup('service:store');
    this.profile = `/app/v1/businesses/${this.data.a.business}`;
    this.signIn = (name) =>
      this.owner
        .lookup('service:session')
        .authenticateInPlace(
          'authenticator:oauth2',
          `${name}@synthetic.test`,
          this.data.password,
        );

    this.pickDay = async (days) => {
      await waitFor('.flatpickr-calendar', { timeout: 5000 });
      const calendar = this.element
        .querySelector('.flatpickr-calendar')
        .parentNode.querySelector('input')._flatpickr;
      calendar.setDate(
        moment.utc().add(days, 'days').format('YYYY-MM-DD'),
        true,
      );
      await settled();
    };

    // Chooses the venue, a service and the first free time in a week. Resolves
    // with how many times were offered.
    this.chooseTime = async (service) => {
      await selectChoose(select(this.element, 'Venue:'), 'Venue a');
      const label = [...this.element.querySelectorAll('.form-check')].find(
        (option) => option.textContent.includes(service),
      );
      await click(label.querySelector('input'));
      await this.pickDay(7);
      const offers = [...this.element.querySelectorAll('td button')];
      await click(offers[0]);
      return offers.length;
    };
  });

  hooks.afterEach(function () {
    this.restore();
  });

  test('management password recovery uses the emailed code and signs in with the new password', async function (assert) {
    const email = 'a_owner@synthetic.test';
    const newPassword = 'synthetic-recovery-password';
    const session = this.owner.lookup('service:session');
    await visit('/login/v1');
    await click(button(this.element, 'Forgot password?'));
    await fillIn('#recovery-email', email);
    await click(button(this.element, 'Send recovery code'));
    await waitFor('#recovery-code');
    await fillIn(
      '#recovery-code',
      await findInMail(email, /\b[a-z1-9]{6}\b(?=\s*$)/m),
    );
    await fillIn('#recovery-password', newPassword);
    await click(button(this.element, 'Reset password and sign in'));
    assert.true((await arrival(/^\/app\/v1/)).startsWith('/app/v1'));
    assert.true(session.isAuthenticated);

    await session.logout();
    await visit('/login/v1');
    await fillIn('#identification', email);
    await fillIn('#password', newPassword);
    await click(button(this.element, 'Sign in'));
    assert.true((await arrival(/^\/app\/v1/)).startsWith('/app/v1'));
  });

  test('management password recovery explains disabled email delivery', async function (assert) {
    await disableServices();
    await visit('/login/v1');
    await click(button(this.element, 'Forgot password?'));
    await fillIn('#recovery-email', 'a_owner@synthetic.test');
    await click(button(this.element, 'Send recovery code'));
    await waitFor('[role=alert]');
    assert.dom('[role=alert]').includesText('Email codes are not configured');
    assert.dom('#recovery-code').doesNotExist();
  });

  test('a business is registered and a member of staff accepts an invitation', async function (assert) {
    await visit('/signup');
    // The rules for phone numbers are a script of their own.
    await waitUntil(() => window.intlTelInputUtils, { timeout: 10000 });
    await fillIn('#fullName', 'Nora Newcomer');
    await fillIn('#email', 'nora@synthetic.test');
    await fillIn('[aria-label="Phone number"]', '+12025550188');
    await fillIn('#password', this.data.password);
    await click(button(this.element, 'Sign up'));
    assert.deepEqual(this.alerts, []);
    await waitFor('#fullName', { count: 0, timeout: 5000 });
    assert.dom(this.element).includesText('Account created');

    await visit(
      await findInMail('nora@synthetic.test', /\/signup\/code\/[^\s"<]+/),
    );
    // Whoever only has the link does not get in.
    const { error } = console;
    console.error = () => {};
    await fillIn('#password', 'not-the-password');
    await click('button[type=submit]');
    await waitFor('[role=alert]', { timeout: 5000 });
    assert.dom('[role=alert]').includesText('not the password');
    console.error = error;
    await fillIn('#password', this.data.password);
    await click('button[type=submit]');
    assert.strictEqual(
      await arrival('/app/v1/registration/welcome'),
      '/app/v1/registration/welcome',
    );
    await click(button(this.element, 'CONTINUE'));
    for (const [label, value] of [
      ['Business Display Name', 'Nora Cuts'],
      ['Company Legal Name', 'Nora Cuts Ltd'],
      ['Business City', 'Springfield'],
      ['ZIP', '10001'],
      ['Address 1', '1 Main Street'],
    ]) {
      await fillIn(`[aria-label="${label}"]`, value);
    }
    await click(button(this.element, 'CONTINUE'));
    const venueStep =
      /^\/app\/v1\/registration\/venue-details\?businessId=\d+$/;
    assert.true(venueStep.test(await arrival(venueStep)));
    await click(button(this.element, 'Fill Venue data'));
    await click(button(this.element, 'CONTINUE'));
    assert.deepEqual(this.alerts, []);
    assert.strictEqual(
      await arrival('/app/v1/registration/done'),
      '/app/v1/registration/done',
    );
    await click(button(this.element, 'CONTINUE'));
    assert.dom(this.element).includesText('Nora Cuts');
    this.alerts.length = 0;

    const business = this.store
      .peekAll('business')
      .find(({ displayName }) => displayName === 'Nora Cuts');
    const venues = await this.store.query('venue', {
      business_id: business.id,
    });
    assert.deepEqual(
      venues.map(({ address1 }) => address1),
      ['1 Main Street'],
    );

    await visit(`/app/v1/businesses/${business.id}/employees/create`);
    await fillIn('#email', 'erin@synthetic.test');
    await click(button(this.element, 'Create'));
    await waitUntil(() => this.alerts.length > 0, { timeout: 5000 });
    assert.deepEqual(this.alerts, ['Saved!']);
    await invalidateSession();

    await visit(await findInMail('erin@synthetic.test', /\/invite\/[^\s"<]+/));
    await fillIn('#password', this.data.password);
    await fillIn('#fullName', 'Erin Employee');
    await fillIn('[aria-label="Phone number"]', '+12025550189');
    await click(button(this.element, 'Sign up'));
    assert.strictEqual(
      await arrival('/app/v1/businesses'),
      '/app/v1/businesses',
    );
    const [me] = await this.store
      .query('user', { id: 'me', business_id: business.id })
      .then((users) => users.slice());
    assert.strictEqual(me.fullName, 'Erin Employee');
    assert.true(me.isEmployee);
    assert.notOk(me.isManagerOrAbove);
  });

  test('a real expired token signs out during an authenticated action', async function (assert) {
    await this.signIn('a_owner');
    await visit(`${this.profile}/account`);
    const session = this.owner.lookup('service:session');
    assert.true(session.isAuthenticated);
    // Ember Simple Auth skips the full page reload in Ember's test mode.
    session.handleInvalidation = () => assert.step('invalidation redirect');

    await expireSessions();
    await assert.rejects(
      this.owner.lookup('service:api').post('/users/logout'),
      (error) => error.status === 401,
    );
    await settled();
    assert.false(session.isAuthenticated);
    assert.verifySteps(['invalidation redirect']);
  });

  test('an old session needs the current password to change the password', async function (assert) {
    await this.signIn('a_owner');
    await ageSessions();
    await visit(`${this.profile}/account`);
    await fillIn('#fullName', 'Renamed Owner');
    await click(button(this.element, 'Update'));
    await waitUntil(() => this.alerts.length > 0, { timeout: 5000 });
    assert.deepEqual(this.alerts, ['Saved!']);

    await visit(`${this.profile}/account`);
    console.error = () => {};
    await click('#resetPassword');
    await fillIn('#password', 'a-much-better-one');
    await fillIn('#passwordConfirmation', 'a-much-better-one');
    await click(button(this.element, 'Update'));
    await waitFor('[autocomplete=current-password]', { timeout: 5000 });
    assert.dom('.badge-danger').includesText('enter your current password');
    assert.strictEqual(this.alerts.pop().slice(0, 6), 'Failed');

    await fillIn('[autocomplete=current-password]', this.data.password);
    await click(button(this.element, 'Update'));
    await waitUntil(() => this.alerts.length > 1, { timeout: 5000 });
    assert.deepEqual(this.alerts, ['Saved!', 'Saved!']);

    // The passwords are forgotten: another change needs none.
    await visit(`${this.profile}/account`);
    await fillIn('#fullName', 'Renamed Again');
    await click(button(this.element, 'Update'));
    await waitUntil(() => this.alerts.length > 2, { timeout: 5000 });
    assert.deepEqual(this.alerts, ['Saved!', 'Saved!', 'Saved!']);
  });

  test('a customer signs in with an emailed code, not with a wrong one', async function (assert) {
    await visit('/customer/biz-a/login');
    await click(button(this.element, 'Email Login'));
    await fillIn('#identification', 'casey@synthetic.test');
    await click(button(this.element, 'SEND VERIFICATION CODE'));
    await waitFor('#verification', { timeout: 5000 });

    console.error = () => {};
    await fillIn('#verification', 'wrong1');
    await click(button(this.element, 'LOGIN'));
    assert.strictEqual(
      await arrival('/customer/biz-a/login'),
      '/customer/biz-a/login',
    );

    await fillIn(
      '#verification',
      await findInMail('casey@synthetic.test', /\b[a-z1-9]{6}\b(?=\s*$)/m),
    );
    await click(button(this.element, 'LOGIN'));
    const home = '/customer/biz-a/home';
    assert.ok((await arrival(/\/home/)).startsWith(home));
    const users = await this.store.query('user', { id: 'me' });
    assert.deepEqual(
      users.map(({ email }) => email),
      ['casey@synthetic.test'],
    );
  });

  test('a business is closed to the staff of another one', async function (assert) {
    const { a, b } = this.data;
    await this.signIn('a_owner');
    const businesses = await this.store.query('business', {});
    assert.deepEqual(
      businesses.map(({ id }) => id),
      [String(a.business)],
    );

    const service = this.store.createRecord('service', {
      businessId: b.business,
      displayName: 'Foreign',
      description: 'Foreign',
      priceInCents: 100,
      durationInMinutes: 30,
    });
    for (const [name, attempt] of [
      ['read a booking', () => this.store.findRecord('booking', b.booking)],
      [
        'list the bookings',
        () => this.store.query('booking', { business_id: b.business }),
      ],
      ['add a service', () => service.save()],
    ]) {
      await assert.rejects(attempt(), refused, name);
    }
    // Its staff are public, for customers to choose from. Its customers are not.
    const people = await this.store.query('user', {
      business_id: b.business,
      is_customer: true,
    });
    assert.notOk(people.some(({ id }) => id === String(b.customer)));
  });

  test('an employee sees bookings but does not manage the business', async function (assert) {
    await this.signIn('a_employee');
    await visit(`${this.profile}/services/create`);
    assert.strictEqual(
      await arrival(`${this.profile}/bookings`),
      `${this.profile}/bookings`,
    );

    // The server says the same as the page.
    const service = this.store.createRecord('service', {
      businessId: this.data.a.business,
      displayName: 'Own idea',
      description: 'Own idea',
      priceInCents: 100,
      durationInMinutes: 30,
    });
    await assert.rejects(service.save(), refused);
    const invitation = this.store.createRecord('user', {
      email: 'friend@synthetic.test',
      isEmployee: true,
      tempBusinessId: this.data.a.business,
    });
    await assert.rejects(invitation.save(), refused);
  });

  test('a new service can be booked once somebody offers it at a venue', async function (assert) {
    await this.signIn('a_owner');
    await visit(`${this.profile}/services/create`);
    await fillIn('#displayName', 'Beard trim');
    await fillIn('#description', 'Hot towel included');
    await fillIn('#priceInCents', '19.99');
    await fillIn('#durationInMinutes', '45');
    await click('button[type=submit]');
    assert.strictEqual(
      await arrival(`${this.profile}/services`),
      `${this.profile}/services`,
    );
    assert.dom(this.element).includesText('Beard trim');

    const { a } = this.data;
    const { id } = this.store
      .peekAll('service')
      .find(({ displayName }) => displayName === 'Beard trim');
    await visit(`${this.profile}/services/${id}/settings`);
    // To begin with everybody offers it everywhere.
    const employees = async () => {
      const service = await this.store.findRecord('service', id, {
        include: ['employees'],
        reload: true,
      });
      return service.employees.map((employee) => Number(employee.id));
    };
    assert.dom(`#venue_${a.venue}`).isChecked();
    await click(`#employee_${a.employee}`);
    assert.deepEqual(await employees(), []);
    await click(`#employee_${a.employee}`);
    assert.deepEqual(await employees(), [a.employee]);

    await visit(`${this.profile}/bookings/create`);
    const offers = await this.chooseTime('Beard trim');
    // From 09:00 to 16:15, every quarter of an hour.
    assert.strictEqual(offers, 30);
    assert.dom(this.element).includesText('19.99');
  });

  test('a new customer books where no text messages are sent', async function (assert) {
    await disableSms();
    await visit('/customer/biz-a/home/bookings/create');
    await this.chooseTime('Cut a');
    await click(button(this.element, 'Finalize'));
    // Signing in is the second step, by email only.
    await waitFor('#identification', { timeout: 5000 });
    await fillIn('#identification', 'casey@synthetic.test');
    await click(button(this.element, 'SEND VERIFICATION CODE'));
    await waitFor('#verification', { timeout: 5000 });
    await fillIn(
      '#verification',
      await findInMail('casey@synthetic.test', /\b[a-z1-9]{6}\b(?=\s*$)/m),
    );
    await click(button(this.element, 'LOGIN'));
    await waitUntil(() => button(this.element, 'Finalize'), { timeout: 5000 });
    assert.dom(this.element).doesNotIncludeText('confirm your phone number');
    await click(button(this.element, 'Finalize'));

    const done = /^\/customer\/biz-a\/home\/bookings\/\d+\/done$/;
    assert.ok(done.test(await arrival(done)), currentURL());
    assert.deepEqual(this.alerts, []);
    const [user] = (await this.store.query('user', { id: 'me' })).slice();
    const bookings = await this.store.query('booking', {
      business_id: this.data.a.business,
      customer_id: user.id,
    });
    assert.strictEqual(bookings.length, 1);
    assert.strictEqual(user.email, 'casey@synthetic.test');
    assert.notOk(user.isPhoneVerified);
  });

  test('CB-14 onboarding resumes the new business and persists its venue under the right owner', async function (assert) {
    await this.signIn('a_owner');
    let reverse = false;
    const query = this.store.query.bind(this.store);
    this.store.query = async (type, options) => {
      const records = await query(type, options);
      return type === 'business' && reverse
        ? records.slice().reverse()
        : records;
    };
    const first = await this.store.findRecord('business', this.data.a.business);
    const firstAddress = first.address1;
    await visit('/app/v1/registration/business-details');
    for (const [label, value] of [
      ['Business Display Name', 'Aspen Spa'],
      ['Company Legal Name', 'Aspen Ltd'],
      ['Business City', 'Denver'],
      ['ZIP', '80202'],
      ['Address 1', '12 Pine Street'],
    ]) {
      await fillIn(`[aria-label="${label}"]`, value);
    }
    await click(button(this.element, 'CONTINUE'));
    await waitFor('.ember-power-select-trigger');
    assert.dom('.ember-power-select-trigger').includesText('Aspen Spa');
    const resumeUrl = currentURL();
    const newId = new URL(resumeUrl, window.location.origin).searchParams.get(
      'businessId',
    );
    reverse = true;
    await visit('/app/v1/registration/welcome');
    await visit(resumeUrl);
    await click(button(this.element, 'Fill Venue data'));
    assert.dom('[aria-label="Address 1"]').hasValue('12 Pine Street');
    assert.dom('[aria-label="Business Display Name"]').hasValue('Aspen Spa');
    await click(button(this.element, 'CONTINUE'));
    assert.strictEqual(
      await arrival('/app/v1/registration/done'),
      '/app/v1/registration/done',
    );
    const venues = await query('venue', { business_id: newId });
    assert.deepEqual(
      venues.map(({ businessId, address1 }) => [String(businessId), address1]),
      [[newId, '12 Pine Street']],
    );
    const originalVenues = await query('venue', {
      business_id: this.data.a.business,
    });
    assert.deepEqual(
      originalVenues.map(({ id }) => Number(id)),
      [this.data.a.venue],
    );
    await first.reload();
    assert.strictEqual(first.address1, firstAddress);
    await visit('/app/v1/registration/venue-details');
    assert.dom('.ember-power-select-trigger').includesText('Choose a business');
    assert.dom(button(this.element, 'CONTINUE')).isDisabled();
  });

  test('CB-04 an owner reprices while the customer reviews cash and declining keeps the time available', async function (assert) {
    const { a, password } = this.data;
    const owner = await fetch(`${ENV.APP.api_host}/api/v1/users/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a_owner@synthetic.test', password }),
    }).then((response) => response.json());
    const reprice = (price_in_cents) =>
      fetch(`${ENV.APP.api_host}/api/v1/services/${a.short}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${owner.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: { attributes: { price_in_cents } } }),
      });
    const base = '/customer/biz-a/home/bookings';
    await this.signIn('a_customer');
    const bookings = () =>
      this.store.query('booking', {
        business_id: a.business,
        customer_id: a.customer,
      });
    await visit(`${base}/create`);
    const offers = await this.chooseTime('Trim');
    assert.true(
      (await reprice(2500)).ok,
      'owner raises the price through the API',
    );
    await click(button(this.element, 'Finalize'));
    assert.dom('.booking-quote').includesText('The price changed to $25.00');
    assert.strictEqual((await bookings()).length, 0);
    await click(button(this.element, 'Cancel'));
    await visit(`${base}/create`);
    assert.strictEqual(
      await this.chooseTime('Trim'),
      offers,
      'the declined selection never held the time',
    );

    assert.true(
      (await reprice(1200)).ok,
      'owner lowers the price during the next review',
    );
    await click(button(this.element, 'Finalize'));
    assert.dom('.booking-quote').includesText('The price changed to $12.00');
    assert.strictEqual((await bookings()).length, 0);
    await click(button(this.element, 'Confirm $12.00'));
    const done = /^\/customer\/biz-a\/home\/bookings\/\d+\/done$/;
    assert.true(done.test(await arrival(done)));
    const [saved] = (await bookings()).slice();
    assert.strictEqual(saved.amountInCents, 1200);
    assert.strictEqual(saved.bookingItems.slice()[0].priceInCents, 1200);
    assert.true((await reprice(3100)).ok);
    await visit(`${base}/${saved.id}/profile`);
    assert.dom(this.element).includesText('$12.00');
    assert.dom(this.element).doesNotIncludeText('$31.00');
  });

  test('a booking is made, changed and cancelled', async function (assert) {
    const service = (name) =>
      [...this.element.querySelectorAll('.form-check')]
        .find((option) => option.textContent.includes(name))
        .querySelector('input');
    await this.signIn('a_owner');
    await visit(`${this.profile}/bookings/create`);
    await selectChoose(select(this.element, 'Customer:'), 'a_customer');
    await this.chooseTime('Cut a');
    await click('button.purple-link-button');
    assert.deepEqual(this.alerts, []);
    assert.strictEqual(
      await arrival(`${this.profile}/bookings`),
      `${this.profile}/bookings`,
    );
    assert.dom('.clickable-row').exists({ count: 1 });

    await click('.clickable-row .row-link');
    const booking = this.store.peekAll('booking').find(({ isNew }) => !isNew);
    assert.strictEqual(
      await arrival(`${this.profile}/bookings/${booking.id}/profile`),
      `${this.profile}/bookings/${booking.id}/profile`,
    );
    assert.dom(this.element).includesText('Cash on Arrival');
    assert.strictEqual(booking.amountInCents, 5000);

    const before = booking.startAt.valueOf();
    const { a } = this.data;
    const starts = async () => {
      const { data } = await this.owner
        .lookup('service:api')
        .get('/bookings/get/available', {
          business_id: a.business,
          venue_id: a.venue,
        });
      return slotsOn(data, moment.utc(before).format('YYYY-MM-DD'), {
        venueId: a.venue,
        serviceIds: [a.service],
        employeeIds: [String(a.employee)],
        duration: 60,
      }).map(({ startAt }) => startAt.valueOf());
    };
    assert.notOk((await starts()).includes(before), 'the time is taken');
    const colleague = await hire();

    // Only the comment is changed: everything else stays as it is.
    const page = `${this.profile}/bookings/${booking.id}`;
    const changeBooking = async () => {
      await click(`a[href="${page}/update"]`);
      await arrival(`${page}/update`);
      await waitFor('.form-check-input', { timeout: 5000 });
    };
    await changeBooking();
    assert.dom(service('Cut a')).isChecked();
    assert.dom(service('Trim')).isNotChecked();
    assert
      .dom(select(this.element, 'Customer:'))
      .includesText('a_customer', 'the customer is chosen');
    assert.dom(select(this.element, 'Employee:')).includesText('a_employee');
    await fillIn('[aria-label=Comments]', 'Ring twice');
    await click(button(this.element, 'Save changes'));
    assert.strictEqual(await arrival(`${page}/profile`), `${page}/profile`);
    assert.deepEqual(this.alerts, []);
    assert.dom(this.element).includesText('Ring twice');
    assert.strictEqual(booking.startAt.valueOf(), before);

    // Its own time is offered too.
    await changeBooking();
    await this.pickDay(7);
    assert.dom('td button').exists({ count: 29 });

    // Another service and employee, at another time. The time has to be chosen again.
    await click(service('Cut a'));
    await click(service('Trim'));
    await selectChoose(select(this.element, 'Employee:'), 'a_colleague');
    await click(button(this.element, 'Save changes'));
    assert.deepEqual(this.alerts, ['Please select the time of the booking']);
    this.alerts.length = 0;
    await this.pickDay(8);
    await click([...this.element.querySelectorAll('td button')].pop());
    assert.dom(this.element).includesText('$15');
    await click(button(this.element, 'Save changes'));
    assert.strictEqual(await arrival(`${page}/profile`), `${page}/profile`);
    assert.deepEqual(this.alerts, []);
    assert.dom(this.element).includesText('Trim');
    assert.dom(this.element).includesText('a_colleague');
    assert.dom(this.element).doesNotIncludeText('Cut a');
    assert.dom(this.element).includesText('Cash on Arrival');

    const [moved] = await this.store
      .query('booking', { business_id: a.business })
      .then((bookings) => bookings.slice());
    const day = moment.utc().add(8, 'days').format('YYYY-MM-DD');
    assert.strictEqual(moved.startAt.toISOString(), `${day}T16:30:00.000Z`);
    assert.strictEqual(moved.amountInCents, 1500);
    assert.deepEqual(
      moved.bookingItems.map(({ employeeId, serviceId, startAt }) => [
        employeeId,
        serviceId,
        startAt.valueOf(),
      ]),
      [[colleague.id, a.short, moved.startAt.valueOf()]],
    );
    assert.ok((await starts()).includes(before), 'the earlier time is free');

    // Changes that are not saved are forgotten.
    await changeBooking();
    await click(service('Cut a'));
    await click(button(this.element, 'Cancel'));
    assert.strictEqual(await arrival(`${page}/profile`), `${page}/profile`);
    assert.dom(this.element).doesNotIncludeText('Cut a');

    const { id } = booking;
    const movedStart = moved.startAt.valueOf();
    await click(button(this.element, 'Cancel Booking'));
    assert.deepEqual(this.alerts, []);
    assert.strictEqual(
      await arrival(`${this.profile}/bookings`),
      `${this.profile}/bookings`,
    );
    // The record that was cancelled is destroyed: what the list and the server say counts.
    assert.dom('.clickable-row').exists({ count: 1 });
    assert.dom('.clickable-row').includesText('Cancelled');
    const cancelled = await this.store.findRecord('booking', id, {
      reload: true,
    });
    assert.ok(cancelled.cancelledAt, 'the server has cancelled it');
    assert.ok(cancelled.bookingItems.every((item) => item.cancelledAt));
    const { data: days } = await this.owner
      .lookup('service:api')
      .get('/bookings/get/available', {
        business_id: a.business,
        venue_id: a.venue,
      });
    const free = slotsOn(days, day, {
      venueId: a.venue,
      serviceIds: [a.short],
      employeeIds: [String(colleague.id)],
      duration: 30,
    }).map(({ startAt }) => startAt.valueOf());
    assert.ok(free.includes(movedStart), 'its time is free again');
  });

  test('a booking stays unpaid when the card is declined', async function (assert) {
    await declineCards();
    await this.signIn('a_customer');
    await visit('/customer/biz-a/home/bookings/create');
    await this.chooseTime('Trim');
    const payment = button(this.element, 'Finalize')
      .closest('.row')
      .querySelector('.ember-power-select-placeholder')
      .closest('.ember-power-select-trigger');
    await selectChoose(payment, '*4242');

    console.error = () => {};
    await click(button(this.element, 'Finalize'));
    const [booking] = this.store
      .peekAll('booking')
      .filter(({ isNew }) => !isNew);
    const page = `/customer/biz-a/home/bookings/${booking.id}`;
    assert.strictEqual(await arrival(`${page}/error`), `${page}/error`);
    assert.strictEqual(this.alerts.length, 1);
    assert.notOk(booking.finalTransaction);

    // It can be paid for later, with a card or in cash.
    await click('a.purple-link-button');
    assert.strictEqual(await arrival(`${page}/profile`), `${page}/profile`);
    assert.dom(this.element).includesText('not paid yet');
    await selectChoose('.ember-power-select-trigger', '*4242');
    await click(button(this.element, 'Pay by card'));
    await waitFor('.badge-danger + p', { timeout: 5000 });
    assert.dom('.badge-danger + p').includesText('Your card was declined');
    await waitUntil(() => button(this.element, 'Pay in cash'), {
      timeout: 5000,
    });
    await click(button(this.element, 'Pay in cash'));
    await waitUntil(() => booking.usesCash, { timeout: 5000 });
    await settled();
    assert.dom(this.element).includesText('Cash on Arrival');
    assert.dom(this.element).doesNotIncludeText('not paid yet');
    assert.notOk(button(this.element, 'Pay by card'));
  });

  test('a booking that is not paid in time is cancelled, one paid in cash is not', async function (assert) {
    await declineCards();
    await this.signIn('a_customer');
    const book = async (choosePayment) => {
      await visit('/customer/biz-a/home/bookings/create');
      await this.chooseTime('Trim');
      await choosePayment();
      const known = this.store.peekAll('booking').map(({ id }) => id);
      await click(button(this.element, 'Finalize'));
      return this.store
        .peekAll('booking')
        .find(({ id, isNew }) => !isNew && !known.includes(id));
    };
    const cash = await book(() => {});
    console.error = () => {};
    const unpaid = await book(() =>
      selectChoose(
        button(this.element, 'Finalize')
          .closest('.row')
          .querySelector('.ember-power-select-placeholder')
          .closest('.ember-power-select-trigger'),
        '*4242',
      ),
    );
    const page = `/customer/biz-a/home/bookings/${unpaid.id}/profile`;
    await visit(page);
    assert.dom(this.element).includesText('We keep your time until');

    await expireBookings();
    await unpaid.reload();
    await cash.reload();
    await settled();
    assert.dom(this.element).includesText('not paid in time');
    assert.notOk(button(this.element, 'Pay by card'));
    assert.ok(unpaid.cancelledAt);
    assert.notOk(cash.cancelledAt);
  });

  test('a payment is approved with the bank of the customer', async function (assert) {
    await askBank();
    const { Stripe } = window;
    const key = ENV.APP.stripe_publishable_key;
    ENV.APP.stripe_publishable_key = 'pk_test_mock';
    let isApproved = false;
    window.Stripe = (_, { stripeAccount }) => ({
      async handleNextAction({ clientSecret }) {
        assert.strictEqual(stripeAccount, 'acct_a');
        assert.ok(clientSecret.includes('secret'));
        if (!isApproved) {
          return { error: { message: 'You did not approve the payment.' } };
        }
        await approvePayments();
        return { paymentIntent: { status: 'succeeded' } };
      },
      elements: () => ({
        create: () => ({ mount() {}, on() {}, destroy() {} }),
      }),
    });
    try {
      await this.signIn('a_customer');
      await visit('/customer/biz-a/home/bookings/create');
      await this.chooseTime('Trim');
      await selectChoose(
        this.element
          .querySelector('.ember-power-select-placeholder')
          .closest('.ember-power-select-trigger'),
        '*4242',
      );
      console.error = () => {};
      await click(button(this.element, 'Finalize'));
      const booking = this.store.peekAll('booking').find(({ isNew }) => !isNew);
      const page = `/customer/biz-a/home/bookings/${booking.id}`;
      assert.strictEqual(await arrival(`${page}/error`), `${page}/error`);
      assert.ok(this.alerts[0].includes('You did not approve the payment.'));

      isApproved = true;
      await click('a.purple-link-button');
      await arrival(`${page}/profile`);
      await selectChoose('.ember-power-select-trigger', '*4242');
      await click(button(this.element, 'Pay by card'));
      // Stripe has not reported the charge yet: it must not be paid twice.
      await waitUntil(() => booking.paymentState === 'processing', {
        timeout: 5000,
      });
      await settled();
      assert.dom(this.element).includesText('being processed');
      assert.notOk(button(this.element, 'Pay by card'));

      await sendStripeEvents();
      await booking.reload();
      await settled();
      assert.dom(this.element).includesText('all paid');
      assert.dom(this.element).includesText('(*4242)');
    } finally {
      window.Stripe = Stripe;
      ENV.APP.stripe_publishable_key = key;
    }
  });

  // Makes Stripe's own fields work without Stripe.
  async function withStripeForms(run) {
    const { Stripe } = window;
    const key = ENV.APP.stripe_publishable_key;
    ENV.APP.stripe_publishable_key = 'pk_test_mock';
    window.Stripe = () => ({
      elements: () => ({
        create: () => ({ mount() {}, on() {}, destroy() {} }),
      }),
      confirmCardSetup: async () => ({
        setupIntent: { payment_method: 'pm_new' },
      }),
    });
    try {
      await run();
    } finally {
      window.Stripe = Stripe;
      ENV.APP.stripe_publishable_key = key;
    }
  }

  test('a card that is added while booking pays for it, where cash is not taken', async function (assert) {
    await refuseCash();
    await withStripeForms(async () => {
      await this.signIn('a_customer');
      await visit('/customer/biz-a/home/bookings/create');
      await this.chooseTime('Trim');
      await click(button(this.element, 'Finalize'));
      assert.deepEqual(this.alerts, [
        'Please select or add a card to pay with',
      ]);
      this.alerts.length = 0;

      await waitUntil(() => button(this.element, 'Save Payment Details'), {
        timeout: 5000,
      });
      await click(button(this.element, 'Save Payment Details'));
      await click(button(this.element, 'Finalize'));
      assert.deepEqual(this.alerts, []);
      const booking = this.store.peekAll('booking').find(({ isNew }) => !isNew);
      assert.strictEqual(booking.paymentMethodType, 'card');
      await booking.reload();
      assert.strictEqual(booking.paymentState, 'processing');
    });
  });

  test('a price that changed meanwhile is only charged when the customer agrees', async function (assert) {
    const questions = [];
    let isAgreed = false;
    window.confirm = (question) => {
      questions.push(question);
      return isAgreed;
    };
    await this.signIn('a_customer');
    await visit('/customer/biz-a/home/bookings/create');
    await this.chooseTime('Trim');
    await selectChoose(
      this.element
        .querySelector('.ember-power-select-placeholder')
        .closest('.ember-power-select-trigger'),
      '*4242',
    );
    await raisePrices();
    await click(button(this.element, 'Finalize'));
    assert.strictEqual(questions.length, 1);
    assert.ok(questions[0].includes('from $15.00 to $25.00'), questions[0]);
    const booking = this.store.peekAll('booking').find(({ isNew }) => !isNew);
    await booking.reload();
    assert.strictEqual(booking.paymentState, 'unpaid');

    // Now the new price is shown, and can be paid.
    isAgreed = true;
    const page = `/customer/biz-a/home/bookings/${booking.id}`;
    await visit(`${page}/profile`);
    assert.dom(this.element).includesText('$25.00');
    await selectChoose('.ember-power-select-trigger', '*4242');
    await click(button(this.element, 'Pay by card'));
    await waitUntil(() => booking.paymentState === 'processing', {
      timeout: 5000,
    });

    // The business gives the money back outside of Corebase.
    await sendStripeEvents();
    await refundInDashboard();
    await sendStripeEvents();
    await booking.reload();
    await settled();
    assert.strictEqual(booking.paymentState, 'refunded');
    assert.dom(this.element).includesText('refunded');
    assert.dom(this.element).doesNotIncludeText('all paid');
  });

  test('what the server can not do is not offered', async function (assert) {
    await disableServices();
    // Nothing on this page has asked what the server can do before.
    await this.signIn('a_owner');
    await visit(`${this.profile}/employees/create`);
    await fillIn('#email', 'erin@synthetic.test');
    await click(button(this.element, 'Create'));
    await waitUntil(() => this.alerts.length > 0, { timeout: 5000 });
    assert.ok(this.alerts[0].includes('the invitation was not sent'));

    for (const [path, text] of [
      ['payouts', 'not set up for card payments'],
      ['verification', 'not set up for card payments'],
      ['readiness', 'Bookings are paid in cash'],
      ['update', 'not set up for image uploads'],
    ]) {
      await visit(`${this.profile}/${path}`);
      assert.dom(this.element).includesText(text, path);
    }
    await visit(`${this.profile}/notifications/create`);
    await selectChoose('.wide-select', 'Employee');
    await click('.select-cell input');
    assert.dom(this.element).includesText('not set up for push notifications');
    assert.dom(this.element).includesText('does not send emails');
    assert.notOk(button(this.element, 'Send'));
  });

  test('a card payment is recorded with the booking', async function (assert) {
    await this.signIn('a_customer');
    await visit('/customer/biz-a/home/bookings/create');
    await this.chooseTime('Trim');
    await selectChoose(
      this.element
        .querySelector('.ember-power-select-placeholder')
        .closest('.ember-power-select-trigger'),
      '*4242',
    );
    await click(button(this.element, 'Finalize'));
    assert.deepEqual(this.alerts, []);
    const [{ id }] = this.store
      .peekAll('booking')
      .filter(({ isNew }) => !isNew);
    assert.strictEqual(
      await arrival(`/customer/biz-a/home/bookings/${id}/done`),
      `/customer/biz-a/home/bookings/${id}/done`,
    );

    // Stripe confirms the charge later, so the booking has to be opened again.
    await sendStripeEvents();
    await visit('/customer/biz-a/home/bookings');
    await visit(`/customer/biz-a/home/bookings/${id}/profile`);
    // Shown from memory first, and again when the answer arrives.
    const booking = this.store.peekRecord('booking', id);
    await waitUntil(() => booking.finalTransaction, { timeout: 5000 });
    await settled();
    const { finalTransaction } = booking;
    assert.strictEqual(finalTransaction.amountInCents, 1500);
    assert.true(finalTransaction.stripeCleared);
    assert.dom(this.element).includesText('all paid');
  });

  test('a notification reaches the chosen members of the business only', async function (assert) {
    await this.signIn('a_owner');
    await visit(`${this.profile}/notifications/create`);
    await selectChoose('.wide-select', 'Employee');
    assert.dom('.select-cell input').exists({ count: 1 });
    await click('.select-cell input');
    await fillIn('#push-title', 'Title');
    await fillIn('#push-message', 'Message');
    await fillIn('#email-subject', 'Closed on Friday');
    await fillIn('#email-body', 'See you on Monday');
    await click(button(this.element, 'Send'));
    const sent = /\/notifications\/\d+\//;
    assert.ok(sent.test(await arrival(sent)));

    // Somebody else's customer is left out, whoever asks for them.
    const { a, b } = this.data;
    await this.store
      .createRecord('notification', {
        businessId: a.business,
        userIds: JSON.stringify([String(a.customer), String(b.customer)]),
        pushTitle: 'Title',
        pushMessage: 'Message',
        emailSubject: 'Closed on Friday',
        emailBody: 'See you on Monday',
        isPush: true,
        isEmail: true,
      })
      .save();

    // Delivery goes on after the answer.
    const count = async (name) =>
      (await mailTo(`${name}@synthetic.test`)).length;
    let received = 0;
    await waitUntil(
      () => {
        count('a_customer').then((number) => (received = number));
        return received === 1;
      },
      { timeout: 5000 },
    );
    assert.strictEqual(await count('a_employee'), 1);
    assert.strictEqual(await count('a_manager'), 0);
    assert.strictEqual(await count('b_customer'), 0);
    assert.deepEqual(await sentPushes(), []);
  });
});
