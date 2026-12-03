import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../../data/shop.dart';
import '../shared/form_widgets.dart';
import '../shell/link_opener.dart';
import '../../core/ui/motion.dart';

/// The three ways to reach the team (prototype `ContactPage`).
enum ContactTab { support, experience, business }

/// Contact: a problem, feedback, or business/influencers. The support
/// inbox isn't in the backend yet, so sending explains that and points to
/// the social accounts instead of losing the message silently.
class ContactPage extends StatefulWidget {
  const ContactPage({super.key, this.tab = ContactTab.support});

  final ContactTab tab;

  @override
  State<ContactPage> createState() => _ContactPageState();
}

class _ContactPageState extends State<ContactPage> {
  late ContactTab _tab = widget.tab;
  String _reason = 'technical';
  String _kind = 'business';
  int _rating = 0;
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _handle = TextEditingController();
  final _message = TextEditingController();
  String? _error;

  /// The error is about the email: it shows under that row instead of
  /// at the form's foot, under the message.
  bool _emailError = false;

  @override
  void dispose() {
    for (final c in [_name, _email, _handle, _message]) {
      c.dispose();
    }
    super.dispose();
  }

  void _clearError() {
    if (_error != null) setState(() => _error = null);
  }

  void _send() {
    final lang = context.lang;
    String? error;
    var email = false;
    if (_tab == ContactTab.experience) {
      if (_rating == 0 && _message.text.trim().isEmpty) {
        error = lang.t(
          'قيّم التجربة أو اكتب رأيك.',
          'Qayyem el tagroba aw ekteb ra2yak.',
        );
      }
    } else if (!isEmail(_email.text)) {
      email = true;
      error = lang.t(
        'اكتب إيميل صحيح عشان نرد عليك.',
        'Ekteb email sa7 3ashan nerod 3aleek.',
      );
    } else if (_message.text.trim().length < 5) {
      error = lang.t('اكتب رسالتك.', 'Ekteb resaltak.');
    }
    setState(() {
      _error = error;
      _emailError = email;
    });
    if (error != null) return;
    showNoticeSheet(
      context,
      icon: LucideIcons600.mail,
      title: lang.t('الإرسال جاي قريب', 'El ersal gay 2orayeb'),
      message: lang.t(
        'صندوق الرسايل بتاع فريق صح صح لسه بيتجهز، فرسالتك ما اتبعتتش. لحد ما يشتغل، كلمنا على السوشيال.',
        'Sandoo2 el rasayel bta3 team Sa7Sa7 lessa beyetgahez, fa resaltak mat-ba3atetsh. Le7ad ma yeshtaghal, kalemna 3al social.',
      ),
      actionLabel: Social.instagram.label,
      onAction: () => openExternal(Social.instagram.url),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;

    final topics = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, (tab, label, icon, color)) in [
          (
            ContactTab.support,
            lang.t('عندك مشكلة؟', '3andak moshkela?'),
            LucideIcons600.lifeBuoy,
            AppColors.press,
          ),
          (
            ContactTab.experience,
            lang.t('شاركنا تجربتك', 'Sharekna tagrobtak'),
            LucideIcons600.messageSquareHeart,
            AppColors.cyan,
          ),
          (
            ContactTab.business,
            lang.t('بيزنس ومؤثرين', 'Business w Influencers'),
            LucideIcons600.briefcaseBusiness,
            AppColors.sun,
          ),
        ].indexed) ...[
          if (i > 0) const SizedBox(height: 8),
          _Topic(
            label: label,
            icon: icon,
            color: color,
            selected: _tab == tab,
            onTap: () => setState(() {
              _tab = tab;
              _error = null;
              _emailError = false;
            }),
          ),
        ],
      ],
    );

    final Widget topic = switch (_tab) {
      ContactTab.support => _Labelled(
        label: lang.t('نوع المشكلة', 'No3 el moshkela'),
        child: ChoicePills<String>(
          options: [
            ('technical', lang.t('مشكلة تقنية', 'Moshkela te2neya'), null),
            ('purchase', lang.t('في الشراء', 'Fel shera2'), null),
            ('account', lang.t('في الحساب', 'Fel 7esab'), null),
          ],
          selected: _reason,
          onSelect: (v) => setState(() => _reason = v),
        ),
      ),
      ContactTab.experience => _Labelled(
        label: lang.t('إيه رأيك في صح صح؟', 'Eh ra2yak fe Sa7Sa7?'),
        child: _Rating(
          value: _rating,
          onChanged: (v) => setState(() {
            _rating = v;
            _error = null;
          }),
        ),
      ),
      ContactTab.business => _Labelled(
        label: lang.t('إنت…', 'Enta…'),
        child: ChoicePills<String>(
          options: [
            ('business', lang.t('شركة / مكان', 'Sherka / makan'), null),
            (
              'influencer',
              lang.t('مؤثر / صانع محتوى', 'Influencer / content creator'),
              null,
            ),
          ],
          selected: _kind,
          onSelect: (v) => setState(() => _kind = v),
        ),
      ),
    };

    final send = GameButton(
      key: const ValueKey('contact-send'),
      height: 48,
      radius: 999,
      depth: 4,
      color: AppColors.press,
      onTap: _send,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            lang.t('ابعت', 'Eb3at'),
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
    );

    final name = SahsahField(
      label: lang.t('الاسم', 'El esm'),
      controller: _name,
      maxLength: 60,
      autofillHints: const [AutofillHints.name],
    );
    final email = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SahsahField(
          fieldKey: const ValueKey('contact-email'),
          label: lang.t('الإيميل', 'El email'),
          optional: _tab == ContactTab.experience,
          controller: _email,
          ltr: true,
          keyboardType: TextInputType.emailAddress,
          maxLength: 120,
          autofillHints: const [AutofillHints.email],
          onChanged: (_) => _clearError(),
        ),
        if (_emailError) FormError(_error),
      ],
    );
    final handle = _tab == ContactTab.business
        ? SahsahField(
            label: _kind == 'influencer'
                ? lang.t('حسابك على السوشيال', 'Account el social')
                : lang.t('اسم الشركة', 'Esm el sherka'),
            controller: _handle,
            maxLength: 80,
          )
        : null;
    final message = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SahsahField(
          fieldKey: const ValueKey('contact-message'),
          label: _tab == ContactTab.experience
              ? lang.t('رأيك', 'Ra2yak')
              : lang.t('احكيلنا حصل إيه', 'E7kelna 7asal eh'),
          optional: _tab == ContactTab.experience,
          controller: _message,
          maxLines: 3,
          maxLength: 1000,
          onChanged: (_) => _clearError(),
        ),
        if (!_emailError) FormError(_error),
      ],
    );

    final form = DesignPanel(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: AutofillGroup(
        child: LayoutBuilder(
          builder: (context, box) {
            // Two columns when there's room: who you are beside what
            // happened, with "send" under the message, so the whole form
            // fits on a landscape phone without scrolling.
            if (box.maxWidth >= 380) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  topic,
                  const SizedBox(height: 8),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            name,
                            const SizedBox(height: 8),
                            email,
                            if (handle != null) ...[
                              const SizedBox(height: 8),
                              handle,
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [message, const SizedBox(height: 10), send],
                        ),
                      ),
                    ],
                  ),
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                topic,
                const SizedBox(height: 12),
                name,
                const SizedBox(height: 8),
                email,
                if (handle != null) ...[const SizedBox(height: 8), handle],
                const SizedBox(height: 8),
                message,
                const SizedBox(height: 10),
                send,
              ],
            );
          },
        ),
      ),
    );

    // The way in and, while the inbox isn't open, the accounts that do
    // answer: one column, so the form below the header gets its height.
    final side = DesignPanel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [topics, const SizedBox(height: 14), const _Socials()],
      ),
    );

    return LayoutBuilder(
      builder: (context, box) {
        if (roomForPanels(box)) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(flex: 2, child: side),
              const SizedBox(width: 14),
              Expanded(flex: 3, child: form),
            ],
          );
        }
        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DesignPanel(padding: const EdgeInsets.all(12), child: topics),
            const SizedBox(height: 14),
            form,
            const SizedBox(height: 14),
            const DesignPanel(padding: EdgeInsets.all(12), child: _Socials()),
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

