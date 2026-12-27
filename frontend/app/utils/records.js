import errorMessage from 'frontend/utils/error-message';

// Helpers for the pages that list records.

// Sorted by a text attribute, without records that appear twice.
export function sortedByName(records, key = 'fullName') {
  const unique = new Map(
    (records ?? []).map((record) => [record.id, record]),
  ).values();
  return [...unique].sort((a, b) => (a[key] ?? '').localeCompare(b[key] ?? ''));
}

export function newestFirst(records) {
  return [...(records?.slice() ?? [])].sort(
    (a, b) => b.createdAt - a.createdAt,
  );
}

// "4.5", or "N/A" without reviews.
export function averageRating(reviews) {
  if (!reviews?.length) {
    return 'N/A';
  }
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return (total / reviews.length).toFixed(1);
}

export function reviewsOfEmployee(reviews, employeeId) {
  return (reviews?.slice() ?? []).filter((review) =>
    review.employees.some(({ id }) => String(id) === String(employeeId)),
  );
}

// Forgets what was typed into a record that is left without saving it.
export function discardChanges(record) {
  if (!record || record.isDestroying || record.isDestroyed || record.isSaving) {
    return;
  }
  if (record.isNew) {
    record.unloadRecord();
  } else if (record.hasDirtyAttributes) {
    record.rollbackAttributes();
  }
}

// `label` names the record in the messages, such as "Venue".
export async function removeAfterConfirmation(record, label, warning = '') {
  const question = `Are you sure you want to delete selected ${label}?`;
  if (!confirm(`${question} ${warning}`.trim())) {
    return;
  }
  try {
    await record.destroyRecord();
  } catch (error) {
    console.error(error);
    record.rollbackAttributes();
    alert(`Failed to remove a selected ${label}. ${errorMessage(error)}`);
  }
}
