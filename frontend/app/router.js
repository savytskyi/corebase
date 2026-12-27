import EmberRouter from '@ember/routing/router';
import config from 'frontend/config/environment';

export default class Router extends EmberRouter {
  location = config.locationType;
  rootURL = config.rootURL;
}

Router.map(function () {
  this.route('index', { path: '/' });
  this.route('login', { path: '/login/:app_mode' });
  this.route('signup', function () {
    this.route('signup-code', { path: '/code/:email/:signup_code' });
  });
  this.route('invite', { path: '/invite/:business_id/:email/:invite_code' });

  this.route(
    'customer',
    { path: 'customer/:business_url_handle' },
    function () {
      this.route('customer-login', { path: '/login/' });
      this.route('customer-home', { path: '/home' }, function () {
        // customer booking history routes:
        this.route('bookings', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:booking_id' }, function () {
            this.route('booking-done', { path: '/done' });
            this.route('booking-error', { path: '/error' });
            this.route('profile');
          });
        });

        this.route('payment-methods', function () {
          this.route('index', { path: '/' });
        });

        this.route('employees', function () {
          this.route('index', { path: '/' });
          this.route('details', { path: '/:employee_id' }, function () {
            this.route('profile');
          });
        });

        this.route('services', function () {
          this.route('index', { path: '/' });
          this.route('details', { path: '/:service_id' }, function () {
            this.route('profile');
          });
        });

        this.route('venues', function () {
          this.route('index', { path: '/' });
          this.route('details', { path: '/:venue_id' }, function () {
            this.route('profile');
          });
        });

        this.route('messaging', function () {
          this.route('chat', { path: '/:room_id' }, function () {
            this.route('index');
          });
        });
      });
    },
  );

  this.route('app', { path: '/app/:app_mode' }, function () {
    this.route('registration', function () {
      this.route('welcome');
      this.route('business-details');
      this.route('venue-details');
      this.route('done');
    });

    this.route('businesses', function () {
      this.route('index', { path: '/' });
      this.route('create');
      this.route('profile', { path: '/:business_id' }, function () {
        this.route('update');
        this.route('readiness', function () {
          this.route('index', { path: '/' });
        });
        this.route('legal-documents', function () {
          this.route('faq');
          this.route('privacy-policy');
          this.route('terms-of-service');
          this.route('about-business');
        });
        this.route('stripe-account-refresh', {
          path: '/callback/stripe/account/refresh',
        });
        this.route('stripe-account-return', {
          path: '/callback/stripe/account/return',
        });

        this.route('venues', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:venue_id' }, function () {
            this.route('profile');
            this.route('settings');
            this.route('images');
            this.route('bookings');
            this.route('update');
            this.route('schedule');
          });
        });

        this.route('admins', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:admin_id' }, function () {
            this.route('profile');
          });
        });

        this.route('managers', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:manager_id' }, function () {
            this.route('profile');
          });
        });

        this.route('employees', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:employee_id' }, function () {
            this.route('profile');

            this.route('schedule');
            this.route('bookings');
            this.route('images');
            this.route('reviews');
            this.route('settings');
          });
        });

        this.route('users', function () {
          this.route('index', { path: '/' });
          this.route('details', { path: '/:user_id' }, function () {
            this.route('profile');

            this.route('bookings');
            this.route('reviews');
          });
        });

        this.route('services', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:service_id' }, function () {
            this.route('profile');
            this.route('settings');
            this.route('images');
            this.route('reviews');
            this.route('update');
          });
        });

        this.route('bookings', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:booking_id' }, function () {
            this.route('profile');
            this.route('update');
          });
        });

        this.route('reviews', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:review_id' }, function () {
            this.route('profile');
            this.route('update');
          });
        });

        // businesses/10/transactions (inside - can filter by transaction if needed.
        this.route('transactions', function () {
          this.route('index', { path: '/' });
          this.route('details', { path: '/:transaction_id' }, function () {
            this.route('profile');
          });
        });

        // businesses/10/notifications (inside - can filter by notification if needed.
        this.route('notifications', function () {
          this.route('index', { path: '/' });
          this.route('create');
          this.route('details', { path: '/:notification_id' }, function () {
            this.route('profile');
          });
        });

        this.route('mobile-app', function () {
          this.route('index', { path: '/' });
        });
        this.route('web-widget', function () {
          this.route('index', { path: '/' });
        });
        this.route('payouts', function () {
          this.route('index', { path: '/' });
        });
        this.route('verification', function () {
          this.route('index', { path: '/' });
        });
        this.route('account', function () {
          this.route('index', { path: '/' });
        });

        this.route('messaging', function () {
          this.route('chat', { path: '/:room_id' }, function () {
            this.route('index');
          });
        });
      });
    });
  });
  this.route('404', { path: '/*path' });
});
