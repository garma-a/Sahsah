import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/scheduler.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../../core/audio/sound.dart';
import '../../core/api/game_wire.dart';
import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/backdrops.dart';
import '../../core/ui/category_cover.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/scan_code.dart';
import '../../core/ui/surfaces.dart';
import '../../core/ui/whole_name.dart';
import '../../data/catalog.dart';
import '../home/home_page.dart' show showHowToPlay;
import '../home/promo_banner.dart' show BulbFrame;
import 'board_screen.dart';
import 'game_controller.dart';
import 'ui/game_ui.dart';

/// The host's room before the game: the code and QR players join with,
/// the two teams filling up, and the start once everyone who joined is
/// ready (the website's host lobby). Live: joins and "ready" arrive over
/// the room's socket.
class HostLobbyScreen extends StatefulWidget {
  const HostLobbyScreen({super.key});

  @override
  State<HostLobbyScreen> createState() => _HostLobbyScreenState();
}

class _HostLobbyScreenState extends State<HostLobbyScreen> {
  GameController? _game;
  bool _left = false;

  /// Players in the lobby when last seen (null: no lobby yet), so an
  /// arrival is heard, and a start from this lobby (not one found already
  /// started) gets its sting.
  int? _players;

  @override
  void initState() {
    super.initState();
    // The phone stays awake while players scan its code.
    WakelockPlus.enable().ignore();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final game = context.game;
    if (game == _game) return;
    _game?.removeListener(_check);
    _game = game..addListener(_check);
    _check();
  }

  @override
  void dispose() {
    _game?.removeListener(_check);
    WakelockPlus.disable().ignore();
    super.dispose();
  }

