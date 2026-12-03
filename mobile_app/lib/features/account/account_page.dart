import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/session/host_session.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/surfaces.dart';
import '../../data/shop.dart';
import '../game/room_route.dart';
import '../game/game_controller.dart';
import '../game/setup_screen.dart';
import '../game/sign_in_sheet.dart';
import '../game/ui/game_ui.dart' show teamColors;
import '../shared/form_widgets.dart';

/// Account, as the final design lays it out: who's playing over a strip
/// of what this phone knows, the game to pick up again, and signing in
/// with a WhatsApp code. The code only goes out when the server runs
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
    if (_name.text.trim().length < 2) {
      error = lang.t('اكتب اسمك.', 'Ekteb esmak.');
      field = _Field.name;
    } else if (!isEgyptianMobile(_phone.text)) {
      field = _Field.phone;
      error = lang.t(
        'رقم موبايل مصري مش صح. مثال: ٠١٢٠ ٠٠٠ ٠٠٠٠',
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
      showSignInSheet(context, session, name: _name.text, phone: _phone.text);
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
              onTap: session.signOut,
              child: Text(
                lang.t('اخرج من الحساب', 'Okhrog men el 7esab'),
                style: AppText.sans(16, weight: FontWeight.w800),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  lang.t('إنت مسجّل', 'Enta msagel'),
                  style: AppText.display(22, height: 1.2, color: AppColors.ink),
                ),
                const SizedBox(height: 8),
                Text(
                  lang.t(
                    'ألعابك على الحساب ده بتفضل معاك على أي موبايل تسجّل منه.',
                    'Al3abak 3al 7esab da betefdal ma3ak 3ala ay mobile tesagel meno.',
                  ),
                  style: AppText.sans(14, weight: FontWeight.w600),
                ),
              ],
            ),
          )
        : DesignPanel(
            footer: sendCode,
            child: AutofillGroup(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    lang.t('سجّل دخولك', 'Sagel dokhoolak'),
                    style: AppText.display(
                      22,
                      height: 1.2,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 8),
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
                    Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Row(
                        children: [
                          Icon(icon, size: 16, color: AppColors.pressDeep),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              text,
                              style: AppText.sans(14, weight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 10),
                  SahsahField(
                    fieldKey: const ValueKey('account-name'),
                    label: lang.t('الاسم', 'El esm'),
                    controller: _name,
                    maxLength: 40,
                    autofillHints: const [AutofillHints.name],
                  ),
                  if (_errorAt == _Field.name) FormError(_error),
                  const SizedBox(height: 10),
                  SahsahField(
                    fieldKey: const ValueKey('account-phone'),
                    label: lang.t('رقم الموبايل', 'Raqam el mobile'),
                    controller: _phone,
                    hint: '010 000 0000',
                    ltr: true,
                    keyboardType: TextInputType.phone,
                    maxLength: 16,
                    autofillHints: const [AutofillHints.telephoneNumber],
                  ),
                  if (_errorAt == _Field.phone) FormError(_error),
                ],
              ),
            ),
          );

    const resume = _Resume();
    final strip = _Strip(
      name: signedIn ? session.displayName : null,
      phone: signedIn ? session.phone : null,
    );

    return LayoutBuilder(
      builder: (context, box) {
        if (roomForPanels(box)) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              strip,
              const SizedBox(height: 12),
              Expanded(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Expanded(flex: 5, child: resume),
                    const SizedBox(width: 14),
                    Expanded(flex: 4, child: signIn),
                  ],
                ),
              ),
            ],
          );
        }
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            strip,
            const SizedBox(height: 12),
            resume,
            const SizedBox(height: 12),
            signIn,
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

/// Who's playing, and what this phone knows: the balance (free while the
/// shop is closed), the game in progress, and where games are kept.
class _Strip extends StatelessWidget {
  const _Strip({this.name, this.phone});

  /// The signed-in player; null for a guest.
  final String? name;
  final String? phone;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final controller = context.game;
    final game = controller.hasActiveGame ? controller.game : null;

