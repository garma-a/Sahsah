import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A name that is never cut: a long one goes on two lines (or [lines]),
/// broken between words, and shrinks if it must. With a [color], it's on a ribbon of it.
class WholeName extends StatelessWidget {
  const WholeName({
    super.key,
    required this.name,
    required this.style,
    this.color,
    this.padding = const EdgeInsets.symmetric(horizontal: 9, vertical: 1),
    this.centered = false,
    this.lines = 2,
    this.hug = false,
  });

  final String name;
  final TextStyle style;
  final Color? color;
  final EdgeInsets padding;

  /// In the middle of its width and only as tall as the name, rather than at
  /// the start of its place.
  final bool centered;
  final int lines;

  /// Only as wide as the name, for a pill around it.
  final bool hug;

  /// The narrowest the name may wrap: no word broken, on [lines] at most.
  double _narrowest(BuildContext context) {
    final painter = TextPainter(
      text: TextSpan(
        text: name,
        style: DefaultTextStyle.of(context).style.merge(style),
      ),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final whole = painter.maxIntrinsicWidth;
    var width = math
        .max(painter.minIntrinsicWidth, whole / lines)
        .ceilToDouble();
    painter.layout(maxWidth: width);
    while (width < whole && painter.computeLineMetrics().length > lines) {
      width += 2;
      painter.layout(maxWidth: width);
    }
    painter.dispose();
    return width + padding.horizontal + 1;
  }

  @override
  Widget build(BuildContext context) {
    final narrowest = _narrowest(context);
    return LayoutBuilder(
      builder: (context, box) => Align(
        alignment: centered
            ? Alignment.center
            : AlignmentDirectional.centerStart,
        widthFactor: hug ? 1 : null,
        heightFactor: centered ? 1 : null,
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Container(
            constraints: BoxConstraints(
              maxWidth: math.max(box.maxWidth, narrowest),
            ),
            padding: padding,
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              name,
              textAlign: centered ? TextAlign.center : null,
              textWidthBasis: TextWidthBasis.longestLine,
              style: style,
            ),
          ),
        ),
      ),
    );
  }
}
