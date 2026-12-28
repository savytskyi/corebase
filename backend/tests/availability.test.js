const {test} = require('node:test');
const assert = require('node:assert/strict');
const {merge, subtractMerged} = require('../utils/availability');

test('a booking crossing a break blocks both shifts, but touching endpoints stay free', () => {
    const busy = merge([[20, 25], [2, 4], [6, 14], [0, 2], [15, 17], [16, 18]]);
    assert.deepEqual(subtractMerged([[4, 8], [12, 20]], busy), [[4, 6], [14, 15], [18, 20]]);
    assert.deepEqual(subtractMerged([[7, 8], [12, 13]], busy), []);
    assert.deepEqual(subtractMerged([[25, 30]], busy), [[25, 30]]);
    assert.deepEqual(subtractMerged([], busy), []);
});

test('all combinations of six working and booked slots leave exactly the unbooked work', () => {
    const slots = Array.from({length: 6}, (_, i) => [i, i + 1]);
    const intervals = (mask) => merge(slots.filter((_, i) => mask & (1 << i)));
    for (let work = 0; work < 64; work++) {
        for (let busy = 0; busy < 64; busy++) {
            assert.deepEqual(subtractMerged(intervals(work), intervals(busy)), intervals(work & ~busy));
        }
    }
});
