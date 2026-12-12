import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/api/sahsah_api.dart' show ApiError;
import '../../core/api/wire.dart' show ContactBusinessKind, ContactSupportReason;
import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../../data/shop.dart';
import '../game/game_controller.dart';
import '../shared/form_widgets.dart';
import '../shell/link_opener.dart';
import '../../core/ui/motion.dart';

/// The three ways to reach the team (prototype `ContactPage`).
enum ContactTab { support, experience, business }

/// The form rows an error can sit under.
enum _Row { email, phone }

/// Contact: a problem, feedback, or business/influencers, sent to the
/// team's inbox (`POST /v1/contact`), which staff read in the dashboard.
class ContactPage extends StatefulWidget {
  const ContactPage({super.key, this.tab = ContactTab.support});

  final ContactTab tab;

  @override
  State<ContactPage> createState() => _ContactPageState();
}

class _ContactPageState extends State<ContactPage> {
  late ContactTab _tab = widget.tab;
  ContactSupportReason _reason = ContactSupportReason.technical;
  ContactBusinessKind _kind = ContactBusinessKind.business;
  int _rating = 0;
  final _name = TextEditingController();
  final _email = TextEditingController();
  // Signed in: the number they signed in with, which they can change or
  // clear. First read in build, where the session can be looked up.
  late final _phone = TextEditingController(
    text: switch (context.game.session.phone) {
      final p? => '0${normalizeEgyptianMobile(p)}',
      null => '',
    },
  );
  final _handle = TextEditingController();
  final _message = TextEditingController();
  String? _error;

  /// A message is on its way: the button waits rather than sending twice.
  bool _sending = false;

  /// The row the error is about: it shows under that row; null puts it
  /// at the form's foot, under the message.
  _Row? _errorAt;

  @override
  void dispose() {
    for (final c in [_name, _email, _phone, _handle, _message]) {
      c.dispose();
    }
    super.dispose();
  }

  void _clearError() {
    if (_error != null) setState(() => _error = null);
  }

