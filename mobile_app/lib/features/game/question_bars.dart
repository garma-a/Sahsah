part of 'question_screen.dart';

/// The red bar under the question on the host's phone: who took it, what
/// it's worth, and "confirm". The server gives a question's current value
/// and nothing else, so the worth is shown, not picked.
class _AwardBar extends StatelessWidget {
  const _AwardBar({
    super.key,
    required this.game,
    required this.points,
    required this.choice,
    required this.entrance,
    required this.clear,
    required this.onChoose,
    required this.onConfirm,
  });

  final Game game;
  final int points;

  /// A team, [_QuestionScreenState._nobody], or null before a pick.
  final int? choice;
  final ValueChanged<int?> onChoose;
  final VoidCallback? onConfirm;

  /// How far the bar's entrance is, 0 to 1.
  final double entrance;

  /// Space for the camera cutout at the bar's ends.
  final EdgeInsets clear;

  static const height = 88.0;

  /// The teams pop in one after the other as the bar arrives: they are the
  /// question it asks.
  double _pop(int team) =>
      0.6 +
      0.4 *
          Interval(
            0.3 + 0.14 * team,
            0.86 + 0.14 * team,
            curve: Pop.curve,
          ).transform(entrance);

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    const nobody = _QuestionScreenState._nobody;
    final label = AppText.display(18, height: 1.1, color: Colors.white);

    Widget team(int t) {
      final selected = choice == t;
      final score = game.scores[t];
      final said = lang.count(score);
      return Pressable(
        key: ValueKey('award-team-$t'),
        semanticLabel: lang.t(
          '${game.teamNames[t]}، معاهم $said',
          '${game.teamNames[t]}, ma3ahom $score',
        ),
        selected: selected,
        scale: 0.97,
        onTap: () => onChoose(selected ? null : t),
        // The chosen team gets a thick white outline and a tick; the other
        // stays at full strength, still a choice.
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              height: 60,
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
              decoration: BoxDecoration(
                color: teamColors[t],
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: selected ? Colors.white : AppColors.ink,
                  width: selected ? 5 : 3,
                ),
                boxShadow: [inkDrop(selected ? 1 : 4)],
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Flexible(
                    child: WholeName(
                      name: game.teamNames[t],
                      centered: true,
                      padding: EdgeInsets.zero,
                      style: AppText.display(
                        17,
                        height: 1.15,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                  // With big system text the room goes to the name.
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 16),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        lang.t('معاهم $said', 'Ma3ahom $score'),
                        style: AppText.sans(
                          AppText.caption,
                          weight: FontWeight.w700,
                          color: AppColors.ink,
                          height: 1.2,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (selected)
              PositionedDirectional(
                top: -8,
                end: -8,
                child: Container(
                  width: 26,
                  height: 26,
                  decoration: BoxDecoration(
                    color: AppColors.press,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2.5),
                  ),
                  child: const Icon(
                    LucideIcons.check,
                    size: 15,
                    color: Colors.white,
                  ),
                ),
              ),
          ],
        ),
      );
    }

    final none = choice == nobody;
    final nobodyButton = Pressable(
      key: const ValueKey('award-nobody'),
      semanticLabel: lang.t('محدش كسب', 'Ma7adsh kesb'),
      selected: none,
      scale: 0.97,
      onTap: () => onChoose(none ? null : nobody),
      child: SizedBox(
        width: 112,
        height: 48,
        child: CustomPaint(
          painter: none
              ? null
              : const DashedOutline(color: Colors.white, width: 2.5),
          child: Container(
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 8),
            decoration: none
                ? BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: AppColors.ink, width: 3),
                  )
                : null,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                lang.t('محدش كسب', 'Ma7adsh kesb'),
                style: AppText.sans(
                  14,
                  weight: FontWeight.w800,
                  color: none ? AppColors.ink : Colors.white,
                  height: 1.1,
                ),
              ),
            ),
          ),
        ),
      ),
    );

    final worth = Semantics(
      label: lang.t('النقط: ${lang.toAr(points)}', 'El no2at: $points'),
      excludeSemantics: true,
      child: Container(
        height: 48,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: AppColors.ink,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(
          lang.toAr(points),
          style: AppText.num(22, color: AppColors.sun, height: 1),
        ),
      ),
    );

    // Nothing picked yet: a flat grey pill that says what's missing, not a
    // faded yellow that still looks live on the red bar.
    final waiting = Semantics(
      button: true,
      enabled: false,
      label: lang.t('أكّد، اختار مين كسب', 'Akked, ekhtar meen kesb'),
      excludeSemantics: true,
      child: Container(
        key: const ValueKey('award-confirm'),
        height: 52,
        // Above and below too, or big system text runs into the border.
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: AppColors.unclaimed,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: AppColors.ink, width: 3),
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                lang.t('أكّد', 'Akked'),
                style: AppText.display(
                  18,
                  height: 1.1,
                  color: AppColors.inkMuted,
                ),
              ),
              Text(
                lang.t('اختار مين كسب', 'Ekhtar meen kesb'),
                style: AppText.sans(
                  AppText.caption,
                  weight: FontWeight.w800,
                  color: AppColors.ink,
                  height: 1.1,
                ),
              ),
            ],
          ),
        ),
      ),
    );

    final confirm = SizedBox(
      width: 132,
      child: onConfirm == null
          ? waiting
          : GameButton(
              key: const ValueKey('award-confirm'),
              height: 52,
              radius: 999,
              depth: 4,
              color: AppColors.sun,
              semanticLabel: lang.t('أكّد', 'Akked'),
              onTap: onConfirm,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      lang.t('أكّد', 'Akked'),
                      style: AppText.display(
                        20,
                        height: 1.1,
                        color: AppColors.ink,
                      ),
                    ),
                    const SizedBox(width: 6),
                    const Icon(
                      LucideIcons.check,
                      size: 20,
                      color: AppColors.ink,
                    ),
                  ],
                ),
              ),
            ),
    );

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10) + clear,
      decoration: BoxDecoration(
        // The deeper red: white words on it read at 5:1.
        color: AppColors.press,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(5)],
      ),
      child: LayoutBuilder(
        builder: (context, box) {
          // The bar's own words go first when the row is short (for its
          // text size: large system text needs more room).
          final words =
              box.maxWidth >= MediaQuery.textScalerOf(context).scale(700);
          return Row(
            children: [
              if (words) ...[
                Text(lang.t('مين كسب؟', 'Meen kesb?'), style: label),
                const SizedBox(width: 12),
              ],
              for (final t in const [0, 1]) ...[
                if (t > 0) const SizedBox(width: 10),
                Expanded(
                  child: Transform.scale(scale: _pop(t), child: team(t)),
                ),
              ],
              const SizedBox(width: 10),
              nobodyButton,
              const SizedBox(width: 14),
              if (words) ...[
                Text(lang.t('النقط:', 'El no2at:'), style: label),
                const SizedBox(width: 8),
              ],
              worth,
              const SizedBox(width: 12),
              confirm,
            ],
          );
        },
      ),
    );
  }
}

/// A player's bar under the question: both scores.
class _ScoreBar extends StatelessWidget {
  const _ScoreBar({required this.game});

  final Game game;

  static const height = 64.0;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(child: TeamScore(game: game, team: 0, compact: true)),
        const SizedBox(width: 12),
        Expanded(child: TeamScore(game: game, team: 1, compact: true)),
      ],
    );
  }
}
