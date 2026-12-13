import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A team's name on a ribbon of its colour. A long one goes on two lines,
/// broken between words, and shrinks if it must; it's never cut.
class TeamName extends StatelessWidget {
  const TeamName({
    super.key,
    required this.name,
    this.color,
    required this.style,
    this.centered = false,
  });

  final String name;
  final Color? color;
  final TextStyle style;

  /// In the middle of its place, rather than at the start.
  final bool centered;

  static const _padding = EdgeInsets.symmetric(horizontal: 9, vertical: 1);

  @override
  Widget build(BuildContext context) {
    // The narrowest the name may wrap: its longest word, or a bit over half
    // its length, so two lines hold it.
    final painter = TextPainter(
      text: TextSpan(
        text: name,
        style: DefaultTextStyle.of(context).style.merge(style),
      ),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final narrowest =
        math.max(painter.minIntrinsicWidth, painter.maxIntrinsicWidth * 0.6) +
        _padding.horizontal +
        1;
    painter.dispose();
    return LayoutBuilder(
      builder: (context, box) => Align(
        alignment: centered
            ? Alignment.center
            : AlignmentDirectional.centerStart,
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Container(
            constraints: BoxConstraints(
              maxWidth: math.max(box.maxWidth, narrowest),
            ),
            padding: _padding,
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
