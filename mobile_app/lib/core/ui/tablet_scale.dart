import 'dart:math' as math;

import 'package:flutter/widgets.dart';

import '../theme/app_theme.dart';

/// On a tablet the app is the phone's game, scaled up, the way games fill
/// a bigger screen: text, buttons and art grow together instead of a phone
/// layout stretching around phone-sized type.
///
/// The screens are designed on a landscape phone ([designLong] ×
/// [designShort]). A screen whose short side is at least [tabletShort] is
/// laid out at the size that keeps that proportion and scaled up to fill
/// it, by at most [maxScale]. Phones are left alone.
class TabletScale extends StatelessWidget {
  const TabletScale({super.key, required this.child});

  final Widget child;

  static const designLong = 892.0;
  static const designShort = 412.0;
  static const tabletShort = 600.0;
  static const maxScale = 1.6;

  /// How much the app is scaled up on a screen of [size] (1 on phones).
  static double scaleFor(Size size) {
    final short = math.min(size.width, size.height);
    if (short < tabletShort) return 1;
    final long = math.max(size.width, size.height);
    return math.min(maxScale, math.min(long / designLong, short / designShort));
  }

  /// Held upright (a tablet or foldable that ignores the landscape lock):
  /// the landscape game in a band as wide as the screen, [bandShape] of
  /// that tall, centred. Null when the screen is already landscape.
  static Size? bandFor(Size size) => size.height > size.width
      ? Size(size.width, math.min(size.height, size.width * bandShape))
      : null;

  static const bandShape = 0.6;

  /// The narrowest landscape layout the screens are made for; a narrower
  /// band is this, scaled down.
  static const narrowest = 640.0;

  @override
  Widget build(BuildContext context) {
    final data = MediaQuery.of(context);
    final band = bandFor(data.size);
    final box = band ?? data.size;
    final scale = band != null && band.width < narrowest
        ? band.width / narrowest
        : scaleFor(box);
    if (band == null && scale == 1) return child;
    final size = box / scale;
    EdgeInsets shrink(EdgeInsets e) => e / scale;
    // In the band, the screen's edges and cutouts are far away; only the
    // keyboard can reach it, from below.
    final under = band == null
        ? 0.0
        : math.max(
            0.0,
            (data.size.height + band.height) / 2 -
                (data.size.height - data.viewInsets.bottom),
          );
    final scaled = FittedBox(
      fit: BoxFit.fill,
      alignment: Alignment.topLeft,
      child: SizedBox.fromSize(
        size: size,
        child: MediaQuery(
          data: data.copyWith(
            size: size,
            padding: band != null ? EdgeInsets.zero : shrink(data.padding),
            viewPadding: band != null
                ? EdgeInsets.zero
                : shrink(data.viewPadding),
            viewInsets: band != null
                ? EdgeInsets.only(bottom: under / scale)
                : shrink(data.viewInsets),
            systemGestureInsets: band != null
                ? EdgeInsets.zero
                : shrink(data.systemGestureInsets),
            // Images are decoded for the size they really show at.
            devicePixelRatio: data.devicePixelRatio * scale,
          ),
          child: child,
        ),
      ),
    );
    if (band == null) return scaled;
    return ColoredBox(
      color: AppColors.ink,
      child: Center(
        child: SizedBox.fromSize(size: band, child: scaled),
      ),
    );
  }
}
