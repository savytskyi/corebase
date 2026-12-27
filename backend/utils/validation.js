// Request validation: zod, the field rules the routes share, and readable messages.
//
// A schema is also the allowlist. Clients send back every attribute they know, including
// read-only ones, so attributes a schema does not name are dropped rather than refused.
const {z} = require('zod');
const {ValidationError} = require('./errors');

const MAX_INTEGER = 2147483647; // int4, the type of every id and amount
const MAX_STRING = 255; // varchar(255), the type of every short text

// Numbers may arrive as text: ids in JSON:API, and everything in a query string.
const numeric = (schema) => z.preprocess(
    (value) => (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value), schema);
const integer = (min = 0, max = MAX_INTEGER) => numeric(z.number().int().min(min).max(max));
const decimal = (min, max) => numeric(z.number().min(min).max(max));
const id = integer(1);
// The mobile app sends 0 for a reference that is not set.
const optionalId = z.preprocess((value) => (value === 0 || value === '0' ? null : value), id.nullish());

// PostgreSQL can not store the character U+0000.
const text = () => z.string().regex(/^[^\0]*$/, 'contains a character that is not allowed');
const string = (max = MAX_STRING) => text().max(max);
// With something other than spaces in it.
const filled = (max = MAX_STRING) => string(max).regex(/\S/, 'is required');

const instant = z.preprocess((value) => (typeof value === 'string' ? new Date(value) : value),
    z.date().min(new Date('1900-01-01')).max(new Date('9999-01-01')));
// A calendar day without a time zone.
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date such as 2030-12-31')
    .refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), 'must be a valid date');
const time = z.string().regex(/^(([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?|24:00(:00)?)$/, 'must be a time such as 09:30');

const paymentType = z.enum(['cash', 'card', 'apple_pay', 'google_pay']);

// monday1_start ... sunday3_end, the hours of venues and employees.
const weekHours = Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    .flatMap((day) => [1, 2, 3].flatMap((n) => [`${day}${n}_start`, `${day}${n}_end`]))
    .map((name) => [name, time.nullish()]));

const seconds = (time) => time.split(':').reduce((total, part, index) =>
    total + Number(part) * [3600, 60, 1][index], 0);

function requireValidHours(schedule) {
    const problems = [];
    for (const key of Object.keys(weekHours).filter((field) => field.endsWith('_start'))) {
        const range = key.slice(0, -6);
        const start = schedule[key];
        const end = schedule[`${range}_end`];
        if (!start && !end) continue;
        if (!start || !end) {
            problems.push(`${range} needs both a start and an end, or both must be cleared`);
        } else if (seconds(start) >= (seconds(end) || 86400)) {
            problems.push(`${range} end must be after its start. Use 00:00 for the end of the day`);
        }
    }
    if (problems.length) throw new ValidationError(...problems);
}

// The people, venues and services something is linked to. A relation without data is left as it is.
const linked = z.object({data: z.array(z.object({type: z.string().optional(), id: id.nullish()})).optional()}).nullish();
const relationships = z.object({admins: linked, managers: linked, employees: linked, endUsers: linked,
    venues: linked, services: linked}).nullish();

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

// Completes a sentence that starts with the name of the field.
function describe(issue) {
    if (issue.input === undefined || issue.input === null) return 'is required';
    switch (issue.code) {
    case 'invalid_type':
        if (issue.expected === 'int') return 'must be a whole number';
        if (issue.expected === 'boolean') return 'must be true or false';
        return `must be a valid ${issue.expected}`;
    case 'invalid_value': return `must be one of: ${issue.values.join(', ')}`;
    case 'too_small':
    case 'too_big': {
        const [bound, limit] = issue.code === 'too_small' ? ['at least', issue.minimum] : ['at most', issue.maximum];
        if (issue.origin === 'date') return 'must be a valid date';
        if (issue.origin === 'string') return `must have ${bound} ${plural(limit, 'character')}`;
        if (issue.origin === 'array') return `must have ${bound} ${plural(limit, 'entry').replace('entrys', 'entries')}`;
        return `must be ${bound} ${limit}`;
    }
    default: return 'is not valid';
    }
}

function sentence({path, message}) {
    const field = path.filter((part) => typeof part === 'string').pop() || 'request';
    const name = field.replace(/^temp_/, '').replace(/_/g, ' ');
    return `${name[0].toUpperCase()}${name.slice(1)} ${message}`;
}

// The value with only what the schema names, or a ValidationError listing every problem.
function validate(schema, value) {
    const result = schema.safeParse(value, {error: describe});
    if (result.success) return result.data;
    // A value of the wrong type is not also too long or too short.
    const mistyped = new Set(result.error.issues.filter(({code}) => code === 'invalid_type').map(({path}) => path.join()));
    const issues = result.error.issues.filter(({code, path}) => code === 'invalid_type' || !mistyped.has(path.join()));
    throw new ValidationError(...new Set(issues.map(sentence)));
}

module.exports = {requireValidHours, z, validate, integer, decimal, id, optionalId, text, string, filled, instant, day, time, paymentType,
    weekHours, relationships};