/// One of the three ways in, as a row in the side list: the chosen one
/// is filled in its colour and stands on its drop, the others sit flat
/// on the paper.
class _Topic extends StatelessWidget {
  const _Topic({
    required this.label,
    required this.icon,
    required this.color,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final Color color;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fill = selected ? color : AppColors.brandCream;
    final ink = AppColors.inkOn(fill);
    return Pressable(
      semanticLabel: label,
      selected: selected,
      onTap: onTap,
      child: AnimatedContainer(
        duration: motionFor(context, const Duration(milliseconds: 160)),
        height: 52,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: selected
                ? AppColors.ink
                : AppColors.ink.withValues(alpha: 0.35),
            width: selected ? 3 : 2,
          ),
          boxShadow: selected ? [inkDrop(4)] : null,
        ),
        child: Row(
          children: [
            Icon(icon, size: 20, color: ink),
            const SizedBox(width: 10),
            Expanded(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(
                  label,
                  maxLines: 1,
                  style: AppText.sans(16, weight: FontWeight.w800, color: ink),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Labelled extends StatelessWidget {
  const _Labelled({required this.label, required this.child});

  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(label, style: AppText.sans(13, weight: FontWeight.w700)),
        const SizedBox(height: 8),
        child,
      ],
    );
  }
}

/// Five faces, from unhappy to delighted: line icons in the app's set,
/// in ink, not the phone's emoji.
class _Rating extends StatelessWidget {
  const _Rating({required this.value, required this.onChanged});

  final int value;
  final ValueChanged<int> onChanged;

  static const _faces = [
    LucideIcons600.frown,
    LucideIcons600.meh,
    LucideIcons600.smile,
    LucideIcons600.smilePlus,
    LucideIcons600.laugh,
  ];

  /// What each face says, for screen readers.
  static const _moods = [
    ('وحشة', 'we7sha'),
    ('مش أوي', 'mesh awy'),
    ('حلوة', '7elwa'),
    ('حلوة أوي', '7elwa awy'),
    ('تحفة', 'to7fa'),
  ];

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Row(
      children: [
        for (final (i, face) in _faces.indexed) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: Pressable(
              // "٢ من ٥، مش أوي", not "2/5".
              semanticLabel: lang.t(
                '${lang.toAr(i + 1)} من ٥، ${_moods[i].$1}',
                '${i + 1} men 5, ${_moods[i].$2}',
              ),
              selected: value == i + 1,
              onTap: () => onChanged(i + 1),
              child: AnimatedContainer(
                duration: motionFor(context, const Duration(milliseconds: 160)),
                height: 50,
                alignment: Alignment.center,
                decoration: value == i + 1
                    ? BoxDecoration(
                        color: AppColors.gold,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppColors.ink, width: 2.5),
                        boxShadow: [inkDrop(3)],
                      )
                    : paperDecoration(
                        radius: BorderRadius.circular(14),
                        color: Colors.white,
                        border: 2.5,
                        drop: 0,
                      ),
                child: Icon(face, size: 26, color: AppColors.ink),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// Where to reach the team while the inbox isn't open: the social
/// accounts, each a named link.
class _Socials extends StatelessWidget {
  const _Socials();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          lang.t(
            'لحد ما صندوق الرسايل يشتغل، ابعتلنا هناك.',
            'Le7ad ma sandoo2 el rasayel yeshtaghal, eb3atlena henak.',
          ),
          style: AppText.sans(
            13,
            weight: FontWeight.w700,
            color: AppColors.ink,
            height: 1.35,
          ),
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, box) {
            // Full 48px circles; the gaps give way first on a narrow panel.
            final gap =
                ((box.maxWidth - Social.values.length * 48) /
                        (Social.values.length - 1))
                    .clamp(0.0, 10.0);
            return FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final social in Social.values) ...[
                    if (social != Social.values.first) SizedBox(width: gap),
                    Pressable(
                      semanticLabel: social.label,
                      link: true,
                      onTap: () => openExternal(social.url),
                      child: Container(
                        width: 48,
                        height: 48,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                          border: Border.all(color: AppColors.ink, width: 3),
                        ),
                        child: SocialIcon(
                          social,
                          size: 20,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            );
          },
        ),
      ],
    );
  }
}
