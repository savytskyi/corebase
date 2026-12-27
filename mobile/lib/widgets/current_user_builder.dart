import 'package:corebase/models/user.dart';
import 'package:corebase/utils/session.dart';
import 'package:flutter/material.dart';
import 'package:hive_flutter/hive_flutter.dart';

/// Rebuilds whenever the cached record of the signed-in user changes, for
/// example when a message is read.
class CurrentUserBuilder extends StatefulWidget {
  final Widget Function(User? user) builder;

  const CurrentUserBuilder({super.key, required this.builder});

  @override
  State<CurrentUserBuilder> createState() => _CurrentUserBuilderState();
}

class _CurrentUserBuilderState extends State<CurrentUserBuilder> {
  int? _userId;

  @override
  void initState() {
    super.initState();
    Session.userId().then((id) {
      if (mounted) setState(() => _userId = id);
    });
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: Hive.box<User>(User.boxName).listenable(),
        builder: (_, box, __) => widget.builder(_userId == null ? null : box.get(_userId)),
      );
}