  /// The game started (here, or already when the lobby opened): the board
  /// takes over.
  void _check() {
    final game = _game;
    if (game == null || _left) return;
    final lobby = game.lobby;
    if (lobby != null) {
      final players = lobby.players.length;
      if (_players != null && players > _players!) {
        context.sound.play(Sfx.join);
      }
      _players = players;
      return;
    }
    if (!game.hasActiveGame) return;
    _left = true;
    if (_players != null) context.sound.play(Sfx.start);
    // Not while building: when the lobby opens on a started game.
    if (SchedulerBinding.instance.schedulerPhase ==
        SchedulerPhase.persistentCallbacks) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _toBoard());
    } else {
      _toBoard();
    }
  }

  void _toBoard() {
    if (!mounted) return;
    Navigator.of(
      context,
    ).pushReplacement(MaterialPageRoute(builder: (_) => const BoardScreen()));
  }

  /// Removing a player asks first: it takes them out of the room.
  Future<void> _remove(Member member) async {
    final lang = context.lang;
    final game = context.game;
    final ok = await confirmDialog(
      context,
      title: lang.t(
        'تشيل ${member.displayName} من الغرفة؟',
        'Tsheel ${member.displayName} men el oda?',
      ),
      message: lang.t(
        'هيخرج من الغرفة دلوقتي، ويقدر يدخل تاني بالكود.',
        'Hayokhrog men el oda delwa2ty, w ye2dar yedkhol tany bel code.',
      ),
      confirm: lang.t('شيله', 'Sheelo'),
      cancel: lang.t('خليه', 'Khaleeh'),
      destructive: true,
    );
    if (ok && mounted) await game.removePlayer(member.id);
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = context.game;
    final lobby = game.lobby;
    if (lobby == null) {
      return GameScaffold(
        backdrop: Backdrop.lobby,
        child: _Waiting(gone: !game.hasRoom),
      );
    }
    final invitation = game.invitation;
    final players = lobby.players;
    final waiting = players.where((m) => !m.ready).length;
    final status = players.isEmpty
        ? lang.t(
            'لسه محدش دخل. استنوا اللاعبين أو ابدأوا.',
            'Lessa ma7adsh dakhal. Estanno el la3eebeen aw ebda2o.',
          )
        : waiting > 0
        ? lang.t(
            'لسه ${lang.toAr(waiting)} من اللاعبين مش جاهزين',
            'Lessa $waiting mesh gahzeen',
          )
        : lang.t('كله جاهز. يلا نبدأ', 'Kollo gahez. Yalla nebda2');

    // Start: the QR to scan, and how to play.
    final scan = WhitePanel(
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: RoundIconButton(
              icon: lang.ar ? LucideIcons.arrowRight : LucideIcons.arrowLeft,
              label: lang.t('رجوع', 'Rogoo3'),
              onTap: () => Navigator.of(context).maybePop(),
            ),
          ),
          const SizedBox(height: 4),
          Expanded(
            child: ScanCode(
              data: invitation?.joinUrl,
              codeKey: const ValueKey('join-qr'),
              semanticLabel: lang.t(
                'كود QR للانضمام للغرفة',
                'QR code lel endemam lel oda',
              ),
            ),
          ),
          const SizedBox(height: 8),
          WholeName(
            name: lang.t('امسحوا الـQR بالكاميرا', 'Emsa7o el QR bel camera'),
            centered: true,
            padding: EdgeInsets.zero,
            style: AppText.sans(
              15,
              weight: FontWeight.w800,
              color: AppColors.ink,
              height: 1.2,
            ),
          ),
          const SizedBox(height: 8),
          GameButton(
            height: 46,
            tapHeight: 48,
            radius: 999,
            depth: 4,
            color: AppColors.sun,
            semanticLabel: lang.t(
              'أول مرة؟ إزاي تلعبوا',
              'Awel marra? Ezay tel3abo',
            ),
            onTap: () => showHowToPlay(context),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 2, 8, 5),
              child: WholeName(
                name: lang.t(
                  'أول مرة؟ إزاي تلعبوا',
                  'Awel marra? Ezay tel3abo',
                ),
                centered: true,
                padding: EdgeInsets.zero,
                style: AppText.sans(
                  14,
                  weight: FontWeight.w800,
                  color: AppColors.ink,
                  height: 1.1,
                ),
              ),
            ),
          ),
        ],
      ),
    );

    // Middle: the code, the link, and the game's categories, in the
    // light-bulb frame.
    final code = BulbFrame(
      fill: AppColors.navy,
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: AppColors.brandCream),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
          // The code first: never taller than the panel (shrunk a little if
          // big text needs it); the posters get what's left.
          child: LayoutBuilder(
            builder: (context, box) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: box.maxHeight),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: SizedBox(
                      width: box.maxWidth,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            lang.t('أو ادخلوا بالكود', 'Aw dakhalo el code'),
                            textAlign: TextAlign.center,
                            style: AppText.sans(
                              15,
                              weight: FontWeight.w800,
                              color: AppColors.brandCream,
                            ),
                          ),
                          const SizedBox(height: 6),
                          // The six digits, readable from across the room.
                          Semantics(
                            label: invitation == null
                                ? lang.t('بنجهّز الكود', 'Bengahhez el code')
                                : lang.t(
                                    'كود الغرفة ${invitation.code.split('').join(' ')}',
                                    'Code el oda ${invitation.code.split('').join(' ')}',
                                  ),
                            excludeSemantics: true,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.sun,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  invitation == null
                                      ? '••••••'
                                      : lang.toAr(invitation.code),
                                  key: const ValueKey('join-code-digits'),
                                  textDirection: TextDirection.ltr,
                                  style: AppText.num(
                                    44,
                                    color: AppColors.ink,
                                    height: 1.15,
                                  ).copyWith(letterSpacing: 6),
                                ),
                              ),
                            ),
                          ),
                          if (invitation != null) ...[
                            const SizedBox(height: 6),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                _shortLink(invitation.joinUrl),
                                maxLines: 1,
                                textDirection: TextDirection.ltr,
                                style: AppText.sans(
                                  13,
                                  weight: FontWeight.w800,
                                  color: AppColors.brandCream,
                                ),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Center(child: _CopyLink(url: invitation.joinUrl)),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: _GamePosters(ids: lobby.categoryIds),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    Widget roster(int t) => TeamRoster(
      name: lobby.teamNames[t],
      color: teamColors[t],
      members: lobby.membersOnTeam(t + 1),
      connected: game.connected,
      onRemove: game.busy ? null : (m) => _remove(m),
    );
    final teams = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: LayoutBuilder(
            builder: (context, box) {
              // A card holds its name and one whole player; shorter (a
              // short phone with big text), the two scroll at that height.
              const least = 96.0;
              if ((box.maxHeight - 10) / 2 >= least) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: roster(0)),
                    const SizedBox(height: 10),
                    Expanded(child: roster(1)),
                  ],
                );
              }
              return SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(height: least, child: roster(0)),
                    const SizedBox(height: 10),
                    SizedBox(height: least, child: roster(1)),
                  ],
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppColors.navy,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: WholeName(
                  key: const ValueKey('lobby-status'),
                  name: status,
                  padding: EdgeInsets.zero,
                  style: AppText.sans(
                    AppText.caption,
                    weight: FontWeight.w800,
                    color: AppColors.brandCream,
                    height: 1.3,
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        PlayButton(
          key: const ValueKey('lobby-start'),
          height: 52,
          radius: 18,
          onPressed: lobby.everyoneReady && !game.busy ? game.startGame : null,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(width: 10),
              const Icon(Icons.play_arrow_rounded, size: 26),
              const SizedBox(width: 6),
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    game.busy
                        ? lang.t('ثانية…', 'Sanya…')
                        : lang.t('ابدأ اللعبة', 'Ebda2 el le3ba'),
                    style: AppText.sans(
                      20,
                      weight: FontWeight.w800,
                      height: 1.1,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 16),
            ],
          ),
        ),
      ],
    );

    return GameScaffold(
      backdrop: Backdrop.lobby,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(flex: 5, child: scan),
            const SizedBox(width: 12),
            Expanded(flex: 6, child: code),
            const SizedBox(width: 12),
            // The widest: players' names sit beside their buttons.
            Expanded(flex: 7, child: teams),
          ],
        ),
      ),
    );
  }

  /// The join link without its scheme: "sa7sa7.cc/join/…".
  static String _shortLink(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null || uri.host.isEmpty) return url;
    return '${uri.host}${uri.path}';
  }
}

