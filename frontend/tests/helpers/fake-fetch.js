// Stands in for the browser Fetch API used by the API service and authenticators.
export function startFakeFetch() {
  const original = window.fetch;
  const requests = [];
  let answer = [200, {}];
  window.fetch = async (url, options) => {
    requests.push({ url, options });
    const [status, body] = answer;
    return new Response(
      typeof body === 'string' ? body : JSON.stringify(body),
      { status, headers: { 'Content-Type': 'application/json' } },
    );
  };
  return {
    requests,
    respond: (status, body) => (answer = [status, body]),
    stop: () => (window.fetch = original),
  };
}
