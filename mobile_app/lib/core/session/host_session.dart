import 'dart:async';
import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/sahsah_api.dart';
import '../api/wire.dart';
import '../config/app_config.dart';

/// This phone's host sign-in, in whichever mode the server runs (ADR 0026):
/// - preview (ADR 0017): the shared passcode once per device, then a 30-day
///   credential the app renews in its last week;
/// - phone: a WhatsApp code, then Firebase tokens. The ID token is the
///   bearer for an hour and is renewed with the refresh token before then.
class HostSession extends ChangeNotifier {
  HostSession(
    this._api, [
    this._prefs,
    DateTime Function()? now,
    String? firebaseApiKey,
  ]) : _now = now ?? DateTime.now,
       _firebaseKey = firebaseApiKey ?? AppConfig.firebaseApiKey {
    final raw = _prefs?.getString(storageKey);
    if (raw != null) {
      try {
        final json = jsonDecode(raw) as Map<String, dynamic>;
        _session = PreviewSession.fromJson(json);
        _refreshToken = json['refreshToken'] as String?;
        _phone = json['phone'] as String?;
        phoneMode = _refreshToken != null;
        _schedule();
      } on Object {
        _prefs?.remove(storageKey);
      }
    }
  }

  static const storageKey = 'sahsah.host.v1';

  /// Renew a preview credential when this little time is left.
  static const renewWithin = Duration(days: 7);

  /// Renew a phone ID token when this little time is left.
  static const refreshWithin = Duration(minutes: 5);

  /// A renewal that got no answer (offline, or the server busy) is tried
  /// again after this long, until it works or is refused.
  static const renewRetry = Duration(seconds: 30);

  final SahsahApi _api;
  final SharedPreferences? _prefs;
  final DateTime Function() _now;
  final String _firebaseKey;
  PreviewSession? _session;
  String? _refreshToken;
  String? _phone;
  Timer? _timer;
  Future<void>? _refreshing;

  /// One `Idempotency-Key` per intent, so a retry after a lost response is
  /// the same operation (a code checked twice isn't "expired").
  final _keys = <String, String>{};

  /// The server signs in by phone (WhatsApp code) rather than passcode.
  bool phoneMode = false;

  /// The server has said games are free (its preview mode). False until it
  /// answers, so nothing promises free play on a guess.
  bool get freePlay => site != null && !phoneMode;

  /// The signed-in account's tokens (phone mode); null until known.
  int? tokens;

  /// The signed-in account's profile picture (phone mode); null: none, or
  /// not known yet.
  String? avatarKey;

  /// The site's public settings (the team's accounts); null until loaded
  /// or while offline.
  SiteSettings? site;

  /// The website's token prices; null until loaded.
  ShopPricing? pricing;

  /// The last try to load [pricing] failed (offline or refused).
  bool pricingFailed = false;

  bool get _phoneSession => _refreshToken != null;

  /// A phone session can always renew its token, so it counts as signed in.
  bool get signedIn =>
      _session != null &&
      (_phoneSession || _session!.expiresAt.isAfter(_now()));
  String? get displayName => _session?.displayName;

  /// The signed-in number (E.164), phone mode only.
  String? get phone => _phone;

  bool get _fresh => _session != null && _session!.expiresAt.isAfter(_now());

  /// The account proof for requests, or null when signed out.
  AccountAuth? get auth => _fresh ? AccountAuth(_session!.credential) : null;
  String? get credential => _fresh ? _session!.credential : null;

  /// Asks the server which sign-in it runs. A session from the other mode
  /// can't work there, so it's dropped. Offline keeps what we have.
  Future<void> loadMode() async {
    try {
      site = await retryOnce(_api.site);
      phoneMode = site!.identityMode == 'phone';
    } on ApiError {
      return;
    }
    if (_session != null && phoneMode != _phoneSession) {
      signOut();
    } else {
      notifyListeners();
      await refreshTokens();
    }
  }

  /// Asks the server for the balance. Offline keeps the last one.
  Future<void> refreshTokens() async {
    if (!phoneMode || !signedIn) return;
    await renewIfDue();
    final auth = this.auth;
    if (auth == null) return;
    try {
      final me = await _api.me(auth);
      tokens = me.tokenBalance;
      avatarKey = me.avatarKey;
      // A name changed on the website shows here too.
      if (_session case final held? when held.displayName != me.displayName) {
        _save(_renamed(held, me.displayName));
      } else {
        notifyListeners();
      }
    } on ApiError {
      return;
    }
  }

  /// Renames the signed-in account and sets its picture ([avatarKey] null:
  /// none). The same change sent again after a lost answer is the same
  /// operation. Throws [ApiError].
  Future<void> updateProfile({
    required String displayName,
    required String? avatarKey,
  }) async {
    await renewIfDue();
    final auth = this.auth;
    if (auth == null) throw const ApiError(401, 'SIGN_IN_AGAIN');
    final intent = 'profile:$displayName:$avatarKey';
    final saved = await _api.updateProfile(
      auth,
      displayName: displayName,
      avatarKey: avatarKey,
      operationId: _key(intent),
    );
    _keys.remove(intent);
    this.avatarKey = saved.avatarKey;
    if (_session case final held?) _save(_renamed(held, saved.displayName));
  }

  PreviewSession _renamed(PreviewSession held, String displayName) =>
      PreviewSession(
        credential: held.credential,
        expiresAt: held.expiresAt,
        accountId: held.accountId,
        displayName: displayName,
      );