/// A flat white panel with a navy outline and drop.
class WhitePanel extends StatelessWidget {
  const WhitePanel({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: sheetDecoration(radius: BorderRadius.circular(20)),
    child: DefaultTextStyle.merge(
      style: const TextStyle(color: AppColors.ink),
      child: child,
    ),
  );
}

/// Copies the room's join link, to send in a chat.
class _CopyLink extends StatelessWidget {
  const _CopyLink({required this.url});

  final String url;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Pressable(
      key: const ValueKey('copy-join-link'),
      semanticLabel: lang.t('انسخ اللينك', 'Ensakh el link'),
      onTap: () async {
        await Clipboard.setData(ClipboardData(text: url));
        if (!context.mounted) return;
        showGameNote(
          context,
          lang.t('اتنسخ اللينك', 'Et-nasakh el link'),
          duration: const Duration(seconds: 2),
        );
      },
      // A 48px target around the 32px pill.
      child: SizedBox(
        height: 48,
        child: Center(
          widthFactor: 1,
          child: Container(
            height: 32,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              color: AppColors.brandCream,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.copy, size: 15, color: AppColors.ink),
                const SizedBox(width: 6),
                Flexible(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      lang.t('انسخ اللينك', 'Ensakh el link'),
                      style: AppText.sans(
                        14,
                        weight: FontWeight.w800,
                        color: AppColors.ink,
                        height: 1.1,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The game's six categories as small posters, three to a row.
class _GamePosters extends StatelessWidget {
  const _GamePosters({required this.ids});

  final List<String> ids;

  @override
  Widget build(BuildContext context) {
    final catalog = context.catalog;
    final chosen = [for (final id in ids) ?catalog.byId(id)];
    if (chosen.isEmpty) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, box) {
        const gap = 8.0;
        final rows = (chosen.length / 3).ceil();
        final byHeight = ((box.maxHeight - gap * (rows - 1)) / rows) * 0.8;
        final byWidth = (box.maxWidth - gap * 2) / 3;
        final w = math.min(byHeight, byWidth);
        // Too small to make out (a short phone with big text): none.
        if (w < 16) return const SizedBox.shrink();
        return Center(
          child: Wrap(
            spacing: gap,
            runSpacing: gap,
            alignment: WrapAlignment.center,
            children: [
              for (final (i, c) in chosen.indexed)
                Semantics(
                  label: c.name,
                  child: Container(
                    width: w,
                    height: w / 0.8,
                    decoration: BoxDecoration(
                      border: Border.all(
                        color: coverBorders[toneOf(i)],
                        width: 2,
                      ),
                    ),
                    child: ExcludeSemantics(
                      child: CategoryCover(
                        image: coverOf(c),
                        name: c.name,
                        tone: i,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

/// A team's card in a lobby, as the final design draws it: the whole card
/// in the team's colour, its name in the heading face, then a pill for each
/// player who joined and a dashed one for those still to come. [onJoin] (a
/// player's lobby) makes the card the button that moves them onto it.
class TeamRoster extends StatelessWidget {
  const TeamRoster({
    super.key,
    required this.name,
    required this.color,
    required this.members,
    required this.connected,
    this.mine = false,
    this.onJoin,
    this.meId,
    this.onRemove,
  });

  final String name;
  final Color color;
  final List<Member> members;
  final Set<String> connected;

  /// The player looking at it is on this team.
  final bool mine;
  final VoidCallback? onJoin;
  final String? meId;

  /// The host's lobby: each player gets a button that removes them.
  final ValueChanged<Member>? onRemove;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final card = Container(
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.ink, width: mine ? 5 : 4),
        boxShadow: [inkDrop(mine ? 8 : 6)],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                // A long name shrinks to its line; it's never cut. Big text
                // stops at 30 to leave the players their room.
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 30),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      name,
                      maxLines: 1,
                      style: AppText.display(
                        22,
                        height: 1.2,
                        color: AppColors.inkOn(color),
                      ),
                    ),
                  ),
                ),
              ),
              // How many, when they may not all be in sight.
              if (members.length > 2) ...[
                const SizedBox(width: 6),
                Semantics(
                  label: lang.t(
                    '${lang.toAr(members.length)} لاعبين',
                    '${members.length} la3eebeen',
                  ),
                  excludeSemantics: true,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        LucideIcons600.users,
                        size: 15,
                        color: AppColors.inkOn(color),
                      ),
                      const SizedBox(width: 3),
                      Text(
                        lang.toAr(members.length),
                        style: AppText.sans(
                          14,
                          weight: FontWeight.w800,
                          color: AppColors.inkOn(color),
                          height: 1,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 6),
              ],
              if (onJoin != null || mine)
                Text(
                  mine ? lang.t('فريقك', 'Fare2ak') : lang.t('انضم', 'Endam'),
                  style: AppText.sans(
                    13,
                    weight: FontWeight.w800,
                    color: AppColors.inkOn(color),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Expanded(
            child: LayoutBuilder(
              builder: (context, box) {
                // Every player in sight where it can be: one under the
                // other while each has its full height, else two side by
                // side where the card is wide enough. The host's pills are
                // full 48 taps when there's room.
                const gap = 6.0;
                final n = members.length;
                final tallest = onRemove == null ? 40.0 : 48.0;
                double heightFor(int rows) =>
                    ((box.maxHeight - gap * (rows - 1)) / rows).clamp(
                      math.min(26.0, box.maxHeight),
                      tallest,
                    );
                final pairs =
                    n > 1 && heightFor(n) < tallest && box.maxWidth >= 240;
                final h = heightFor(pairs ? (n / 2).ceil() : n);
                return SingleChildScrollView(
                  child: Wrap(
                    spacing: gap,
                    runSpacing: gap,
                    children: [
                      for (final m in members)
                        SizedBox(
                          width: pairs ? (box.maxWidth - gap) / 2 : null,
                          height: h,
                          child: ConstrainedBox(
                            constraints: BoxConstraints(maxWidth: box.maxWidth),
                            child: _MemberRow(
                              member: m,
                              color: color,
                              online: connected.contains(m.id),
                              me: m.id == meId,
                              height: h,
                              onRemove: m.host || onRemove == null
                                  ? null
                                  : () => onRemove!(m),
                            ),
                          ),
                        ),
                      // The dashed place for the first player; once someone
                      // is in, the card's room goes to the players.
                      if (members.isEmpty)
                        _WaitingPill(
                          label: lang.t(
                            'مستنيين أول لاعب',
                            'Mestanyeen awel la3eb',
                          ),
                        ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
    if (onJoin == null) return card;
    return Semantics(
      button: true,
      selected: mine,
      label: mine
          ? lang.t('فريقك: $name', 'Fare2ak: $name')
          : lang.t('انضم لـ$name', 'Endam le $name'),
      child: GestureDetector(onTap: onJoin, child: card),
    );
  }
}

/// A player as a white pill: their initial (a green ring while their phone
/// is connected), their name, whether they're ready, and the host's way to
/// take them out.
class _MemberRow extends StatelessWidget {
  const _MemberRow({
    required this.member,
    required this.color,
    required this.online,
    required this.me,
    required this.height,
    this.onRemove,
  });

  final Member member;
  final Color color;
  final bool online;
  final bool me;

  /// The pill's height: everything in it fits inside.
  final double height;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final status = member.ready
        ? lang.t('جاهز', 'Gahez')
        : lang.t('مستنيينه', 'Mestanyeeno');
    final name = member.displayName.trim();
    final inner = height - 6;
    final initial = math.min(28.0, inner - 4);
    final mark = math.min(22.0, inner - 6);
    final pill = Container(
      key: ValueKey('member-${member.id}'),
      height: height,
      padding: EdgeInsetsDirectional.only(
        start: 3,
        end: onRemove == null ? 10 : 0,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.ink, width: 3),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Initial, name and status read as one; the remove stays its own.
          Flexible(
            child: MergeSemantics(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Connected (a green ring) or not (grey).
                  Semantics(
                    label: online
                        ? lang.t('متصل', 'Mettasel')
                        : lang.t('مش متصل', 'Mesh mettasel'),
                    child: Container(
                      width: initial,
                      height: initial,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: color,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: online ? AppColors.green : AppColors.unclaimed,
                          width: 3,
                        ),
                      ),
                      child: ExcludeSemantics(
                        child: Text(
                          name.isEmpty
                              ? '?'
                              : name.characters.first.toUpperCase(),
                          style: AppText.sans(
                            initial < 24 ? 11 : 13,
                            weight: FontWeight.w800,
                            color: AppColors.ink,
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Flexible(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: inner - 2),
                      child: WholeName(
                        name: me
                            ? lang.t(
                                '${member.displayName} (إنت)',
                                '${member.displayName} (enta)',
                              )
                            : member.displayName,
                        centered: true,
                        hug: true,
                        padding: EdgeInsets.zero,
                        style: AppText.sans(
                          15,
                          weight: FontWeight.w800,
                          color: AppColors.ink,
                          height: 1.2,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  if (member.host)
                    Text(
                      lang.t('المضيف', 'El host'),
                      style: AppText.sans(
                        AppText.caption,
                        weight: FontWeight.w800,
                        color: AppColors.ink,
                      ),
                    )
                  else
                    Semantics(
                      label: status,
                      excludeSemantics: true,
                      child: Container(
                        key: ValueKey('status-${member.id}'),
                        width: mark,
                        height: mark,
                        decoration: BoxDecoration(
                          color: member.ready
                              ? AppColors.green
                              : AppColors.ink.withValues(alpha: 0.08),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          member.ready
                              ? LucideIcons600.check
                              : LucideIcons.clock,
                          size: 13,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          // The host's way to take a player out: the mark says so, and
          // the whole pill is the tap (it asks first).
          if (onRemove != null)
            Semantics(
              button: true,
              label: lang.t(
                'شيل ${member.displayName}',
                'Sheel ${member.displayName}',
              ),
              onTap: onRemove,
              excludeSemantics: true,
              child: const SizedBox(
                width: 30,
                child: Center(
                  child: Icon(
                    LucideIcons.userX,
                    size: 16,
                    color: AppColors.inkMuted,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
    if (onRemove == null) return pill;
    return GestureDetector(
      key: ValueKey('remove-${member.id}'),
      behavior: HitTestBehavior.opaque,
      excludeFromSemantics: true,
      onTap: onRemove,
      child: pill,
    );
  }
}

/// The dashed pill for the places still to fill.
class _WaitingPill extends StatelessWidget {
  const _WaitingPill({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: const _DashedPill(),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(
          label,
          style: AppText.sans(
            13,
            weight: FontWeight.w800,
            color: AppColors.ink.withValues(alpha: 0.75),
            height: 1.2,
          ),
        ),
      ),
    ),
  );
}

class _DashedPill extends CustomPainter {
  const _DashedPill();

  @override
  void paint(Canvas canvas, Size size) {
    final r = RRect.fromRectAndRadius(
      (Offset.zero & size).deflate(1.5),
      Radius.circular(size.height / 2),
    );
    final paint = Paint()
      ..color = AppColors.ink.withValues(alpha: 0.6)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5;
    for (final metric in (Path()..addRRect(r)).computeMetrics()) {
      for (var d = 0.0; d < metric.length; d += 9) {
        canvas.drawPath(metric.extractPath(d, d + 5), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_DashedPill oldDelegate) => false;
}

/// No lobby to show: still loading it, or the room is gone.
class _Waiting extends StatelessWidget {
  const _Waiting({required this.gone});

  final bool gone;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (gone) ...[
            Text(
              lang.t('الغرفة اتقفلت', 'El oda et2afalet'),
              style: AppText.display(26),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: 220,
              child: GoldButton(
                label: lang.t('الرئيسية', 'El re2eseya'),
                icon: LucideIcons600.house,
                onTap: () => Navigator.of(context).popUntil((r) => r.isFirst),
              ),
            ),
          ] else ...[
            const SizedBox(
              width: 30,
              height: 30,
              child: CircularProgressIndicator(
                strokeWidth: 3,
                color: AppColors.gold,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              lang.t('بنفتح الغرفة…', 'Benfta7 el oda…'),
              style: AppText.display(22),
            ),
          ],
        ],
      ),
    );
  }
}
