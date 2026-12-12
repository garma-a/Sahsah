import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/api/sahsah_api.dart';
import '../../core/api/wire.dart';
import '../../core/i18n/lang.dart';
import '../../core/session/host_session.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/play_button.dart';
import '../../data/shop.dart';
import '../shared/form_widgets.dart';

/// Signs this phone in, the way the server asks (ADR 0026). Preview: the
/// shared passcode and the host's name, once per phone (the website's
/// "قبل ما نبدأ"). Phone: log in with a number or sign up with a name and a
/// number, then the WhatsApp code; a [phone] already typed sends the code
/// straight away, signing up when there's a [name] too. Pops true when
/// signed in. [reason] says why it's asked, before how. If the app
/// couldn't ask the server which sign-in it runs, it asks again first; still
/// no answer says there's no connection, rather than guess the wrong form.
Future<bool> showSignInSheet(
  BuildContext context,
  HostSession session, {
  String? name,
  String? phone,
  String? reason,
}) async {
  if (session.site == null) await session.loadMode();
  if (!context.mounted) return false;
  if (session.site == null) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppColors.ui,
          content: Text(
            const ApiError(0, 'NETWORK').message(context.lang),
            style: AppText.sans(14, weight: FontWeight.w600),
          ),
        ),
      );
    return false;
  }
  final done = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    constraints: const BoxConstraints(maxWidth: 560),
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withValues(alpha: 0.55),
    builder: (_) => session.phoneMode
        ? _PhoneSheet(
            session: session,
            name: name,
            phone: phone,
            reason: reason,
          )
        : _SignInSheet(session: session, reason: reason),
  );
  return done ?? false;
}

class _SignInSheet extends StatefulWidget {
  const _SignInSheet({required this.session, this.reason});

  final HostSession session;
  final String? reason;

  @override
  State<_SignInSheet> createState() => _SignInSheetState();
}

class _SignInSheetState extends State<_SignInSheet> {
  final _passcode = TextEditingController();
  late final _name = TextEditingController(text: widget.session.displayName);
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _passcode.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final lang = context.lang;
    if (_passcode.text.trim().isEmpty || _name.text.trim().isEmpty) {
      setState(
        () => _error = lang.t(
          'اكتب الكود السري واسمك الأول.',
          'Ekteb el code el serry w esmak el awel.',
        ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.session.signIn(
        passcode: _passcode.text,
        displayName: _name.text,
      );
      if (mounted) Navigator.of(context).pop(true);
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.message(lang));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return _SheetFrame(
      title: lang.t('قبل ما نبدأ', '2abl ma nebda2'),
      subtitle: [
        ?widget.reason,
        lang.t(
          'بنسألك مرة واحدة بس على الموبايل ده.',
          'Bens2alak marra wa7da bas 3al mobile da.',
        ),
      ].join(' '),
      children: [
        _FieldPair(
          first: SahsahField(
            fieldKey: const ValueKey('sign-in-passcode'),
            label: lang.t('الكود السري', 'El code el serry'),
            controller: _passcode,
            obscure: true,
            ltr: true,
            maxLength: 200,
            textInputAction: TextInputAction.next,
          ),
          second: SahsahField(
            fieldKey: const ValueKey('sign-in-name'),
            label: lang.t('اسمك', 'Esmak'),
            hint: lang.t('اسمك كمضيف', 'Esmak ka host'),
            controller: _name,
            maxLength: 80,
            autofillHints: const [AutofillHints.nickname],
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _submit(),
          ),
        ),
        FormError(_error),
        const SizedBox(height: 18),
        _SubmitButton(
          label: lang.t('يلا', 'Yalla'),
          busy: _busy,
          onPressed: _submit,
        ),
      ],
    );
  }
}

/// The two ways in: log in, or open a new account.
class SignInTabs extends StatelessWidget {
  const SignInTabs({super.key, required this.signUp, required this.onSelect});

  final bool signUp;
  final ValueChanged<bool> onSelect;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return ChoicePills<bool>(
      options: [
        (false, lang.t('سجّل دخولك', 'Sagel dokhoolak'), null),
        (true, lang.t('حساب جديد', '7esab gedid'), null),
      ],
      selected: signUp,
      onSelect: onSelect,
    );
  }
}

/// Phone sign-in: a number (and a name, signing up), then the 6-digit
/// WhatsApp code. Logging in with a number that has no account asks for the
/// name after the code. A known number keeps its own name.
class _PhoneSheet extends StatefulWidget {
  const _PhoneSheet({
    required this.session,
    this.name,
    this.phone,
    this.reason,
  });

  final HostSession session;
  final String? name;
  final String? phone;
  final String? reason;

  @override
  State<_PhoneSheet> createState() => _PhoneSheetState();
}

class _PhoneSheetState extends State<_PhoneSheet> {
  late final _name = TextEditingController(
    text: widget.name ?? widget.session.displayName,
  );
  late final _phone = TextEditingController(text: widget.phone);
  final _code = TextEditingController();
  late bool _signUp = widget.name != null;
  SignInCode? _challenge;

