// The one way long lists are divided: ?page=2&page_size=50, answered with
// meta: {page, page_size, total}. Lists are always limited, also when a client asks for nothing.
//
// A list endpoint filters and sorts in its query, never afterwards: a client only holds one
// page, so it can not do either itself. Every order ends with the id, so that rows with equal
// values do not move between pages.
const {integer} = require('./validation');

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

// For the schema of a list's query string.
const pageFields = {
    page: integer(1, 1000000).default(1),
    page_size: integer(1, MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
};

// The rows of one page of a knex query that is already filtered and sorted, and its meta.
async function paginate(query, {page, page_size}) {
    const [{total}] = await query.clone().clearSelect().clearOrder().count('* as total');
    const rows = await query.limit(page_size).offset((page - 1) * page_size);
    return {rows, meta: {page, page_size, total: Number(total)}};
}

module.exports = {pageFields, paginate};
