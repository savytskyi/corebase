// What a client may say about one service in a booking, used when booking and when editing.
const {z, id, integer, string, instant} = require('../../utils/validation');

// 0 minutes stands for the usual duration of the service.
module.exports = z.object({
    service_id: id,
    employee_id: id,
    start_at: instant,
    end_at: instant.nullish(),
    duration_in_minutes: integer(0, 24 * 60).nullish(),
    comments: string().nullish(),
});
