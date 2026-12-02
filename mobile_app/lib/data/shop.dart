/// Token packs (`TOKEN_PRESETS` in the prototype). One token is one game.
/// The production price is 100 EGP a token
/// (`docs/database/commerce-design.md`), not the prototype's 10 EGP.
const tokenPrice = 100; // EGP per token.
const tokenPacks = [1, 2, 5];

/// The pack marked "most popular".
const featuredPack = 2;

/// Price of a bundle in EGP, as the website charges it. In the app the
/// store's verified price is the one charged (ADR 0009); this is what the
/// store prices aim to match.
double packPrice(int count) => (count * tokenPrice).toDouble();

/// Eastern Arabic digits (٠–٩) as ASCII, the way the API wants them.
String westernDigits(String raw) => raw.replaceAllMapped(
  RegExp('[٠-٩]'),
  (m) => '${m[0]!.codeUnitAt(0) - 0x0660}',
);

/// Digits only, without the +20 country code or the leading 0.
String normalizeEgyptianMobile(String raw) => westernDigits(raw)
    .replaceAll(RegExp(r'\D'), '')
    .replaceFirst(RegExp(r'^20'), '')
    .replaceFirst(RegExp(r'^0'), '');

/// Egyptian mobile numbers: 010, 011, 012 or 015 followed by 8 digits.
bool isEgyptianMobile(String raw) =>
    RegExp(r'^1[0125]\d{8}$').hasMatch(normalizeEgyptianMobile(raw));

/// A simple email shape check (something@something.tld).
bool isEmail(String raw) => RegExp(r'^\S+@\S+\.\S+$').hasMatch(raw.trim());
