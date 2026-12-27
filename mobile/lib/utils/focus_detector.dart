import 'package:flutter/widgets.dart';
import 'package:visibility_detector/visibility_detector.dart';

/// Calls back every time the child comes into full view: when its tab is
/// selected, a screen above it closes, or the app returns to the foreground.
class FocusDetector extends StatefulWidget {
  final VoidCallback onFocusGained;
  final Widget child;

  const FocusDetector({super.key, required this.onFocusGained, required this.child});

  @override
  State<FocusDetector> createState() => _FocusDetectorState();
}

class _FocusDetectorState extends State<FocusDetector> with WidgetsBindingObserver {
  final _visibilityDetectorKey = UniqueKey();
  bool _isVisible = false;
  bool _isInForeground = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_isVisible) return;
    if (state == AppLifecycleState.paused) {
      _isInForeground = false;
    } else if (state == AppLifecycleState.resumed && !_isInForeground) {
      _isInForeground = true;
      widget.onFocusGained();
    }
  }

  void _onVisibilityChanged(VisibilityInfo info) {
    if (!mounted || !_isInForeground) return;
    if (!_isVisible && info.visibleFraction == 1) {
      _isVisible = true;
      widget.onFocusGained();
    } else if (info.visibleFraction == 0) {
      _isVisible = false;
    }
  }

  @override
  Widget build(BuildContext context) => VisibilityDetector(
        key: _visibilityDetectorKey,
        onVisibilityChanged: _onVisibilityChanged,
        child: widget.child,
      );
}