  /// The checked number has no account yet: only its name is missing.
  String? _ticket;
  Timer? _tick;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.phone != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _send();
      });
    }
  }

  @override
  void dispose() {
    _tick?.cancel();
    _name.dispose();
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  /// Seconds until another code may be asked for (the server's
  /// `resendAfter`, never a constant of ours).
  int get _wait {
    final at = _challenge?.resendAfter;
    if (at == null) return 0;
    final left = at.difference(DateTime.now()).inMilliseconds;
    return left > 0 ? (left / 1000).ceil() : 0;
  }

  Future<void> _run(Future<void> Function() step) async {
    final lang = context.lang;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await step();
    } on ApiError catch (e) {
      if (mounted) setState(() => _error = e.message(lang));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    final lang = context.lang;
    String? error;
    if (_signUp && _name.text.trim().length < 2) {
      error = lang.t('اكتب اسمك.', 'Ekteb esmak.');
    } else if (!isEgyptianMobile(_phone.text)) {
      error = lang.t(
        'رقم موبايل مصري مش صح. مثال: \u20660120 000 0000\u2069',
        'Raqam mobile masry mesh sa7. Masalan: 0120 000 0000',
      );
    }
    if (error != null) return setState(() => _error = error);
    await _run(() async {
      // shortcut: Egyptian numbers only, though the API takes any country;
      // add a country picker when players abroad ask.
      final challenge = await widget.session.sendCode(
        '+20${normalizeEgyptianMobile(_phone.text)}',
      );
      if (!mounted) return;
      _code.clear();
      setState(() => _challenge = challenge);
      _tick?.cancel();
      _tick = Timer.periodic(const Duration(seconds: 1), (t) {
        if (!mounted || _wait == 0) t.cancel();
        if (mounted) setState(() {});
      });
    });
  }

  Future<void> _verify() async {
    final lang = context.lang;
    final challenge = _challenge!;
    final code = westernDigits(_code.text).replaceAll(RegExp(r'\D'), '');
    if (code.length != challenge.codeLength) {
      return setState(
        () => _error = lang.t(
          'الكود ${lang.toAr(challenge.codeLength)} أرقام.',
          'El code ${challenge.codeLength} ar2am.',
        ),
      );
    }
    await _run(() async {
      final ticket = await widget.session.verifyCode(
        challenge: challenge,
        code: code,
        displayName: _signUp ? _name.text : null,
        locale: lang.ar ? 'ar' : 'franco',
      );
      if (!mounted) return;
      if (ticket == null) return Navigator.of(context).pop(true);
      setState(() => _ticket = ticket);
    });
  }

  Future<void> _open() async {
    final lang = context.lang;
    if (_name.text.trim().length < 2) {
      return setState(() => _error = lang.t('اكتب اسمك.', 'Ekteb esmak.'));
    }
    await _run(() async {
      try {
        await widget.session.signUp(
          ticket: _ticket!,
          displayName: _name.text,
          locale: lang.ar ? 'ar' : 'franco',
        );
      } on ApiError catch (e) {
        // The checked number ran out of time: back to the number.
        if (e.code == 'SIGN_UP_EXPIRED' && mounted) _restart();
        rethrow;
      }
      if (mounted) Navigator.of(context).pop(true);
    });
  }

  void _restart() => setState(() {
    _challenge = null;
    _ticket = null;
    _error = null;
  });

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final challenge = _challenge;
    final naming = _ticket != null;
    final wait = _wait;
    final name = SahsahField(
      fieldKey: const ValueKey('sign-in-name'),
      label: lang.t('اسمك', 'Esmak'),
      controller: _name,
      maxLength: 80,
      autofillHints: const [AutofillHints.name],
      textInputAction: naming ? TextInputAction.done : TextInputAction.next,
      onSubmitted: naming ? (_) => _open() : null,
    );
    final phone = SahsahField(
      fieldKey: const ValueKey('sign-in-phone'),
      label: lang.t('رقم الموبايل', 'Raqam el mobile'),
      hint: '010 000 0000',
      controller: _phone,
      ltr: true,
      keyboardType: TextInputType.phone,
      maxLength: 16,
      autofillHints: const [AutofillHints.telephoneNumber],
      textInputAction: TextInputAction.done,
      onSubmitted: (_) => _send(),
    );
    final link = AppText.sans(
      14,
      weight: FontWeight.w700,
      color: AppColors.pressDeep,
    );
    return _SheetFrame(
      title: naming
          ? lang.t('اسمك إيه؟', 'Esmak eih?')
          : challenge == null
          ? null
          : lang.t('اكتب الكود', 'Ekteb el code'),
      tabs: SignInTabs(
        signUp: _signUp,
        onSelect: (signUp) => setState(() {
          _signUp = signUp;
          _error = null;
        }),
      ),
      subtitle: naming
          ? lang.t(
              'الرقم ده ملوش حساب لسه. اكتب اسمك ونفتحلك واحد.',
              'El raqam da malosh 7esab lessa. Ekteb esmak w neftahlak wa7ed.',
            )
          : challenge == null
          ? [
              ?widget.reason,
              lang.t(
                'هنبعتلك كود على واتساب.',
                'Hanb3atlak code 3al WhatsApp.',
              ),
            ].join(' ')
          : lang.t(
              'بعتنا الكود على واتساب لـ ${_phone.text.trim()}.',
              'Ba3atna el code 3al WhatsApp le ${_phone.text.trim()}.',
            ),
      children: [
        if (naming)
          name
        else if (challenge == null)
          _signUp ? _FieldPair(first: name, second: phone) : phone
        else ...[
          SahsahField(
            fieldKey: const ValueKey('sign-in-code'),
            label: lang.t('الكود', 'El code'),
            controller: _code,
            ltr: true,
            keyboardType: TextInputType.number,
            maxLength: challenge.codeLength,
            autofillHints: const [AutofillHints.oneTimeCode],
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _verify(),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            children: [
              TextButton(
                key: const ValueKey('sign-in-resend'),
                onPressed: _busy || wait > 0 ? null : _send,
                child: Text(
                  wait > 0
                      ? lang.t(
                          'ابعت تاني بعد ${lang.toAr(wait)} ثانية',
                          'Eb3at tany ba3d $wait sanya',
                        )
                      : lang.t('ابعت كود تاني', 'Eb3at code tany'),
                  style: wait > 0
                      ? link.copyWith(color: AppColors.inkMuted)
                      : link,
                ),
              ),
              TextButton(
                onPressed: _busy ? null : _restart,
                child: Text(
                  lang.t('غيّر الرقم', 'Ghayar el raqam'),
                  style: link,
                ),
              ),
            ],
          ),
        ],
        FormError(_error),
        const SizedBox(height: 18),
        _SubmitButton(
          key: const ValueKey('sign-in-submit'),
          label: naming
              ? lang.t('افتح الحساب', 'Efta7 el 7esab')
              : challenge == null
              ? lang.t('ابعت الكود على واتساب', 'Eb3at el code 3al WhatsApp')
              : lang.t('ادخل', 'Odkhol'),
          busy: _busy,
          onPressed: naming
              ? _open
              : challenge == null
              ? _send
              : _verify,
        ),
      ],
    );
  }
}

