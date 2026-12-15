import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_theme.dart';
import 'key_tap.dart';
import 'motion.dart';

/// Chunky game-style button after the website's tiles: a flat face with an
/// ink outline, standing on an ink lip that it sinks onto when pressed. Give it a [height] (and a [width] inside a Row), or put it
/// where its size is fixed by the parent.
class GameButton extends StatefulWidget {
  const GameButton({
    super.key,
    required this.child,
    required this.onTap,
    required this.color,
    this.edgeColor,
    this.borderColor,
    this.borderWidth = 3,
    this.height,
    this.width,
    this.radius = 18,
    this.depth = 6,
    this.semanticLabel,
    this.tapHeight,
    this.padding,
  });

  final Widget child;
  final VoidCallback? onTap;

  /// Face colour.
  final Color color;

  /// The lip under the face. Defaults to ink.
  final Color? edgeColor;

  /// The outline. Defaults to ink.
  final Color? borderColor;
  final double borderWidth;
  final double? height;
  final double? width;
  final double radius;

  /// How far the face sits above its edge.
  final double depth;

  /// What a screen reader says, in place of the text on the face.
  final String? semanticLabel;

  /// A taller tap area than the face (centred on it), for a slim button
  /// that still needs a 48 dp target.
  final double? tapHeight;

  /// Inside the face. Without a [width] the words keep 16 each side.
  final EdgeInsetsGeometry? padding;

  @override
  State<GameButton> createState() => _GameButtonState();
}

class _GameButtonState extends State<GameButton> {
  bool _down = false;

  void _set(bool value) {
    if (widget.onTap == null || _down == value) return;
    setState(() => _down = value);
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onTap != null;
    final radius = BorderRadius.circular(widget.radius);
    final edge = enabled
        ? widget.edgeColor ?? AppColors.ink
        : AppColors.ink.withValues(alpha: 0.4);
    final face = enabled ? widget.color : AppColors.disabled;
    final ink = enabled
        ? AppColors.inkOn(widget.color)
        : AppColors.ink.withValues(alpha: 0.7);
    final sink = _down ? widget.depth : 0.0;
    final tap = enabled
        ? () {
            HapticFeedback.lightImpact();
            widget.onTap!();
          }
        : null;
    // A label replaces the face's own text for screen readers, and then
    // carries the tap itself (excluding the face also drops its tap).
    final labelled = widget.semanticLabel != null;

    return Semantics(
      // Its own stop for screen readers, even inside a labelled area.
      container: true,
      button: true,
      enabled: enabled,
      label: widget.semanticLabel,
      onTap: labelled ? tap : null,
      excludeSemantics: labelled,
      child: KeyTap(
        onTap: tap,
        radius: widget.radius,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (_) => _set(true),
          onTapUp: (_) => _set(false),
          onTapCancel: () => _set(false),
          onTap: tap,
          // Off: the app's one grey face with a faint outline, like the play
          // button's (see-through would pick up the colour behind it).
          child: _tapArea(
            SizedBox(
              width: widget.width,
              height: widget.height,
              child: Stack(
                children: [
                  Positioned.fill(
                    top: widget.depth,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: edge,
                        borderRadius: radius,
                      ),
                    ),
                  ),
                  AnimatedPositioned(
                    duration: motionFor(
                      context,
                      const Duration(milliseconds: 70),
                    ),
                    left: 0,
                    right: 0,
                    top: sink,
                    bottom: widget.depth - sink,
                    child: Container(
                      decoration: BoxDecoration(
                        borderRadius: radius,
                        color: face,
                        border: Border.all(
                          color: enabled
                              ? widget.borderColor ?? AppColors.ink
                              : AppColors.ink.withValues(alpha: 0.4),
                          width: widget.borderWidth,
                        ),
                      ),
                      padding:
                          widget.padding ??
                          (widget.width == null
                              ? const EdgeInsets.symmetric(horizontal: 16)
                              : null),
                      // Text and icons default to what reads on the face.
                      child: DefaultTextStyle.merge(
                        style: TextStyle(color: ink),
                        child: IconTheme.merge(
                          data: IconThemeData(color: ink),
                          child: Center(child: widget.child),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _tapArea(Widget face) {
    final tall = widget.tapHeight;
    if (tall == null) return face;
    return SizedBox(
      height: tall,
      child: Center(heightFactor: 1, child: face),
    );
  }
}
