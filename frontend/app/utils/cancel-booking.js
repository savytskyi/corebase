import errorMessage from 'frontend/utils/error-message';

// Asks before cancelling a booking. Resolves with whether it was cancelled.
export default async function cancelBooking(booking) {
  const question = 'Are you sure you want to cancel selected booking?';
  const refund =
    '\n\nIMPORTANT!!!\n\nUser will receive a refund automatically (paid with the card).';
  const isPaidByCard =
    !booking.usesCash && ['paid', 'processing'].includes(booking.paymentState);
  if (!confirm(isPaidByCard ? question + refund : question)) {
    return false;
  }
  try {
    await booking.destroyRecord();
    return true;
  } catch (error) {
    console.error(error);
    booking.rollbackAttributes();
    alert(`Failed to cancel a selected Booking. ${errorMessage(error)}`);
    return false;
  }
}
