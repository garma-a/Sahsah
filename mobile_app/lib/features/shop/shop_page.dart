import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../game/game_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/load_problem.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart' show inkDrop;
import '../game/setup_screen.dart';
import '../shared/form_widgets.dart';

/// The store this phone buys through. Apple and Google take digital goods
/// only through their own billing (ADR 0009): the app sells the personal
/// 1/2/5 bundles in-app, and gifts and promo codes stay on the website.
String storeName() =>
    defaultTargetPlatform == TargetPlatform.iOS ? 'App Store' : 'Google Play';

/// Buying tokens, as the final design's buy page lays it out: pick a
/// bundle, see the order, buy through the phone's store. Store billing
/// isn't wired to the backend yet, so buying explains that games are free
/// for now instead of charging.
class ShopPage extends StatefulWidget {
  const ShopPage({super.key});

  @override
  State<ShopPage> createState() => _ShopPageState();
}

class _ShopPageState extends State<ShopPage> {
  int? _count;

  @override
  void initState() {
    super.initState();
    // Prices change when staff save them, so every visit asks again.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.game.session.loadPricing();
    });
  }

  void _buy() {
    final lang = context.lang;
    final store = storeName();
    showNoticeSheet(
      context,
      icon: LucideIcons600.coins,
      title: lang.t('الشراء جاي قريب', 'El shera2 gay 2orayeb'),
      message: lang.t(
        !context.game.session.freePlay
            ? 'الشراء من جوه التطبيق عن طريق $store جاي في المرحلة الجاية.'
            : 'الشراء من جوه التطبيق عن طريق $store جاي في المرحلة الجاية. لحد ما المتجر يفتح، اللعب مجاني.',
        !context.game.session.freePlay
            ? 'El shera2 men gowa el app 3an tari2 $store gay fel mar7ala el gaya.'
            : 'El shera2 men gowa el app 3an tari2 $store gay fel mar7ala el gaya. Le7ad ma el matgar yefta7, el le3b magany.',
      ),
      actionLabel: lang.t('العب دلوقتي', 'El3ab delwa2ty'),
      onAction: () {
        if (mounted) openSetup(context);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final store = storeName();
    final session = context.game.session;
    final pricing = session.pricing;
    final bundles = pricing?.bundles ?? const <int>[];
    final count = bundles.contains(_count) ? _count : bundles.firstOrNull;
    final price = count == null ? null : pricing!.totals[count];
    // No price is shown until the server says what it is.
    final money = price == null
        ? '—'
        : '${_money(lang, price)} ${lang.t('ج.م', 'EGP')}';

    final packs = <Widget>[
      for (final c in bundles)
        _PackChoice(
          count: c,
          price: pricing!.totals[c],
          selected: count == c,
          onTap: () => setState(() => _count = c),
        ),
      // Still coming: the packs' shape, the first saying what's happening.
      if (bundles.isEmpty && pricing == null && !session.pricingFailed)
        for (var i = 0; i < 3; i++) _PackFrame(first: i == 0)
      else if (bundles.isEmpty)
        _PricesMissing(
          failed: session.pricingFailed,
          loaded: pricing != null,
          onRetry: session.loadPricing,
        ),
    ];

    // Buying isn't open yet, so the button says so instead of looking
    // live; a tap still explains when it opens.
    final buy = GameButton(
      key: const ValueKey('shop-pay'),
      height: 54,
      radius: 999,
      depth: 4,
      color: Colors.white,
      // The store's name is in the card beside it: short words fit.
      semanticLabel: lang.t('الشراء قريبًا', 'El shera2 2orayeb'),
      onTap: _buy,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(LucideIcons.clock, size: 19, color: AppColors.ink),
            const SizedBox(width: 8),
            Text(
              lang.t('الشراء قريبًا', 'El shera2 2orayeb'),
              style: AppText.display(19, height: 1.1, color: AppColors.ink),
            ),
          ],
        ),
      ),
    );

    final summary = DesignPanel(
      footer: buy,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            lang.t('ملخص الطلب', 'Molakhas el talab'),
            style: AppText.sans(16, weight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          const SizedBox(
            height: 3,
            child: CustomPaint(
              painter: _DashedLine(),
              size: Size(double.infinity, 3),
            ),
          ),
          const SizedBox(height: 12),
          _Line(
            label: count == null
                ? lang.t('الباقة', 'El ba2a')
                : _countWords(lang, count),
            value: money,
          ),
          const SizedBox(height: 8),
          _Line(
            label: lang.t('الإجمالي', 'El egmaly'),
            value: money,
            big: true,
          ),
          const SizedBox(height: 8),
          // The store's own price is the one that's charged.
          Text(
            lang.t(
              'السعر النهائي بيظهر في $store قبل ما تأكد.',
              'El se3r el neha2y beyezhar fe $store 2abl ma t2akked.',
            ),
            style: AppText.sans(13, weight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            lang.t(
              'توكن واحد = لعبة واحدة بـ٣٦ سؤال.',
              'Token wa7ed = le3ba wa7da b 36 so2al.',
            ),
            style: AppText.sans(13, weight: FontWeight.w600),
          ),
        ],
      ),
    );

    final how = DesignPanel(
      color: AppColors.cyan,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons600.smartphone, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang.t('من جوه التطبيق', 'Men gowa el app'),
                  style: AppText.display(19, height: 1.2, color: AppColors.ink),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            lang.t(
              'هتدفع بحسابك على $store، والتوكنز هتتضاف لرصيدك على طول.',
              'Hatedfa3 be 7esabak 3ala $store, wel tokens hatetdaf le rasidak 3ala tool.',
            ),
            style: AppText.sans(14, weight: FontWeight.w700, height: 1.4),
          ),
        ],
      ),
    );

    // A phone server spends a token a game: show the balance, not "free".
    final paid = !session.freePlay;
    final balance = session.tokens;
    final free = DesignPanel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(
                paid ? LucideIcons600.coins : LucideIcons600.partyPopper,
                size: 20,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  !paid
                      ? lang.t('اللعب مجاني دلوقتي', 'El le3b magany delwa2ty')
                      : balance == null
                      ? lang.t(
                          'كل لعبة بتحتاج توكن',
                          'Kol le3ba bete7tag token',
                        )
                      : lang.t(
                          'رصيدك ${lang.count(balance)} توكن',
                          'Rasidak $balance token',
                        ),
                  style: AppText.sans(15, weight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            paid
                ? lang.t(
                    'كل لعبة بتحتاج توكن واحد. الشراء من التطبيق جاي قريب.',
                    'Kol le3ba bete7tag token wa7ed. El shera2 men el app gay 2orayeb.',
                  )
                : lang.t(
                    'المتجر لسه مقفول لحد ما الشراء يشتغل.',
                    'El matgar lessa ma2fool le7ad ma el shera2 yeshtaghal.',
                  ),
            style: AppText.sans(13, weight: FontWeight.w600, height: 1.4),
          ),
        ],
      ),
    );

    return LayoutBuilder(
      builder: (context, box) {
        if (roomForPanels(box)) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                flex: 4,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (i, pack) in packs.indexed) ...[
                      if (i > 0) const SizedBox(height: 10),
                      Expanded(child: pack),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 14),
              Expanded(flex: 4, child: summary),
              const SizedBox(width: 14),
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // The store card is as tall as its words; the balance
                    // takes the rest.
                    how,
                    const SizedBox(height: 12),
                    Expanded(child: free),
                  ],
                ),
              ),
            ],
          );
        }
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final pack in packs) ...[
              // A pack is a fixed-size tab; "couldn't load" takes what its
              // words need.
              if (pack is _PricesMissing)
                pack
              else
                SizedBox(height: 96, child: pack),
              const SizedBox(height: 10),
            ],
            summary,
            const SizedBox(height: 12),
            how,
            const SizedBox(height: 12),
            free,
            const SizedBox(height: 8),
          ],
        );
        return box.hasBoundedHeight
            ? SingleChildScrollView(child: column)
            : column;
      },
    );
  }
}