class _SubmitButton extends StatelessWidget {
  const _SubmitButton({
    super.key,
    required this.label,
    required this.busy,
    required this.onPressed,
  });

  final String label;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return PlayButton(
      height: 56,
      onPressed: busy ? null : onPressed,
      child: Text(
        busy ? context.lang.t('ثانية…', 'Sanya…') : label,
        style: const TextStyle(
          fontFamily: AppFonts.sans,
          fontSize: 19,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// Two fields side by side when there's room (a landscape phone), so the
/// button stays in view; stacked when narrow.
class _FieldPair extends StatelessWidget {
  const _FieldPair({required this.first, required this.second});

  final Widget first;
  final Widget second;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) => box.maxWidth >= 420
        ? Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: first),
              const SizedBox(width: 12),
              Expanded(child: second),
            ],
          )
        : Column(children: [first, const SizedBox(height: 14), second]),
  );
}

/// The sheets' shared frame: a title (or [tabs] in its place), a line
/// under it, then [children].
class _SheetFrame extends StatelessWidget {
  const _SheetFrame({
    required this.title,
    required this.subtitle,
    required this.children,
    this.tabs,
  });

  final String? title;
  final Widget? tabs;
  final String subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final insets = MediaQuery.viewInsetsOf(context).bottom;
    final safe = MediaQuery.paddingOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: insets),
      child: Container(
        // Paper and ink, like the account page's sign-in.
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          border: Border(
            top: BorderSide(color: AppColors.ink, width: 4),
            left: BorderSide(color: AppColors.ink, width: 4),
            right: BorderSide(color: AppColors.ink, width: 4),
          ),
        ),
        padding: EdgeInsets.fromLTRB(20, 18, 20, 20 + safe),
        // Scrolls when the keyboard leaves little room (landscape).
        child: SingleChildScrollView(
          child: DefaultTextStyle.merge(
            style: const TextStyle(color: AppColors.ink),
            child: AutofillGroup(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (title case final title?)
                    Text(
                      title,
                      style: AppText.display(
                        28,
                        height: 1.2,
                        color: AppColors.ink,
                      ),
                    )
                  else
                    ?tabs,
                  SizedBox(height: title == null ? 10 : 4),
                  Text(
                    subtitle,
                    style: AppText.sans(
                      14,
                      weight: FontWeight.w600,
                      color: AppColors.inkMuted,
                    ),
                  ),
                  const SizedBox(height: 18),
                  ...children,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
