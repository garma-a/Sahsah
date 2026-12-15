import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../game/ui/game_ui.dart';
import '../../core/ui/motion.dart';
import '../../core/ui/paper_scroll.dart';

/// Labelled text field in the app's dark style.
class SahsahField extends StatelessWidget {
  const SahsahField({
    super.key,
    required this.label,
    required this.controller,
    this.fieldKey,
    this.hint,
    this.optional = false,
    this.keyboardType,
    this.ltr = false,
    this.maxLines = 1,
    this.maxLength,
    this.onChanged,
    this.autofillHints,
    this.obscure = false,
    this.onSubmitted,
    this.textInputAction,
  });

  final String label;
  final TextEditingController controller;
  final Key? fieldKey;
  final String? hint;

  /// Adds "(optional)" after the label.
  final bool optional;
  final TextInputType? keyboardType;

  /// Phone numbers and emails read left to right in Arabic too.
  final bool ltr;
  final int maxLines;
  final int? maxLength;
  final ValueChanged<String>? onChanged;
  final Iterable<String>? autofillHints;

  /// Hides what's typed (a passcode).
  final bool obscure;
  final ValueChanged<String>? onSubmitted;
  final TextInputAction? textInputAction;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    // On paper the field is the website's input: white with an ink edge
    // and a cyan ring when focused. On dark it stays a faint glass field.
    final paper = context.onPaper;
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: paper
          ? const BorderSide(color: AppColors.ink, width: 2.5)
          : BorderSide(color: Colors.white.withValues(alpha: 0.14)),
    );
    // One node for screen readers: the field is announced with its name
    // ("رقم المستلم, edit box"), not as a bare edit box after a loose line.
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text.rich(
            TextSpan(
              text: label,
              style: AppText.sans(13, weight: FontWeight.w700),
              children: [
                if (optional)
                  TextSpan(
                    text: lang.t(' (اختياري)', ' (e5tyary)'),
                    style: AppText.sans(
                      AppText.caption,
                      color: context.mutedText,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          TextField(
            key: fieldKey,
            controller: controller,
            keyboardType: keyboardType,
            maxLines: maxLines,
            maxLength: maxLength,
            onChanged: onChanged,
            onSubmitted: onSubmitted,
            textInputAction: textInputAction,
            autofillHints: autofillHints,
            obscureText: obscure,
            autocorrect: !obscure,
            enableSuggestions: !obscure,
            textDirection: ltr ? TextDirection.ltr : null,
            textAlign: TextAlign.start,
            style: AppText.sans(
              16,
              weight: FontWeight.w600,
              color: context.textColor,
            ),
            cursorColor: paper ? AppColors.ink : AppColors.gold,
            decoration: InputDecoration(
              hintText: hint,
              hintTextDirection: ltr ? TextDirection.ltr : null,
              hintStyle: AppText.sans(15, color: context.mutedText),
              counterText: '',
              isDense: true,
              filled: true,
              fillColor: paper
                  ? Colors.white
                  : Colors.white.withValues(alpha: 0.06),
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 14,
                vertical: 13,
              ),
              border: border,
              enabledBorder: border,
              focusedBorder: border.copyWith(
                borderSide: paper
                    ? const BorderSide(color: AppColors.cyan, width: 3)
                    : const BorderSide(color: AppColors.gold, width: 2),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A row of pill options; the selected one is filled yellow.
class ChoicePills<T> extends StatelessWidget {
  const ChoicePills({
    super.key,
    required this.options,
    required this.selected,
    required this.onSelect,
  });

  final List<(T, String, IconData?)> options;
  final T selected;
  final ValueChanged<T> onSelect;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final (value, label, icon) in options)
          _Pill(
            label: label,
            icon: icon,
            selected: value == selected,
            onTap: () => onSelect(value),
          ),
      ],
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
  });

  final String label;
  final IconData? icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final paper = context.onPaper;
    final ink = selected || paper ? AppColors.ink : AppColors.ivory;
    return Semantics(
      button: true,
      selected: selected,
      child: Pressable(
        onTap: onTap,
        child: AnimatedContainer(
          duration: motionFor(context, const Duration(milliseconds: 160)),
          height: 48,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: selected
              ? BoxDecoration(
                  color: AppColors.gold,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: AppColors.ink, width: 2.5),
                  boxShadow: [inkDrop(3)],
                )
              : paper
              ? paperDecoration(
                  radius: BorderRadius.circular(999),
                  border: 2.5,
                  drop: 0,
                )
              : glassDecoration(
                  radius: BorderRadius.circular(999),
                  shadow: false,
                ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 17, color: ink),
                const SizedBox(width: 7),
              ],
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.sans(14, weight: FontWeight.w700, color: ink),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Inline error, read out by screen readers. Shown under the field it's
/// about, a new message scrolls to the foot of the view with that field
/// just above it: in a panel on a landscape phone both sat under the fold,
/// and a refused send looked like nothing happened.
class FormError extends StatefulWidget {
  const FormError(this.message, {super.key});

  final String? message;

  @override
  State<FormError> createState() => _FormErrorState();
}

class _FormErrorState extends State<FormError> {
  @override
  void initState() {
    super.initState();
    _reveal();
  }

  @override
  void didUpdateWidget(FormError old) {
    super.didUpdateWidget(old);
    if (widget.message != old.message) _reveal();
  }

  void _reveal() {
    if (widget.message == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final box = context.findRenderObject();
      final position = Scrollable.maybeOf(context)?.position;
      final viewport = box == null ? null : RenderAbstractViewport.maybeOf(box);
      if (box == null || position == null || viewport == null) return;
      // At the foot of the view, clear of a panel's faded edge.
      final target =
          (viewport.getOffsetToReveal(box, 1).offset + PaperScroll.fade).clamp(
            position.minScrollExtent,
            position.maxScrollExtent,
          );
      final duration = motionFor(context, const Duration(milliseconds: 250));
      if (duration == Duration.zero) {
        position.jumpTo(target);
      } else {
        position.animateTo(
          target,
          duration: duration,
          curve: Curves.easeOutCubic,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final text = widget.message;
    if (text == null) return const SizedBox.shrink();
    // A light red on dark; the website's error red on paper.
    final red = context.onPaper
        ? AppColors.errorOnPaper
        : AppColors.errorOnDark;
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Semantics(
        liveRegion: true,
        child: Row(
          children: [
            Icon(LucideIcons.circleAlert, size: 16, color: red),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                text,
                style: AppText.sans(13, weight: FontWeight.w600, color: red),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A printed card that groups a form or a list: the website's paper card,
/// with ink text.
class PanelCard extends StatelessWidget {
  const PanelCard({super.key, required this.child, this.padding = 18});

  final Widget child;
  final double padding;

  @override
  Widget build(BuildContext context) {
    return Paper(
      radius: 22,
      drop: 5,
      padding: EdgeInsets.all(padding),
      child: child,
    );
  }
}

/// Bottom sheet for features the backend doesn't have yet (payments,
/// sign-in, the support inbox): says so plainly and offers a next step.
Future<void> showNoticeSheet(
  BuildContext context, {
  required IconData icon,
  required String title,
  required String message,
  String? actionLabel,
  VoidCallback? onAction,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    constraints: const BoxConstraints(maxWidth: 560),
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withValues(alpha: 0.55),
    builder: (sheetContext) {
      final lang = sheetContext.lang;
      return Container(
        decoration: BoxDecoration(
          color: AppColors.forest,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
          border: Border(
            top: BorderSide(color: AppColors.gold.withValues(alpha: 0.4)),
          ),
        ),
        padding: EdgeInsets.fromLTRB(
          22,
          20,
          22,
          20 + MediaQuery.paddingOf(sheetContext).bottom,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: const BoxDecoration(
                      color: AppColors.gold,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(icon, size: 24, color: AppColors.deep),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Text(title, style: AppText.display(26, height: 1.2)),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                message,
                style: AppText.sans(
                  15,
                  height: 1.6,
                  color: AppColors.ivory.withValues(alpha: 0.75),
                ),
              ),
              const SizedBox(height: 18),
              Row(
                children: [
                  Expanded(
                    child: GlassButton(
                      label: lang.t('تمام', 'Tamam'),
                      onTap: () => Navigator.of(sheetContext).pop(),
                    ),
                  ),
                  if (actionLabel != null && onAction != null) ...[
                    const SizedBox(width: 10),
                    Expanded(
                      child: GoldButton(
                        label: actionLabel,
                        onTap: () {
                          Navigator.of(sheetContext).pop();
                          onAction();
                        },
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      );
    },
  );
}

/// The final design's page panel: white (or [color]) with a 4px navy
/// outline and a hard navy drop. Its content scrolls when it doesn't fit
/// (big text, the keyboard up); with no height to fill it simply stacks.
class DesignPanel extends StatefulWidget {
  const DesignPanel({
    super.key,
    required this.child,
    this.color = Colors.white,
    this.border = AppColors.ink,
    this.padding = const EdgeInsets.all(16),
    this.footer,
  });

  final Widget child;
  final Color color;
  final Color border;
  final EdgeInsetsGeometry padding;

  /// The panel's main action, pinned under the part that scrolls so it
  /// is always in reach.
  final Widget? footer;

  @override
  State<DesignPanel> createState() => _DesignPanelState();
}

class _DesignPanelState extends State<DesignPanel> {
  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final DesignPanel(:child, :color, :border, :padding, :footer) = widget;
    final text = AppColors.inkOn(color);
    return Container(
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: border, width: 4),
        boxShadow: [inkDrop(5)],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: DefaultTextStyle.merge(
          style: TextStyle(color: text),
          child: IconTheme.merge(
            data: IconThemeData(color: text),
            child: LayoutBuilder(
              builder: (context, box) {
                final foot = footer;
                if (!box.hasBoundedHeight) {
                  return Padding(
                    padding: padding,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        child,
                        if (foot != null) ...[const SizedBox(height: 12), foot],
                      ],
                    ),
                  );
                }
                // Shows that it scrolls: fields cut off at the fold looked
                // like the whole form.
                final scroll = PaperScroll(
                  controller: _scroll,
                  padding: padding,
                  child: child,
                );
                if (foot == null) return scroll;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: scroll),
                    Container(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
                      decoration: BoxDecoration(
                        border: Border(
                          top: BorderSide(
                            color: text.withValues(alpha: 0.15),
                            width: 2,
                          ),
                        ),
                      ),
                      child: foot,
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

/// Whether a page has the room for the design's side-by-side panels: a
/// landscape screen with its full height (not squeezed by the keyboard).
bool roomForPanels(BoxConstraints box) =>
    box.hasBoundedHeight && box.maxHeight >= 250 && box.maxWidth >= 680;
