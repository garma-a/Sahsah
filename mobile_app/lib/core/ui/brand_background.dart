import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import 'backdrops.dart';
import 'surfaces.dart';

/// The fixed page background, as the final design lays it: a sketched
/// Cairo scene ([Backdrop]) under a cream wash behind the menus and a navy
/// one behind the game. Without a [backdrop], plain cream (menus,
/// `decorated: true`) or plain navy (the game).
class BrandBackground extends StatelessWidget {
  const BrandBackground({super.key, this.decorated = true, this.backdrop});

  final bool decorated;
  final Backdrop? backdrop;

  @override
  Widget build(BuildContext context) {
    final art = backdrop;
    final ground =
        art?.ground ?? (decorated ? AppColors.brandCream : AppColors.navy);
    return IgnorePointer(
      child: RepaintBoundary(
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: ground,
            image: art == null
                ? null
                : DecorationImage(
                    image: AssetImage(art.image),
                    fit: BoxFit.cover,
                    colorFilter: ColorFilter.mode(art.wash, BlendMode.srcOver),
                  ),
          ),
          child: const SizedBox.expand(),
        ),
      ),
    );
  }
}

/// The TV the game is played on (`components/room/retro-screen.tsx`), as
/// the website draws it on a sideways phone: a slim charcoal cabinet with
/// an ink outline, and inside it the glass, deep and faintly scanlined with
/// an ink, teal and ink trim. Only the frame is decoration.
class RetroScreen extends StatelessWidget {
  const RetroScreen({super.key, required this.child});

  final Widget child;

  static const teal = AppColors.retroTeal;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [AppColors.retroTop, AppColors.ui, AppColors.retroBottom],
          stops: [0, 0.2, 1],
        ),
        border: Border.all(color: AppColors.ink, width: 3),
        boxShadow: [
          inkDrop(6),
          BoxShadow(
            color: AppColors.shadow.withAlpha(0x99),
            offset: Offset(0, 18),
            blurRadius: 30,
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(7),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            color: AppColors.retroFace,
            border: Border.all(color: AppColors.ink, width: 2),
            boxShadow: const [
              BoxShadow(color: AppColors.ink, spreadRadius: 4),
              BoxShadow(color: teal, spreadRadius: 2),
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: CustomPaint(
              painter: const _Scanlines(),
              child: Padding(padding: const EdgeInsets.all(8), child: child),
            ),
          ),
        ),
      ),
    );
  }
}

/// Faint horizontal scanlines and a soft teal glow, behind the content.
class _Scanlines extends CustomPainter {
  const _Scanlines();

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final rect = Offset.zero & size;
    canvas.drawRect(
      rect,
      Paint()
        ..shader = RadialGradient(
          center: Alignment(0, -0.2),
          radius: 0.9,
          colors: [
            AppColors.retroTeal.withAlpha(0x1F),
            AppColors.retroTeal.withAlpha(0x00),
          ],
        ).createShader(rect),
    );
    final line = Paint()..color = AppColors.retroScanline.withAlpha(0x09);
    for (var y = 0.0; y < size.height; y += 4) {
      canvas.drawRect(Rect.fromLTWH(0, y, size.width, 1), line);
    }
  }

  @override
  bool shouldRepaint(_Scanlines oldDelegate) => false;
}
