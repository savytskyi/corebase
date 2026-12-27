import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import moment from 'moment-timezone';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'frontend/tests/helpers';

module('Integration | Component | dates/full-date', function (hooks) {
  setupRenderingTest(hooks);

  test('the default date uses a 24-hour time in both time zones', async function (assert) {
    this.set('date', new Date('2026-12-29T16:00:00Z'));
    const localTimezone = moment.tz.guess();
    const localOffset = moment(this.date).tz(localTimezone).utcOffset();
    const venueTimezone = localOffset === 0 ? 'America/New_York' : 'UTC';
    this.set('venue', { get: () => venueTimezone });

    await render(
      hbs`<Dates::FullDate @date={{this.date}} @venue={{this.venue}} />`,
    );

    assert
      .dom('.break-anywhere')
      .includesText(
        venueTimezone === 'UTC' ? 'Tue, Dec 29, 16:00' : 'Tue, Dec 29, 11:00',
      );
    assert
      .dom(this.element)
      .includesText(moment(this.date).format('ddd, MMM DD, HH:mm'));
    assert.false(/\b(?:am|pm)\b/i.test(this.element.textContent));
  });
});
