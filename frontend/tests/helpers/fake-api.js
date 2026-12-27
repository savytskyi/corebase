import ApplicationAdapter from 'frontend/adapters/application';
import FeaturesService from 'frontend/services/features';

// A small business with one record of everything, served instead of the API.

const ref = (type, id) => ({ data: { type, id } });
const refs = (type, ...ids) => ({ data: ids.map((id) => ({ type, id })) });

const DAY = {
  monday1_start: '08:00:00',
  monday1_end: '12:00:00',
  monday2_start: '13:00:00',
  monday2_end: '18:00:00',
};

export function sampleRecords() {
  return {
    users: {
      1: {
        attributes: {
          full_name: 'Olive Owner',
          email: 'owner@example.test',
          is_root_user: true,
          is_owner: true,
          phone_number: '+12025550101',
          is_phone_verified: true,
        },
      },
      2: {
        attributes: {
          full_name: 'Emil Employee',
          is_employee: true,
          is_admin: true,
          is_manager: true,
          image_url: '/assets/svg/icons/users.svg',
        },
        relationships: {
          services: refs('services', '1'),
          venues: refs('venues', '1'),
        },
      },
      3: { attributes: { full_name: 'Carla Customer', is_customer: true } },
    },
    businesses: {
      1: {
        attributes: {
          user_id: 1,
          display_name: 'Fresh Business',
          url_handle: 'fresh',
          currency_code: 'USD',
          currency_symbol: '$',
          country: 'US',
          stripe_account_id: 'acct_1',
          is_card_payments_available: true,
        },
      },
    },
    venues: {
      1: {
        attributes: {
          business_id: 1,
          display_name: 'Main venue',
          legal_name: 'Main venue Ltd',
          country: 'US',
          state: 'NY',
          zip: '10001',
          email: 'venue@example.test',
          phone_number: '+12025550102',
          timezone_offset: -300,
          latitude: 40.7,
          longitude: -74,
          address1: '1 Main Street',
          city: 'Springfield',
          timezone_name: 'America/New_York',
          ...DAY,
        },
        relationships: { services: refs('services', '1') },
      },
    },
    services: {
      1: {
        attributes: {
          business_id: 1,
          display_name: 'Haircut',
          description: 'Wash and cut',
          price_in_cents: 1999,
          duration_in_minutes: 30,
        },
        relationships: { employees: refs('users', '2') },
      },
    },
    bookings: {
      1: {
        attributes: {
          business_id: 1,
          venue_id: 1,
          customer_id: 3,
          start_at: '2030-05-06T14:00:00.000Z',
          end_at: '2030-05-06T14:30:00.000Z',
          payment_method_type: 'cash',
          payment_state: 'cash',
          comments: 'Window seat',
        },
        relationships: {
          venue: ref('venues', '1'),
          customer: ref('users', '3'),
          booking_items: refs('booking-items', '1'),
          'booking-items': refs('booking-items', '1'),
        },
      },
    },
    'booking-items': {
      1: {
        attributes: {
          business_id: 1,
          booking_id: 1,
          service_id: 1,
          employee_id: 2,
          start_at: '2030-05-06T14:00:00.000Z',
          end_at: '2030-05-06T14:30:00.000Z',
        },
        relationships: {
          booking: ref('bookings', '1'),
          service: ref('services', '1'),
          employee: ref('users', '2'),
        },
      },
    },
    reviews: {
      1: {
        attributes: {
          business_id: 1,
          booking_id: 1,
          venue_id: 1,
          customer_id: 3,
          rating: 4,
          comments: 'Lovely',
        },
        relationships: {
          booking: ref('bookings', '1'),
          venue: ref('venues', '1'),
          customer: ref('users', '3'),
          services: refs('services', '1'),
          employees: refs('users', '2'),
        },
      },
    },
    transactions: {
      1: {
        attributes: {
          business_id: 1,
          booking_id: 1,
          user_id: 3,
          amount_in_cents: 1999,
          stripe_cleared: true,
          cleared_at: '2030-05-01T10:00:00.000Z',
        },
        relationships: {
          booking: ref('bookings', '1'),
          user: ref('users', '3'),
        },
      },
    },
    notifications: {
      1: {
        attributes: {
          business_id: 1,
          push_title: 'Closed on Friday',
          push_message: 'See you on Monday',
          email_subject: 'Closed',
          email_body: 'See you on Monday',
        },
        relationships: { users: refs('users', '3') },
      },
    },
    'message-rooms': {
      1: {
        attributes: { business_id: 1, user_id: 1 },
        relationships: { users: refs('users', '1', '3') },
      },
    },
    messages: {
      1: {
        attributes: {
          business_id: 1,
          room_id: 1,
          user_id: 3,
          message_body: 'Are you open tomorrow?',
          created_at: '2030-05-01T10:00:00.000Z',
        },
        relationships: {
          user: ref('users', '3'),
          'message-room': ref('message-rooms', '1'),
        },
      },
    },
    'employee-schedules': {
      1: {
        attributes: { business_id: 1, employee_id: 2, venue_id: 1, ...DAY },
      },
    },
    faqs: {
      1: {
        attributes: { business_id: 1, question: 'Parking?', answer: 'Yes' },
      },
    },
    'legal-documents': {
      1: { attributes: { business_id: 1, privacy_policy: 'Private' } },
    },
    images: {},
    'payment-methods': {},
    'payout-methods': {},
  };
}

