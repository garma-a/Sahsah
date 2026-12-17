import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/api/sahsah_api.dart' show ApiError;
import '../../core/i18n/lang.dart';
import '../../core/session/host_session.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/profile_avatar.dart';
import '../../core/ui/surfaces.dart';
import '../../data/shop.dart';
import '../game/room_route.dart';
import '../game/game_controller.dart';
import '../game/setup_screen.dart';
import '../game/sign_in_sheet.dart';
import '../game/ui/game_ui.dart' show confirmDialog, teamColors;
import '../shared/form_widgets.dart';

/// Account: who's playing above the game to pick up again, and beside
/// them signing in with a WhatsApp code. The code only goes out when the server runs
/// phone sign-in (ADR 0026); in preview mode sending it says it's coming,
/// rather than pretending.
class AccountPage extends StatefulWidget {
  const AccountPage({super.key});

  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  bool _signUp = false;
  String? _error;

  /// The field [_error] is about; the error shows under it.
  _Field? _errorAt;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  void _send() {
    final lang = context.lang;
    String? error;
    _Field? field;
    if (_signUp && _name.text.trim().length < 2) {
      error = lang.t('اكتب اسمك.', 'Ekteb esmak.');
      field = _Field.name;
    } else if (!isEgyptianMobile(_phone.text)) {
      field = _Field.phone;
      error = lang.t(
        'رقم موبايل مصري مش صح. مثال: \u20660120 000 0000\u2069',
        'Raqam mobile masry mesh sa7. Masalan: 0120 000 0000',
      );
    }
    setState(() {
      _error = error;
      _errorAt = field;
    });
    if (error != null) return;
    final session = context.game.session;
    if (session.phoneMode) {
      showSignInSheet(
        context,
        session,
        name: _signUp ? _name.text : null,
        phone: _phone.text,
      );
      return;
    }
    showNoticeSheet(
      context,
      icon: LucideIcons600.messageCircle,
      title: lang.t('تسجيل الدخول جاي قريب', 'Tasgeel el dokhool gay 2orayeb'),
      message: lang.t(
        'الكود على واتساب هيشتغل مع الحسابات في المرحلة الجاية. لحد كده تقدر تلعب كضيف، ولعبتك بتتحفظ على الموبايل ده.',
        'El code 3al WhatsApp hayeshtaghal ma3 el 7esabat fel mar7ala el gaya. Le7ad keda te2dar tel3ab ka deif, w le3betak btet7efez 3al mobile da.',
      ),
      actionLabel: lang.t('العب دلوقتي', 'El3ab delwa2ty'),
      onAction: () {
        if (mounted) openSetup(context);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = context.game.session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => _build(context, session),
    );
  }

  Widget _build(BuildContext context, HostSession session) {
    final lang = context.lang;
    final signedIn = session.phoneMode && session.signedIn;

    final sendCode = GameButton(
      height: 52,
      radius: 999,
      depth: 4,
      color: AppColors.green,
      onTap: _send,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            LucideIcons600.messageCircle,
            size: 19,
            color: AppColors.ink,
          ),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              lang.t('ابعت الكود على واتساب', 'Eb3at el code 3al WhatsApp'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.sans(
                16,
                weight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );

    final signIn = signedIn
        ? DesignPanel(
            footer: GameButton(
              key: const ValueKey('account-sign-out'),
              height: 48,
              radius: 999,
              depth: 4,
              color: Colors.white,
              // Coming back needs a new WhatsApp code: ask first.
              onTap: () async {
                if (await confirmDialog(
                  context,
                  title: lang.t('تخرج من الحساب؟', 'Tekhrog men el 7esab?'),
                  message: lang.t(
                    'عشان ترجع هتحتاج كود جديد على واتساب.',
                    '3ashan terga3 hate7tag code gedeed 3ala WhatsApp.',
                  ),
                  confirm: lang.t('اخرج', 'Okhrog'),
                  destructive: true,
                )) {
                  session.signOut();
                }
              },
              child: Text(
                lang.t('اخرج من الحساب', 'Okhrog men el 7esab'),
                style: AppText.sans(16, weight: FontWeight.w800),
              ),
            ),
            child: _Profile(session: session),
          )
        : DesignPanel(
            footer: sendCode,
            child: AutofillGroup(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SignInTabs(
                    signUp: _signUp,
                    onSelect: (signUp) => setState(() {
                      _signUp = signUp;
                      _error = null;
                      _errorAt = null;
                    }),
                  ),
                  const SizedBox(height: 8),
                  // Why sign in, at a glance: short chips, not a list.
                  Wrap(
                    spacing: 14,
                    runSpacing: 4,
                    children: [
                      for (final (icon, text) in [
                        (
                          LucideIcons.coins,
                          lang.t('رصيدك يفضل معاك', 'Rasidak yefdal ma3ak'),
                        ),
                        (
                          LucideIcons.history,
                          lang.t(
                            'ألعابك تتحفظ على أي موبايل',
                            'Al3abak tet7efez 3ala ay mobile',
                          ),
                        ),
                        (
                          LucideIcons.gift,
                          lang.t(
                            'تستلم هدايا من صحابك',
                            'Testelem hadaya men s7abak',
                          ),
                        ),
                      ])
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(icon, size: 16, color: AppColors.pressDeep),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                text,
                                style: AppText.sans(
                                  14,
                                  weight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, box) {
                      final name = Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          SahsahField(
                            fieldKey: const ValueKey('account-name'),
                            label: lang.t('الاسم', 'El esm'),
                            controller: _name,
                            maxLength: 40,
                            autofillHints: const [AutofillHints.name],
                          ),
                          if (_errorAt == _Field.name) FormError(_error),
                        ],
                      );
                      final phone = Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          SahsahField(
                            fieldKey: const ValueKey('account-phone'),
                            label: lang.t('رقم الموبايل', 'Raqam el mobile'),
                            controller: _phone,
                            hint: '010 000 0000',
                            ltr: true,
                            keyboardType: TextInputType.phone,
                            maxLength: 16,
                            autofillHints: const [
                              AutofillHints.telephoneNumber,
                            ],
                          ),
                          if (_errorAt == _Field.phone) FormError(_error),
                        ],
                      );
                      if (!_signUp) return phone;
                      // Side by side when there's room, so the form and
                      // its button fit without scrolling.
                      if (box.maxWidth >= 300) {
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: name),
                            const SizedBox(width: 12),
                            Expanded(child: phone),
                          ],
                        );
                      }
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [name, const SizedBox(height: 10), phone],
                      );
                    },
                  ),
                ],
              ),
            ),
          );

    const resume = _Resume();
    final who = _Who(
      name: signedIn ? session.displayName : null,
      phone: signedIn ? session.phone : null,
      avatarKey: signedIn ? session.avatarKey : null,
    );

    return LayoutBuilder(
      builder: (context, box) {
        if (roomForPanels(box)) {
          // Who's playing and their game on the start side; signing in,
          // the page's one form, gets the wider end column. No strip on
          // top: the balance is in the header, the game in its panel.
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                flex: 4,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    who,
                    const SizedBox(height: 12),
                    const Expanded(child: resume),
                  ],
                ),
              ),
              const SizedBox(width: 14),
              Expanded(flex: 5, child: signIn),
            ],
          );
        }
        // One column: the form comes first, and the "continue" card only
        // when there is a game or a room to go back to.
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // A guest sees the form first; a player sees who's signed in.
            if (signedIn) ...[who, const SizedBox(height: 12)],
            signIn,
            if (!signedIn) ...[const SizedBox(height: 12), who],
            if (context.game.hasActiveGame || context.game.hasRoom) ...[
              const SizedBox(height: 12),
              resume,
            ],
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

