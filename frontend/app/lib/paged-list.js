import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';

// A list that is loaded page by page. The server filters and sorts it: only it
// has all the records. Shown with <Lists::Pager @list={{...}}/>.
export default class PagedList {
  // The records of the page, or null until it is loaded.
  @tracked records = null;
  @tracked page = 1;
  @tracked pageSize = 1;
  @tracked total = 0;
  @tracked isLoading = false;
  @tracked error = null;

  #latestRequest = 0;

  constructor(store, type, query) {
    this.store = store;
    this.type = type;
    this.query = query;
  }

  get pageCount() {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }

  get isFirstPage() {
    return this.page <= 1;
  }

  get isLastPage() {
    return this.page >= this.pageCount;
  }

  // Rejects when the page can not be loaded. The records shown stay as they are.
  async load(page = 1) {
    const request = ++this.#latestRequest;
    this.isLoading = true;
    this.error = null;
    try {
      const records = await this.store.query(this.type, {
        ...this.query,
        page,
      });
      // A slow answer to an earlier question must not replace a later one.
      if (request === this.#latestRequest) {
        const { meta } = records;
        // A deletion can remove the requested page while the pager is visible.
        if (!records.length && page > 1 && meta?.page_size > 0) {
          const lastPage = Math.max(1, Math.ceil(meta.total / meta.page_size));
          if (lastPage < page) {
            return this.load(lastPage);
          }
        }
        this.records = records;
        this.page = page;
        this.total = meta?.total ?? records.length;
        this.pageSize = meta?.page_size ?? Math.max(1, records.length);
      }
    } catch (error) {
      if (request === this.#latestRequest) {
        this.error = error;
        throw error;
      }
    } finally {
      if (request === this.#latestRequest) {
        this.isLoading = false;
      }
    }
    return this;
  }

  // For templates and components, which show `error` themselves.
  @action
  async show(page) {
    try {
      await this.load(page);
    } catch (error) {
      console.error(error);
    }
  }

  // Another filter or order starts at the first page.
  change(query) {
    this.query = query;
    return this.show(1);
  }
}
