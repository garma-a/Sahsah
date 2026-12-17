part of 'question_screen.dart';

/// "Who took the points?" before leaving an open question. Pops a team
/// index, [nobody], or null to keep playing.
class _LeaveDialog extends StatefulWidget {
  const _LeaveDialog({
    required this.questionId,
    required this.teamNames,
    required this.points,
    required this.onReveal,
  });

  static const nobody = -1;

  final String questionId;
  final List<String> teamNames;
  final int points;

  /// The host asked to see the answer from here; it counts as a reveal.
  final VoidCallback onReveal;

  @override
  State<_LeaveDialog> createState() => _LeaveDialogState();
}

class _LeaveDialogState extends State<_LeaveDialog> {
  // Pressing back by mistake mustn't spoil the answer: it shows only once
  // the server has revealed it.

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = Navigator.of(context);
    final game = context.game;
    final question = game.question(widget.questionId);
    final shown = game.progressOf(widget.questionId).revealed;
    // A memory question can't be settled before its picture is hidden once.
    final asked =
        shown ||
        (game.viewOf(widget.questionId)?.controls.contains('reveal_answer') ??
            false);
    final teamNames = widget.teamNames;
    final points = widget.points;

    Widget team(int i) => GameButton(
      key: ValueKey('leave-team-$i'),
      height: 54,
      radius: 16,
      depth: 5,
      color: teamColors[i],
      onTap: () => nav.pop(i),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(
          children: [
            Expanded(
              child: Text(
                teamNames[i],
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.sans(
                  16,
                  weight: FontWeight.w700,
                  color: AppColors.inkOn(teamColors[i]),
                ),
              ),
            ),
            Text(
              '+${lang.toAr(points)}',
              textDirection: TextDirection.ltr,
              style: AppText.num(17, color: AppColors.inkOn(teamColors[i])),
            ),
          ],
        ),
      ),
    );

    // A paper card, like the website's award panel: ink text, ink edge.
    return Dialog(
      backgroundColor: AppColors.paper,
      insetPadding: const EdgeInsets.symmetric(horizontal: 40, vertical: 16),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: const BorderSide(color: AppColors.ink, width: 4),
      ),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: AppColors.ink),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  asked
                      ? lang.t(
                          'قبل ما ترجعوا… مين خد النقط؟',
                          'Abl ma terga3o… meen khad el no2at?',
                        )
                      : lang.t(
                          'السؤال لسه ما اتسألش',
                          'El so2al lessa ma etsa2alsh',
                        ),
                  textAlign: TextAlign.center,
                  style: AppText.display(24, height: 1.2),
                ),
                const SizedBox(height: 4),
                Text(
                  asked
                      ? lang.t(
                          'السؤال لازم يتحسم عشان ترجعوا للوحة.',
                          'El so2al lazem yet7esem 3ashan terga3o lel lo7a.',
                        )
                      : lang.t(
                          'اعرضوا الصورة وخبّوها، وبعدين تقدروا تحسموه.',
                          'E3rodo el soura w khabbooha, w ba3deen te2daro tet7asmoh.',
                        ),
                  textAlign: TextAlign.center,
                  style: AppText.sans(13, color: AppColors.inkMuted),
                ),
                const SizedBox(height: 10),
                if (asked && !shown)
                  Center(
                    child: OutlinedButton.icon(
                      key: const ValueKey('leave-show-answer'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 44),
                        backgroundColor: Colors.white,
                        side: const BorderSide(
                          color: AppColors.ink,
                          width: 2.5,
                        ),
                        shape: const StadiumBorder(),
                      ),
                      onPressed: game.busy ? null : widget.onReveal,
                      icon: const Icon(
                        LucideIcons.eye,
                        size: 16,
                        color: AppColors.ink,
                      ),
                      label: Text(
                        lang.t(
                          'الإجابة مخفية · اظهروها',
                          'El egaba makhfeya · ezharooha',
                        ),
                        style: AppText.sans(
                          14,
                          weight: FontWeight.w700,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                  )
                else if (shown)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.sun,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.ink, width: 2.5),
                    ),
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: lang.t('الإجابة: ', 'El egaba: '),
                            style: AppText.sans(
                              14,
                              weight: FontWeight.w700,
                              color: AppColors.inkMuted,
                            ),
                          ),
                          TextSpan(
                            text: question.answer,
                            style: AppText.sans(
                              15,
                              weight: FontWeight.w700,
                              color: AppColors.ink,
                            ),
                          ),
                        ],
                      ),
                      textAlign: TextAlign.center,
                    ),
                  ),
                if (asked) ...[
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(child: team(0)),
                      const SizedBox(width: 10),
                      Expanded(child: team(1)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  GlassButton(
                    height: 50,
                    icon: LucideIcons.x,
                    label: lang.t('ولا حد', 'Wala 7ad'),
                    onTap: () => nav.pop(_LeaveDialog.nobody),
                  ),
                ],
                const SizedBox(height: 4),
                TextButton.icon(
                  key: const ValueKey('leave-stay'),
                  onPressed: () => nav.pop(),
                  icon: const Icon(
                    LucideIcons.undo2,
                    size: 16,
                    color: AppColors.pressDeep,
                  ),
                  label: Text(
                    asked
                        ? lang.t('لأ، كمّلوا السؤال', 'La2, kammelo el so2al')
                        : lang.t(
                            'تمام، كمّلوا السؤال',
                            'Tamam, kammelo el so2al',
                          ),
                    style: AppText.sans(
                      14,
                      weight: FontWeight.w700,
                      color: AppColors.pressDeep,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