String _money(LangController lang, double value) {
  final whole = value == value.roundToDouble();
  return lang.toAr(whole ? value.round() : value.toStringAsFixed(2));
}

String _countWords(LangController lang, int count) => count == 1
    ? lang.t('لعبة واحدة', 'Le3ba wa7da')
    : lang.t('${lang.toAr(count)} ألعاب', '$count al3ab');

/// An empty pack, while the prices are on their way.
class _PackFrame extends StatelessWidget {
  const _PackFrame({required this.first});

  /// The first one says what's happening, for eyes and screen readers.
  final bool first;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Container(
      key: const ValueKey('pack-frame'),
      alignment: Alignment.center,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: AppColors.ink.withValues(alpha: 0.2),
          width: 4,
        ),
      ),
      child: first
          ? FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                lang.t('بنجيب الأسعار…', 'Bengib el as3ar…'),
                style: AppText.sans(
                  15,
                  weight: FontWeight.w800,
                  color: AppColors.inkMuted,
                ),
              ),
            )
          : null,
    );
  }
}

/// No bundles to show: couldn't load, or none on sale.
class _PricesMissing extends StatelessWidget {
  const _PricesMissing({
    required this.failed,
    required this.loaded,
    required this.onRetry,
  });

  final bool failed;
  final bool loaded;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    if (failed && !loaded) {
      return DesignPanel(
        child: Center(
          child: LoadProblem(
            icon: LucideIcons.wifiOff,
            title: lang.t('الأسعار ما اتحمّلتش', 'El as3ar ma et7ammaletsh'),
            message: lang.t(
              'اتأكد من النت وجرّب تاني.',
              'Et2akked men el net we garrab tany.',
            ),
            action: lang.t('جرّب تاني', 'Garrab tany'),
            onAction: onRetry,
          ),
        ),
      );
    }
    final text = lang.t(
      'مفيش باقات متاحة دلوقتي.',
      'Mafish ba2at mota7a delwa2ty.',
    );
    return DesignPanel(
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              text,
              key: const ValueKey('shop-prices-missing'),
              textAlign: TextAlign.center,
              style: AppText.sans(15, weight: FontWeight.w800, height: 1.4),
            ),
          ],
        ),
      ),
    );
  }
}

