import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/category_cover.dart';
import '../../core/ui/cover_image.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../../data/catalog.dart';
import '../../data/promos.dart';
import '../game/ui/photo_viewer.dart';

/// One slide of the home's ads slideshow, as the final design draws it: on
/// the red stage inside the light-bulb frame, a picture tilted in a yellow
/// frame on one side, and on the other a tag, the title in the heading
/// face with a hard navy shadow, a line, a yellow button and the dots.
class PromoBanner extends StatelessWidget {
  const PromoBanner({
    super.key,
    required this.promo,
    required this.onAction,
    this.page = 0,
    this.count = 1,
  });

  final Promo promo;
  final VoidCallback onAction;

  /// Which slide this is, of [count], for the dots under its words.
  final int page;
  final int count;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    // With big system text the words need every line: the small tag
    // gives way first (the picture already has), and the line may run
    // longer, since the words shrink together to fit the stage.
    final bigText = MediaQuery.textScalerOf(context).scale(10) > 12;
    final tag = bigText ? null : promoTag(lang, promo);

    final words = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (tag != null) ...[
          ExcludeSemantics(child: _Tag(tag)),
          const SizedBox(height: 8),
        ],
        // The banner's own label reads the title and line; the button
        // stays its own stop.
        ExcludeSemantics(
          child: Text(
            promo.title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppText.display(
              28,
              height: 1.05,
              color: AppColors.brandCream,
            ).copyWith(shadows: const [_hardShadow]),
          ),
        ),
        const SizedBox(height: 8),
        ExcludeSemantics(
          child: Text(
            promo.body,
            maxLines: bigText ? 6 : 3,
            overflow: TextOverflow.ellipsis,
            style: AppText.sans(
              13,
              weight: FontWeight.w700,
              color: AppColors.brandCream,
              height: 1.4,
            ),
          ),
        ),
        // The 48px tap area adds 6 above the 36px button.
        if (promo.cta case final cta?) ...[
          const SizedBox(height: 6),
          GameButton(
            height: 36,
            // Its row sets its own inner space.
            padding: EdgeInsets.zero,
            tapHeight: 48,
            radius: 999,
            depth: 4,
            color: AppColors.sun,
            semanticLabel: cta,
            onTap: onAction,
            child: LayoutBuilder(
              builder: (context, box) {
                // Beside a poster on a small phone: no icon, and two lines,
                // so the words stay big enough to read.
                final narrow = box.maxWidth < 120;
                final pad = narrow ? 6.0 : 14.0;
                return Padding(
                  padding: EdgeInsets.fromLTRB(pad, 0, pad, narrow ? 3 : 0),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Flexible(
                        // Whole on a narrow stage: smaller, never cut.
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: ConstrainedBox(
                            constraints: BoxConstraints(
                              maxWidth: narrow
                                  ? box.maxWidth - 2 * pad
                                  : double.infinity,
                            ),
                            child: Text(
                              cta,
                              maxLines: narrow ? 2 : 1,
                              textAlign: TextAlign.center,
                              style: AppText.sans(
                                narrow ? 11 : 14,
                                weight: FontWeight.w800,
                                color: AppColors.ink,
                                height: 1,
                              ),
                            ),
                          ),
                        ),
                      ),
                      if (!narrow) ...[
                        const SizedBox(width: 8),
                        Icon(
                          promo.action == PromoAction.link
                              ? LucideIcons.externalLink
                              : rtl
                              ? LucideIcons.arrowLeft
                              : LucideIcons.arrowRight,
                          size: 16,
                          color: AppColors.ink,
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
          ),
        ],
        if (count > 1) ...[
          const SizedBox(height: 12),
          ExcludeSemantics(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: _Dots(page: page, count: count),
            ),
          ),
        ],
      ],
    );

    return Semantics(
      container: true,
      // Where it is in the slideshow, as the dots show it.
      label: count > 1
          ? sentences(
              sentences(promo.title, promo.body),
              lang.t(
                'شريحة ${lang.toAr(page + 1)} من ${lang.toAr(count)}',
                'Slide ${page + 1} men $count',
              ),
            )
          : sentences(promo.title, promo.body),
      child: LayoutBuilder(
        builder: (context, box) {
          // The design's 132×198 picture in a 400-wide stage; it shrinks
          // with a shorter stage so the words keep their room.
          // Staff's 4:5 posters are made to be read, so they fill the stage's
          // height. On a narrow stage the picture gives way, so the words are
          // never squeezed out.
          final poster = promo.poster != null;
          final artW = math.min(
            poster
                ? (box.maxHeight - 24 - 2 * _Art.border) * 4 / 5 +
                      2 * _Art.border
                : (box.maxHeight - 24).clamp(80.0, 198.0) * 2 / 3,
            (box.maxWidth - 28) * (poster ? 0.55 : 0.45),
          );
          final artH = poster
              ? (artW - 2 * _Art.border) * 5 / 4 + 2 * _Art.border
              : artW * 3 / 2;
          // On the narrowest phones the words would be left a few letters
          // wide: they take the whole stage, and the picture goes.
          final room = box.maxWidth - 28 - 16 - artW;
          final showArt =
              room >=
              (poster ? 60 : MediaQuery.textScalerOf(context).scale(96));
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                // A staff poster is full of small words: tap for the whole
                // of it, full screen.
                if (!showArt)
                  const SizedBox.shrink()
                else if (promo.poster case final url?)
                  Pressable(
                    semanticLabel: lang.t('كبّر الصورة', 'Kabbar el soora'),
                    onTap: () => showPhotoViewer(
                      context,
                      (_) => Image(
                        image: CatalogImages.provider(url),
                        errorBuilder: (_, _, _) => const _Megaphone(),
                      ),
                    ),
                    child: _Art(promo: promo, width: artW, height: artH),
                  )
                else
                  ExcludeSemantics(
                    child: _Art(promo: promo, width: artW, height: artH),
                  ),
                if (showArt) const SizedBox(width: 16),
                Expanded(
                  // With big system text the words may not fit the stage:
                  // they shrink together rather than spill out. With the
                  // picture gone, a title word and the full button still fit.
                  child: LayoutBuilder(
                    builder: (context, inner) => FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: AlignmentDirectional.centerStart,
                      child: SizedBox(
                        width: showArt
                            ? inner.maxWidth
                            : math.max(
                                inner.maxWidth,
                                MediaQuery.textScalerOf(context).scale(130),
                              ),
                        child: words,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  static const _hardShadow = Shadow(color: AppColors.ink, offset: Offset(3, 3));
}

/// A slide's small tag above its title: only where it adds something the
/// title doesn't say (the design's "Fe2a gdeeda" on a new category).
String? promoTag(LangController lang, Promo promo) =>
    promo.tag ??
    (promo.announcement
        ? lang.t('إعلان', 'E3lan')
        : promo.action == PromoAction.newPack
        ? lang.t('فئة جديدة', 'Fe2a gdeeda')
        : null);

class _Tag extends StatelessWidget {
  const _Tag(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
    decoration: BoxDecoration(
      color: AppColors.sun,
      borderRadius: BorderRadius.circular(999),
      border: Border.all(color: AppColors.ink, width: 2),
    ),
    child: Text(
      text,
      maxLines: 1,
      style: AppText.sans(
        13,
        weight: FontWeight.w800,
        color: AppColors.ink,
        height: 1.3,
      ),
    ),
  );
}

/// The slideshow's place: a wide dash for this slide, dots for the rest.
class _Dots extends StatelessWidget {
  const _Dots({required this.page, required this.count});

  final int page;
  final int count;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      for (var i = 0; i < count; i++)
        Container(
          margin: const EdgeInsetsDirectional.only(end: 6),
          width: i == page ? 22 : 8,
          height: 8,
          decoration: BoxDecoration(
            color: i == page
                ? AppColors.sun
                : AppColors.brandCream.withValues(alpha: 0.7),
            borderRadius: BorderRadius.circular(4),
          ),
        ),
    ],
  );
}

/// The slide's picture in a yellow frame: staff's poster, straight so its
/// words read; or, tilted a little, the first new category, the promo's
/// picture, or a discount's figure.
class _Art extends StatelessWidget {
  const _Art({required this.promo, required this.width, required this.height});

  final Promo promo;
  final double width;
  final double height;

  /// The yellow frame's width.
  static const border = 4.0;

  @override
  Widget build(BuildContext context) {
    final Widget inside;
    final image = promo.image;
    final stamp = promo.stamp;
    if (promo.poster case final url?) {
      final ratio = MediaQuery.devicePixelRatioOf(context);
      // The whole poster: one of another shape must not lose its words.
      inside = ColoredBox(
        color: AppColors.ink,
        child: Image(
          image: ResizeImage(
            CatalogImages.provider(url),
            width: (width * ratio).ceil(),
            height: (height * ratio).ceil(),
            policy: ResizeImagePolicy.fit,
          ),
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => const _Megaphone(),
        ),
      );
    } else if (promo.posters.isNotEmpty) {
      final c = promo.posters.first;
      inside = CategoryCover(image: coverOf(c), name: c.name, tone: 1);
    } else if (image != null) {
      inside = CoverAsset(
        image,
        alignment: promo.imageAlignment,
        errorBuilder: (_, _, _) => const ColoredBox(color: AppColors.ink),
      );
    } else if (promo.announcement) {
      inside = const _Megaphone();
    } else if (stamp != null) {
      inside = ColoredBox(
        color: AppColors.sun,
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: FittedBox(
              child: Text(
                stamp,
                style: AppText.display(48, color: AppColors.press, height: 1),
              ),
            ),
          ),
        ),
      );
    } else {
      inside = const ColoredBox(color: AppColors.ink);
    }
    return Transform.rotate(
      angle: promo.poster == null ? -0.052 : 0, // -3°, as the design tilts it.
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.sun, width: border),
          boxShadow: [inkDrop(8, AppColors.ink.withValues(alpha: 0.35))],
        ),
        child: inside,
      ),
    );
  }
}

