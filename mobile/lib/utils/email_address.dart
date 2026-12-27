/// Catches typing mistakes; only the confirmation code proves an address.
bool isValidEmail(String email) => RegExp(r'^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$').hasMatch(email);