const FILTERS = {
  payment: (booking, payment) =>
    payment === 'cash' && booking.payment_method_type === 'cash',
  is_customer: (user) => user.is_customer,
  search: (user, text) =>
    user.full_name.toLowerCase().includes(text.toLowerCase()),
};

// Whose records a list is about.
const SCOPES = {
  business_id: (record, id) =>
    (record.business_id ?? id) === id || record.business_id === Number(id),
  employee_id: (record, id) =>
    (record.employee_id ?? id) === id || record.employee_id === Number(id),
};

// The lists that the API divides into pages. Only the filters above are known.
function onePage(resource, data, query) {
  const isPaged =
    ['bookings', 'transactions'].includes(resource) || query.is_customer;
  if (!isPaged) {
    return { data };
  }
  const { page = 1, page_size = 50 } = query;
  const found = data.filter(({ attributes }) =>
    Object.entries(FILTERS).every(
      ([name, matches]) => !query[name] || matches(attributes, query[name]),
    ),
  );
  return {
    data: found.slice((page - 1) * page_size, page * page_size),
    meta: { page, page_size, total: found.length },
  };
}

// Serves `records` to the store. Returns them with the requests that were made:
// { method, resource, id, query, body }. `fail` may return a status to answer with.
export function setupFakeApi(owner, records = sampleRecords()) {
  const api = { records, requests: [], fail: () => null };

  // `features` names the optional services the server lacks, as in { email: false }.
  api.features = {};
  owner.register(
    'service:features',
    class extends FeaturesService {
      async load() {}
      has(name) {
        return api.features[name] !== false;
      }
    },
  );

  const toResource = (type, id) => ({ type, id, ...records[type][id] });

  owner.register(
    'adapter:application',
    class extends ApplicationAdapter {
      async ajax(url, method, options = {}) {
        const { pathname } = new URL(url, 'http://localhost');
        const [resource, id] = pathname.split('/v1/')[1].split('/');
        const body = options.data?.data;
        const request = { method, resource, id, query: options.data, body };
        api.requests.push(request);

        const status = api.fail(request);
        if (status) {
          return Promise.reject(
            this.handleResponse(status, {}, { errors: ['No'] }, {}),
          );
        }
        if (method === 'DELETE') {
          return { data: null };
        }
        if (body && method !== 'GET') {
          const { attributes } = body;
          return { data: { type: resource, id: id ?? '99', attributes } };
        }
        const included = Object.keys(records).flatMap((type) =>
          Object.keys(records[type]).map((key) => toResource(type, key)),
        );
        if (id) {
          return { data: toResource(resource, id), included };
        }
        const query = options.data ?? {};
        const data = Object.keys(records[resource] ?? {})
          .map((key) => toResource(resource, key))
          .filter(({ attributes }) =>
            Object.entries(SCOPES).every(
              ([name, matches]) =>
                !query[name] || matches(attributes, query[name]),
            ),
          );
        return { ...onePage(resource, data, query), included };
      }
    },
  );

  return api;
}
