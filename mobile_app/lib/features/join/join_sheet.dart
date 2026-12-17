import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/backdrops.dart';
import '../../core/ui/surfaces.dart';
import '../../core/ui/motion.dart';
import '../../core/api/game_wire.dart';
import '../../core/api/problems.dart';
import '../../core/api/sahsah_api.dart';
import '../../core/ui/game_button.dart';
import '../game/game_controller.dart';
import '../game/guest_room_screen.dart';
import '../game/ui/game_ui.dart'
    show GameScaffold, RoundIconButton, confirmDialog, teamColors;
import '../shared/form_widgets.dart';
import '../shell/header.dart' show LangToggle;
import '../shell/hud.dart' show PillBar;
import 'scan_screen.dart';

/// Opens the "join with code" screen guests use to enter a room.
Future<void> showJoinSheet(BuildContext context) {
  return Navigator.of(
    context,
  ).push(MaterialPageRoute<void>(builder: (_) => const JoinSheet()));
}

/// Joining someone's room from this phone: the six-digit code from the
/// host's screen, then a name and a team. The seat proof stays on this
/// phone (see `CONTEXT.md`: Invitation code).
class JoinSheet extends StatefulWidget {
  const JoinSheet({super.key});

  static const codeLength = 6;

  @override
  State<JoinSheet> createState() => _JoinSheetState();
}

class _JoinSheetState extends State<JoinSheet> {
  final _code = TextEditingController();
  final _name = TextEditingController();
  final _focus = FocusNode();

  /// Keeps the field, and so the keyboard, while the page makes room for it.
  final _boxes = GlobalKey();
  final _said = GlobalKey();
  String? _message;
  bool _busy = false;

  /// The room the code opens; null while entering the code.
  InvitationPreview? _room;
  int? _team;

