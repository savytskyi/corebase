import 'package:flutter/material.dart';

/// A row of items that snaps to each one as it is swiped.
class SnappingRow extends StatefulWidget {
  final double height;
  final double viewportFraction;
  final int itemCount;
  final Clip clipBehavior;

  /// Builds item [index]; [current] is the one the row has snapped to.
  final Widget Function(int index, bool current) itemBuilder;

  const SnappingRow({
    super.key,
    this.height = 130,
    this.clipBehavior = Clip.hardEdge,
    this.viewportFraction = 0.27,
    required this.itemCount,
    required this.itemBuilder,
  });

  @override
  State<SnappingRow> createState() => _SnappingRowState();
}

class _SnappingRowState extends State<SnappingRow> {
  late final _controller = PageController(viewportFraction: widget.viewportFraction);
  int _current = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: widget.height,
      child: PageView.builder(
        padEnds: false,
        clipBehavior: widget.clipBehavior,
        controller: _controller,
        itemCount: widget.itemCount,
        onPageChanged: (index) => setState(() => _current = index),
        itemBuilder: (_, index) => widget.itemBuilder(index, index == _current),
      ),
    );
  }
}
