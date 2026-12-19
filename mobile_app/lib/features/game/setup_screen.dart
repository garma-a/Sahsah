import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../shared/form_widgets.dart';
import '../../core/ui/whole_name.dart';
import '../../core/api/sahsah_api.dart';
import '../../data/catalog.dart';
import '../../data/game_rules.dart';
import '../categories/category_widgets.dart' show CatalogStatusView;
import 'sign_in_sheet.dart';
import 'lobby_screen.dart';
import 'game_controller.dart';
import 'ui/game_ui.dart';
import '../../core/ui/motion.dart';
import '../../core/ui/backdrops.dart';
import '../home/promo_banner.dart';
import '../../core/ui/category_cover.dart';
import '../../core/ui/game_button.dart';
import '../shell/header.dart';
import '../shell/hud.dart';

/// Opens game setup. [categoryId] preselects a category (from its sheet).
Future<void> openSetup(
  BuildContext context, {
  String? categoryId,
  List<String>? categoryIds,
  List<String>? teams,
}) {
  return Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => SetupScreen(
        initialCategories: categoryIds ?? [?categoryId],
        initialTeams: teams,
        startOnTeams: categoryIds?.length == boardCategories,
      ),
    ),
  );
}

/// Two steps: pick six categories, then name the two teams.
class SetupScreen extends StatefulWidget {
  const SetupScreen({
    super.key,
    this.initialCategories = const [],
    this.initialTeams,
    this.startOnTeams = false,
  });

  final List<String> initialCategories;
  final List<String>? initialTeams;

  /// Replay: categories are already chosen.
  final bool startOnTeams;

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  late final List<String> _selected = [
    for (final id in widget.initialCategories)
      if (context.catalog.byId(id)?.playable ?? false) id,
  ];
  bool _starting = false;

  /// Why the last try to open the room failed, shown until the next try.
  String? _problem;

  /// Both teams have the same name: shown under the fields until one
  /// changes.
  String? _sameNames;

  /// The shelf's chosen section (-1: all) and the search words.
  int _shelf = -1;
  String _query = '';
  late int _step = widget.startOnTeams ? 1 : 0;
  late final List<TextEditingController> _teams;

