import 'package:flutter/material.dart';

import '../ui/motion.dart';

/// The final design's palette (the "Sa7Sa7 final Design" brand sheet):
/// navy and cream, with red, cyan, yellow and green on top, and navy ink
/// for outlines and offset drops. The old names are kept so every screen
/// picks the palette up.
abstract final class AppColors {
  // Brand sheet.
  static const navy = Color(0xFF02011E);
  static const cyan = Color(0xFF2CC4D9);
  static const sun = Color(0xFFFFD43B);
  static const red = Color(0xFFFF3131);
  static const darkRed = Color(0xFFA31212);
  static const brandGreen = Color(0xFF2FBF5B);
  static const brandCream = Color(0xFFFFF3DC);

  static const charcoal = navy;
  static const orangeRed = press;
  static const amber = sun;
  static const logoBlue = Color(0xFF1B4FA0);

  /// The chunky button face, any red that carries words (the ticker, red
  /// text on cream), and its lip. The brand sheet's [red] carries small
  /// cream text at only 3.2:1, so this is the same red a step deeper:
  /// white on it 5.4:1, it on cream 4.8:1.
  static const press = Color(0xFFD11A1A);
  static const pressDeep = darkRed;

  /// Tiles and ribbons that aren't a team colour (white on it, 5.3:1).
  static const pinkPress = Color(0xFFD1066C);

  /// Outlines, offset drops and text on paper.
  static const ink = navy;
  static const night = Color(0xFF000010);

  /// Paper: the page cream, and its shade.
  static const paper = brandCream;
  static const paperShade = Color(0xFFEADBC0);

  /// Muted text on paper (7:1 on [paper]).
  static const inkMuted = Color(0xFF47465E);

  /// Raised surfaces: dialogs, sheets, bars. Also dark text on light fills.
  static const forest = ink;

  /// Dark screens (the game board, the winners). Lifted a little off
  /// [ink] so ink outlines and drops still show on it.
  static const deep = Color(0xFF0C0B33);

  /// Dark tile and button faces.
  static const ui = Color(0xFF1B1A4A);

  /// Primary accent.
  static const gold = sun;
  static const goldBright = Color(0xFFFFE27A);

  /// Text on dark.
  static const ivory = brandCream;

  /// Paper (cards, picture frames, strips).
  static const cream = paper;
  static const stroke = Color(0xFFD8C8A6);

  /// The main button and alarms. Teams are [cyan] and [sun], so red is
  /// never a team colour.
  static const play = press;
  static const playHover = pressDeep;

  /// Behind artwork.
  static const card = Color(0xFF140F2E);

  /// A form error on paper.
  static const errorOnPaper = Color(0xFFB3261E);

  /// A form error on a dark card.
  static const errorOnDark = Color(0xFFFF8A80);

  /// The main button's face while it can't be pressed.
  static const disabled = Color(0xFF6F7180);

  /// A played tile nobody won.
  static const unclaimed = Color(0xFFB9BAC4);

  /// The shelf sheet: a warmer cream than [paper].
  static const sheet = Color(0xFFF6E6C6);

  /// The near-black under film stills (cover washes and title shadows).
  static const soot = Color(0xFF0A0818);

  /// A cover's hand-lettered title.
  static const filmCream = brandCream;

  /// The title on a narrow cover's ink slab.
  static const slabYellow = sun;

  /// Poster title strip.
  static const poster = ink;

  // Bold accents.
  static const teal = cyan;
  static const orange = Color(0xFFF39223);
  static const green = brandGreen;
  static const purple = pinkPress;
  static const blue = logoBlue;
  static const pink = Color(0xFFFF0A84);
  static const maroon = darkRed;

  // Art and depth: the inks behind the brand art, covers and shadows.
  // Most are drawn at an alpha (`.withAlpha`), never as flat fills.

  /// Drop shadows and scrims.
  static const shadow = Color(0xFF000000);

  /// The brand art's dark cast (its badge outline and shadow).
  static const artCast = Color(0xFF1D2321);

