import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Lets a hardware keyboard or a TV remote reach a control: it takes focus
/// (Tab, arrows), Enter, Space or the remote's select presses it, and a
/// ring shows where focus is. Touch never shows the ring.
class KeyTap extends StatefulWidget {
  const KeyTap({
    super.key,
    required this.onTap,
    required this.child,
    this.radius = 14,
  });

  final VoidCallback? onTap;
  final Widget child;

  /// The control's corner radius; the ring follows it, 5 outside.
  final double radius;

  @override
  State<KeyTap> createState() => _KeyTapState();
}

class _KeyTapState extends State<KeyTap> {
  bool _ring = false;

  @override
  Widget build(BuildContext context) {
    final onTap = widget.onTap;
    return FocusableActionDetector(
      enabled: onTap != null,
      // The control carries its own semantics.
      includeFocusSemantics: false,
      onShowFocusHighlight: (show) => setState(() => _ring = show),
      actions: {
        ActivateIntent: CallbackAction<ActivateIntent>(
          onInvoke: (_) {
            onTap?.call();
            return null;
          },
        ),
      },
      // Passthrough: the control sizes exactly as it would without this.
      child: Stack(
        fit: StackFit.passthrough,
        clipBehavior: Clip.none,
        children: [
          widget.child,
          if (_ring && onTap != null)
            Positioned(
              key: const ValueKey('focus-ring'),
              left: -5,
              top: -5,
              right: -5,
              bottom: -5,
              // Gold inside an ink line: it shows on paper, red, cyan and dark.
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(widget.radius + 5),
                    border: Border.all(color: AppColors.ink, width: 2),
                  ),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(widget.radius + 3),
                      border: Border.all(color: AppColors.sun, width: 3),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