  @override
  void initState() {
    super.initState();
    final names = widget.initialTeams;
    _teams = [
      for (var i = 0; i < 2; i++)
        TextEditingController(text: names == null ? null : names[i]),
    ];
    for (final c in _teams) {
      c.addListener(() {
        if (_sameNames != null) setState(() => _sameNames = null);
      });
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final lang = context.lang;
    // Default names in the current language, only while untouched. A
    // signed-in host leads the first team under their own name.
    final session = context.game.session;
    final host = session.signedIn ? session.displayName?.trim() : null;
    final defaults = [
      host == null || host.isEmpty ? lang.t('الفراعنة', 'El Fara3na') : host,
      lang.t('الجدعان', 'El Ged3an'),
    ];
    for (var i = 0; i < 2; i++) {
      if (_teams[i].text.isEmpty) _teams[i].text = defaults[i];
    }
  }

  @override
  void dispose() {
    for (final c in _teams) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _full => _selected.length == boardCategories;

  void _toggle(String id) {
    final lang = context.lang;
    if (!(context.catalog.byId(id)?.playable ?? false)) {
      _toast(lang.t('الفئة دي جاية قريب', 'El fe2a di gaya 2orayeb'));
      return;
    }
    setState(() {
      if (_selected.contains(id)) {
        _selected.remove(id);
      } else if (_full) {
        HapticFeedback.heavyImpact();
        _toast(
          lang.t(
            'اخترتوا ٦ فئات. شيلوا واحدة الأول.',
            'Ekhtarto 6 fe2at. Sheelo wa7da el awel.',
          ),
        );
      } else {
        _selected.add(id);
      }
    });
  }

  void _random() {
    final pool = [
      for (final c in context.catalog.categories)
        if (c.playable) c.id,
    ]..shuffle(math.Random());
    setState(
      () => _selected
        ..clear()
        ..addAll(pool.take(boardCategories)),
    );
  }

  void _showProblem(String text) {
    if (mounted) setState(() => _problem = text);
  }

  void _toast(String text) => showGameNote(context, text);

  Future<void> _start({bool endOther = false}) async {
    final lang = context.lang;
    final game = context.game;
    final catalog = context.catalog;
    if (_starting) return;
    if (game.hasActiveGame && !endOther) {
      final ok = await confirmDialog(
        context,
        title: lang.t('نبدأ لعبة جديدة؟', 'Nebda2 le3ba gdeeda?'),
        message: lang.t(
          'عندكم لعبة لسه مخلصتش. اللعبة الجديدة هتمسحها.',
          '3andoko le3ba lessa makhlasetsh. El le3ba el gdeeda hatmsa7ha.',
        ),
        confirm: lang.t('ابدأ جديدة', 'Ebda2 gdeeda'),
        destructive: true,
      );
      if (!ok || !mounted) return;
    }
    final names = [
      for (var i = 0; i < 2; i++)
        _teams[i].text.trim().isEmpty
            ? (i == 0
                  ? lang.t('الفراعنة', 'El Fara3na')
                  : lang.t('الجدعان', 'El Ged3an'))
            : _teams[i].text.trim(),
    ];
    if (names[0] == names[1]) {
      return setState(
        () => _sameNames = lang.t(
          'الفريقين لازم يكون ليهم اسمين مختلفين.',
          'El fare2een lazem yekoon lehom esmein mokhtalfeen.',
        ),
      );
    }
    // Hosting needs this phone signed in. Which sign-in depends on the
    // server: not asked yet (offline at start), ask now, and say so here
    // if it still can't be reached.
    if (!game.session.signedIn && game.session.site == null) {
      await game.session.loadMode();
      if (!mounted) return;
      if (game.session.site == null) {
        return _showProblem(const ApiError(0, 'NETWORK').message(lang));
      }
    }
    if (!game.session.signedIn &&
        !await showSignInSheet(
          context,
          game.session,
          reason: lang.t(
            'عشان نحفظ اللعبة على السيرفر وتقدروا تكمّلوها لو التطبيق اتقفل.',
            '3ashan ne7faz el le3ba 3al server w te2daro tkammeloha law el app et2afal.',
          ),
        )) {
      return;
    }
    if (!mounted) return;
    setState(() {
      _starting = true;
      _problem = null;
    });
    try {
      await game.openRoom(
        categoryIds: _selected,
        teams: names,
        names: {for (final c in catalog.categories) c.id: c.name},
        endOther: endOther,
      );
      if (!mounted) return;
      // The room's lobby: players join with its code, then the game starts.
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const HostLobbyScreen()),
      );
    } on SignInNeeded {
      if (mounted) setState(() => _starting = false);
      return _start(endOther: endOther);
    } on OtherRoomOpen {
      if (!mounted) return;
      setState(() => _starting = false);
      final ok = await confirmDialog(
        context,
        title: lang.t('عندك غرفة تانية مفتوحة', '3andak oda tanya maftoo7a'),
        message: lang.t(
          'مفتوحة على جهاز تاني أو على الموقع. لو بدأت جديدة هنا، هتتقفل عند كل اللي فيها.',
          'Maftoo7a 3ala gehaz tany aw 3al website. Law bada2t gdeeda hena, hatet2efel 3and kol elly feeha.',
        ),
        confirm: lang.t('ابدأ جديدة', 'Ebda2 gdeeda'),
        cancel: lang.t('خليها', 'Khaleeha'),
        destructive: true,
      );
      // Awaited, so the button stays busy until the second try is over.
      if (ok && mounted) await _start(endOther: true);
    } on NoPackLeft catch (e) {
      final names = [...e.played, ...e.empty].join('، ');
      _showProblem(
        e.empty.isEmpty
            ? lang.t(
                'لعبتوا كل باقات «$names» قبل كده. اختاروا فئة تانية.',
                'Le3beto kol ba2at "$names" 2abl keda. Ekhtaro fe2a tanya.',
              )
            : lang.t(
                'مفيش باقات جاهزة في «$names». اختاروا فئة تانية.',
                'Mafeesh ba2at gahza fe "$names". Ekhtaro fe2a tanya.',
              ),
      );
    } on ApiError catch (e) {
      // A refused sign-in drops it; the next tap asks for the passcode.
      _showProblem(e.message(lang));
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  void _back() {
    if (_step == 1 && !widget.startOnTeams) {
      setState(() => _step = 0);
    } else {
      Navigator.of(context).maybePop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final teams = _step == 1;
    return PopScope(
      canPop: _step == 0 || widget.startOnTeams,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _step = 0);
      },
      child: GameScaffold(
        backdrop: Backdrop.setup,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              PillBar(
                title: teams
                    ? lang.t('سمّوا الفريقين', 'Sammo el fare2een')
                    : lang.t('اختاروا ٦ فئات', 'Ekhtaro 6 fe2at'),
                close: _step == 0 || widget.startOnTeams,
                onBack: _back,
                trailing: [
                  if (!teams)
                    _SearchField(
                      onChanged: (q) => setState(() => _query = q.trim()),
                    ),
                  // Both steps: the switch is where the host meets the words.
                  const LangToggle(),
                ],
              ),
              const SizedBox(height: 14),
              Expanded(
                child: AnimatedSwitcher(
                  duration: motionFor(
                    context,
                    const Duration(milliseconds: 220),
                  ),
                  child: !teams
                      ? _CategoryStep(
                          key: const ValueKey('categories'),
                          selected: _selected,
                          shelf: _shelf,
                          query: _query,
                          onShelf: (i) => setState(() => _shelf = i),
                          onToggle: _toggle,
                          onRandom: _random,
                          onNext: _full
                              ? () => setState(() => _step = 1)
                              : null,
                        )
                      : _TeamsStep(
                          key: const ValueKey('teams'),
                          controllers: _teams,
                          selected: _selected,
                          starting: _starting,
                          problem: _problem,
                          sameNames: _sameNames,
                          onStart: _full && !_starting ? _start : null,
                          onEditCategories: widget.startOnTeams
                              ? null
                              : () => setState(() => _step = 0),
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

/// The top bar's search: narrows the shelf to names that contain it.
class _SearchField extends StatelessWidget {
  const _SearchField({required this.onChanged});

  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    // The pill is drawn 36 tall, but the field fills the bar's 48 so the
    // whole height takes a tap.
    return SizedBox(
      width: 220,
      height: 48,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            height: 36,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 13),
            child: Row(
              children: [
                const Icon(
                  LucideIcons.search,
                  size: 16,
                  color: AppColors.inkMuted,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: TextField(
                    key: const ValueKey('category-search'),
                    onChanged: onChanged,
                    textInputAction: TextInputAction.search,
                    expands: true,
                    maxLines: null,
                    textAlignVertical: TextAlignVertical.center,
                    style: AppText.sans(
                      14,
                      weight: FontWeight.w700,
                      color: AppColors.ink,
                      height: 1.2,
                    ),
                    cursorColor: AppColors.ink,
                    decoration: InputDecoration(
                      isDense: true,
                      border: InputBorder.none,
                      hintText: lang.t('دوّر على فئة', 'Dawwar 3ala fe2a'),
                      hintStyle: AppText.sans(
                        14,
                        weight: FontWeight.w600,
                        color: AppColors.inkMuted,
                        height: 1.2,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// A flat white panel with a navy outline and drop.
class _Panel extends StatelessWidget {
  const _Panel({required this.child, this.padding = EdgeInsets.zero});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: sheetDecoration(radius: BorderRadius.circular(20)),
    child: child,
  );
}

/// Step one, as the design lays it out: the shelf (section chips over one
/// row of posters) and, at the end, "your picks" in a light-bulb frame.
class _CategoryStep extends StatelessWidget {
  const _CategoryStep({
    super.key,
    required this.selected,
    required this.shelf,
    required this.query,
    required this.onShelf,
    required this.onToggle,
    required this.onRandom,
    required this.onNext,
  });

  final List<String> selected;

  /// The chosen section, or -1 for all.
  final int shelf;
  final String query;
  final ValueChanged<int> onShelf;
  final ValueChanged<String> onToggle;
  final VoidCallback onRandom;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final catalog = context.catalog;
    if (catalog.status != CatalogStatus.ready) {
      return const _Panel(child: Center(child: CatalogStatusView()));
    }
    final shelves = catalog.shelves;
    final shown = [
      for (final (i, s) in shelves.indexed)
        if (shelf < 0 || shelf == i)
          for (final c in s.categories)
            if (query.isEmpty ||
                c.name.toLowerCase().contains(query.toLowerCase()))
              c,
    ];
    final chips = [
      lang.t('الكل', 'El Kol'),
      for (final s in shelves) s.title(lang),
    ];

    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: _Panel(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 36,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      for (final (i, label) in chips.indexed) ...[
                        if (i > 0) const SizedBox(width: 6),
                        _Chip(
                          label: label,
                          on: shelf == i - 1,
                          onTap: () => onShelf(i - 1),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Expanded(
                  child: shown.isEmpty
                      ? Center(
                          child: Text(
                            lang.t(
                              'مفيش فئة بالاسم ده',
                              'Mafeesh fe2a bel esm da',
                            ),
                            style: AppText.sans(
                              15,
                              weight: FontWeight.w700,
                              color: AppColors.inkMuted,
                            ),
                          ),
                        )
                      : LayoutBuilder(
                          builder: (context, box) {
                            final width = Poster.widthFor(box.maxHeight);
                            return ListView.separated(
                              key: const ValueKey('category-posters'),
                              scrollDirection: Axis.horizontal,
                              itemCount: shown.length,
                              separatorBuilder: (_, _) =>
                                  const SizedBox(width: 12),
                              itemBuilder: (context, i) {
                                final c = shown[i];
                                return SizedBox(
                                  width: width,
                                  child: _SelectablePoster(
                                    category: c,
                                    tone: i,
                                    delay: Rise.step(i, ms: 50),
                                    order: selected.indexOf(c.id),
                                    full: selected.length == boardCategories,
                                    onTap: () => onToggle(c.id),
                                  ),
                                );
                              },
                            );
                          },
                        ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(width: 16),
        SizedBox(
          // A third of the screen: wider slots show more of each cover
          // and name (about 300 on a normal phone, 252 on a small one).
          width: (MediaQuery.sizeOf(context).width * 0.34).clamp(236.0, 340.0),
          child: _PicksPanel(
            selected: selected,
            onRemove: onToggle,
            onRandom: onRandom,
            onNext: onNext,
          ),
        ),
      ],
    );
  }
}

/// A section chip: navy outline, yellow when chosen.
class _Chip extends StatelessWidget {
  const _Chip({required this.label, required this.on, required this.onTap});

  final String label;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Pressable(
    semanticLabel: label,
    selected: on,
    onTap: onTap,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: on ? AppColors.sun : Colors.white,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.ink, width: 2),
      ),
      child: Text(
        label,
        maxLines: 1,
        style: AppText.sans(
          13,
          weight: FontWeight.w800,
          color: AppColors.ink,
          height: 1.2,
        ),
      ),
    ),
  );
}

/// "Your picks": the six places in order, each a yellow number and a name
/// (tap to take it out), a shuffle, and the way on once all six are in.
class _PicksPanel extends StatelessWidget {
  const _PicksPanel({
    required this.selected,
    required this.onRemove,
    required this.onRandom,
    required this.onNext,
  });

  final List<String> selected;
  final ValueChanged<String> onRemove;
  final VoidCallback onRandom;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final catalog = context.catalog;
    final n = selected.length;
    final cream = AppColors.brandCream;
    Widget slot(int i) {
      final number = lang.toAr(i + 1);
      if (i >= n) return _PickSlot(number: number, index: i);
      final category = catalog.byId(selected[i]);
      final name = category?.name ?? '';
      return Pressable(
        semanticLabel: lang.t('شيل $name', 'Sheel $name'),
        onTap: () => onRemove(selected[i]),
        child: _PickSlot(number: number, index: i, category: category),
      );
    }

    return BulbFrame(
      fill: AppColors.navy,
      child: DefaultTextStyle.merge(
        style: TextStyle(color: cream),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(10, 6, 6, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  // Shrinks rather than pushing the shuffle off a small phone.
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: AlignmentDirectional.centerStart,
                      child: Row(
                        children: [
                          if (n > 0) ...[
                            Text(
                              lang.t('اختياراتك', 'Ekhtiaratak'),
                              style: AppText.display(
                                17,
                                height: 1.2,
                                color: cream,
                              ),
                            ),
                            const SizedBox(width: 8),
                          ],
                          Text(
                            // Nothing picked yet says what to do, not "zero
                            // of six".
                            n == 0
                                ? lang.t(
                                    'اختاروا ${lang.toAr(boardCategories)}',
                                    'Ekhtaro $boardCategories',
                                  )
                                : '${lang.toAr(n)}/${lang.toAr(boardCategories)}',
                            textDirection: n == 0 ? null : TextDirection.ltr,
                            style: AppText.sans(
                              15,
                              weight: FontWeight.w800,
                              color: AppColors.sun,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Pressable(
                    semanticLabel: lang.t('عشوائي', '3ashwa2y'),
                    onTap: onRandom,
                    child: SizedBox(
                      height: 48,
                      child: Center(
                        widthFactor: 1,
                        child: Container(
                          height: 32,
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          decoration: BoxDecoration(
                            color: AppColors.sun,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                LucideIcons.shuffle,
                                size: 15,
                                color: AppColors.ink,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                lang.t('عشوائي', '3ashwa2y'),
                                style: AppText.sans(
                                  13,
                                  weight: FontWeight.w800,
                                  color: AppColors.ink,
                                  height: 1.1,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                ],
              ),
              // Six slots, 3 by 2: each a 48 dp target even on a small
              // phone, where six rows would be 16 dp apart.
              Expanded(
                child: Column(
                  children: [
                    for (var r = 0; r < 2; r++)
                      Expanded(
                        child: Row(
                          children: [
                            for (var c = 0; c < 3; c++)
                              Expanded(child: slot(r * 3 + c)),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              PlayButton(
                height: 48,
                onPressed: onNext,
                // While it's off it says what's missing, not just "next".
                // Shrinks to fit big text on a narrow phone.
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        n < boardCategories
                            ? lang.t(
                                'فاضل ${lang.toAr(boardCategories - n)}',
                                'Fadel ${boardCategories - n}',
                              )
                            : lang.t('التالي', 'El taly'),
                        style: AppText.sans(
                          16,
                          weight: FontWeight.w800,
                          height: 1,
                        ),
                      ),
                      if (n >= boardCategories) ...[
                        const SizedBox(width: 6),
                        Icon(
                          lang.ar
                              ? LucideIcons.arrowLeft
                              : LucideIcons.arrowRight,
                          size: 18,
                        ),
                      ],
                    ],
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

/// One of the six places: the pick's cover with its number (the shelf's
/// badge) and a cross, and its name when the slot is tall enough; empty,
/// just the number in a faint ring.
class _PickSlot extends StatelessWidget {
  const _PickSlot({required this.number, required this.index, this.category});

  final String number;
  final int index;
  final Category? category;

  @override
  Widget build(BuildContext context) {
    final cream = AppColors.brandCream;
    final category = this.category;
    return Padding(
      padding: const EdgeInsets.all(3),
      child: category == null
          ? DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: cream.withValues(alpha: 0.35),
                  width: 2,
                ),
              ),
              child: Center(
                child: Text(
                  number,
                  style: AppText.sans(
                    14,
                    weight: FontWeight.w800,
                    color: cream.withValues(alpha: 0.6),
                  ),
                ),
              ),
            )
          : LayoutBuilder(
              builder: (context, box) {
                // Room for the name only on a roomy phone.
                final named = box.maxHeight >= 64;
                return DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.sun, width: 2),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        CategoryCover(
                          image: coverOf(category),
                          name: category.name,
                          tone: index,
                          showName: false,
                        ),
                        if (named)
                          Positioned(
                            left: 0,
                            right: 0,
                            bottom: 0,
                            child: ColoredBox(
                              color: AppColors.ink.withValues(alpha: 0.8),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 4,
                                  vertical: 2,
                                ),
                                // Whole names, never "سينما الأبيض وا…".
                                child: WholeName(
                                  name: category.name,
                                  padding: EdgeInsets.zero,
                                  centered: true,
                                  style: AppText.sans(
                                    AppText.caption,
                                    weight: FontWeight.w700,
                                    color: cream,
                                    height: 1.2,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        PositionedDirectional(
                          top: 3,
                          start: 3,
                          child: PosterBadge(
                            selected: true,
                            order: number,
                            size: 22,
                          ),
                        ),
                        PositionedDirectional(
                          top: 3,
                          end: 3,
                          child: Container(
                            width: 18,
                            height: 18,
                            decoration: const BoxDecoration(
                              color: AppColors.ink,
                              shape: BoxShape.circle,
                            ),
                            child: Icon(LucideIcons.x, size: 12, color: cream),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}

class _SelectablePoster extends StatelessWidget {
  const _SelectablePoster({
    required this.category,
    required this.tone,
    this.delay = Duration.zero,
    required this.order,
    required this.full,
    required this.onTap,
  });

  final Category category;
  final int tone;

  /// When it rises onto the shelf.
  final Duration delay;

  /// Position in the selection, or -1.
  final int order;
  final bool full;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final selected = order >= 0;
    final available = category.playable;
    final name = category.name;
    return Pressable(
      semanticLabel: available
          ? name
          : lang.t('$name، قريبًا', '$name, 2orayeb'),
      selected: selected,
      onTap: onTap,
      // Once six are picked the rest rest, as on the website.
      child: AnimatedOpacity(
        duration: motionFor(context, const Duration(milliseconds: 160)),
        opacity: available && full && !selected ? 0.6 : 1,
        child: Rise(
          delay: delay,
          child: Align(
            alignment: Alignment.topCenter,
            child: Poster(
              id: category.id,
              name: name,
              cover: coverOf(category),
              tone: tone,
              showNewBadge: !selected,
              selected: selected,
              order: selected ? lang.toAr(order + 1) : null,
              soon: !available,
            ),
          ),
        ),
      ),
    );
  }
}

/// Step two, as the design lays it out: the two teams face each other
/// across a light-bulb "ضد", a note, then the game's categories and the
/// big "open the room" button.
class _TeamsStep extends StatelessWidget {
  const _TeamsStep({
    super.key,
    required this.controllers,
    required this.selected,
    required this.starting,
    required this.problem,
    required this.sameNames,
    required this.onStart,
    required this.onEditCategories,
  });

  final List<TextEditingController> controllers;

  /// The two names are the same: said under the fields.
  final String? sameNames;
  final List<String> selected;
  final bool starting;

  /// Why the room didn't open: it takes the note's place until the next try.
  final String? problem;
  final VoidCallback? onStart;
  final VoidCallback? onEditCategories;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final chosen = [for (final id in selected) ?context.catalog.byId(id)];
    // On a small phone the two buttons give way to the categories' names.
    final width = MediaQuery.sizeOf(context).width;
    List<Widget> top({double cards = 112}) => [
      SizedBox(
        height: cards,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: _TeamField(
                index: 0,
                controller: controllers[0],
                tight: cards < 112,
              ),
            ),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 12),
              child: Center(child: _Versus()),
            ),
            Expanded(
              child: _TeamField(
                index: 1,
                controller: controllers[1],
                tight: cards < 112,
              ),
            ),
          ],
        ),
      ),
      // Their drop shadow, kept in the scroll's sight.
      const SizedBox(height: 6),
      FormError(sameNames),
      const SizedBox(height: 14),
      _InSightOnProblem(
        problem: problem,
        child: Container(
          key: const ValueKey('teams-note'),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: problem == null ? AppColors.green : AppColors.red,
              width: 3,
            ),
          ),
          child: Row(
            children: [
              Icon(
                problem == null ? LucideIcons.info : LucideIcons.circleAlert,
                size: 16,
                color: AppColors.ink,
              ),
              const SizedBox(width: 8),
              Expanded(
                // Read out when it appears, for those who can't see it.
                child: Semantics(
                  liveRegion: problem != null,
                  child: Text(
                    problem ??
                        lang.t(
                          'اللعبة بتتحفظ على سيرفر صحصح، فتقدروا تكمّلوها لو التطبيق اتقفل، والشلة تدخل بالكود أو الـQR من موبايلاتهم.',
                          'El le3ba btet7efez 3ala server Sa7Sa7, fa te2daro tkammelooha law el app et2afal, w el shella tedkhol bel code aw el QR men mobilathom.',
                        ),
                    style: AppText.sans(
                      AppText.caption,
                      weight: FontWeight.w700,
                      color: AppColors.ink,
                      height: 1.4,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ];
    final bottom = SizedBox(
      key: const ValueKey('teams-bottom'),
      height: 100,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: _Panel(
              padding: const EdgeInsets.fromLTRB(12, 8, 10, 8),
              child: Row(
                children: [
                  // A button needs a bounded width, and a row's
                  // fixed child gets none of its own.
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: math.min(170, width * 0.17),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(
                            lang.t('فئات اللعبة', 'Fe2at el le3ba'),
                            style: AppText.display(
                              17,
                              height: 1.2,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                        if (onEditCategories != null) ...[
                          const SizedBox(height: 6),
                          GameButton(
                            height: 32,
                            radius: 999,
                            depth: 3,
                            color: AppColors.sun,
                            semanticLabel: lang.t('غيّر', 'Ghayyar'),
                            onTap: onEditCategories,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      LucideIcons.pencil,
                                      size: 14,
                                      color: AppColors.ink,
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      lang.t('غيّر', 'Ghayyar'),
                                      style: AppText.sans(
                                        13,
                                        weight: FontWeight.w800,
                                        color: AppColors.ink,
                                        height: 1,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: LayoutBuilder(
                      builder: (context, box) {
                        // Three by two: just the names, in real text.
                        // Small covers left each name a third of the
                        // room, and long ones were cut off.
                        const gap = 6.0;
                        final h = (box.maxHeight - gap) / 2;
                        Widget pick(int i) {
                          final c = chosen[i];
                          return Semantics(
                            label: c.name,
                            child: ExcludeSemantics(
                              child: WholeName(
                                name: c.name,
                                padding: EdgeInsets.zero,
                                style: AppText.sans(
                                  13,
                                  weight: FontWeight.w800,
                                  color: AppColors.ink,
                                  height: 1.15,
                                ),
                              ),
                            ),
                          );
                        }

                        return Column(
                          children: [
                            for (var r = 0; r < 2; r++) ...[
                              if (r > 0) const SizedBox(height: gap),
                              SizedBox(
                                height: h,
                                child: Row(
                                  children: [
                                    for (var col = 0; col < 3; col++) ...[
                                      if (col > 0) const SizedBox(width: 6),
                                      Expanded(
                                        child: r * 3 + col < chosen.length
                                            ? pick(r * 3 + col)
                                            : const SizedBox(),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ],
                          ],
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 16),
          SizedBox(
            width: math.min(236, width * 0.27),
            child: PlayButton(
              onPressed: onStart,
              radius: 22,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const SizedBox(width: 12),
                  if (starting)
                    const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        color: Colors.white,
                      ),
                    )
                  else
                    Icon(
                      lang.ar ? LucideIcons.arrowLeft : LucideIcons.arrowRight,
                      size: 22,
                    ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        starting
                            ? lang.t('بنجهّز الغرفة…', 'Bengahhez el oda…')
                            : lang.t('افتح الغرفة', 'Efta7 el oda'),
                        style: AppText.sans(
                          22,
                          weight: FontWeight.w800,
                          height: 1.1,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                ],
              ),
            ),
          ),
        ],
      ),
    );
    // The categories and "open the room" stay in sight under the names and
    // the note, which scroll when big text needs it.
    return LayoutBuilder(
      builder: (context, box) {
        // Short phones: the cards take what's left (84–112), not run under.
        final room = box.maxHeight - 14 - 100 - 6;
        // Too short for even that, as with the keyboard up (the scaffold hides
        // its inset from here): the names alone, so the typed one shows. The
        // tree keeps its shape, or the field would lose the keyboard.
        final short = room < 84;
        final cards = short ? 112.0 : room.clamp(84.0, 112.0);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: top(cards: cards),
                ),
              ),
            ),
            if (!short) ...[const SizedBox(height: 14), bottom],
          ],
        );
      },
    );
  }
}

/// Scrolls [child] into sight when [problem] turns up, so the reason the
/// room didn't open isn't left out of sight under the names.
class _InSightOnProblem extends StatefulWidget {
  const _InSightOnProblem({required this.problem, required this.child});

  final String? problem;
  final Widget child;

  @override
  State<_InSightOnProblem> createState() => _InSightOnProblemState();
}

class _InSightOnProblemState extends State<_InSightOnProblem> {
  @override
  void initState() {
    super.initState();
    if (widget.problem != null) _show();
  }

  @override
  void didUpdateWidget(_InSightOnProblem old) {
    super.didUpdateWidget(old);
    if (widget.problem != null && widget.problem != old.problem) _show();
  }

  void _show() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      Scrollable.ensureVisible(
        context,
        duration: motionFor(context, const Duration(milliseconds: 220)),
      );
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// The light-bulb "against" between the teams.
class _Versus extends StatelessWidget {
  const _Versus();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return SizedBox(
      width: 64,
      height: 64,
      child: BulbFrame(
        child: Center(
          child: Text(
            lang.t('ضد', 'DED'),
            style: AppText.display(15, color: AppColors.brandCream, height: 1),
          ),
        ),
      ),
    );
  }
}

/// A team's card in its colour: its name in the heading face and a white
/// field to rename it.
class _TeamField extends StatelessWidget {
  const _TeamField({
    required this.index,
    required this.controller,
    this.tight = false,
  });

  final int index;
  final TextEditingController controller;

  /// Shorter than its usual 112: less padding round the same field.
  final bool tight;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final color = teamColors[index];
    final label = index == 0
        ? lang.t('الفريق الأول', 'El Fare2 El Awal')
        : lang.t('الفريق التاني', 'El Fare2 El Tany');
    return Container(
      key: ValueKey('team-card-$index'),
      padding: tight
          ? const EdgeInsets.fromLTRB(14, 4, 14, 6)
          : const EdgeInsets.fromLTRB(14, 8, 14, 12),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(6)],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          // Flexible: on a short card with big text it shrinks, not spills.
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text(
                label,
                style: AppText.display(20, height: 1.2, color: AppColors.ink),
              ),
            ),
          ),
          Container(
            height: 42,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    key: ValueKey('team-$index'),
                    controller: controller,
                    maxLength: 20,
                    textInputAction: index == 0
                        ? TextInputAction.next
                        : TextInputAction.done,
                    style: AppText.sans(
                      17,
                      weight: FontWeight.w800,
                      color: AppColors.ink,
                      height: 1.2,
                    ),
                    cursorColor: AppColors.ink,
                    decoration: InputDecoration(
                      isDense: true,
                      counterText: '',
                      border: InputBorder.none,
                      semanticCounterText: '',
                      hintText: label,
                    ),
                  ),
                ),
                const Icon(
                  LucideIcons.pencil,
                  size: 16,
                  color: AppColors.inkMuted,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
