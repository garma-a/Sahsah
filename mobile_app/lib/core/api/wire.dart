// Wire types of the Sahsah gameplay API (`/api/v1`), mirroring the website's
// `frontend/src/lib/api/types.ts` (itself from `docs/api/openapi.json`).
// Only what the app uses; bigints travel as decimal strings.

typedef Json = Map<String, dynamic>;

/// The content languages the API serves. Franco falls back to Arabic where a
/// category has no Franco text.
enum ContentLanguage { ar, franco }

class CategorySection {
  const CategorySection({
    required this.id,
    required this.name,
    required this.displayOrder,
  });

  factory CategorySection.fromJson(Json j) => CategorySection(
    id: j['id'] as String,
    name: j['name'] as String,
    displayOrder: (j['displayOrder'] as num).toInt(),
  );

  final String id;
  final String name;
  final int displayOrder;

  Json toJson() => {'id': id, 'name': name, 'displayOrder': displayOrder};
}

/// A category in the public catalogue.
class Category {
  const Category({
    required this.id,
    required this.name,
    this.description,
    this.section,
    this.coverUrl,
    required this.publishedPackCount,
  });

  factory Category.fromJson(Json j) => Category(
    id: j['id'] as String,
    name: j['name'] as String,
    description: j['description'] as String?,
    section: j['section'] == null
        ? null
        : CategorySection.fromJson(j['section'] as Json),
    coverUrl: j['coverUrl'] as String?,
    publishedPackCount: (j['publishedPackCount'] as num).toInt(),
  );

  final String id;
  final String name;
  final String? description;
  final CategorySection? section;

  /// A public picture; absent when the category has no cover yet.
  final String? coverUrl;

  /// Packs of six questions. A category with none can't be played.
  final int publishedPackCount;

  bool get playable => publishedPackCount > 0;

  Json toJson() => {
    'id': id,
    'name': name,
    'description': ?description,
    'section': ?section?.toJson(),
    'coverUrl': ?coverUrl,
    'publishedPackCount': publishedPackCount,
  };
}

/// One page of a keyset-paginated list.
class Page<T> {
  const Page(this.items, this.nextCursor);

  factory Page.fromJson(Json j, T Function(Json) item) => Page([
    for (final e in j['items'] as List) item(e as Json),
  ], j['nextCursor'] as String?);

  final List<T> items;
  final String? nextCursor;
}

/// The device's preview host sign-in (ADR 0017).
class PreviewSession {
  const PreviewSession({
    required this.credential,
    required this.expiresAt,
    required this.accountId,
    required this.displayName,
  });

  factory PreviewSession.fromJson(Json j) => PreviewSession(
    credential: j['credential'] as String,
    expiresAt: DateTime.parse(j['expiresAt'] as String),
    accountId: j['accountId'] as String,
    displayName: j['displayName'] as String,
  );

  /// Sent as `Authorization: Bearer …`. Never logged.
  final String credential;
  final DateTime expiresAt;
  final String accountId;
  final String displayName;

  Json toJson() => {
    'credential': credential,
    'expiresAt': expiresAt.toIso8601String(),
    'accountId': accountId,
    'displayName': displayName,
  };
}

/// `GET /v1/site`: the public settings staff edit in the dashboard, and
/// which sign-in the server runs.
class SiteSettings {
  const SiteSettings({
    this.identityMode = 'preview',
    this.instagramUrl,
    this.tiktokUrl,
    this.facebookUrl,
  });

  factory SiteSettings.fromJson(Json j) => SiteSettings(
    identityMode: j['identityMode'] as String? ?? 'preview',
    instagramUrl: webLink(j['instagramUrl']),
    tiktokUrl: webLink(j['tiktokUrl']),
    facebookUrl: webLink(j['facebookUrl']),
  );

  /// `preview` (the shared passcode) or `phone` (a WhatsApp code).
  final String identityMode;

  /// The team's accounts; null where staff haven't set one.
  final String? instagramUrl;
  final String? tiktokUrl;
  final String? facebookUrl;
}

/// `GET /v1/shop/pricing`: token prices as staff set them in the dashboard.
class ShopPricing {
  const ShopPricing({required this.bundles, required this.totals});

  factory ShopPricing.fromJson(Json j) => ShopPricing(
    bundles: [for (final q in j['bundleQuantities'] as List) q as int],
    totals: {
      for (final q in (j['quotes'] as List).cast<Json>())
        q['quantity'] as int: (q['totalMinor'] as int) / 100,
    },
  );

  /// The bundles on sale, in the order staff set.
  final List<int> bundles;

  /// The price in EGP for each quantity, after any quantity discount.
  final Map<int, double> totals;
}

/// Only a web address is opened from staff-written settings: anything else
/// (another scheme, a site path, a typo) is dropped rather than handed to
/// the phone.
String? webLink(Object? value) {
  if (value is! String) return null;
  final uri = Uri.tryParse(value.trim());
  if (uri == null || !uri.hasAuthority) return null;
  return uri.scheme == 'https' || uri.scheme == 'http' ? uri.toString() : null;
}

/// `GET /v1/announcements`: a live announcement staff wrote in the
/// dashboard, in the language asked for.
class Announcement {
  const Announcement({
    required this.id,
    required this.title,
    required this.body,
    this.linkLabel,
    this.linkUrl,
  });

  factory Announcement.fromJson(Json j) {
    final url = webLink(j['linkUrl']);
    final label = (j['linkLabel'] as String?)?.trim();
    return Announcement(
      id: j['id'] as String,
      title: j['title'] as String,
      body: j['body'] as String,
      // A button only when it has both words and somewhere to go.
      linkLabel: url != null && label != null && label.isNotEmpty
          ? label
          : null,
      linkUrl: label != null && label.isNotEmpty ? url : null,
    );
  }

