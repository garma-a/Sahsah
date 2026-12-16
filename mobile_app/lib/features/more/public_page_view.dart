import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/api/sahsah_api.dart' show ApiError;
import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/load_problem.dart';
import '../../data/catalog.dart';
import '../shell/app_route.dart';

/// A public page staff publish in the dashboard (`GET /v1/pages/:slug`):
/// about, privacy, terms or the FAQ, in the app's language. Until staff
/// publish it, it says so, rather than showing made-up text.
class PublicPageView extends StatefulWidget {
  const PublicPageView({super.key, required this.slug});

  final PageSlug slug;

  @override
  State<PublicPageView> createState() => _PublicPageViewState();
}

class _PublicPageViewState extends State<PublicPageView> {
  Future<PublicPage>? _page;
  bool? _ar;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Loads again when the language changes: each has its own text.
    final ar = context.lang.ar;
    if (ar != _ar) {
      _ar = ar;
      _load();
    }
  }

  @override
  void didUpdateWidget(PublicPageView old) {
    super.didUpdateWidget(old);
    if (old.slug != widget.slug) _load();
  }

  void _load() {
    final language = _ar! ? ContentLanguage.ar : ContentLanguage.franco;
    final page = context.catalog.page(widget.slug, language);
    setState(() {
      _page = page;
    });
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return FutureBuilder<PublicPage>(
      future: _page,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: 48),
            child: Center(
              child: CircularProgressIndicator(color: AppColors.ink),
            ),
          );
        }
        final error = snap.error;
        if (error is ApiError && error.status == 404) {
          return LoadProblem(
            icon: LucideIcons.fileClock,
            title: lang.t(
              'الصفحة دي لسه مش جاهزة',
              'El saf7a di lessa mesh gahza',
            ),
            message: lang.t(
              'فريق صح صح لسه بيكتبها. لو عندك سؤال، كلمنا.',
              'Team Sa7Sa7 lessa beyektebha. Law 3andak so2al, kalemna.',
            ),
            action: lang.t('كلّمنا', 'Kallemna'),
            onAction: () => ShellNav.maybeOf(context)?.go(AppRoute.contact),
          );
        }
        if (error != null || !snap.hasData) {
          return LoadProblem(
            icon: LucideIcons.wifiOff,
            title: lang.t('الصفحة ما فتحتش', 'El saf7a ma fata7etsh'),
            message: error is ApiError
                ? error.message(lang)
                : lang.t('حصلت مشكلة.', '7aslet moshkela.'),
            action: lang.t('جرّب تاني', 'Garrab tany'),
            onAction: _load,
          );
        }
        return _Content(page: snap.data!);
      },
    );
  }
}

class _Content extends StatelessWidget {
  const _Content({required this.page});

  final PublicPage page;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final date = page.updatedAt.toLocal();
    final updated = lang.t(
      'آخر تحديث ${lang.toAr(date.day)}/${lang.toAr(date.month)}/${lang.toAr(date.year)}',
      'Akher ta7dees ${date.day}/${date.month}/${date.year}',
    );
    final body = page.body;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(page.title, style: AppText.display(30, height: 1.15)),
        const SizedBox(height: 4),
        Text(updated, style: AppText.sans(13, color: context.mutedText)),
        const SizedBox(height: 18),
        if (body != null) ..._richText(body),
        for (final (i, item) in page.items.indexed) ...[
          if (i > 0)
            Divider(
              height: 28,
              thickness: 2,
              color: AppColors.ink.withValues(alpha: 0.12),
            ),
          MergeSemantics(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  item.question,
                  style: AppText.sans(17, weight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  item.answer,
                  style: AppText.sans(15, weight: FontWeight.w500, height: 1.6),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

/// Staff write plain text, read as the website reads it
/// (`web_app/frontend/src/lib/rich-text.ts`): a blank line starts a
/// paragraph, "## " a heading and "- " a list item.
List<Widget> _richText(String source) {
  final style = AppText.sans(16, weight: FontWeight.w500, height: 1.6);
  final out = <Widget>[];
  final para = <String>[];
  void flush() {
    if (para.isEmpty) return;
    out.add(
      Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Text(para.join('\n'), style: style),
      ),
    );
    para.clear();
  }

  for (final raw in source.split('\n')) {
    final line = raw.trim();
    if (line.startsWith('## ')) {
      flush();
      out.add(
        Padding(
          padding: const EdgeInsets.only(top: 6, bottom: 8),
          child: Semantics(
            header: true,
            child: Text(
              line.substring(3).trim(),
              style: AppText.display(22, height: 1.3),
            ),
          ),
        ),
      );
    } else if (line.startsWith('- ')) {
      flush();
      out.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(child: Text('•  ', style: style)),
              Expanded(child: Text(line.substring(2).trim(), style: style)),
            ],
          ),
        ),
      );
    } else if (line.isEmpty) {
      flush();
    } else {
      para.add(line);
    }
  }
  flush();
  return out;
}

/// Not published yet, or couldn't load: what happened and one way on.
