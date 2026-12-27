import 'dart:async';

import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/screens/chat/chat_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// Ongoing chats, followed by staff the customer has not written to yet.
class ChatListScreen extends StatefulWidget {
  const ChatListScreen({super.key});
  static const routeName = '/chat-list';

  @override
  State<ChatListScreen> createState() => _ChatListScreenState();
}

class _ChatListScreenState extends State<ChatListScreen> with ScreenActions, LoadsData {
  static const _roles = {'employee': 'Employee', 'admin': 'Admin', 'manager': 'Manager'};

  List<MessageRoom> _rooms = [];
  List<(User, String)> _staff = [];
  int _currentUserId = 0;
  String _query = '';
  Timer? _timer;

  @override
  void onReady() {
    _load();
    _timer = Timer.periodic(const Duration(seconds: 10), (_) => _refreshRooms());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() {
    Analytics.track('Chats List Screen: loadRooms');
    final businessId = Environment().businessId();
    return load(() async {
      _currentUserId = await Session.userId() ?? 0;
      return (
        MessageRoom.getAll(businessId),
        Future.wait([for (final role in _roles.keys) User.getStaff(role, businessId)]),
      ).wait;
    }, (data) {
      final (rooms, staff) = data;
      _setRooms(rooms);
      // Someone with several roles is listed under the last one.
      final byId = <int, (User, String)>{};
      for (final (i, title) in _roles.values.indexed) {
        final users = staff[i]..sort((a, b) => _name(a).compareTo(_name(b)));
        for (final user in users) {
          byId[user.id] = (user, title);
        }
      }
      _staff = byId.values.toList();
    });
  }

  /// New messages are looked for in silence: a failure is retried anyway.
  Future<void> _refreshRooms() async {
    if (loadStatus != LoadStatus.done) return;
    try {
      final rooms = await MessageRoom.getAll(Environment().businessId());
      if (mounted) setState(() => _setRooms(rooms));
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }

  static String _name(User? user) => user?.fullName ?? '';

  String _roomName(MessageRoom room) => _name(room.otherUser(_currentUserId));

  /// Unread chats first, then the most recent.
  void _setRooms(List<MessageRoom> rooms) {
    rooms.sort((a, b) {
      final byUnread = b.unreads().compareTo(a.unreads());
      if (byUnread != 0) return byUnread;
      final byTime = b.lastMessageTime().compareTo(a.lastMessageTime());
      return byTime != 0 ? byTime : _roomName(a).compareTo(_roomName(b));
    });
    _rooms = rooms;
  }

  void _openRoom(MessageRoom room) {
    Analytics.track('Chats List Screen: openChatScreen');
    room
        .markAsRead(onLocalRead: () {
          if (mounted) setState(() {});
        })
        .catchError((Object e, StackTrace stack) => Analytics.logCrash(e, stack));
    Navigator.pushNamed(context, ChatScreen.routeName, arguments: ChatScreenArguments(room));
  }

  Future<void> _startChat(User user) async {
    final room = await run(() => MessageRoom.createFor(Environment().businessId(), user),
        progress: 'Opening the chat', failure: 'Failed to create chat room');
    if (room == null) return;
    setState(() => _setRooms([..._rooms.where((r) => r.id != room.id), room]));
    _openRoom(room);
  }

  @override
  Widget build(BuildContext context) {
    final roomUsers = {for (final room in _rooms) room.otherUser(_currentUserId)?.id};
    final rows = [
      for (final room in _rooms)
        if (room.otherUser(_currentUserId) case final User user
            when SearchField.matches(_query, [user.fullName]))
          _roomRow(room, user),
      for (final (user, title) in _staff)
        if (!roomUsers.contains(user.id) && SearchField.matches(_query, [user.fullName]))
          _staffRow(user, title),
    ];
    return wrapWithBanner(
      Scaffold(
        body: Column(
          children: [
            const BackHeader(),
            SearchField(onChanged: (query) => setState(() => _query = query)),
            Expanded(
              child: rows.isEmpty
                  ? ListStatus(status: loadStatus, emptyText: 'Nobody found', onRetry: _load)
                  : ListView(padding: EdgeInsets.zero, children: rows),
            ),
          ],
        ),
      ),
    );
  }

  Widget _roomRow(MessageRoom room, User user) {
    final message = room.lastMessage();
    final sentAt = message?.createdAt?.toLocal();
    return InkWell(
      onTap: () => _openRoom(room),
      child: ListRow(
        title: _name(user),
        subtitle: message?.messageBody ?? '',
        initials: user.initials(),
        imageUrl: user.imageUrl,
        trailing: Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(sentAt == null ? '' : DateFormat('HH:mm | MMM d').format(sentAt),
                style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
            const SizedBox(height: 4),
            if (room.unreads() > 0) const UnreadDot(),
          ],
        ),
      ),
    );
  }

  Widget _staffRow(User user, String title) => InkWell(
        onTap: () => _startChat(user),
        child: ListRow(
          title: _name(user),
          subtitle: title,
          initials: user.initials(),
          imageUrl: user.imageUrl,
        ),
      );
}