/// Staff's news without a picture: the brand's megaphone on yellow, not a
/// stock photo.
class _Megaphone extends StatelessWidget {
  const _Megaphone();

  @override
  Widget build(BuildContext context) => const ColoredBox(
    color: AppColors.sun,
    child: Center(
      child: Icon(LucideIcons600.megaphone, size: 44, color: AppColors.ink),
    ),
  );
}

/// The light-bulb frame around the slideshow: a dark red marquee strung
/// with bulbs every 20px, the red stage inset 11px inside it.
class BulbFrame extends StatelessWidget {
  const BulbFrame({
    super.key,
    required this.child,
    this.fill = AppColors.press,
  });

  final Widget child;

  /// The stage inside the bulbs: red for the ads, navy for the picks.
  final Color fill;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.darkRed,
        borderRadius: BorderRadius.circular(22),
        boxShadow: [inkDrop(6)],
      ),
      child: CustomPaint(
        painter: const _Bulbs(),
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: ColoredBox(color: fill, child: child),
          ),
        ),
      ),
    );
  }
}

/// Bulbs on the frame's 11px rim: a warm-white core, a yellow ring and a
/// soft glow, every 20px as the design's pattern lays them.
class _Bulbs extends CustomPainter {
  const _Bulbs();

  @override
  void paint(Canvas canvas, Size size) {
    const step = 20.0, inset = 5.5;
    final glow = Paint()
      ..color = AppColors.sun.withValues(alpha: 0.35)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.5);
    final ring = Paint()..color = AppColors.sun;
    final core = Paint()..color = AppColors.bulbCore;
    void bulb(Offset c) {
      canvas
        ..drawCircle(c, 5, glow)
        ..drawCircle(c, 3.6, ring)
        ..drawCircle(c, 2, core);
    }