/// One bundle to pick: how many games on a coloured tab, then the price.
class _PackChoice extends StatelessWidget {
  const _PackChoice({
    required this.count,
    required this.price,
    required this.selected,
    required this.onTap,
  });

  final int count;

  /// The server's price in EGP; null if it sent none for this quantity.
  final double? price;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final money = price == null ? '—' : _money(lang, price!);
    // Says the whole pack, so three choices don't all read the same.
    final label = [
      lang.t(
        'اشتري ${count == 1 ? 'لعبة واحدة' : '${lang.toAr(count)} ألعاب'}',
        'Eshtery $count ${count == 1 ? 'le3ba' : 'al3ab'}',
      ),
      if (price != null) lang.t('$money جنيه', '$money geneih'),
    ].join(lang.t('، ', ', '));

    const tab = AppColors.cyan;
    const face = Colors.white;
    final tabInk = AppColors.inkOn(tab);

    return Pressable(
      key: ValueKey('pack-$count'),
      semanticLabel: label,
      selected: selected,
      scale: 0.98,
      onTap: onTap,
      child: ExcludeSemantics(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          decoration: BoxDecoration(
            color: face,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.ink, width: 4),
            boxShadow: [
              if (selected)
                const BoxShadow(color: AppColors.cyan, spreadRadius: 4),
              inkDrop(selected ? 2 : 5),
            ],
          ),
          clipBehavior: Clip.antiAlias,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                flex: 5,
                child: ColoredBox(
                  color: tab,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.all(6),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            lang.toAr(count),
                            style: AppText.num(34, color: tabInk, height: 1),
                          ),
                          Text(
                            count == 1
                                ? lang.t('لعبة', 'le3ba')
                                : lang.t('ألعاب', 'al3ab'),
                            style: AppText.sans(
                              14,
                              weight: FontWeight.w800,
                              color: tabInk,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(
                width: 3,
                child: CustomPaint(painter: _DashedLine(vertical: true)),
              ),
              Expanded(
                flex: 4,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Padding(
                    padding: const EdgeInsets.all(8),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          price == null
                              ? money
                              : '$money ${lang.t('ج.م', 'EGP')}',
                          style: AppText.num(
                            24,
                            color: AppColors.ink,
                            height: 1.1,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A line of the order summary: what, and how much.
class _Line extends StatelessWidget {
  const _Line({required this.label, required this.value, this.big = false});

  final String label;
  final String value;
  final bool big;

  @override
  Widget build(BuildContext context) {
    final style = big
        ? AppText.sans(22, weight: FontWeight.w800)
        : AppText.sans(16, weight: FontWeight.w700);
    return Row(
      children: [
        Expanded(child: Text(label, style: style)),
        Text(value, style: style),
      ],
    );
  }
}

class _DashedLine extends CustomPainter {
  const _DashedLine({this.vertical = false});

  final bool vertical;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = AppColors.ink
      ..strokeWidth = 3;
    final length = vertical ? size.height : size.width;
    for (var d = 0.0; d < length; d += 10) {
      final end = math.min(d + 6, length);
      canvas.drawLine(
        vertical ? Offset(size.width / 2, d) : Offset(d, size.height / 2),
        vertical ? Offset(size.width / 2, end) : Offset(end, size.height / 2),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_DashedLine old) => old.vertical != vertical;
}