  final String id;
  final String title;
  final String body;
  final String? linkLabel;
  final String? linkUrl;
}

/// `GET /v1/promo-posters`: a live slide staff made for the home's
/// slideshow. One text for both languages.
class PromoPoster {
  const PromoPoster({
    required this.id,
    required this.imageUrl,
    required this.title,
    required this.body,
    this.tag,
    this.linkLabel,
    this.linkUrl,
    this.endsAt,
    this.sellsTokens = false,
  });

  factory PromoPoster.fromJson(Json j) {
    final url = webLink(j['linkUrl']);
    final label = j['linkLabel'] as String?;
    final path = Uri.tryParse(j['linkUrl'] as String? ?? '')?.pathSegments;
    return PromoPoster(
      id: j['id'] as String,
      imageUrl: j['imageUrl'] as String,
      title: j['title'] as String,
      body: j['body'] as String,
      tag: j['tag'] as String?,
      // A button only when it has both words and somewhere to go.
      linkLabel: url != null ? label : null,
      linkUrl: label != null ? url : null,
      endsAt: DateTime.tryParse(j['endsAt'] as String? ?? ''),
      sellsTokens: path?.firstOrNull?.toLowerCase() == 'tokens',
    );
  }

  final String id;
  final String imageUrl;
  final String title;
  final String body;
  final String? tag;
  final String? linkLabel;
  final String? linkUrl;
  final DateTime? endsAt;

  /// Links to the website's token page. The app sells only through the
  /// phone's store, so it never shows these.
  final bool sellsTokens;
}

/// Which public page: about, privacy, terms or the FAQ.
enum PageSlug { about, privacy, terms, faq }

/// `GET /v1/pages/:slug`: a public page staff published, with its text, or
/// for the FAQ its questions and answers.
class PublicPage {
  const PublicPage({
    required this.title,
    this.body,
    this.items = const [],
    required this.updatedAt,
  });

  factory PublicPage.fromJson(Json j) => PublicPage(
    title: j['title'] as String,
    body: j['body'] as String?,
    items: [
      for (final i in (j['items'] as List?) ?? const [])
        (
          question: (i as Map<String, dynamic>)['question'] as String,
          answer: i['answer'] as String,
        ),
    ],
    updatedAt: DateTime.parse(j['updatedAt'] as String),
  );

  final String title;
  final String? body;
  final List<({String question, String answer})> items;
  final DateTime updatedAt;
}

/// A support request's reason in `POST /v1/contact`.
enum ContactSupportReason { technical, purchase, account, refund }

/// A business request's type in `POST /v1/contact`.
enum ContactBusinessKind {
  business('business'),
  influencer('influencer'),
  questionRemoval('question_removal');

  const ContactBusinessKind(this.wireValue);

  final String wireValue;
}

/// `POST /v1/contact`: the message is stored for the team.
class ContactReceipt {
  const ContactReceipt({required this.id, required this.receivedAt});

  factory ContactReceipt.fromJson(Json j) => ContactReceipt(
    id: j['id'] as String,
    receivedAt: DateTime.parse(j['receivedAt'] as String),
  );

  final String id;
  final DateTime receivedAt;
}

/// `POST /v1/sign-in/codes`: a WhatsApp code is on its way (ADR 0026).
class SignInCode {
  const SignInCode({
    required this.challengeId,
    required this.expiresAt,
    required this.resendAfter,
    required this.codeLength,
  });

  factory SignInCode.fromJson(Json j) => SignInCode(
    challengeId: j['challengeId'] as String,
    expiresAt: DateTime.parse(j['expiresAt'] as String),
    resendAfter: DateTime.parse(j['resendAfter'] as String),
    codeLength: (j['codeLength'] as num).toInt(),
  );

  final String challengeId;
  final DateTime expiresAt;
  final DateTime resendAfter;
  final int codeLength;
}

/// The signed-in player (`SignedInAccount`).
class SignedInAccount {
  const SignedInAccount({
    required this.accountId,
    required this.displayName,
    required this.phone,
    this.avatarKey,
    this.tokenBalance,
  });

  factory SignedInAccount.fromJson(Json j) => SignedInAccount(
    accountId: j['accountId'] as String,
    displayName: j['displayName'] as String,
    phone: j['phone'] as String,
    avatarKey: j['avatarKey'] as String?,
    tokenBalance: j['tokenBalance'] as int?,
  );

  final String accountId;
  final String displayName;
  final String phone;

  /// One of the website's twelve profile pictures; null: none chosen.
  final String? avatarKey;

  /// Tokens the account holds now; starting a game spends one.
  final int? tokenBalance;
}

/// A checked code: signed in ([customToken] and [account]), or a new number
/// that needs a name first ([signUpTicket]).
class SignInOutcome {
  const SignInOutcome({this.customToken, this.account, this.signUpTicket});

  factory SignInOutcome.fromJson(Json j) => switch (j['outcome']) {
    'signed_in' => SignInOutcome(
      customToken: j['customToken'] as String,
      account: SignedInAccount.fromJson(j['account'] as Json),
    ),
    'profile_required' => SignInOutcome(
      signUpTicket: j['signUpTicket'] as String,
    ),
    _ => throw const FormatException('outcome'),
  };

  final String? customToken;
  final SignedInAccount? account;
  final String? signUpTicket;
}

/// Firebase's tokens for a signed-in player: the ID token is the API's
/// bearer for an hour, the refresh token gets the next one.
class FirebaseTokens {
  const FirebaseTokens({
    required this.idToken,
    required this.refreshToken,
    required this.expiresAt,
  });

  final String idToken;
  final String refreshToken;
  final DateTime expiresAt;
}
