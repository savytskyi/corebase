import Component from '@glimmer/component';
import { cached, tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { action } from '@ember/object';
import {
  assignSlot,
  calendarAvailability,
  dateAtVenue,
  eligibleEmployees,
  minutesOf,
  slotIsAvailable,
  slotsOn,
} from 'frontend/utils/booking-slots';
import {
  draftChanges,
  draftPrice,
  liveItems,
} from 'frontend/utils/booking-draft';
import errorMessage from 'frontend/utils/error-message';
import moment from 'moment-timezone';
import formatPrice from 'frontend/utils/format-price';
import payWithStripe from 'frontend/utils/pay-with-stripe';

// Creates a booking, for staff and (with @customerMode) for customers. A customer
// who is not signed in does so in a second step, before the booking is saved.
// With @original it changes that booking; @booking is then a draft of it.
export default class BookingEditableFormComponent extends Component {
  @service api;
  @service features;
  @service router;
  @service session;
  @service store;

  @tracked errorMessage;
  @tracked savingBookingData = false;
  @tracked isFirstStep = true;

  // Days with free time at the venue; null until they are loaded.
  @tracked availability = null;
  @tracked availabilityError = null;
  @tracked calendarCutoff = Date.now();
  @tracked pickedDate = null;
  @tracked selectedSlot = null;
  @tracked selectedEmployee = null;

  @tracked selectedPaymentMethod = null;
  @tracked downloadedPaymentMethods = [];
  @tracked freshlyLoggedInUser = null;
  @tracked newCustomers = [];
  @tracked revisedQuote = null;
  @tracked agreedCashPrice = null;

  #latestRequest = 0;
  #calendarTimer;
  #keepingTime = false;

  constructor(owner, args) {
    super(owner, args);
    if (args.original) {
      this.keepTime();
    }
    if (args.booking.venueId) {
      this.loadAvailability(args.booking.venueId);
    }
  }

  // The booking keeps its time and staff until something else is chosen.
  keepTime() {
    this.#keepingTime = true;
    const { booking, employees, original } = this.args;
    const ids = new Set(liveItems(original).map((item) => item.employeeId));
    this.selectedSlot = {
      startAt: moment(booking.startAt),
      endAt: moment(booking.endAt),
    };
    this.selectedEmployee =
      ids.size === 1
        ? employees.find((employee) => ids.has(Number(employee.id)))
        : null;
  }

  // One request per chosen venue. Failures are shown, not retried.
  async loadAvailability(venueId) {
    const request = ++this.#latestRequest;
    this.availability = null;
    this.availabilityError = null;
    let days = [];
    let failure = null;
    try {
      const response = await this.api.get('/bookings/get/available', {
        business_id: this.args.booking.businessId,
        venue_id: venueId,
        // Its own time is free to a booking that is moved.
        ...(this.args.original
          ? { except_booking_id: this.args.original.id }
          : {}),
      });
      days = response.data;
    } catch (error) {
      console.error(error);
      failure = errorMessage(error);
    }
    // A slow answer for a venue that is no longer selected must not be used.
    if (request === this.#latestRequest && !this.isDestroying) {
      this.availability = days;
      this.availabilityError = failure;
      this.revalidateTime();
    }
  }

  get serviceIds() {
    return this.args.booking.bookingItems.map((item) => Number(item.serviceId));
  }

  @cached
  get eligibleEmployees() {
    return eligibleEmployees(
      this.args.employees ?? [],
      this.args.booking.venueId,
      this.serviceIds,
    );
  }

  get slotRequest() {
    const { booking } = this.args;
    const employees = this.selectedEmployee
      ? [this.selectedEmployee]
      : this.eligibleEmployees;
    return {
      venueId: booking.venueId,
      serviceIds: this.serviceIds,
      employeeIds: employees.map((employee) => employee.id),
      duration: booking.bookingItems.reduce(
        (total, item) => total + minutesOf(item),
        0,
      ),
    };
  }

  @cached
  get calendar() {
    const cutoff = Math.max(this.calendarCutoff, Date.now());
    const { dates, nextStart } = calendarAvailability(
      this.availability ?? [],
      this.slotRequest,
      cutoff,
    );
    const selectedStart = this.#keepingTime
      ? null
      : this.selectedSlot?.startAt.valueOf();
    return {
      dates,
      nextStart:
        selectedStart >= cutoff &&
        (nextStart === null || selectedStart < nextStart)
          ? selectedStart
          : nextStart,
      cutoff,
    };
  }

  @action
  scheduleCalendarRefresh(_element, [{ nextStart }]) {
    this.stopCalendarRefresh();
    if (nextStart === null) return;
    // At the start instant the slot is still offered.
    const delay = Math.min(nextStart + 1 - Date.now(), 2_147_483_647);
    this.#calendarTimer = window.setTimeout(() => {
      this.calendarCutoff = Date.now();
      this.revalidateTime();
    }, delay);
  }

  @action
  watchCalendar() {
    document.addEventListener('visibilitychange', this.refreshCalendar);
    window.addEventListener('focus', this.refreshCalendar);
  }

  @action
  unwatchCalendar() {
    document.removeEventListener('visibilitychange', this.refreshCalendar);
    window.removeEventListener('focus', this.refreshCalendar);
  }

  @action
  refreshCalendar() {
    if (document.visibilityState === 'hidden') return;
    this.calendarCutoff = Date.now();
    this.revalidateTime();
  }

  revalidateTime() {
    const slot = this.selectedSlot;
    if (!slot || this.#keepingTime || this.savingBookingData) return;
    const id = this.selectedEmployee?.id;
    const employeeIsEligible = this.eligibleEmployees.some(
      (employee) => employee.id === id,
    );
    const day = dateAtVenue(
      slot.startAt,
      this.args.booking.get('venue.timezoneName'),
    );
    const available =
      !this.availability ||
      this.availabilityError ||
      slotIsAvailable(this.availability, day, this.slotRequest, slot, id);
    if (
      Number(slot.startAt) < Date.now() ||
      !employeeIsEligible ||
      !available
    ) {
      this.pickedDate = day;
      this.forgetTime();
      if (!employeeIsEligible) this.selectedEmployee = null;
      this.errorMessage =
        'That appointment is no longer available. Choose another time.';
      this.isFirstStep = true;
    }
  }

  @action
  retryAvailability() {
    this.loadAvailability(this.args.booking.venueId);
  }

  @action
  stopCalendarRefresh() {
    window.clearTimeout(this.#calendarTimer);
    this.#calendarTimer = undefined;
  }

  get shownDate() {
    const { booking } = this.args;
    if (this.pickedDate || !booking.startAt) {
      return this.pickedDate;
    }
    return dateAtVenue(booking.startAt, booking.get('venue.timezoneName'));
  }

  @cached
  get slots() {
    const employees = new Map(
      this.eligibleEmployees.map((employee) => [employee.id, employee]),
    );
    return slotsOn(
      this.availability ?? [],
      this.shownDate,
      this.slotRequest,
      this.calendar.cutoff,
    ).map((slot) => ({
      ...slot,
      employees: slot.employeeIds.map((id) => employees.get(id)),
    }));
  }

  get totalPrice() {
    const { booking, original } = this.args;
    return original
      ? draftPrice(original, booking)
      : this.revisedQuote ?? this.agreedCashPrice ?? booking.totalPrice;
  }

  get revisedPrice() {
    return formatPrice(this.revisedQuote, this.args.business.currencySymbol);
  }

  // Whether the customer has to pay by card.
  get needsCard() {
    return (
      this.args.customerMode && !this.args.business.isCashPaymentsAvailable
    );
  }

  get isAuthorized() {
    return !this.args.customerMode || this.session.isAuthenticated;
  }

  // A number can only be confirmed where text messages are sent. Elsewhere customers
  // book with the email address that they signed in with.
  get needsPhoneConfirmation() {
    const customer = this.freshlyLoggedInUser ?? this.args.currentCustomer;
    return Boolean(
      this.features.sms &&
        this.session.isAuthenticated &&
        customer &&
        !(customer.phoneNumber && customer.isPhoneVerified),
    );
  }

  get canShowFinalizeButton() {
    const { booking } = this.args;
    if (this.isFirstStep) {
      return Boolean(booking.venueId && booking.bookingItems.length > 0);
    }
    return Boolean(
      this.session.isAuthenticated &&
        booking.customerId &&
        !this.needsPhoneConfirmation,
    );
  }

  get allCustomers() {
    return [...(this.args.customers?.slice() ?? []), ...this.newCustomers];
  }

  @action
  onVenueUpdate(venue) {
    this.selectedEmployee = null;
    this.pickedDate = null;
    this.forgetTime();
    if (venue) {
      this.loadAvailability(venue.id);
    }
  }

  @action
  onServicesUpdate() {
    // A chosen time was only checked for the services chosen with it.
    this.pickedDate = this.shownDate;
    this.forgetTime();
    if (!this.eligibleEmployees.includes(this.selectedEmployee)) {
      this.selectedEmployee = null;
    }
  }

  @action
  onEmployeeUpdate(employee) {
    this.pickedDate = this.shownDate;
    this.selectedEmployee = employee;
    this.forgetTime();
  }

  @action
  onDateSelect(date) {
    this.pickedDate = date;
    this.forgetTime();
  }

  @action
  onSlotSelect(slot, employee) {
    this.#keepingTime = false;
    this.errorMessage = null;
    assignSlot(this.args.booking, slot, employee);
    this.selectedSlot = slot;
    this.selectedEmployee = employee;
  }

  @action
  onSlotReset() {
    this.pickedDate = this.shownDate;
    this.forgetTime();
  }

  // A day alone is no time: midnight is another moment at the venue than here.
  forgetTime() {
    this.#keepingTime = false;
    this.selectedSlot = null;
    this.clearQuote();
    this.args.booking.startAt = null;
    this.args.booking.endAt = null;
  }

  @action
  onPaymentMethodSelect(paymentMethod) {
    this.selectedPaymentMethod = paymentMethod;
    this.clearQuote();
  }

  clearQuote() {
    this.revisedQuote = this.agreedCashPrice = null;
  }

  @action
  onCustomerCreate(customer) {
    this.newCustomers = [...this.newCustomers, customer];
    this.args.booking.customer = customer;
    this.args.booking.customerId = customer.id;
  }

  // The customer signed in during the second step.
  @action
  async onLogin() {
    try {
      const [paymentMethods, users] = await Promise.all([
        this.store.query('paymentMethod', {
          business_id: this.args.business.id,
        }),
        this.store.query('user', { id: 'me' }),
      ]);
      const [user] = users.slice();
      this.downloadedPaymentMethods = paymentMethods.slice();
      this.args.booking.customerId = user.id;
      this.args.booking.customer = user;
      this.freshlyLoggedInUser = user;
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    }
  }

  @action
  async onDone(shownPrice) {
    if (this.savingBookingData || this.revisedQuote !== null) return;
    const { booking } = this.args;
    this.revalidateTime();
    if (!this.selectedSlot) {
      alert('Please select the time of the booking');
      return;
    }
    if (!this.isAuthorized) {
      this.isFirstStep = false;
      return;
    }

    if (!this.args.original) {
      booking.amountInCents = this.agreedCashPrice ?? shownPrice;
      const acceptsCards =
        this.features.cardPayments &&
        this.args.business.isCardPaymentsAvailable;
      const card =
        booking.amountInCents && acceptsCards
          ? this.selectedPaymentMethod
          : null;
      if (booking.amountInCents && this.needsCard && !acceptsCards) {
        this.errorMessage =
          'Online payment is unavailable. Please contact the business to book.';
        return;
      }
      if (booking.amountInCents && this.needsCard && !card) {
        alert('Please select or add a card to pay with');
        return;
      }
      this.selectedPaymentMethod = card;
      booking.paymentMethodType = card ? 'card' : 'cash';
      booking.paymentMethodId = card?.id;
    }
    const validationError = booking.validateAndReturnErrorIfAny();
    if (validationError !== null) {
      alert(validationError);
      return;
    }

    const agreedPrice = booking.amountInCents;
    this.errorMessage = null;
    this.savingBookingData = true;
    if (this.args.original) {
      await this.saveChanges();
      return;
    }
    try {
      await booking.save();
    } catch (error) {
      this.savingBookingData = false;
      const { code, quote } = error.payload ?? {};
      if (
        this.args.customerMode &&
        booking.paymentMethodType === 'cash' &&
        code === 'booking_price_changed' &&
        Number.isSafeInteger(quote?.amount_in_cents)
      ) {
        this.revisedQuote = quote.amount_in_cents;
        return;
      }
      console.error(error);
      this.handleSaveError(error);
      return;
    }
    // The response holds the stored items; without this they would show twice.
    booking.bookingItems
      .filter((item) => item.isNew)
      .forEach((item) => item.unloadRecord());
    try {
      const paymentError = await this.pay(booking, agreedPrice);
      await this.leave(booking, paymentError);
    } catch (error) {
      console.error(error);
      this.errorMessage =
        'Your booking was saved. Open your bookings to check its status.';
    } finally {
      this.savingBookingData = false;
    }
  }

  @action
  acceptQuote() {
    if (this.revisedQuote === null) return;
    this.agreedCashPrice = this.revisedQuote;
    this.revisedQuote = null;
    return this.onDone(this.agreedCashPrice);
  }

  handleSaveError(error) {
    const message = errorMessage(error);
    if (/available timeframe|start in the past/i.test(message)) {
      this.pickedDate = this.shownDate;
      this.forgetTime();
      this.selectedEmployee = null;
      this.isFirstStep = true;
      this.loadAvailability(this.args.booking.venueId);
      this.errorMessage =
        'The time or employee is no longer available at this venue. Choose another appointment.';
    } else {
      this.errorMessage = message;
    }
  }

  async saveChanges() {
    const { booking, original, transitionTo } = this.args;
    try {
      await this.api.request(
        'PATCH',
        `/bookings/${original.id}`,
        draftChanges(original, booking),
      );
      await original.reload();
      await this.router.transitionTo(transitionTo, original.id);
    } catch (error) {
      console.error(error);
      this.handleSaveError(error);
    } finally {
      this.savingBookingData = false;
    }
  }

  // The booking exists by now, so a failed payment is reported and not thrown.
  async pay(booking, agreedPrice) {
    const { amountInCents } = booking;
    if (!this.selectedPaymentMethod || !amountInCents) {
      return null;
    }
    // The page may have been open since before the business changed its prices.
    if (amountInCents !== agreedPrice) {
      const currency = this.args.business.currencySymbol;
      const before = formatPrice(agreedPrice, currency);
      const now = formatPrice(amountInCents, currency);
      const question = `The price has changed from ${before} to ${now}. Do you want to pay ${now} by card?`;
      if (!confirm(question)) {
        return new Error('The customer did not agree to the new price');
      }
    }
    try {
      await payWithStripe(this.api, {
        booking,
        paymentMethod: this.selectedPaymentMethod,
        business: this.args.business,
        amountInCents,
      });
      return null;
    } catch (error) {
      console.error(error);
      alert('Failed to pay for the booking. ' + errorMessage(error));
      return error;
    }
  }

  async leave(booking, paymentError) {
    if (!this.args.customerMode) {
      await this.router.transitionTo(this.args.transitionTo);
      return;
    }
    await this.router.transitionTo(
      paymentError
        ? 'customer.customer-home.bookings.details.booking-error'
        : this.args.transitionTo,
      booking.id,
    );
    if (this.freshlyLoggedInUser) {
      // The surrounding pages were loaded for an anonymous visitor.
      await this.router.refresh('customer.customer-home');
    }
  }

  @action
  onCancel() {
    const { booking, original, transitionToCancel } = this.args;
    if (original) {
      // Its route forgets the draft.
      this.router.transitionTo(transitionToCancel, original.id);
      return;
    }
    if (this.savingBookingData) return;
    if (booking.isNew) booking.destroyRecord();
    this.router.transitionTo(transitionToCancel);
  }
}
