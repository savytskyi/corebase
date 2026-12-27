import { waitForPromise } from '@ember/test-waiters';

// Keep Ember's settled() waiting for Fetch and the asynchronous body read.
export function waitForResponses() {
  const fetch = window.fetch.bind(window);
  window.fetch = (...args) => waitForPromise(fetch(...args), 'fetch');
  for (const method of ['json', 'text', 'blob', 'arrayBuffer']) {
    const read = Response.prototype[method];
    Response.prototype[method] = function () {
      return waitForPromise(read.apply(this, arguments), `response.${method}`);
    };
  }
}