  /// The top of a dark glass panel's sheen.
  static const glassTop = Color(0xFF353D3A);

  /// A category cover: its warm-black scrim, ember edge, lamp glow, and the
  /// brick behind a cover with no picture.
  static const coverShade = Color(0xFF120A06);
  static const coverEmber = Color(0xFF281206);
  static const coverGlow = Color(0xFFD9A55A);
  static const coverBrick = Color(0xFF7A2E22);

  /// A cover title's offset shadow, per category tone (the website's
  /// `components/brand/cover.tsx`).
  static const coverAmber = Color(0xFFF0B323);
  static const coverTeal = Color(0xFF5FC0C4);
  static const coverSand = Color(0xFFE9C46A);
  static const coverRose = Color(0xFFF6A5BF);

  /// The smoke over home's play card picture.
  static const homeSmoke = Color(0xFF22160E);

  /// The hot centre of a promo banner's bulb.
  static const bulbCore = Color(0xFFFFFBE0);

  /// The rainbow stripe, outside in.
  static const rainbow = [press, orange, sun, green, cyan, logoBlue];

  /// One colour family per board slot, as the design's posters frame them.
  static const categoryColors = [green, cyan, press, sun, logoBlue, pinkPress];

  /// Text colour that reads best on [background]: navy ink or white,
  /// whichever has the higher contrast.
  static Color inkOn(Color background) {
    final l = background.computeLuminance();
    final onInk = (l + 0.05) / (ink.computeLuminance() + 0.05);
    final onWhite = 1.05 / (l + 0.05);
    return onInk >= onWhite ? ink : const Color(0xFFFFFFFF);
  }
}

/// Cairo for text and titles, Rakkas for posters and scores.
abstract final class AppFonts {
  /// Rakkas: the logo lettering, posters, promo titles and scores.
  static const display = 'Rakkas';
  static const sans = 'Cairo';
  static const num = 'Rakkas';
  static const poster = 'Rakkas';

  /// Rakkas has Arabic and Latin; Cairo covers anything it lacks.
  static const displayFallback = [sans];
}

/// Named spacing steps, on a 4 dp grid. New and touched code uses these
/// instead of typed numbers.
abstract final class AppSpace {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 24;
}

/// Named corner sizes.
abstract final class AppRadius {
  static const double sm = 10;
  static const double md = 14;
  static const double lg = 20;
  static const double sheet = 28;
  static const double pill = 999;
}

/// Named timings: a press, a quick change, the usual move, a slow reveal and
/// a number counting up. Pass them through `motionFor` so reduced motion
/// still wins.
abstract final class AppMotion {
  static const press = Duration(milliseconds: 120);
  static const quick = Duration(milliseconds: 200);
  static const base = Duration(milliseconds: 350);
  static const slow = Duration(milliseconds: 600);
  static const count = Duration(milliseconds: 1200);
}

/// Text style helpers. Heights follow Tailwind v4's default line heights so
/// spacing matches the web build.
///
/// Without a [color], text takes the surface's colour from the nearest
/// [DefaultTextStyle]: cream on dark screens, ink on paper (see `Paper`).
abstract final class AppText {
  /// Text sizes by role. Nothing is smaller than [caption]: Arabic gets
  /// hard to read under 13.
  static const double caption = 13;
  static const double body = 15;
  static const double label = 16;
  static const double title = 20;
  static const double headline = 26;
  static const double hero = 40;

  /// Line height Tailwind pairs with each named size.
  static double? _tailwindHeight(double size) => switch (size) {
    12 => 16 / 12,
    14 => 20 / 14,
    16 => 1.5,
    18 => 28 / 18,
    20 => 28 / 20,
    24 => 32 / 24,
    30 => 36 / 30,
    _ => 1.5, // Arbitrary sizes inherit the body's 1.5.
  };

