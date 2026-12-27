// Editing a booking: the form works on a copy, so that nothing shows elsewhere
// before it is saved, and leaving the page is enough to forget it.

export function draftOf(store, booking) {
  const venue = store.peekRecord('venue', String(booking.venueId));
  const draft = store.createRecord('booking', {
    businessId: booking.businessId,
    venueId: booking.venueId,
    venue,
    customerId: booking.customerId,
    customer: store.peekRecord('user', String(booking.customerId)),
    comments: booking.comments,
    startAt: booking.startAt,
    endAt: booking.endAt,
    paymentMethodType: booking.paymentMethodType,
  });
  liveItems(booking).forEach((item) =>
    store.createRecord('bookingItem', {
      booking: draft,
      businessId: item.businessId,
      venueId: item.venueId,
      serviceId: item.serviceId,
      service: store.peekRecord('service', String(item.serviceId)),
      employeeId: item.employeeId,
      employee: store.peekRecord('user', String(item.employeeId)),
      durationInMinutes: item.durationInMinutes,
      startAt: item.startAt,
      endAt: item.endAt,
      comments: item.comments,
    }),
  );
  return draft;
}

export function discardDraft(draft) {
  if (!draft || draft.isDestroying || draft.isDestroyed) {
    return;
  }
  draft.bookingItems.slice().forEach((item) => item.unloadRecord());
  draft.unloadRecord();
}

export function liveItems(booking) {
  return booking.bookingItems
    .slice()
    .filter((item) => !item.cancelledAt)
    .sort((a, b) => a.startAt - b.startAt);
}

// Each item of the draft with the stored item of the same service, if there is one.
function pairs(booking, draft) {
  const left = liveItems(booking);
  return {
    items: draft.bookingItems.map((item) => {
      const index = left.findIndex(
        ({ serviceId }) => Number(serviceId) === Number(item.serviceId),
      );
      return [item, index < 0 ? null : left.splice(index, 1)[0]];
    }),
    removed: left,
  };
}

const priceOf = (item) =>
  item.priceInCents ?? item.get('service.priceInCents') ?? 0;

// The price after the change, as the server will work it out: what was agreed,
// and what the services differ. A paid booking keeps its price. A service keeps the price it was booked for.
export function draftPrice(booking, draft) {
  if (['paid', 'processing'].includes(booking.paymentState)) {
    return booking.totalPrice;
  }
  const { items, removed } = pairs(booking, draft);
  const added = items
    .filter(([, stored]) => !stored)
    .reduce((total, [item]) => total + priceOf(item), 0);
  const gone = removed.reduce((total, item) => total + priceOf(item), 0);
  return Math.max(0, booking.totalPrice + added - gone);
}

// The body of the request that saves the draft.
export function draftChanges(booking, draft) {
  return {
    data: {
      attributes: {
        venue_id: draft.venueId,
        customer_id: draft.customerId,
        comments: draft.comments,
      },
      booking_items: pairs(booking, draft).items.map(([item, stored]) => ({
        data: {
          id: stored?.id,
          attributes: {
            service_id: item.serviceId,
            employee_id: item.employeeId,
            start_at: item.startAt,
            end_at: item.endAt,
            comments: item.comments,
          },
        },
      })),
    },
  };
}