    final who = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: AppColors.press,
            border: Border.all(color: AppColors.ink, width: 4),
          ),
          child: const Icon(
            LucideIcons600.userRound,
            size: 28,
            color: Colors.white,
          ),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name ?? lang.t('ضيف', 'Deif'),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.display(22, height: 1.15, color: AppColors.ink),
              ),
              // Shrinks to fit under large text rather than losing words
              // ("إنت بتلعب كض…").
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(
                  phone ?? lang.t('إنت بتلعب كضيف', 'Enta betel3ab ka deif'),
                  textDirection: phone == null ? null : TextDirection.ltr,
                  maxLines: 1,
                  style: AppText.sans(13, weight: FontWeight.w700),
                ),
              ),
            ],
          ),
        ),
      ],
    );

    final tiles = [
      _Tile(
        color: AppColors.sun,
        label: lang.t('رصيدك', 'Rasidak'),
        value: lang.t('اللعب مجاني', 'El le3b magany'),
        icon: LucideIcons600.partyPopper,
      ),
      _Tile(
        color: AppColors.cyan,
        label: lang.t('اللعبة الشغالة', 'El le3ba el shaghala'),
        value: game == null
            ? lang.t('مفيش', 'Mafeesh')
            : lang.t(
                '${lang.toAr(game.resolvedCount)} من ${lang.toAr(game.totalQuestions)}',
                '${game.resolvedCount} men ${game.totalQuestions}',
              ),
        icon: LucideIcons600.gamepad2,
      ),
      _Tile(
        color: AppColors.green,
        label: lang.t('ألعابك محفوظة', 'Al3abak ma7foza'),
        value: lang.t('على الموبايل ده', '3al mobile da'),
        icon: LucideIcons600.smartphone,
      ),
    ];

    return Container(
      padding: const EdgeInsets.all(8),
      decoration: sheetDecoration(radius: BorderRadius.circular(22)),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: AppColors.ink),
        child: LayoutBuilder(
          builder: (context, box) {
            if (box.maxWidth < 620) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  who,
                  for (final tile in tiles) ...[
                    const SizedBox(height: 8),
                    SizedBox(height: 64, child: tile),
                  ],
                ],
              );
            }
            return SizedBox(
              height: 58,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Flexible(flex: 3, child: Center(child: who)),
                  for (final tile in tiles) ...[
                    const SizedBox(width: 10),
                    Expanded(flex: 3, child: tile),
                  ],
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.color,
    required this.label,
    required this.value,
    required this.icon,
  });

  final Color color;
  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return MergeSemantics(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.ink, width: 3),
        ),
        child: Row(
          children: [
            Expanded(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      label,
                      style: AppText.sans(
                        13,
                        weight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                    Text(
                      value,
                      style: AppText.sans(
                        20,
                        weight: FontWeight.w800,
                        color: AppColors.ink,
                        height: 1.2,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Icon(icon, size: 24, color: AppColors.ink),
          ],
        ),
      ),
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

    return DesignPanel(
      color: AppColors.navy,
      border: AppColors.cyan,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            lang.t('كمّل من مكان ما وقفت', 'Kammel men makan ma we2eft'),
            style: AppText.sans(
              18,
              weight: FontWeight.w800,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 12),
          if (game == null)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: Colors.white.withValues(alpha: 0.25),
                  width: 2,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      lang.t(
                        'مفيش لعبة شغالة. أول لعبة هتظهر هنا.',
                        'Mafeesh le3ba shaghala. Awel le3ba hatezhar hena.',
                      ),
                      style: AppText.sans(
                        15,
                        weight: FontWeight.w600,
                        color: Colors.white,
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
                      onTap: () => openSetup(context),
                      child: Text(
                        lang.t('العب', 'El3ab'),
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
    String said(int score) => score == 0 && lang.ar ? 'صفر' : lang.toAr(score);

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
            child: Text(
              game.teamNames[t],
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.display(17, height: 1.3, color: AppColors.ink),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: Text(
                said(game.scores[t]),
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
                  lang.t(
                    'سؤال ${game.resolvedCount == 0 ? 'صفر' : lang.toAr(game.resolvedCount)} من ${lang.toAr(game.totalQuestions)}',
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
