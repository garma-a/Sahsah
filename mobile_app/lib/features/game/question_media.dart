part of 'question_screen.dart';

// ---- Pictures --------------------------------------------------------------

/// The question picture in a polaroid frame. Tap to open it full screen
/// and zoom. It comes from a short-lived link; until the link is in, the
/// frame waits.
class _Photo extends StatelessWidget {
  const _Photo({required this.question, required this.image, this.aspect});

  final Question question;
  final MediaRef image;

  /// Width / height of the frame; the question's kind decides by default.
  final double? aspect;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final provider = context.game.image(image);
    final frame = aspect ?? _photoAspect(question);
    if (provider == null) {
      return _Framed(
        aspect: frame,
        child: const Center(
          child: SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(
              strokeWidth: 3,
              color: AppColors.gold,
            ),
          ),
        ),
      );
    }
    Widget picture({required bool full}) => _Picture(
      image: provider,
      fit: full || question.kind == QuestionKind.staged
          ? BoxFit.contain
          : (question.isPictureRound ? BoxFit.contain : BoxFit.cover),
    );
    return _Framed(
      aspect: frame,
      child: Semantics(
        button: true,
        label: lang.t('كبّر الصورة', 'Kabbar el soora'),
        child: GestureDetector(
          onTap: () => showPhotoViewer(context, (_) => picture(full: true)),
          child: LayoutBuilder(
            builder: (context, box) {
              // On a small picture the label would cover too much of it.
              final compact = box.maxWidth < 160;
              return Stack(
                fit: StackFit.expand,
                children: [
                  picture(full: false),
                  PositionedDirectional(
                    bottom: compact ? 6 : 8,
                    end: compact ? 6 : 8,
                    child: ExcludeSemantics(
                      child: Container(
                        height: compact ? 26 : 30,
                        width: compact ? 26 : null,
                        padding: compact
                            ? null
                            : const EdgeInsets.symmetric(horizontal: 12),
                        decoration: BoxDecoration(
                          color: AppColors.ink,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(
                              LucideIcons.maximize2,
                              size: 14,
                              color: Colors.white,
                            ),
                            if (!compact) ...[
                              const SizedBox(width: 6),
                              Text(
                                lang.t('كبّر', 'Kabbar'),
                                style: AppText.sans(
                                  13,
                                  weight: FontWeight.w800,
                                  color: Colors.white,
                                  height: 1.1,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

/// A clue round: the picture, with the latest clue card under it, each with
/// as much room as the other. Each frame takes its own picture's shape, so
/// neither gets dark bars; until a picture's shape is known, clue cards
/// assume wide.
class _WithClue extends StatelessWidget {
  const _WithClue({required this.question});

  final Question question;

  @override
  Widget build(BuildContext context) {
    Widget framed(MediaRef image, double fallback) {
      Widget photo(double aspect) =>
          _Photo(question: question, image: image, aspect: aspect);
      final provider = context.game.image(image);
      if (provider == null) return photo(fallback);
      return _ImageAspect(image: provider, fallback: fallback, builder: photo);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(child: framed(question.image!, _photoAspect(question))),
        const SizedBox(height: 8),
        Expanded(child: framed(question.clue!, 16 / 10)),
      ],
    );
  }
}

/// A cream photo frame, turned a little, sized to a picture of [aspect]
/// (width / height): it grows as large as its box allows and leaves no
/// empty bars around the picture.
class _Framed extends StatelessWidget {
  const _Framed({required this.aspect, required this.child});

  final double aspect;
  final Widget child;

  static const _pad = 6.0;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, box) {
        var w = math.max(0.0, box.maxWidth - _pad * 2);
        var h = w / aspect;
        final maxH = math.max(0.0, box.maxHeight - _pad * 2);
        if (h > maxH) {
          h = maxH;
          w = h * aspect;
        }
        return Center(
          child: Transform.rotate(
            angle: -0.012,
            child: Container(
              width: w + _pad * 2,
              height: h + _pad * 2,
              padding: const EdgeInsets.all(_pad),
              // A white print with an ink edge, pinned a little crooked.
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(8),
                color: Colors.white,
                border: Border.all(color: AppColors.ink, width: 3),
                boxShadow: [inkDrop(5)],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(4),
                // Dark behind the picture, so anything drawn there (the
                // memory round's notes) stays light.
                child: ColoredBox(
                  color: AppColors.deep,
                  child: DefaultTextStyle.merge(
                    style: const TextStyle(color: AppColors.ivory),
                    child: IconTheme.merge(
                      data: const IconThemeData(color: AppColors.ivory),
                      child: child,
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// A question picture. The server sends it already cropped or in grey
/// where the format asks for it, and the full picture with the answer.
class _Picture extends StatelessWidget {
  const _Picture({required this.image, required this.fit});

  final ImageProvider<Object> image;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    return Image(
      image: image,
      fit: fit,
      width: double.infinity,
      height: double.infinity,
      gaplessPlayback: true,
      errorBuilder: (_, _, _) => const Center(
        child: Icon(LucideIcons.imageOff, size: 30, color: AppColors.ivory),
      ),
    );
  }
}

/// A clip the host plays out loud (audio rounds), in the picture's place.
class _ClipCard extends StatefulWidget {
  const _ClipCard({required this.clip, this.hint, this.label});

  final MediaRef? clip;

  /// A spoken clue under the button (`AUDIO_VOICE`).
  final String? hint;

  /// What the button says before it's played.
  final String? label;

  @override
  State<_ClipCard> createState() => _ClipCardState();
}

class _ClipCardState extends State<_ClipCard> {
  AudioPlayer? _player;
  StreamSubscription<PlayerState>? _state;
  bool _playing = false;
  bool _failed = false;

  @override
  void dispose() {
    _state?.cancel();
    _player?.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    final game = context.game;
    final player = _player ??= AudioPlayer();
    if (_playing) {
      await player.pause();
      return;
    }
    // A link renewed if it's about to expire.
    final url = await game.freshMediaUrl(widget.clip);
    if (url == null || !mounted) return;
    _state ??= player.onPlayerStateChanged.listen((s) {
      if (mounted) setState(() => _playing = s == PlayerState.playing);
    });
    try {
      setState(() => _failed = false);
      await player.play(UrlSource(url));
    } on Object {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final ready = context.game.mediaUrl(widget.clip) != null;
    return _Framed(
      aspect: 4 / 3,
      child: Center(
        // Shrinks to a small phone's box; nothing is cut or scrolled.
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 260),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Pressable(
                    semanticLabel: _playing
                        ? lang.t('وقّف المقطع', 'Wa22af el ma2ta3')
                        : lang.t('شغّل المقطع', 'Shaghghal el ma2ta3'),
                    onTap: ready ? _toggle : null,
                    child: Container(
                      width: 84,
                      height: 84,
                      decoration: BoxDecoration(
                        color: ready ? AppColors.gold : AppColors.disabled,
                        shape: BoxShape.circle,
                        border: Border.all(color: AppColors.ink, width: 3),
                        boxShadow: [inkDrop(4)],
                      ),
                      child: ready
                          ? Icon(
                              _playing
                                  ? LucideIcons600.pause
                                  : LucideIcons600.play,
                              size: 38,
                              color: AppColors.ink,
                            )
                          : const Padding(
                              padding: EdgeInsets.all(26),
                              child: CircularProgressIndicator(
                                strokeWidth: 3,
                                color: AppColors.ink,
                              ),
                            ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _failed
                        ? lang.t(
                            'المقطع مشتغلش. جرّب تاني.',
                            'El ma2ta3 mashtaghalsh. Garrab tany.',
                          )
                        : widget.label ??
                              lang.t('اسمعوا كويس', 'Esma3o kwayes'),
                    textAlign: TextAlign.center,
                    style: AppText.display(20, height: 1.2),
                  ),
                  if (widget.hint case final hint?) ...[
                    const SizedBox(height: 6),
                    Text(
                      hint,
                      textAlign: TextAlign.center,
                      style: AppText.sans(14, height: 1.4),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The question couldn't be shown yet: it's opening on the server, or the
/// server refused (the message says why).
class _Opening extends StatelessWidget {
  const _Opening({required this.busy, required this.onRetry, this.why});

  final bool busy;
  final VoidCallback onRetry;

  /// What the server or the line said, when it said something.
  final String? why;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (busy) ...[
            const SizedBox(
              width: 30,
              height: 30,
              child: CircularProgressIndicator(
                strokeWidth: 3,
                color: AppColors.gold,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              lang.t('بنفتح السؤال…', 'Benfta7 el so2al…'),
              style: AppText.display(22),
            ),
          ] else ...[
            Text(
              lang.t('مقدرناش نفتح السؤال', 'Ma2dernash nefta7 el so2al'),
              style: AppText.display(24),
            ),
            if (why case final why?) ...[
              const SizedBox(height: 8),
              Semantics(
                liveRegion: true,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 520),
                  child: Text(
                    why,
                    textAlign: TextAlign.center,
                    style: AppText.sans(16, color: AppColors.ivory),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 150,
                  child: GlassButton(
                    height: 50,
                    icon: lang.ar
                        ? LucideIcons.arrowRight
                        : LucideIcons.arrowLeft,
                    label: lang.t('رجوع', 'Rogoo3'),
                    onTap: () => Navigator.of(context).pop(),
                  ),
                ),
                const SizedBox(width: 12),
                SizedBox(
                  width: 170,
                  child: GoldButton(
                    height: 50,
                    icon: LucideIcons600.rotateCcw,
                    label: lang.t('جرّب تاني', 'Garrab tany'),
                    onTap: onRetry,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// "ركز معايا": show the picture, hide it to ask, revisit if needed.
class _MemoryMedia extends StatelessWidget {
  const _MemoryMedia({
    required this.question,
    required this.progress,
    required this.questionId,
  });

  final Question question;
  final QuestionProgress progress;
  final String questionId;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = context.game;
    final phase = progress.memory;
    final viewing = phase == MemoryPhase.viewing;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: viewing && question.image != null
              ? _Photo(question: question, image: question.image!)
              : _Framed(
                  aspect: _photoAspect(question),
                  child: _MemoryPlaceholder(
                    ready: phase == MemoryPhase.ready,
                    onShow: game.isGuest
                        ? null
                        : () => game.showMemory(questionId),
                  ),
                ),
        ),
        if (phase != MemoryPhase.ready && !game.isGuest) ...[
          const SizedBox(height: 8),
          viewing
              ? GoldButton(
                  height: 46,
                  icon: LucideIcons600.eyeOff,
                  label: lang.t('حفظناها — اسألنا', '7afaznaha — es2alna'),
                  onTap: game.can(questionId, 'hide_memory')
                      ? () => game.hideMemory(questionId)
                      : null,
                )
              : GlassButton(
                  height: 46,
                  icon: LucideIcons.eye,
                  label: lang.t('ارجع للصورة', 'Erga3 lel soora'),
                  onTap: game.can(questionId, 'show_memory')
                      ? () => game.showMemory(questionId)
                      : null,
                ),
        ],
      ],
    );
  }
}

class _MemoryPlaceholder extends StatelessWidget {
  const _MemoryPlaceholder({required this.ready, required this.onShow});

  final bool ready;

  /// Null on a player's phone: only the host shows the picture.
  final VoidCallback? onShow;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Center(
      // Shrinks to a small phone's box; nothing is cut or scrolled.
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 260),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  ready ? LucideIcons.brain : LucideIcons.eyeOff,
                  size: 34,
                  color: AppColors.gold,
                ),
                const SizedBox(height: 8),
                Text(
                  ready
                      ? lang.t('عيونكم معانا؟', '3eneekom ma3ana?')
                      : lang.t('الصورة اختفت', 'El soora ekhtafet'),
                  textAlign: TextAlign.center,
                  style: AppText.display(22, height: 1.2),
                ),
                if (ready && onShow != null) ...[
                  const SizedBox(height: 10),
                  PlayButton(
                    height: 48,
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    onPressed: onShow,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(LucideIcons600.eye, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          lang.t('اعرض الصورة', 'E3red el soora'),
                          style: AppText.sans(
                            16,
                            weight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