    final w = size.width, h = size.height;
    for (var x = step / 2 + 6; x < w - 6; x += step) {
      bulb(Offset(x, inset));
      bulb(Offset(x, h - inset));
    }
    for (var y = step / 2 + 6; y < h - 6; y += step) {
      bulb(Offset(inset, y));
      bulb(Offset(w - inset, y));
    }
  }

  @override
  bool shouldRepaint(_Bulbs oldDelegate) => false;
}

/// The home's ads slideshow: turns every six seconds (not with animations
/// off or a screen reader on, where it can still be swiped).
class PromoCarousel extends StatefulWidget {
  const PromoCarousel({
    super.key,
    required this.promos,
    required this.onAction,
  });

  final List<Promo> promos;
  final void Function(Promo promo) onAction;

  static const interval = Duration(seconds: 6);

  @override
  State<PromoCarousel> createState() => _PromoCarouselState();
}

class _PromoCarouselState extends State<PromoCarousel> {
  final _pages = PageController();
  Timer? _timer;
  int _page = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Slides moving under a screen reader are disorienting. Only a change
    // in that restarts the turn: other MediaQuery changes mustn't keep
    // resetting it.
    final auto =
        widget.promos.length > 1 &&
        !MediaQuery.disableAnimationsOf(context) &&
        !MediaQuery.accessibleNavigationOf(context);
    if (auto != _auto) {
      _auto = auto;
      _schedule();
    }
  }

  bool? _auto;

  /// Swiped by hand: the player is reading, so the slides stop for good.
  bool _stopped = false;

  /// (Re)starts the turn, a full interval from now.
  void _schedule() {
    _timer?.cancel();
    if (_auto != true || _stopped) return;
    _timer = Timer.periodic(PromoCarousel.interval, (_) {
      if (!_pages.hasClients) return;
      _pages.animateToPage(
        (_page + 1) % widget.promos.length,
        duration: const Duration(milliseconds: 600),
        curve: Curves.easeInOutCubic,
      );
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final promos = widget.promos;
    // A finger on a slide holds it; a swipe stops the turn (WCAG 2.2.2).
    return Listener(
      onPointerDown: (_) => _timer?.cancel(),
      onPointerUp: (_) => _schedule(),
      onPointerCancel: (_) => _schedule(),
      child: NotificationListener<ScrollStartNotification>(
        onNotification: (n) {
          if (n.dragDetails != null) {
            _stopped = true;
            _timer?.cancel();
          }
          return false;
        },
        child: PageView.builder(
          controller: _pages,
          itemCount: promos.length,
          onPageChanged: (i) => setState(() => _page = i),
          itemBuilder: (context, i) => PromoBanner(
            promo: promos[i],
            page: i,
            count: promos.length,
            onAction: () => widget.onAction(promos[i]),
          ),
        ),
      ),
    );
  }
}
