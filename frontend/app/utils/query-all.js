const PAGE_SIZE = 200;

// Every record of a list, requested page by page. Only for choices that need all
// of them, such as the recipients of a notification; use PagedList to show a list.
export default async function queryAll(store, type, query) {
  const records = new Map();
  for (let page = 1; ; page++) {
    const found = await store.query(type, {
      ...query,
      page,
      page_size: PAGE_SIZE,
    });
    // Somebody who was added meanwhile may move others to the next page.
    found.forEach((record) => records.set(record.id, record));
    if (page * PAGE_SIZE >= (found.meta?.total ?? 0)) {
      return [...records.values()];
    }
  }
}
