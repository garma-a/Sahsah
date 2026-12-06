import 'package:flutter/material.dart';

import '../../core/i18n/lang.dart';
import '../game/game_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../data/catalog.dart';

/// Height of the strip, without its cyan rule.
const tickerHeight = 26.0;

/// The final design's news strip across the top of the menus: red, a cyan
/// rule under it, cream words between yellow stars, drifting slowly.
///
/// Only things that are true today: the shop isn't open, so nothing about
/// paying or prices.
class NewsTicker extends StatefulWidget {
  const NewsTicker({super.key});

  @override
  State<NewsTicker> createState() => _NewsTickerState();
}

/// What the strip says, in the current language.
/// [paid]: the server spends a token a game, so nothing says play is free.
List<String> tickerMessages(
  LangController lang,
  CatalogController catalog, {
  bool paid = false,
}) {
  final playable = [
    for (final shelf in catalog.shelves)
      for (final c in shelf.categories)
        if (c.playable) c,
  ].length;
  return [
    // Staff's live news leads the strip.
    for (final a in catalog.announcements) a.title,
    if (!paid)
      lang.t(
        'العبوا ببلاش لحد ما المتجر يفتح',
        'El3abo bebalash le7ad ma el matgar yeftah',
      ),
    if (playable > 0)
      lang.t(
        '${categoryCount(lang, playable)} تلعبوها دلوقتي',
        '${categoryCount(lang, playable)} tel3aboha delwa2ty',
      ),
    lang.t('اختاروا ٦ فئات والعبوا', 'Ekhtaro 6 fe2at w el3abo'),
    lang.t('من الأهرامات للمهرجانات', 'Men el ahramat lel mahraganat'),
  ];
}

class _NewsTickerState extends State<NewsTicker>
    with SingleTickerProviderStateMixin {
  late final AnimationController _drift = AnimationController(vsync: this);
  final _runKey = GlobalKey();
  double _runWidth = 0;

  /// Points per second: slow enough to read while it moves.
  static const _speed = 34.0;

  @override
  void dispose() {
    _drift.dispose();
    super.dispose();
  }

  /// Measures one run of the messages and starts the loop at that length.
  void _measure() {
    final box = _runKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize) return;
    final width = box.size.width;
    if ((width - _runWidth).abs() < 0.5) return;
    setState(() => _runWidth = width);
    if (MediaQuery.disableAnimationsOf(context)) {
      _drift.stop();
      return;
    }
    _drift
      ..duration = Duration(milliseconds: (width / _speed * 1000).round())
      ..repeat();
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final messages = tickerMessages(
      lang,
      context.catalog,
      // Outside a game scope (a lone strip), nothing is known to cost.
      paid:
          context
              .dependOnInheritedWidgetOfExactType<GameScope>()
              ?.notifier
              ?.session
              .phoneMode ??
          false,
    );
    final still = MediaQuery.disableAnimationsOf(context);
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());

    Widget run({Key? key}) => Row(
      key: key,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final m in messages) ...[
          Text(
            m,
            maxLines: 1,
            style: AppText.sans(
              13,
              weight: FontWeight.w800,
              color: AppColors.brandCream,
              height: 1,
            ),
          ),
          const Padding(
            padding: EdgeInsets.symmetric(horizontal: 18),
            // The design's solid yellow star.
            child: Icon(Icons.star_rounded, size: 15, color: AppColors.sun),
          ),
        ],
      ],
    );

    return Semantics(
      container: true,
      label: messages.join('، '),
      excludeSemantics: true,
      child: Container(
        height: tickerHeight + 3,
        decoration: const BoxDecoration(
          // The deeper brand red: its small cream words need 4.5:1.
          color: AppColors.press,
          border: Border(bottom: BorderSide(color: AppColors.cyan, width: 3)),
        ),
        child: ClipRect(
          child: AnimatedBuilder(
            animation: _drift,
            builder: (context, _) {
              // Arabic reads right to left, so its strip drifts the other
              // way; the run starts where the reader starts.
              final shift = still ? 0.0 : _drift.value * _runWidth;
              return OverflowBox(
                maxWidth: double.infinity,
                alignment: AlignmentDirectional.centerStart,
                child: Transform.translate(
                  offset: Offset(lang.ar ? shift : -shift, 0),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const SizedBox(width: 14),
                      run(key: _runKey),
                      run(),
                      run(),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
