import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart' show inkDrop;
import '../../data/game_rules.dart';
import '../../data/shop.dart';
import '../game/setup_screen.dart';
import '../game/ui/game_ui.dart' show DashedOutline;
import '../home/promo_banner.dart' show BulbFrame;
import '../shared/form_widgets.dart';
import '../shell/app_route.dart';

/// Buying tokens, or gifting them, as the final design's two pages lay
/// them out: pick a pack, see the total, pay. Payments aren't in the
/// backend yet, so paying explains that games are free for now instead of
/// charging; there are no discount codes or refunds to offer yet either.
class ShopPage extends StatefulWidget {
  const ShopPage({super.key, this.gift = false});

  /// The gift page: for a friend, at the gift discount.
  final bool gift;

  @override
  State<ShopPage> createState() => _ShopPageState();
}

class _ShopPageState extends State<ShopPage> {
  int _count = featuredPack;
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _note = TextEditingController();
  String? _error;

  bool get _gift => widget.gift;

  @override
  void initState() {
    super.initState();
    // The card preview follows what's typed.
    for (final c in [_name, _note]) {
      c.addListener(() => setState(() {}));
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _note.dispose();
    super.dispose();
  }

  void _pay() {
    final lang = context.lang;
    if (_gift && !isEgyptianMobile(_phone.text)) {
      setState(
        () => _error = lang.t(
          'اكتب رقم موبايل مصري صح للمستلم، زي ٠١٠ ٠٠٠ ٠٠٠٠.',
          'Ekteb raqam mobile masry sa7 lel mostalem, zay 010 000 0000.',
        ),
      );
      return;
    }
    setState(() => _error = null);
    showNoticeSheet(
      context,
      icon: _gift ? LucideIcons600.gift : LucideIcons600.coins,
      title: lang.t('الشراء جاي قريب', 'El shera2 gay 2orayeb'),
      message: _gift
          ? lang.t(
              'إهداء التوكنز هيشتغل مع الدفع بفوري والمحافظ في المرحلة الجاية. لحد كده، اللعب مجاني ليك ولصحابك.',
              'Ehda2 el tokens hayeshtaghal ma3 el daf3 b Fawry wel ma7afez fel mar7ala el gaya. Le7ad keda, el le3b magany leek w le s7abak.',
            )
          : lang.t(
              'الدفع بفوري والمحافظ الإلكترونية جاي في المرحلة الجاية. لحد ما المتجر يفتح، اللعب مجاني.',
              'El daf3 b Fawry wel ma7afez el electroneya gay fel mar7ala el gaya. Le7ad ma el matgar yefta7, el le3b magany.',
            ),
      actionLabel: lang.t('العب دلوقتي', 'El3ab delwa2ty'),
      onAction: () {
        if (mounted) openSetup(context);
      },
    );
  }

  @override
  Widget build(BuildContext context) => _gift ? _giftPage() : _buyPage();

  List<Widget> _packs({required bool wide}) => [
    for (final count in tokenPacks)
      _PackChoice(
        count: count,
        gift: _gift,
        selected: _count == count,
        wide: wide,
        onTap: () => setState(() => _count = count),
      ),
  ];

  /// "Pay 200 EGP" / "Gift it": the one button that pays.
  Widget _payButton() {
    final lang = context.lang;
    final money = _money(lang, packPrice(_count, gift: _gift));
    final text = _gift
        ? lang.t('اهدي', 'Ehdy')
        : lang.t('ادفع $money ج.م', 'Edfa3 $money EGP');
    return GameButton(
      key: const ValueKey('shop-pay'),
      height: 54,
      radius: 999,
      depth: 4,
      color: AppColors.press,
      semanticLabel: _gift
          ? lang.t('اهدي، $money جنيه', 'Ehdy, $money geneih')
          : lang.t('ادفع $money جنيه', 'Edfa3 $money geneih'),
      onTap: _pay,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              text,
              style: AppText.display(20, height: 1.1, color: Colors.white),
            ),
            const SizedBox(width: 8),
            Icon(
              lang.ar ? LucideIcons.arrowLeft : LucideIcons.arrowRight,
              size: 19,
              color: Colors.white,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buyPage() {
    final lang = context.lang;
    final price = packPrice(_count);

    final methods = DesignPanel(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            lang.t('الدفع هيبقى بـ', 'El daf3 hayeb2a b'),
            style: AppText.sans(13, weight: FontWeight.w700),
          ),
          for (final m in [
            lang.t('فوري', 'Fawry'),
            lang.t('المحافظ الإلكترونية', 'El ma7afez el electroneya'),
          ])
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.ink, width: 2.5),
              ),
              child: Text(m, style: AppText.sans(13, weight: FontWeight.w800)),
            ),
        ],
      ),
    );

    final pay = _payButton();

    final summary = DesignPanel(
      footer: pay,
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
            label: _countWords(lang, _count),
            value: '${_money(lang, price)} ${lang.t('ج.م', 'EGP')}',
          ),
          const SizedBox(height: 8),
          _Line(
            label: lang.t('الإجمالي', 'El egmaly'),
            value: '${_money(lang, price)} ${lang.t('ج.م', 'EGP')}',
            big: true,
          ),
          const SizedBox(height: 8),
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

    final discount = lang.toAr((giftDiscount * 100).round());
    final promo = DesignPanel(
      color: AppColors.press,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 3),
            decoration: BoxDecoration(
              color: AppColors.sun,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: AppColors.ink, width: 2.5),
            ),
            child: Text(
              lang.t('خصم $discount٪ ع الهدايا', 'Khasm $discount% 3al hadaya'),
              style: AppText.sans(
                13,
                weight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            lang.t('صاحبك يستاهل سهرة كمان', 'Sa7bak yestahel sahra kaman'),
            style: AppText.display(
              19,
              height: 1.2,
              color: AppColors.brandCream,
            ),
          ),
          const SizedBox(height: 10),
          GameButton(
            key: const ValueKey('to-gift'),
            height: 46,
            radius: 999,
            depth: 3,
            color: Colors.white,
            onTap: () => ShellNav.of(context).go(AppRoute.gift),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      LucideIcons600.gift,
                      size: 18,
                      color: AppColors.ink,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      lang.t('اهدي صاحبك', 'Ehdy sa7bak'),
                      style: AppText.sans(
                        16,
                        weight: FontWeight.w800,
                        color: AppColors.ink,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );

    final free = DesignPanel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons600.partyPopper, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang.t('اللعب مجاني دلوقتي', 'El le3b magany delwa2ty'),
                  style: AppText.sans(15, weight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            lang.t(
              'المتجر لسه مقفول لحد ما الدفع يشتغل.',
              'El matgar lessa ma2fool le7ad ma el daf3 yeshtaghal.',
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
                    for (final (i, pack) in _packs(wide: true).indexed) ...[
                      if (i > 0) const SizedBox(height: 10),
                      Expanded(child: pack),
                    ],
                    const SizedBox(height: 10),
                    methods,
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
                    Expanded(child: promo),
                    const SizedBox(height: 12),
                    free,
                  ],
                ),
              ),
            ],
          );
        }
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final pack in _packs(wide: true)) ...[
              SizedBox(height: 96, child: pack),
              const SizedBox(height: 10),
            ],
            methods,
            const SizedBox(height: 12),
            summary,
            const SizedBox(height: 12),
            promo,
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

  Widget _giftPage() {
    final lang = context.lang;
    final price = packPrice(_count, gift: true);

    final pay = Row(
      children: [
        Expanded(
          child: Text(
            '${_money(lang, price)} ${lang.t('ج.م', 'EGP')}',
            style: AppText.num(24, color: AppColors.ink, height: 1.1),
          ),
        ),
        SizedBox(width: 200, child: _payButton()),
      ],
    );

    final form = DesignPanel(
      footer: pay,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            lang.t('اهدي صاحبك لعبة', 'Ehdy sa7bak le3ba'),
            style: AppText.display(22, height: 1.2, color: AppColors.ink),
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: SahsahField(
                  label: lang.t('اسم صاحبك', 'Esm sa7bak'),
                  optional: true,
                  controller: _name,
                  maxLength: 30,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: SahsahField(
                  fieldKey: const ValueKey('gift-phone'),
                  label: lang.t('رقم المستلم', 'Raqam el mostalem'),
                  controller: _phone,
                  hint: '010 000 0000',
                  ltr: true,
                  keyboardType: TextInputType.phone,
                  maxLength: 16,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SahsahField(
            label: lang.t('رسالتك', 'Resaltak'),
            optional: true,
            controller: _note,
            maxLength: 80,
          ),
          FormError(_error),
          const SizedBox(height: 8),
          Text(
            lang.t(
              'التوكنز بتوصل للمستلم على رقم موبايله.',
              'El tokens btewsal lel mostalem 3ala raqam mobailo.',
            ),
            style: AppText.sans(13, weight: FontWeight.w600),
          ),
        ],
      ),
    );

    final preview = BulbFrame(
      fill: AppColors.navy,
      child: _GiftPreview(
        name: _name.text.trim(),
        note: _note.text.trim(),
        count: _count,
      ),
    );

    final packs = Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, pack) in _packs(wide: false).indexed) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(child: pack),
        ],
      ],
    );

    return LayoutBuilder(
      builder: (context, box) {
        if (roomForPanels(box)) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(flex: 2, child: preview),
              const SizedBox(width: 14),
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(height: 84, child: packs),
                    const SizedBox(height: 12),
                    Expanded(child: form),
                  ],
                ),
              ),
            ],
          );
        }
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(height: 84, child: packs),
            const SizedBox(height: 12),
            form,
            const SizedBox(height: 12),
            SizedBox(height: 320, child: preview),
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

