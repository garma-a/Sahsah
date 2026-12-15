import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import 'game_button.dart';

/// Something couldn't load: what, why, and a way to try again. One look on
/// every page, on paper or on dark. The title is a heading, so a screen
/// reader can jump to it.
class LoadProblem extends StatelessWidget {
  const LoadProblem({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    required this.action,
    required this.onAction,
  });

  final IconData icon;
  final String title;
  final String message;
  final String action;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    final color = context.onPaper ? AppColors.ink : AppColors.ivory;
    return LayoutBuilder(
      builder: (context, box) {
        // A short panel (the shop on a small phone) drops the picture, never
        // the words or the button.
        final roomy = box.maxHeight >= 200;
        // And still scrolls if big text needs more than that.
        return SingleChildScrollView(
          child: Padding(
            padding: EdgeInsets.symmetric(
              vertical: roomy ? AppSpace.xxl : AppSpace.sm,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (roomy) ...[
                  Icon(icon, size: 40, color: color),
                  const SizedBox(height: AppSpace.md),
                ],
                Semantics(
                  header: true,
                  child: Text(
                    title,
                    textAlign: TextAlign.center,
                    style: AppText.display(22, color: color, height: 1.2),
                  ),
                ),
                const SizedBox(height: AppSpace.xs),
                Text(
                  message,
                  textAlign: TextAlign.center,
                  style: AppText.sans(
                    15,
                    weight: FontWeight.w600,
                    color: color,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: AppSpace.lg),
                ConstrainedBox(
                  constraints: const BoxConstraints(
                    minWidth: 160,
                    maxWidth: 240,
                  ),
                  child: GameButton(
                    height: 48,
                    radius: AppRadius.pill,
                    depth: 4,
                    color: AppColors.sun,
                    onTap: onAction,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        action,
                        style: AppText.sans(
                          16,
                          weight: FontWeight.w800,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
