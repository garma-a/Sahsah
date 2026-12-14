import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import 'backdrops.dart';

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
