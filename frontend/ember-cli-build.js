'use strict';

const EmberApp = require('ember-cli/lib/broccoli/ember-app');

module.exports = function (defaults) {
  const app = new EmberApp(defaults, {
    'ember-simple-auth': {
      useSessionSetupMethod: true,
    },
  });

  app.import('vendor/native-fetch.js');
  app.import('vendor/bootstrap/js/bootstrap.bundle.min.js');
  app.import('vendor/simplebar/simplebar.min.js');
  app.import('vendor/intl_tel_input/js/intlTelInput.js');
  app.import('vendor/floating_ui/core.js');
  app.import('vendor/floating_ui/dom.js');

  app.import('vendor/simplebar/simplebar.min.css');
  app.import('vendor/bootstrap/css/bootstrap.min.css');
  app.import('vendor/intl_tel_input/css/intlTelInput.css');

  return app.toTree();
};
