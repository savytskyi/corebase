/// Two letters for an avatar: "Jane Doe" gives "JD". Names of a single word
/// have no initials here and show the "##" placeholder.
String initialsOf(String? name) {
  final words = (name ?? '').split(' ').where((word) => word.isNotEmpty).toList();
  return words.length < 2 ? '##' : words[0][0] + words[1][0];
}
