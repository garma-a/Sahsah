import 'package:flutter/painting.dart';

import '../core/i18n/lang.dart';
import '../core/ui/brand_art.dart';
import 'catalog.dart';

/// What a promo's button does.
enum PromoAction {
  /// Open the categories, where the new section comes first.
  newPack,

  /// Open the shop's gift tab.

  /// Start setting up a game.
  play,

  /// Show the three "how to play" steps.
  howTo,

  /// Open [Promo.url]: an announcement's or a poster's link.
  link,
}

/// A banner on the lobby's stage, and possibly the one that pops up when
/// the app opens: staff's posters and announcements first, then the app's own.
class Promo {
  const Promo({
    required this.id,
    required this.title,
    required this.body,
    this.cta,
    required this.action,
    this.url,
    this.announcement = false,
    this.tag,
    this.poster,
    this.image,
    this.imageAlignment = Alignment.center,
    this.textAtStart = true,
    this.posters = const [],
    this.stamp,
    this.popup = false,
  });

  final String id;
  final String title;
  final String body;

  /// The button's words; none for staff's news without a link.
  final String? cta;
  final PromoAction action;

  /// Where [PromoAction.link] goes (a web address).
  final String? url;

  /// Written by staff in the dashboard (`GET /v1/announcements`).
  final bool announcement;

  /// Staff's own words for the small tag above the title.
  final String? tag;

  /// A 4:5 picture staff uploaded (`GET /v1/promo-posters`): its address.
  final String? poster;

  /// A full-bleed picture behind the words, or none for a poster fan.
  final String? image;
  final Alignment imageAlignment;

  /// The words sit at the reading start (right in Arabic); false puts them
  /// at the end, when the picture's subject is at the start.
  final bool textAtStart;

  /// Categories fanned out as posters on the art side.
  final List<Category> posters;

  /// A big figure printed on a ticket on the art side (a discount).
  final String? stamp;

  /// The one shown in a pop-up when the app opens.
  final bool popup;
}

/// The lobby's banners, in order: what staff publish on the server, as on
/// the website. The app's own show only when the server has none (or can't
/// be reached).
/// [free]: the server said games are free; unknown says nothing about it.
/// [returning]: this host has played, so the first-timer's how-to is gone
/// (the "?" still opens it), unless it would be the only banner.
List<Promo> homePromos(
  LangController lang,
  CatalogController catalog, {
  bool free = false,
  bool returning = false,
}) {
  final shelf = catalog.shelves.firstOrNull;
  final playable = [
    for (final c in shelf?.categories ?? const <Category>[])
      if (c.playable) c,
  ];
  final now = DateTime.now();
  final staff = [
    for (final p in catalog.promoPosters)
      if (p.endsAt?.isAfter(now) ?? true)
        Promo(
          id: 'poster-${p.id}',
          title: p.title,
          body: p.body,
          cta: p.linkLabel,
          action: PromoAction.link,
          url: p.linkUrl,
          tag: p.tag,
          poster: p.imageUrl,
        ),
    for (final a in catalog.announcements)
      Promo(
        id: 'announcement-${a.id}',
        title: a.title,
        body: a.body,
        cta: a.linkLabel,
        action: PromoAction.link,
        url: a.linkUrl,
        announcement: true,
      ),
  ];
  if (staff.isNotEmpty) return staff;
  final rest = [
    if (shelf != null && playable.length >= 2)
      Promo(
        id: 'new-pack',
        title: shelf.title(lang),
        body: lang.t(
          '${categoryCount(lang, playable.length)} تلعبوها دلوقتي، زي '
              '«${playable[0].name}» و«${playable[1].name}»',
          '${categoryCount(lang, playable.length)} tel3aboha delwa2ty, zay '
              '"${playable[0].name}" w "${playable[1].name}"',
        ),
        cta: lang.t('شوفوها', 'Shoofoha'),
        action: PromoAction.newPack,
        posters: playable.take(3).toList(),
        popup: true,
      ),
    if (free)
      Promo(
        id: 'free-play',
        title: lang.t('العبوا ببلاش', 'El3abo bebalash'),
        body: lang.t(
          'لحد ما المتجر يفتح، كل الألعاب مجانية ليكم ولصحابكم.',
          'Le7ad ma el matgar yeftah, kol el al3ab magganeya.',
        ),
        cta: lang.t('ابدأ لعبة', 'Ebda2 le3ba'),
        action: PromoAction.play,
        // A game night at the ahwa, not a pile of coins: free play is about
        // friends round a table, and coins said "pay".
        image: BrandImages.ahwa,
        // The scene's right side: towels, the backgammon table, a mirror.
        imageAlignment: const Alignment(0.7, 0),
      ),
  ];
  return [
    ...rest,
    // Never an empty slideshow: with nothing else to say, how-to stays.
    if (!returning || rest.isEmpty)
      Promo(
        id: 'how-to',
        title: lang.t('أول مرة تلعبوا؟', 'Awel marra tel3abo?'),
        body: lang.t(
          'اختاروا ٦ فئات، سمّوا الفريقين، والأعلى نقط يكسب.',
          'Ekhtaro 6 fe2at, sammo el fare2een, wel a3la no2at yeksab.',
        ),
        cta: lang.t('إزاي نلعب؟', 'Ezay nel3ab?'),
        action: PromoAction.howTo,
        image: BrandImages.herowide,
        // The TV is at the picture's left, so the words go right.
        imageAlignment: Alignment.centerLeft,
        textAtStart: lang.ar,
      ),
  ];
}
