import 'package:flutter/painting.dart';

import '../theme/app_theme.dart';

/// The final design's sketched Cairo scenes, one per screen, under a cream
/// or navy wash. The same pictures and washes as the website
/// (`web_app/frontend/src/lib/backdrops.ts`); swap them here.
enum Backdrop {
  home('graffiti', cream: true, strength: 0.1),
  setup('wedding-gorilla', cream: true, strength: 0.5),
  lobby('ahwa', cream: true, strength: 0.3),
  board('ultras', cream: false, strength: 0.5),
  question('kahk-night', cream: false, strength: 0.82),
  winners('old-opera', cream: false, strength: 0.55),
  contact('eid-dinner', cream: true, strength: 0.6),
  join('microbus', cream: true, strength: 0.15),
  info('rooftops', cream: true, strength: 0.6),
  charades('sahel', cream: false, strength: 0.5);

  const Backdrop(this.name_, {required this.cream, required this.strength});

  final String name_;

  /// A cream wash (menus) or a navy one (the game).
  final bool cream;

  /// How much of the wash covers the picture, 0 to 1.
  final double strength;

  String get image => 'assets/backdrops/$name_.webp';

  /// The wash's colour at its strength.
  Color get wash => (cream ? AppColors.brandCream : AppColors.navy).withValues(
    alpha: strength,
  );

  /// The ground under the picture while it loads.
  Color get ground => cream ? AppColors.brandCream : AppColors.navy;
}