  bool _named = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // The host's name on this phone, once, as a start.
    if (!_named) {
      _named = true;
      _name.text = context.game.session.displayName ?? '';
    }
  }

  @override
  void dispose() {
    _code.dispose();
    _name.dispose();
    _focus.dispose();
    super.dispose();
  }

  bool get _complete => _code.text.length == JoinSheet.codeLength;

  /// The code is checked first: a wrong or full room says so before the
  /// player types a name.
  Future<void> _check() async {
    final lang = context.lang;
    final code = _code.text;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final room = await context.game.preview(code);
      if (!mounted || _code.text != code) return;
      setState(() {
        if (room.joinable) {
          _room = room;
        } else {
          _message = room.awaitingLobby
              ? joinLobbyProblem(lang)
              : room.paused
              ? lang.t(
                  'السيرفر مش بيستقبل لاعبين جداد دلوقتي. جرّب تاني كمان شوية.',
                  'El server mesh besta2bel la3eebeen gdad delwa2ty. Garrab tany kaman shewaya.',
                )
              : room.availableSeats == 0
              ? lang.t(
                  'الغرفة اتملت. بتاخد ٥ لاعبين غير المضيف.',
                  'El oda etmalet. Betakhod 5 la3eebeen gheir el host.',
                )
              : lang.t(
                  'الغرفة دي مش بتستقبل لاعبين دلوقتي.',
                  'El oda di mesh betesta2bel la3eebeen delwa2ty.',
                );
        }
      });
    } on ApiError catch (e) {
      if (mounted && _code.text == code) {
        setState(() => _message = e.message(lang));
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        // Changed while it was being checked: the new code is the one to check.
        if (_code.text != code && _complete) unawaited(_check());
        if (_message != null) _keepInSight();
      }
    }
  }

  Future<void> _join() async {
    final lang = context.lang;
    final game = context.game;
    final navigator = Navigator.of(context);
    final name = _name.text.trim();
    if (name.isEmpty || _team == null) {
      setState(
        () => _message = name.isEmpty
            ? lang.t('اكتب اسمك الأول.', 'Ekteb esmak el awel.')
            : lang.t('اختار فريقك.', 'Ekhtar fare2ak.'),
      );
      return;
    }
    // Joining closes the room this phone hosts, for everybody in it.
    if (game.isHost && !(game.game?.finished ?? false)) {
      final ok = await confirmDialog(
        context,
        title: lang.t('تقفل غرفتك؟', 'Te2fel odtak?'),
        message: lang.t(
          'إنت فاتح غرفة دلوقتي. لو دخلت دي، غرفتك هتتقفل عند كل اللي فيها.',
          'Enta fate7 oda delwa2ty. Law dakhalt di, odtak hatet2efel 3and kol elly feeha.',
        ),
        confirm: lang.t('اقفلها وادخل', 'E2felha w odkhol'),
        cancel: lang.t('خليها', 'Khaleeha'),
        destructive: true,
      );
      if (!ok || !mounted) return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await game.join(code: _code.text, name: name, team: _team!);
      if (!mounted) return;
      navigator.pushReplacement(
        MaterialPageRoute(builder: (_) => const GuestRoomScreen()),
      );
    } on ApiError catch (e) {
      if (mounted) {
        setState(
          () => _message = e.code == 'LOBBY_NOT_OPEN'
              ? joinLobbyProblem(lang)
              : e.message(lang),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Seen on the smallest phones: over the keyboard only the boxes fit, so
  /// what the server said fell under it. Then the keyboard goes, and the
  /// whole sheet (the message and its button) comes back.
  void _keepInSight() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final box = _said.currentContext?.findRenderObject() as RenderBox?;
      if (!mounted || box == null || !box.attached) return;
      final media = MediaQuery.of(context);
      final bottom = box.localToGlobal(Offset(0, box.size.height)).dy;
      if (bottom > media.size.height - media.viewInsets.bottom) {
        _focus.unfocus();
      }
    });
  }

  /// The camera reads the host's QR; its code fills the boxes and is
  /// checked at once.
  Future<void> _scan() async {
    final code = await JoinScanner.scan(context);
    if (code == null || !mounted) return;
    _code.text = code;
    setState(() => _message = null);
    await _check();
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final room = _room;
    // A landscape keyboard leaves a strip of the page: only the boxes, the
    // way back, and what the server says stay in it.
    final media = MediaQuery.of(context);
    final tight =
        room == null &&
        media.viewInsets.bottom > 0 &&
        media.size.height - media.viewInsets.bottom < 360;
    final heading = AppText.display(22, height: 1.2, color: AppColors.ink);
    final hint = AppText.sans(
      14,
      weight: FontWeight.w600,
      color: AppColors.inkMuted,
    );
    final label = AppText.sans(
      15,
      weight: FontWeight.w800,
      color: AppColors.ink,
    );

    final Widget body;
    if (room == null) {
      body = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (!tight) ...[
            Text(
              lang.t('ادخل اللعبة بالكود', 'Odkhol el le3ba bel code'),
              style: heading,
            ),
            const SizedBox(height: 4),
            Text(
              lang.t(
                'الكود ٦ أرقام على شاشة المضيف.',
                'El code 6 arqam 3ala shashet el host.',
              ),
              style: hint,
            ),
            const SizedBox(height: 14),
            Text(lang.t('كود الغرفة', 'Code el oda'), style: label),
            const SizedBox(height: 8),
          ],
          Row(
            children: [
              if (tight) ...[
                RoundIconButton(
                  icon: lang.ar
                      ? LucideIcons.arrowRight
                      : LucideIcons.arrowLeft,
                  label: lang.t('رجوع', 'Rogoo3'),
                  onTap: () => Navigator.of(context).maybePop(),
                ),
                const SizedBox(width: 8),
              ],
              Expanded(
                child: _CodeBoxes(
                  key: _boxes,
                  controller: _code,
                  focusNode: _focus,
                  // The sixth digit checks it: the keyboard can cover the
                  // button, and an iPhone's number pad has no "go".
                  onChanged: () {
                    setState(() => _message = null);
                    if (_complete && !_busy) _check();
                  },
                  onSubmitted: _complete && !_busy ? _check : null,
                ),
              ),
              const SizedBox(width: 12),
              Pressable(
                semanticLabel: lang.t(
                  'امسح الـQR بالكاميرا',
                  'Emsa7 el QR bel camera',
                ),
                onTap: _scan,
                child: Container(
                  width: 60,
                  height: 60,
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  decoration: BoxDecoration(
                    color: AppColors.sun,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.ink, width: 3),
                    boxShadow: [inkDrop(4)],
                  ),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Column(
                      children: [
                        const Icon(
                          LucideIcons.scanLine,
                          size: 24,
                          color: AppColors.ink,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          lang.t('كاميرا', 'Camera'),
                          style: AppText.sans(
                            13,
                            weight: FontWeight.w800,
                            color: AppColors.ink,
                            height: 1.2,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
          if (_message != null) _Message(_message!, key: _said),
          // Over the keyboard, what the server said takes the button's place
          // (both don't fit; the button was half hidden). The sixth digit
          // checks the code anyway, and any digit brings the button back.
          if (!tight || _message == null) ...[
            SizedBox(height: tight ? 10 : 18),
            PlayButton(
              height: 56,
              radius: 18,
              onPressed: _complete && !_busy ? _check : null,
              // No colour here: the button dims the label when disabled.
              child: Text(
                _busy
                    ? lang.t('ثانية…', 'Sanya…')
                    : lang.t('ادخل اللعبة', 'Edkhol el le3ba'),
                style: AppText.sans(20, weight: FontWeight.w800, height: 1.1),
              ),
            ),
          ],
        ],
      );
    } else {
      body = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(lang.t('لقينا الغرفة', 'La2eena el oda'), style: heading),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  room.gameInProgress
                      ? lang.t(
                          'اللعبة شغالة، هتدخل على طول',
                          'El le3ba shaghala, hatodkhol 3ala tool',
                        )
                      : lang.t(
                          'في ${lang.toAr(room.availableSeats)} أماكن فاضية',
                          'Fe ${room.availableSeats} amaken fadya',
                        ),
                  maxLines: room.gameInProgress ? null : 1,
                  overflow: room.gameInProgress ? null : TextOverflow.ellipsis,
                  style: hint,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SahsahField(
            fieldKey: const ValueKey('join-name'),
            label: lang.t('اسمك في اللعبة', 'Esmak fel le3ba'),
            hint: lang.t('اكتب اسمك', 'Ekteb esmak'),
            controller: _name,
            maxLength: 80,
            autofillHints: const [AutofillHints.nickname],
            textInputAction: TextInputAction.done,
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              for (var t = 0; t < 2; t++) ...[
                if (t > 0) const SizedBox(width: 10),
                Expanded(
                  child: GameButton(
                    key: ValueKey('join-team-$t'),
                    height: 56,
                    radius: 16,
                    depth: _team == t ? 6 : 3,
                    color: _team == t ? teamColors[t] : Colors.white,
                    borderColor: AppColors.ink,
                    semanticLabel: room.teamNames[t],
                    onTap: () => setState(() {
                      _team = t;
                      _message = null;
                    }),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (_team == t) ...[
                          const Icon(
                            LucideIcons600.check,
                            size: 18,
                            color: AppColors.ink,
                          ),
                          const SizedBox(width: 6),
                        ],
                        Flexible(
                          child: Text(
                            room.teamNames[t],
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.display(
                              20,
                              height: 1.2,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
          if (_message != null) _Message(_message!),
          const SizedBox(height: 14),
          PlayButton(
            key: const ValueKey('join-go'),
            height: 56,
            radius: 18,
            onPressed: _busy ? null : _join,
            child: Text(
              _busy ? lang.t('ثانية…', 'Sanya…') : lang.t('يلا', 'Yalla'),
              style: AppText.sans(20, weight: FontWeight.w800, height: 1.1),
            ),
          ),
        ],
      );
    }

    return GameScaffold(
      backdrop: Backdrop.join,
      child: Padding(
        padding: tight
            ? const EdgeInsets.fromLTRB(16, 4, 16, 0)
            : const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!tight) ...[
              PillBar(
                title: lang.t('خش اللعبة', 'Khosh el le3ba'),
                onBack: () => Navigator.of(context).maybePop(),
                trailing: const [LangToggle()],
              ),
              const SizedBox(height: 14),
            ],
            Expanded(
              child: Center(
                // Scrolls when the keyboard leaves little room.
                child: SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 560),
                    child: Container(
                      padding: tight
                          ? const EdgeInsets.fromLTRB(12, 8, 12, 12)
                          : const EdgeInsets.fromLTRB(20, 14, 20, 18),
                      decoration: sheetDecoration(
                        radius: BorderRadius.circular(22),
                      ),
                      child: DefaultTextStyle.merge(
                        style: const TextStyle(color: AppColors.ink),
                        child: body,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// What the server said about the code, or what's missing.
class _Message extends StatelessWidget {
  const _Message(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        liveRegion: true,
        child: Text(
          text,
          textAlign: TextAlign.center,
          style: AppText.sans(
            14,
            weight: FontWeight.w800,
            color: AppColors.errorOnPaper,
          ),
        ),
      ),
    );
  }
}

/// Six boxes driven by one hidden numeric field, so typing, deleting and
/// pasting a whole code all work naturally.
class _CodeBoxes extends StatelessWidget {
  const _CodeBoxes({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.onChanged,
    required this.onSubmitted,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final VoidCallback onChanged;
  final VoidCallback? onSubmitted;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return GestureDetector(
      onTap: focusNode.requestFocus,
      child: Stack(
        children: [
          // Invisible field that owns the keyboard and the text.
          Opacity(
            opacity: 0,
            child: SizedBox(
              height: 64,
              child: TextField(
                key: const ValueKey('join-code'),
                controller: controller,
                focusNode: focusNode,
                autofocus: true,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.go,
                showCursor: false,
                enableInteractiveSelection: false,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(JoinSheet.codeLength),
                ],
                onChanged: (_) => onChanged(),
                onSubmitted: (_) => onSubmitted?.call(),
                decoration: const InputDecoration(border: InputBorder.none),
              ),
            ),
          ),
          // Codes read left to right, as on the host screen.
          Directionality(
            textDirection: TextDirection.ltr,
            child: ListenableBuilder(
              listenable: Listenable.merge([controller, focusNode]),
              builder: (context, _) {
                final text = controller.text;
                return Semantics(
                  label: lang.t('كود اللعبة', 'Code el le3ba'),
                  value: text,
                  child: Row(
                    children: [
                      for (var i = 0; i < JoinSheet.codeLength; i++) ...[
                        if (i > 0) SizedBox(width: i == 3 ? 14 : 8),
                        Expanded(
                          child: _Box(
                            // The host's room shows Arabic digits in Arabic.
                            digit: i < text.length ? lang.toAr(text[i]) : '',
                            active:
                                focusNode.hasFocus &&
                                (i == text.length ||
                                    (i == JoinSheet.codeLength - 1 &&
                                        text.length == JoinSheet.codeLength)),
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _Box extends StatelessWidget {
  const _Box({required this.digit, required this.active});

  final String digit;
  final bool active;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: motionFor(context, const Duration(milliseconds: 140)),
      height: 60,
      alignment: Alignment.center,
      // The design's boxes: white with a navy outline and drop; the next
      // one to fill is outlined in red.
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          width: 3,
          color: active ? AppColors.press : AppColors.ink,
        ),
        boxShadow: [inkDrop(4)],
      ),
      child: Text(
        digit,
        style: AppText.num(28, color: AppColors.ink, height: 1),
      ),
    );
  }
}