  /// Asks the server for the token prices. A failure keeps the last ones.
  Future<void> loadPricing() async {
    try {
      pricing = await _api.shopPricing();
      pricingFailed = false;
    } on ApiError {
      pricingFailed = true;
    }
    notifyListeners();
  }

  /// Signs this phone in with the shared [passcode]. Throws [ApiError].
  Future<void> signIn({
    required String passcode,
    required String displayName,
  }) async {
    _save(
      await _api.previewSession(
        passcode: passcode.trim(),
        displayName: displayName.trim(),
      ),
    );
  }

  /// Sends a WhatsApp code to [phone] (E.164). Throws [ApiError].
  Future<SignInCode> sendCode(String phone) async {
    if (_firebaseKey.isEmpty) {
      throw const ApiError(0, 'SIGN_IN_NOT_CONFIGURED');
    }
    final sent = await _api.sendSignInCode(phone, _key('code:$phone'));
    // Sent: asking again later is a new code, not a replay of this one.
    _keys.remove('code:$phone');
    return sent;
  }

  /// Checks [code] and signs in. A number with no account is opened with
  /// [displayName]; without one (logging in), nothing is opened yet and the
  /// ticket for [signUp] comes back. Null: signed in. Throws [ApiError].
  Future<String?> verifyCode({
    required SignInCode challenge,
    required String code,
    required String locale,
    String? displayName,
  }) async {
    final id = challenge.challengeId;
    final outcome = await _api.verifySignInCode(
      id,
      code,
      _key('verify:$id:$code'),
    );
    if (outcome.signUpTicket case final ticket?) {
      if (displayName == null) return ticket;
      await signUp(ticket: ticket, displayName: displayName, locale: locale);
    } else {
      await _enter(outcome);
    }
    return null;
  }

  /// Opens the account for a checked new number, then signs in. Throws
  /// [ApiError].
  Future<void> signUp({
    required String ticket,
    required String displayName,
    required String locale,
  }) async {
    final name = displayName.trim();
    await _enter(
      await _api.signUp(ticket, name, locale, _key('sign-up:$ticket:$name')),
    );
  }

  /// Signs in with Firebase and keeps the tokens.
  Future<void> _enter(SignInOutcome outcome) async {
    final account = outcome.account!;
    final tokens = await _api.firebaseSignIn(
      outcome.customToken!,
      _firebaseKey,
    );
    _refreshToken = tokens.refreshToken;
    _phone = account.phone;
    this.tokens = account.tokenBalance;
    avatarKey = account.avatarKey;
    _keys.clear();
    _save(
      PreviewSession(
        credential: tokens.idToken,
        expiresAt: tokens.expiresAt,
        accountId: account.accountId,
        displayName: account.displayName,
      ),
    );
  }

  /// Renews the credential when it's close to running out ([force]: now,
  /// after the server refused it). A credential that can't be renewed is
  /// dropped, so the next game asks to sign in again.
  Future<void> renewIfDue({bool force = false}) {
    return _refreshing ??= _renew(force).whenComplete(() => _refreshing = null);
  }

  Future<void> _renew(bool force) async {
    final held = _session;
    if (held == null) return;
    final left = held.expiresAt.difference(_now());
    if (_refreshToken case final refresh?) {
      if (!force && left > refreshWithin) return;
      try {
        final tokens = await _api.firebaseRefresh(refresh, _firebaseKey);
        _refreshToken = tokens.refreshToken;
        _save(
          PreviewSession(
            credential: tokens.idToken,
            expiresAt: tokens.expiresAt,
            accountId: held.accountId,
            displayName: held.displayName,
          ),
        );
      } on ApiError catch (e) {
        if (e.status == 400 || e.status == 401 || e.status == 403) {
          signOut();
        } else {
          // Without this the token ran out and every host command was
          // dropped until the app was restarted.
          _timer?.cancel();
          _timer = Timer(renewRetry, () => renewIfDue(force: true));
        }
      }
      return;
    }
    if (force) return signOut();
    if (left > renewWithin) return;
    try {
      _save(
        await _api.previewSession(
          credential: held.credential,
          displayName: held.displayName,
        ),
      );
    } on ApiError catch (e) {
      if (e.identityRejected) signOut();
    }
  }

  void signOut() {
    _timer?.cancel();
    _session = null;
    _refreshToken = null;
    _phone = null;
    tokens = null;
    avatarKey = null;
    _prefs?.remove(storageKey);
    notifyListeners();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  /// Sends a contact message. The same message sent again after a lost
  /// answer is the same operation; a changed one is a new one. Throws
  /// [ApiError].
  Future<ContactReceipt> sendContact(Map<String, Object?> body) async {
    final intent = 'contact:${jsonEncode(body)}';
    final receipt = await _api.sendContact(
      body,
      _key(intent),
      auth: auth ?? const NoAuth(),
    );
    _keys.remove(intent);
    return receipt;
  }

  String _key(String intent) => _keys.putIfAbsent(intent, newOperationId);

  void _save(PreviewSession session) {
    _session = session;
    _prefs?.setString(
      storageKey,
      jsonEncode({
        ...session.toJson(),
        'refreshToken': ?_refreshToken,
        'phone': ?_phone,
      }),
    );
    _schedule();
    notifyListeners();
  }

  /// A phone token is renewed a little before its hour is up.
  void _schedule() {
    _timer?.cancel();
    final held = _session;
    if (held == null || !_phoneSession) return;
    final wait = held.expiresAt.difference(_now()) - refreshWithin;
    _timer = Timer(wait.isNegative ? Duration.zero : wait, renewIfDue);
  }
}