  static TextStyle sans(
    double size, {
    FontWeight weight = FontWeight.w400,
    Color? color,
    double? height,
  }) => TextStyle(
    fontFamily: AppFonts.sans,
    fontSize: size,
    fontWeight: weight,
    color: color,
    height: height ?? _tailwindHeight(size),
    leadingDistribution: TextLeadingDistribution.even,
  );

  /// Titles and headings: Cairo Black, the text face, so titles, questions
  /// and instructions read in one clear face (the Dec 5 notes).
  static TextStyle display(double size, {Color? color, double? height}) =>
      TextStyle(
        fontFamily: AppFonts.sans,
        fontSize: size,
        fontWeight: FontWeight.w900,
        color: color,
        height: height ?? _tailwindHeight(size),
        leadingDistribution: TextLeadingDistribution.even,
      );

  /// Scores and points in Rakkas. It has one weight, so [weight] only
  /// matters to the fallback font.
  static TextStyle num(
    double size, {
    FontWeight weight = FontWeight.w400,
    Color color = AppColors.gold,
    double? height,
  }) => TextStyle(
    fontFamily: AppFonts.num,
    fontFamilyFallback: AppFonts.displayFallback,
    fontSize: size,
    fontWeight: weight,
    color: color,
    height: height ?? _tailwindHeight(size),
    leadingDistribution: TextLeadingDistribution.even,
    fontFeatures: const [FontFeature.tabularFigures()],
  );

  /// Poster and promo titles in Rakkas.
  static TextStyle poster(double size, {Color? color, double? height}) =>
      TextStyle(
        fontFamily: AppFonts.poster,
        fontSize: size,
        fontWeight: FontWeight.w400,
        color: color,
        height: height ?? 1.05,
        leadingDistribution: TextLeadingDistribution.even,
      );
}

abstract final class AppTheme {
  static ThemeData dark() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      fontFamily: AppFonts.sans,
      // Android's zoom transition steps aside with animations off. (iOS
      // keeps its own, for the edge swipe back.)
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CalmPageTransitions(
            ZoomPageTransitionsBuilder(),
          ),
        },
      ),
      colorScheme: const ColorScheme.dark(
        primary: AppColors.gold,
        onPrimary: AppColors.ink,
        secondary: AppColors.play,
        onSecondary: Colors.white,
        surface: AppColors.deep,
        onSurface: AppColors.ivory,
        error: AppColors.play,
      ),
      scaffoldBackgroundColor: AppColors.deep,
      splashFactory: NoSplash.splashFactory,
      highlightColor: Colors.transparent,
      snackBarTheme: SnackBarThemeData(
        contentTextStyle: TextStyle(
          fontFamily: AppFonts.sans,
          color: AppColors.ivory,
        ),
      ),
      textSelectionTheme: const TextSelectionThemeData(
        selectionColor: AppColors.gold,
        cursorColor: AppColors.gold,
      ),
    );
    return base.copyWith(
      textTheme: base.textTheme.apply(
        fontFamily: AppFonts.sans,
        bodyColor: AppColors.ivory,
        displayColor: AppColors.ivory,
      ),
    );
  }
}

/// The surface a widget sits on, read from the text colour it inherits:
/// light text means a dark surface, dark text means paper.
extension SurfaceColors on BuildContext {
  /// The text colour here.
  Color get textColor =>
      DefaultTextStyle.of(this).style.color ?? AppColors.ivory;

  /// True on paper (dark text).
  bool get onPaper => textColor.computeLuminance() < 0.3;

  /// Secondary text: a little lighter than [textColor], still AA.
  Color get mutedText =>
      onPaper ? AppColors.inkMuted : AppColors.ivory.withValues(alpha: 0.72);

  /// The accent for small headings and links: yellow on dark, deep red on
  /// paper (yellow on cream fails contrast, and so, just, does the button
  /// red: 4.4:1).
  Color get accentText => onPaper ? AppColors.pressDeep : AppColors.gold;

  /// Hairlines and faint fills.
  Color get faint => onPaper
      ? AppColors.ink.withValues(alpha: 0.14)
      : Colors.white.withValues(alpha: 0.1);
}
