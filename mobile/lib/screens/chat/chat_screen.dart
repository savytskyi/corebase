import 'dart:async';

import 'package:corebase/models/message.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';
import 'package:flutter_chat_types/flutter_chat_types.dart' as types;
import 'package:flutter_chat_ui/flutter_chat_ui.dart' hide Message;

class ChatScreenArguments {
  final MessageRoom room;

  ChatScreenArguments(this.room);
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key});
  static const routeName = '/chat-screen';

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> with ScreenActions, LoadsData {
  late final MessageRoom _room = routeArguments<ChatScreenArguments>().room;

  /// By id. Messages that are still being sent have an id of their own.
  final Map<String, types.TextMessage> _messages = {};
  types.User? _user;
  int _sentCount = 0;
  Timer? _timer;
  bool _fetching = false;
  bool _hasOlder = false;
  int? _newestFetchedId;
  int? _oldestFetchedId;

  @override
  void onReady() {
    _load();
    _timer = Timer.periodic(const Duration(seconds: 10), (_) => _refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() {
    Analytics.track('Chat Screen: loadMessages');
    return load(() async {
      final userId = await Session.userId() ?? 0;
      final user = await Session.currentUser();
      _user = types.User(id: '$userId', firstName: user?.fullName, imageUrl: user?.imageUrl);
      return Message.getPage(Environment().businessId(), _room.id);
    }, (page) {
      _hasOlder = page.hasMore;
      _newestFetchedId = page.messages.lastOrNull?.id ?? 0;
      _oldestFetchedId = page.messages.firstOrNull?.id;
      _add(page.messages);
    });
  }

  /// Polling and history share one in-flight request after the initial load.
  Future<void> _refresh({bool older = false}) async {
    if (loadStatus != LoadStatus.done || _fetching || (older && !_hasOlder)) return;
    _fetching = true;
    try {
      final page = await Message.getPage(Environment().businessId(), _room.id,
          beforeId: older ? _oldestFetchedId : null,
          afterId: older ? null : _newestFetchedId);
      if (!mounted) return;
      setState(() {
        if (older) {
          _hasOlder = page.hasMore;
          _oldestFetchedId = page.messages.firstOrNull?.id ?? _oldestFetchedId;
        } else {
          _newestFetchedId = page.messages.lastOrNull?.id ?? _newestFetchedId;
          _oldestFetchedId ??= page.messages.firstOrNull?.id;
        }
        _add(page.messages);
      });
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    } finally {
      _fetching = false;
    }
  }

  void _add(List<Message> messages) {
    for (final message in messages) {
      _messages['${message.id}'] = message.toChatMessage();
    }
  }

  Future<void> _send(types.PartialText text) async {
    final pending = types.TextMessage(
      author: _user!,
      createdAt: DateTime.now().millisecondsSinceEpoch,
      id: 'sending-${_sentCount++}',
      text: text.text,
      status: types.Status.sending,
    );
    setState(() => _messages[pending.id] = pending);

    final sent = await run(
        () => Message.createFor(Environment().businessId(), _room.id, text.text),
        failure: 'Failed to send the message');
    if (!mounted) return;
    setState(() {
      if (sent == null) {
        _messages[pending.id] =
            pending.copyWith(status: types.Status.error) as types.TextMessage;
      } else {
        _messages.remove(pending.id);
        _add([sent]);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = _user;
    final newestFirst = _messages.values.toList()
      ..sort((a, b) {
        final aId = int.tryParse(a.id);
        final bId = int.tryParse(b.id);
        if (aId != null && bId != null) return bId.compareTo(aId);
        if (aId != null) return 1;
        if (bId != null) return -1;
        return (b.createdAt ?? 0).compareTo(a.createdAt ?? 0);
      });
    final title = user == null ? null : _room.otherUser(int.parse(user.id))?.fullName;
    return wrapWithBanner(
      Scaffold(
        appBar: AppBar(
          title: Text(title ?? 'Chat'),
          backgroundColor: Colors.black,
          foregroundColor: Colors.white,
        ),
        body: user == null || (_messages.isEmpty && loadStatus != LoadStatus.done)
            ? ListStatus(status: loadStatus, emptyText: '', onRetry: _load)
            : Chat(
                messages: newestFirst,
                onSendPressed: _send,
                onEndReached: () => _refresh(older: true),
                isLastPage: !_hasOlder,
                showUserAvatars: true,
                showUserNames: true,
                user: user,
              ),
      ),
    );
  }
}