/// One pack to pick: how many games on a coloured tab, then the price
/// (struck through against the full price when it's a gift). The most
/// popular pack is red and yellow, with "most popular".
class _PackChoice extends StatelessWidget {
  const _PackChoice({
    required this.count,
    required this.gift,
    required this.selected,
    required this.wide,
    required this.onTap,
  });

  final int count;
  final bool gift;
  final bool selected;

  /// A long row (the shop's list) rather than a short tile (the gift's).
  final bool wide;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final featured = count == featuredPack;
    final price = packPrice(count, gift: gift);
    final list = packListPrice(count);
    final money = _money(lang, price);
    final was = price < list ? lang.toAr(list) : null;
    // Says the whole pack, so three choices don't all read the same.
    final label = [
      lang.t(
        '${gift ? 'اهدي' : 'اشتري'} '
            '${count == 1 ? 'لعبة واحدة' : '${lang.toAr(count)} ألعاب'}',
        '${gift ? 'Ehdy' : 'Eshtery'} $count ${count == 1 ? 'le3ba' : 'al3ab'}',
      ),
      lang.t(
        '$money جنيه${was == null ? '' : ' بدل $was'}',
        '$money geneih${was == null ? '' : ' badal $list'}',
      ),
      if (featured) lang.t('الأكثر طلبًا', 'El aktar talaban'),
    ].join(lang.t('، ', ', '));

