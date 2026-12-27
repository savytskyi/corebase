export default function formatPrice(cents, symbol) {
  const amount =
    cents === null || cents === undefined || cents === ''
      ? 0
      : parseFloat(cents) * 0.01;
  return (symbol ?? '') + amount.toFixed(2);
}
