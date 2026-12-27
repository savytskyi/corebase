// Ember Simple Auth's built-in authenticators import the AMD module "fetch".
// Corebase targets browsers with native Fetch.
define('fetch', ['exports'], function (exports) {
  function fetch(...args) {
    return window.fetch(...args);
  }
  exports.default = fetch;
});