    final tab = featured ? AppColors.press : AppColors.cyan;
    final face = featured ? AppColors.sun : Colors.white;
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
                flex: wide ? 5 : 4,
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
                flex: wide ? 4 : 5,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Padding(
                    padding: const EdgeInsets.all(8),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '$money ${lang.t('ج.م', 'EGP')}',
                          style: AppText.num(
                            24,
                            color: AppColors.ink,
                            height: 1.1,
                          ),
                        ),
                        if (was != null)
                          Text(
                            '$was ${lang.t('ج.م', 'EGP')}',
                            style:
                                AppText.sans(
                                  13,
                                  weight: FontWeight.w700,
                                  color: AppColors.inkMuted,
                                ).copyWith(
                                  decoration: TextDecoration.lineThrough,
                                  decorationColor: AppColors.inkMuted,
                                ),
                          ),
                        if (featured)
                          Text(
                            lang.t('الأكثر طلبًا', 'El aktar talaban'),
                            style: AppText.sans(
                              13,
                              weight: FontWeight.w800,
                              color: AppColors.ink,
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

/// What the friend will see, as the design's gift card: "congrats", how
/// many games, and the message typed so far.
class _GiftPreview extends StatelessWidget {
  const _GiftPreview({
    required this.name,
    required this.note,
    required this.count,
  });

  final String name;
  final String note;
  final int count;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final who = name.isEmpty ? lang.t('يا صاحبي', 'ya sa7by') : name;
    final card = Container(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 16),
      decoration: BoxDecoration(
        color: AppColors.press,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(6)],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
            decoration: BoxDecoration(
              color: AppColors.ink,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              lang.t('هدية', 'Hedeya'),
              style: AppText.sans(
                13,
                weight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            lang.t('مبروك!', 'Mabrook!'),
            style: AppText.display(40, height: 1.1, color: AppColors.brandCream)
                .copyWith(
                  shadows: const [
                    Shadow(color: AppColors.ink, offset: Offset(3, 3)),
                  ],
                ),
          ),
          Text(
            lang.t(
              '$who، وصلتلك ${_countWords(lang, count)} على صحصح',
              '$who, wesletlak $count ${count == 1 ? 'le3ba' : 'al3ab'} 3ala Sa7Sa7',
            ),
            style: AppText.sans(
              15,
              weight: FontWeight.w800,
              color: AppColors.sun,
            ),
          ),
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.brandCream,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Text(
              note.isEmpty
                  ? lang.t('رسالتك هتظهر هنا', 'Resaltak hatezhar hena')
                  : note,
              style: AppText.sans(
                14,
                weight: FontWeight.w700,
                color: note.isEmpty ? AppColors.inkMuted : AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        children: [
          Expanded(
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: SizedBox(
                  width: 300,
                  child: Transform.rotate(
                    angle: -3 * math.pi / 180,
                    child: card,
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          CustomPaint(
            painter: const DashedOutline(color: Colors.white),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: Text(
                lang.t('صاحبك هيشوفها كده', 'Sa7bak hayshofha keda'),
                style: AppText.sans(
                  14,
                  weight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