  Future<void> _send() async {
    if (_sending) return;
    final lang = context.lang;
    final name = _name.text.trim();
    final email = _email.text.trim();
    final message = _message.text.trim();
    final handle = _handle.text.trim();
    final phone = _phone.text.trim();
    final badPhone = lang.t(
      'رقم موبايل مصري مش صح. مثال: \u20660120 000 0000\u2069',
      'Raqam mobile masry mesh sa7. Masalan: 0120 000 0000',
    );
    String? error;
    _Row? errorAt;
    if (_tab == ContactTab.experience) {
      if (_rating == 0 && message.isEmpty) {
        error = lang.t(
          'قيّم التجربة أو اكتب رأيك.',
          'Qayyem el tagroba aw ekteb ra2yak.',
        );
      } else if (email.isNotEmpty && !isEmail(email)) {
        errorAt = _Row.email;
        error = lang.t(
          'الإيميل ده مش صح. صلّحه أو سيبه فاضي.',
          'El email da mesh sa7. Sala7o aw seebo fady.',
        );
      } else if (phone.isNotEmpty && !isEgyptianMobile(phone)) {
        errorAt = _Row.phone;
        error = badPhone;
      }
    } else if (!isEmail(email)) {
      errorAt = _Row.email;
      error = lang.t(
        'اكتب إيميل صحيح عشان نرد عليك.',
        'Ekteb email sa7 3ashan nerod 3aleek.',
      );
    } else if (phone.isNotEmpty && !isEgyptianMobile(phone)) {
      errorAt = _Row.phone;
      error = badPhone;
    } else if (message.length < 5) {
      error = lang.t('اكتب رسالتك.', 'Ekteb resaltak.');
    }
    setState(() {
      _error = error;
      _errorAt = errorAt;
    });
    if (error != null) return;

    // The API's `ContactRequest`: empty optional fields are left out. The
    // phone, when given, goes in E.164.
    final body = <String, Object?>{
      'kind': _tab.name,
      if (name.isNotEmpty) 'name': name,
      if (email.isNotEmpty) 'email': email,
      if (phone.isNotEmpty) 'phone': '+20${normalizeEgyptianMobile(phone)}',
      ...switch (_tab) {
        ContactTab.support => {'reason': _reason.name, 'message': message},
        ContactTab.business => {
          'businessKind': _kind.wireValue,
          if (_kind != ContactBusinessKind.questionRemoval && handle.isNotEmpty)
            'handle': handle,
          'message': message,
        },
        ContactTab.experience => {
          if (_rating > 0) 'rating': _rating,
          if (message.isNotEmpty) 'message': message,
        },
      },
    };
    final tab = _tab;
    setState(() => _sending = true);
    try {
      await context.game.session.sendContact(body);
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = e.code == 'INVALID_PHONE' ? badPhone : e.message(lang);
          _errorAt = e.code == 'INVALID_PHONE' ? _Row.phone : null;
        });
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _sending = false;
      _message.clear();
      _handle.clear();
      _rating = 0;
    });
    showNoticeSheet(
      context,
      icon: LucideIcons600.mailCheck,
      title: lang.t('وصلتنا رسالتك', 'Wesletna resaltak'),
      message: tab == ContactTab.experience
          ? lang.t(
              'شكرًا إنك قلتلنا رأيك. فريق صح صح بيقرا كل رسالة.',
              'Shokran enak 2oltelna ra2yak. Team Sa7Sa7 beye2ra kol resala.',
            )
          : lang.t(
              'فريق صح صح هيقراها ويرد عليك على $email.',
              'Team Sa7Sa7 haye2raha w yerod 3aleek 3ala $email.',
            ),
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
              _errorAt = null;
            }),
          ),
        ],
      ],
    );

    final Widget topic = switch (_tab) {
      ContactTab.support => _Labelled(
        label: lang.t('نوع المشكلة', 'No3 el moshkela'),
        child: ChoicePills<ContactSupportReason>(
          options: [
            (
              ContactSupportReason.technical,
              lang.t('مشكلة تقنية', 'Moshkela te2neya'),
              null,
            ),
            (
              ContactSupportReason.purchase,
              lang.t('في الشراء', 'Fel shera2'),
              null,
            ),
            (
              ContactSupportReason.account,
              lang.t('في الحساب', 'Fel 7esab'),
              null,
            ),
            (
              ContactSupportReason.refund,
              lang.t('استرجاع فلوس', 'Esterga3 floos'),
              null,
            ),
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
        label: lang.t('نوع الطلب', 'No3 el talab'),
        child: ChoicePills<ContactBusinessKind>(
          options: [
            (
              ContactBusinessKind.business,
              lang.t('شركة / مكان', 'Sherka / makan'),
              null,
            ),
            (
              ContactBusinessKind.influencer,
              lang.t('مؤثر / صانع محتوى', 'Influencer / content creator'),
              null,
            ),
            (
              ContactBusinessKind.questionRemoval,
              lang.t('طلب حذف سؤال', 'Talab 7azf so2al'),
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
      onTap: _sending ? null : _send,
      semanticLabel: _sending ? lang.t('بيتبعت…', 'Beyetba3at…') : null,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            _sending
                ? lang.t('بيتبعت…', 'Beyetba3at…')
                : lang.t('ابعت', 'Eb3at'),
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
        if (_errorAt == _Row.email) FormError(_error),
      ],
    );
    final phone = SahsahField(
      fieldKey: const ValueKey('contact-phone'),
      label: lang.t('رقم الموبايل', 'Raqam el mobile'),
      optional: true,
      hint: '010 000 0000',
      controller: _phone,
      ltr: true,
      keyboardType: TextInputType.phone,
      maxLength: 16,
      autofillHints: const [AutofillHints.telephoneNumber],
      onChanged: (_) => _clearError(),
    );
    // Under the phone's row, at that row's full width.
    final phoneError = _errorAt == _Row.phone
        ? FormError(_error)
        : const SizedBox.shrink();
    final handle = _tab == ContactTab.business &&
            _kind != ContactBusinessKind.questionRemoval
        ? SahsahField(
            label: _kind == ContactBusinessKind.influencer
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
        if (_errorAt == null) FormError(_error),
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
                            // Name and phone share a row, so the column
                            // keeps its height and the form fits.
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(child: name),
                                const SizedBox(width: 8),
                                // Wide enough for a whole 11-digit number.
                                Expanded(flex: 3, child: phone),
                              ],
                            ),
                            phoneError,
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
                const SizedBox(height: 8),
                phone,
                phoneError,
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

/// The team's accounts as the site lists them, each a named link; nothing
/// until the settings load.
class _Socials extends StatelessWidget {
  const _Socials();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final session = context.game.session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => _links(lang, socialLinks(session.site)),
    );
  }

  Widget _links(LangController lang, List<(Social, String)> links) {
    if (links.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          lang.t('أو كلمنا على السوشيال', 'Aw kalemna 3al social'),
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
                ((box.maxWidth - links.length * 48) /
                        math.max(1, links.length - 1))
                    .clamp(0.0, 10.0);
            return FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final (i, (social, url)) in links.indexed) ...[
                    if (i > 0) SizedBox(width: gap),
                    Pressable(
                      semanticLabel: social.label,
                      link: true,
                      onTap: () => openExternal(url),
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