/// Who's playing: a guest (whose games stay on this phone), or the
/// signed-in name and number.
class _Who extends StatelessWidget {
  const _Who({this.name, this.phone, this.avatarKey});

  /// The signed-in player; null for a guest.
  final String? name;
  final String? phone;
  final String? avatarKey;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final guest = phone == null;
    final line = AppText.sans(
      13,
      weight: FontWeight.w700,
      color: AppColors.ink,
    );
    return MergeSemantics(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: sheetDecoration(radius: BorderRadius.circular(22)),
        child: Row(
          children: [
            if (guest)
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppColors.press,
                  border: Border.all(color: AppColors.ink, width: 3),
                ),
                child: const Icon(
                  LucideIcons600.userRound,
                  size: 24,
                  color: Colors.white,
                ),
              )
            else
              ProfileAvatar(avatarKey, size: 52),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name ?? lang.t('ضيف', 'Deif'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.display(
                      20,
                      height: 1.15,
                      color: AppColors.ink,
                    ),
                  ),
                  Text(
                    phone ?? lang.t('إنت بتلعب كضيف', 'Enta betel3ab ka deif'),
                    textDirection: guest ? null : TextDirection.ltr,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: line,
                  ),
                  Text(
                    guest
                        ? lang.t(
                            'ألعابك محفوظة على الموبايل ده',
                            'Al3abak ma7foza 3al mobile da',
                          )
                        : lang.t(
                            'ألعابك محفوظة على حسابك',
                            'Al3abak ma7foza 3ala 7esabak',
                          ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: line.copyWith(
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink.withValues(alpha: 0.7),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The signed-in account's name and picture, saved to the account
/// (`PATCH /v1/accounts/me`), so the website shows them too.
class _Profile extends StatefulWidget {
  const _Profile({required this.session});

  final HostSession session;

  @override
  State<_Profile> createState() => _ProfileState();
}

class _ProfileState extends State<_Profile> {
  late final _name = TextEditingController(text: widget.session.displayName);
  late String? _avatar = widget.session.avatarKey;
  bool _saving = false;
  bool _saved = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  bool get _changed =>
      _name.text.trim() != widget.session.displayName ||
      _avatar != widget.session.avatarKey;

  void _edited() => setState(() {
    _saved = false;
    _error = null;
  });

  Future<void> _save() async {
    final lang = context.lang;
    final name = _name.text.trim();
    if (name.length < 2) {
      return setState(() => _error = lang.t('اكتب اسمك.', 'Ekteb esmak.'));
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.session.updateProfile(displayName: name, avatarKey: _avatar);
      if (mounted) setState(() => _saved = true);
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.message(lang));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final save = GameButton(
      key: const ValueKey('profile-save'),
      height: 48,
      radius: 999,
      depth: 4,
      color: AppColors.green,
      onTap: _saving || !_changed ? null : _save,
      // "Saving…" in Franco with big text shrinks rather than spills.
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(
          _saving ? lang.t('بيتحفظ…', 'Beyet7efez…') : lang.t('احفظ', 'E7faz'),
          maxLines: 1,
          style: AppText.sans(
            16,
            weight: FontWeight.w800,
            color: AppColors.ink,
          ),
        ),
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: SahsahField(
                fieldKey: const ValueKey('profile-name'),
                label: lang.t('اسمك', 'Esmak'),
                controller: _name,
                maxLength: 40,
                autofillHints: const [AutofillHints.name],
                onChanged: (_) => _edited(),
              ),
            ),
            const SizedBox(width: 10),
            SizedBox(width: 120, child: save),
          ],
        ),
        if (_error != null)
          FormError(_error)
        else if (_saved && !_changed)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Semantics(
              liveRegion: true,
              child: Text(
                lang.t('اتحفظ.', 'Et7afaz.'),
                style: AppText.sans(
                  14,
                  weight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
            ),
          ),
        const SizedBox(height: 10),
        Text(
          lang.t('صورتك', 'Sortak'),
          style: AppText.sans(13, weight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final MapEntry(key: key, value: (ar, franco, _))
                in profileAvatars.entries)
              Pressable(
                semanticLabel: lang.t(ar, franco),
                selected: _avatar == key,
                onTap: () {
                  _avatar = key;
                  _edited();
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 140),
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: _avatar == key ? AppColors.gold : Colors.transparent,
                    border: Border.all(
                      color: _avatar == key
                          ? AppColors.ink
                          : Colors.transparent,
                      width: 2.5,
                    ),
                  ),
                  child: ProfileAvatar(key, size: 40),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// "Pick up where you stopped": the game saved on this phone, or an empty
/// state with a play button.
class _Resume extends StatelessWidget {
  const _Resume();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final controller = context.game;
    final game = controller.hasActiveGame ? controller.game : null;
    // A room with no game running: the same words as home, not "no game".
    final room = game == null && controller.hasRoom;
    final over = controller.isHost && (controller.game?.finished ?? false);

    // Dark and loud only with a game to go back to; empty, it's paper.
    final empty = game == null;
    final ink = empty ? AppColors.ink : Colors.white;
    return DesignPanel(
      color: empty ? Colors.white : AppColors.navy,
      border: empty ? AppColors.ink : AppColors.cyan,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            lang.t('كمّل من مكان ما وقفت', 'Kammel men makan ma we2eft'),
            style: AppText.sans(18, weight: FontWeight.w800, color: ink),
          ),
          const SizedBox(height: 12),
          if (game == null)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: AppColors.ink.withValues(alpha: 0.2),
                  width: 2,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      !room
                          ? lang.t(
                              'مفيش لعبة شغالة. أول لعبة هتظهر هنا.',
                              'Mafeesh le3ba shaghala. Awel le3ba hatezhar hena.',
                            )
                          : over
                          ? lang.t('اللعبة خلصت.', 'El le3ba khelset.')
                          : controller.isGuest
                          ? lang.t('إنت لاعب في غرفة.', 'Enta la3eb fe oda.')
                          : lang.t(
                              'الغرفة مستنية اللاعبين.',
                              'El oda mestanya el la3eebeen.',
                            ),
                      style: AppText.sans(
                        15,
                        weight: FontWeight.w600,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  SizedBox(
                    width: 120,
                    child: GameButton(
                      height: 48,
                      radius: 999,
                      depth: 4,
                      color: AppColors.press,
                      onTap: room
                          ? () => openHeldRoom(context)
                          : () => openSetup(context),
                      child: Text(
                        !room
                            ? lang.t('العب', 'El3ab')
                            : over
                            ? lang.t('النتيجة', 'El nateega')
                            : lang.t('ارجع', 'Erga3'),
                        style: AppText.sans(
                          17,
                          weight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            )
          else
            _GameCard(game: game),
        ],
      ),
    );
  }
}

/// The saved game: both teams with their scores, how far it got, and
/// "continue".
class _GameCard extends StatelessWidget {
  const _GameCard({required this.game});

  final Game game;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;

    Widget team(int t) => Container(
      decoration: BoxDecoration(
        color: AppColors.brandCream,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.ink, width: 3),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            color: teamColors[t],
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
            // Shrinks rather than cuts: "El Fara3na" was "El Fara3…".
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text(
                game.teamNames[t],
                maxLines: 1,
                style: AppText.display(17, height: 1.3, color: AppColors.ink),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: Text(
                lang.count(game.scores[t]),
                textDirection: TextDirection.ltr,
                style: AppText.num(24, color: AppColors.ink, height: 1.2),
              ),
            ),
          ),
        ],
      ),
    );

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.25),
          width: 2,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: team(0)),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Text(
                  lang.t('ضد', 'vs'),
                  style: AppText.sans(
                    14,
                    weight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
              ),
              Expanded(child: team(1)),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: Text(
                  game.resolvedCount == 0
                      ? lang.t(
                          'لسه ما بدأناش، ${lang.toAr(game.totalQuestions)} سؤال',
                          'Lessa ma bada2nash, ${game.totalQuestions} so2al',
                        )
                      : lang.t(
                          'سؤال ${lang.toAr(game.resolvedCount)} من ${lang.toAr(game.totalQuestions)}',
                          'So2al ${game.resolvedCount} men ${game.totalQuestions}',
                        ),
                  style: AppText.sans(
                    14,
                    weight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ),
              SizedBox(
                width: 150,
                child: GameButton(
                  key: const ValueKey('account-resume'),
                  height: 48,
                  radius: 999,
                  depth: 4,
                  color: AppColors.press,
                  onTap: () => openHeldRoom(context),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        lang.t('كمّل', 'Kammel'),
                        style: AppText.sans(
                          17,
                          weight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Icon(
                        lang.ar
                            ? LucideIcons.arrowLeft
                            : LucideIcons.arrowRight,
                        size: 18,
                        color: Colors.white,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// The sign-in form's fields, for placing an error under its own field.
enum _Field { name, phone }
