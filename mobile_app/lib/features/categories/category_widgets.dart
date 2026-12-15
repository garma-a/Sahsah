import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/load_problem.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/surfaces.dart';
import '../../core/ui/pressable.dart';
import '../../data/catalog.dart';
import '../game/setup_screen.dart';
import '../../core/ui/cover_image.dart';

/// Row heading with an optional "see all" action at the end.
class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.onSeeAll});

  final String title;
  final VoidCallback? onSeeAll;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              header: true,
              child: Text(title, style: AppText.display(24, height: 1.2)),
            ),
          ),
          if (onSeeAll != null)
            Semantics(
              button: true,
              child: Pressable(
                onTap: onSeeAll,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        lang.t('الكل', 'El kol'),
                        style: AppText.sans(
                          14,
                          weight: FontWeight.w600,
                          color: context.accentText,
                        ),
                      ),
                      const SizedBox(width: 2),
                      Icon(
                        lang.ar
                            ? LucideIcons.chevronLeft
                            : LucideIcons.chevronRight,
                        size: 18,
                        color: context.accentText,
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Edge-to-edge horizontal row of category posters.
class PosterRow extends StatelessWidget {
  const PosterRow({super.key, required this.categories, this.width = 132});

  final List<Category> categories;
  final double width;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: Poster.heightFor(width),
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: categories.length,
        separatorBuilder: (_, _) => const SizedBox(width: 12),
        itemBuilder: (context, i) => SizedBox(
          width: width,
          child: CategoryPosterButton(category: categories[i], tone: i),
        ),
      ),
    );
  }
}

/// A poster that opens the category's details sheet.
class CategoryPosterButton extends StatelessWidget {
  const CategoryPosterButton({super.key, required this.category, this.tone});

  final Category category;

  /// Tone index on the shelf; derived from the category when null.
  final int? tone;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Pressable(
      semanticLabel: category.playable
          ? category.name
          : lang.t('${category.name}، قريبًا', '${category.name}, 2orayeb'),
      onTap: () => showCategorySheet(context, category),
      child: Align(
        alignment: Alignment.topCenter,
        child: Poster(
          id: category.id,
          name: category.name,
          cover: coverOf(category),
          tone: tone,
          soon: !category.playable,
        ),
      ),
    );
  }
}

/// Category details: artwork, what it is, and a shortcut to play.
Future<void> showCategorySheet(BuildContext context, Category category) {
  final navigator = Navigator.of(context);
  return showPaperSheet<void>(
    context: context,
    builder: (sheetContext) {
      final lang = sheetContext.lang;
      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Framed in ink like every poster on paper.
              Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  border: Border.all(color: AppColors.ink, width: 3),
                ),
                clipBehavior: Clip.antiAlias,
                child: SizedBox(
                  width: 96,
                  height: 96 / Poster.aspect,
                  child: switch (coverOf(category)) {
                    final cover? => CoverPicture(
                      cover,
                      errorBuilder: (_, _, _) =>
                          const ColoredBox(color: AppColors.card),
                    ),
                    null => const ColoredBox(color: AppColors.card),
                  },
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(
                        category.name,
                        style: AppText.display(
                          28,
                          height: 1.15,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                    if (category.description case final about?) ...[
                      const SizedBox(height: 8),
                      Text(
                        about,
                        style: AppText.sans(
                          14,
                          height: 1.6,
                          color: AppColors.inkMuted,
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Text(
                      category.playable
                          ? lang.t(
                              '${_packs(lang, category.publishedPackCount)}، '
                                  'كل باقة ٦ أسئلة من ٢٠٠ لـ٦٠٠ نقطة',
                              '${category.publishedPackCount} ba2a, kol '
                                  'ba2a 6 as2ela men 200 le 600 no2ta',
                            )
                          : lang.t(
                              'لسه مفيش باقات جاهزة في الفئة دي.',
                              'Lessa mafeesh ba2at gahza fel fe2a di.',
                            ),
                      style: AppText.sans(
                        AppText.caption,
                        weight: FontWeight.w600,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          PlayButton(
            height: 58,
            onPressed: category.playable
                ? () {
                    Navigator.of(sheetContext).pop();
                    openSetup(navigator.context, categoryId: category.id);
                  }
                : null,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.play_arrow_rounded, size: 24),
                const SizedBox(width: 10),
                Text(
                  category.playable
                      ? lang.t('العب بالفئة دي', 'El3ab bel fe2a di')
                      : lang.t('قريبًا', '2orayeban'),
                  // No colour: the button dims the label when disabled.
                  style: AppText.sans(18, weight: FontWeight.w700),
                ),
              ],
            ),
          ),
        ],
      );
    },
  );
}

/// "باقة" after an Arabic count: plural from 3 to 10.
String _packs(LangController lang, int n) =>
    '${lang.toAr(n)} ${n >= 3 && n <= 10 ? 'باقات' : 'باقة'}';

/// What a catalogue page shows before its categories are in: a quiet
/// "loading", or the real reason it failed with a way to try again.
class CatalogStatusView extends StatelessWidget {
  const CatalogStatusView({super.key});

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final catalog = context.catalog;
    final error = catalog.error;
    final color = context.onPaper ? AppColors.ink : AppColors.ivory;
    if (error != null) {
      // Bounded, so a short screen drops the picture instead of spilling.
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.xxl),
          child: LoadProblem(
            icon: LucideIcons.wifiOff,
            title: lang.t('الفئات ما اتحمّلتش', 'El fe2at ma et7ammaletsh'),
            message: error.message(lang),
            action: lang.t('جرّب تاني', 'Garrab tany'),
            onAction: catalog.retry,
          ),
        ),
      );
    }
    // The shape of what's coming: four empty poster frames, and the words
    // under them. A short space keeps only the words.
    final words = Text(
      lang.t('بنجيب الفئات…', 'Bengeeb el fe2at…'),
      style: AppText.sans(16, weight: FontWeight.w600, color: color),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final width = ((box.maxWidth - 48 - 3 * 12) / 4).clamp(0.0, 96.0);
        final height = width * 1.5;
        final room =
            width >= 40 &&
            (!box.hasBoundedHeight || box.maxHeight >= height + 14 + 32 + 64);
        return Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (room) ...[
                  ExcludeSemantics(
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (var i = 0; i < 4; i++) ...[
                          if (i > 0) const SizedBox(width: 12),
                          Container(
                            key: ValueKey('poster-frame-$i'),
                            width: width,
                            height: height,
                            decoration: BoxDecoration(
                              color: color.withValues(alpha: 0.06),
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: color.withValues(alpha: 0.2),
                                width: 3,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
                words,
              ],
            ),
          ),
        );
      },
    );
  }
}
