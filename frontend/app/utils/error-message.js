// The readable part of a failed request: the API sends `error` or `errors` as
// text, ember-data and ember-simple-auth wrap the response in their own way.
export default function errorMessage(error, fallback = 'Please try again.') {
  // `payload` is what the server said to ember-data (see adapters/application.js).
  const answer = error?.responseJSON ?? error?.payload;
  const source = answer?.error || answer?.errors ? answer : error;
  const reported = source?.error ?? source?.errors ?? source?.message;
  const texts = [reported ?? []]
    .flat()
    .map((entry) =>
      typeof entry === 'string' ? entry : entry?.detail ?? entry?.title,
    );
  return texts.filter(Boolean).join(', ') || fallback;
}
