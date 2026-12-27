import { module, test } from 'qunit';
import {
  assignSlot,
  bookableDates,
  dateAtVenue,
  eligibleEmployees,
  slotsOn,
} from 'frontend/utils/booking-slots';

const DATE = '2030-05-06';
const BEFORE = Date.parse('2030-01-01T00:00:00Z');
const times = (...pairs) =>
  pairs.map(([from, to]) => ({
    startAt: `${DATE}T${from}:00.000Z`,
    endAt: `${DATE}T${to}:00.000Z`,
  }));
const day = (employee, date = DATE) => ({ date, venues: { 1: { employee } } });
const request = {
  venueId: 1,
  serviceIds: [7],
  employeeIds: ['2', '3'],
  duration: 30,
};
const starts = (slots) => slots.map((slot) => slot.startAt.toISOString());

module('Unit | Utility | booking-slots', function () {
  test('offers a start every 15 minutes, as long as the booking fits', function (assert) {
    const days = [
      day({ 2: { services: [7], availableTimes: times(['08:00', '09:00']) } }),
    ];
    const slots = slotsOn(days, DATE, request, BEFORE);

    assert.deepEqual(starts(slots), [
      '2030-05-06T08:00:00.000Z',
      '2030-05-06T08:15:00.000Z',
      '2030-05-06T08:30:00.000Z',
    ]);
    assert.strictEqual(slots[0].endAt.toISOString(), `${DATE}T08:30:00.000Z`);
  });

  test('names everyone who is free, and nobody for a time across a break', function (assert) {
    const days = [
      day({
        2: {
          services: [7],
          availableTimes: times(['08:00', '08:30'], ['08:45', '09:15']),
        },
        3: { services: [7], availableTimes: times(['08:00', '08:30']) },
      }),
    ];
    const slots = slotsOn(days, DATE, request, BEFORE);

    assert.deepEqual(
      slots.map((slot) => slot.employeeIds),
      [['2', '3'], ['2']],
    );
  });

  test('staggered shifts and breaks share the irregular opening grid', function (assert) {
    const days = [
      day({
        2: {
          services: [7],
          availableTimes: times(['08:07', '08:37'], ['08:55', '09:37']),
        },
        3: { services: [7], availableTimes: times(['08:17', '09:07']) },
      }),
    ];
    const slots = slotsOn(days, DATE, request, Date.parse(DATE + 'T08:07Z'));
    assert.deepEqual(
      slots.map(({ startAt, employeeIds }) => [
        startAt.utc().format('HH:mm'),
        employeeIds,
      ]),
      [
        ['08:07', ['2']],
        ['08:22', ['3']],
        ['08:37', ['3']],
        ['09:07', ['2']],
      ],
    );
  });

  for (const [date, start, end, localTimes] of [
    ['2026-03-29', '00:45', '01:45', ['01:45', '03:00', '03:15']],
    ['2026-10-25', '00:45', '01:45', ['02:45', '02:00', '02:15']],
  ]) {
    test(
      'uses elapsed time across the DST transition on ' + date,
      function (assert) {
        const days = [
          day(
            {
              2: {
                services: [7],
                availableTimes: [
                  {
                    startAt: date + 'T' + start + 'Z',
                    endAt: date + 'T' + end + 'Z',
                  },
                ],
              },
            },
            date,
          ),
        ];
        const slots = slotsOn(days, date, request, 0);
        assert.deepEqual(
          slots.map((slot) =>
            slot.startAt.clone().tz('Europe/Ljubljana').format('HH:mm'),
          ),
          localTimes,
        );
        assert.deepEqual(
          starts(slots),
          ['00:45', '01:00', '01:15'].map(
            (time) => date + 'T' + time + ':00.000Z',
          ),
        );
        assert.true(
          slots.every(
            (slot) => slot.endAt.diff(slot.startAt, 'minutes') === 30,
          ),
        );
      },
    );
  }

  test('leaves out times that have passed', function (assert) {
    const days = [
      day({ 2: { services: [7], availableTimes: times(['08:00', '09:00']) } }),
    ];
    const now = Date.parse(`${DATE}T08:20:00Z`);

    assert.deepEqual(starts(slotsOn(days, DATE, request, now)), [
      '2030-05-06T08:30:00.000Z',
    ]);
  });

  test('has no times without data, a service or enough room', function (assert) {
    const days = [
      day({ 2: { services: [7], availableTimes: times(['08:00', '08:20']) } }),
      day(
        { 2: { services: [8], availableTimes: times(['08:00', '09:00']) } },
        '2030-05-07',
      ),
      { date: '2030-05-08', venues: {} },
    ];

    assert.deepEqual(bookableDates(days, request), []);
    assert.deepEqual(bookableDates([], request), []);
    assert.deepEqual(slotsOn(days, DATE, request, BEFORE), []);
    assert.deepEqual(slotsOn([], DATE, request, BEFORE), []);
  });

  test('calendar dates require a remaining grid start on the venue day', function (assert) {
    const days = [
      day({ 2: { services: [7], availableTimes: times(['08:00', '09:00']) } }),
    ];
    // The device is still on the previous date at the last usable start.
    const cutoff = Date.parse('2030-05-05T22:30:00-10:00');
    assert.deepEqual(bookableDates(days, request, cutoff), [DATE]);
    assert.strictEqual(slotsOn(days, DATE, request, cutoff).length, 1);
    assert.deepEqual(bookableDates(days, request, cutoff + 1000), []);
    assert.deepEqual(
      bookableDates(days, request, Date.parse(`${DATE}T17:00:00Z`)),
      [],
    );
  });

  test('names a day as it is at the venue', function (assert) {
    const instant = '2030-05-06T02:00:00Z';

    assert.strictEqual(dateAtVenue(instant, 'America/New_York'), '2030-05-05');
    assert.strictEqual(dateAtVenue(instant, null), '2030-05-06');
  });

  test('employees must work at the venue and offer every service', function (assert) {
    const both = {
      venues: [{ id: '1' }],
      services: [{ id: '7' }, { id: '8' }],
    };
    const one = { venues: [{ id: '1' }], services: [{ id: '7' }] };
    const elsewhere = { ...both, venues: [{ id: '2' }] };

    assert.deepEqual(eligibleEmployees([both, one, elsewhere], 1, [7, 8]), [
      both,
    ]);
    assert.deepEqual(eligibleEmployees([both], 1, []), []);
  });

  test('a booking gets the exact times, its services one after another', function (assert) {
    const days = [
      day({ 2: { services: [7], availableTimes: times(['08:00', '09:00']) } }),
    ];
    const [, slot] = slotsOn(days, DATE, { ...request, duration: 45 }, BEFORE);
    const items = [{ durationInMinutes: 15 }, { durationInMinutes: 30 }];
    const booking = { venueId: 1, bookingItems: items };

    assignSlot(booking, slot, { id: '2' });

    assert.strictEqual(booking.startAt.toISOString(), `${DATE}T08:15:00.000Z`);
    assert.strictEqual(booking.endAt.toISOString(), `${DATE}T09:00:00.000Z`);
    assert.strictEqual(items[0].endAt.toISOString(), `${DATE}T08:30:00.000Z`);
    assert.strictEqual(items[1].startAt.toISOString(), `${DATE}T08:30:00.000Z`);
    assert.strictEqual(items[1].employeeId, '2');
  });
});
