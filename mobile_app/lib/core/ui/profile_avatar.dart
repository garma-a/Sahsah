import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// The website's twelve profile pictures (`profile-avatar.tsx`), drawn the
/// same way: a cream disc with a navy-outlined object from Egyptian life.
/// Keys are the API's `AvatarKey`; the labels say them for screen readers.
const profileAvatars = <String, (String, String, String)>{
  'fanous': (
    'فانوس',
    'Fanous',
    '<path fill="#FCF0DC" d="M29 22v-5a3 3 0 0 1 6 0v5M24 48h16l3 5H21z"/><path fill="#FFD43B" d="m23 28 5-8h8l5 8-2 20H25z"/><path fill="#2CC4D9" d="M23 28h18l-4 16H27z"/><path d="M32 29v15"/>',
  ),
  'teapot': (
    'برّاد شاي',
    'Barrad shay',
    '<path fill="#FCF0DC" d="M44 27c18-6 17 14 0 14M21 31l-10-7-1 9 12 9"/><path fill="#FF3131" d="M21 24h25l3 8c4 19-29 24-30 6z"/><path fill="#FFD43B" d="M21 24q12-15 25 0z"/><path d="M33 16v-4"/>',
  ),
  'falafel': (
    'طعمية',
    'Ta3meya',
    '<path fill="#FFD43B" d="M12 30q19-16 40 0v10a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z"/><path fill="#2FBF5B" d="m12 32 7 4 7-5 7 5 8-5 11 2"/><circle cx="31" cy="27" r="11" fill="#2FBF5B"/><path d="M28 23h.1m7 6h.1m-9 2h.1"/><path d="M16 39h32"/>',
  ),
  'microphone': (
    'ميكروفون',
    'Microphone',
    '<rect x="23" y="10" width="18" height="30" rx="9" fill="#FFD43B"/><path d="M18 30v3a14 14 0 0 0 28 0v-3M32 47v6m-9 0h18M24 21h7m-7 7h7m7-7h2m-2 7h2"/>',
  ),
  'cassette': (
    'شريط كاسيت',
    'Shereet cassette',
    '<rect x="10" y="17" width="44" height="30" rx="5" fill="#FF3131"/><rect x="17" y="23" width="30" height="12" rx="6" fill="#FCF0DC"/><circle cx="24" cy="29" r="3" fill="#FFD43B"/><circle cx="40" cy="29" r="3" fill="#FFD43B"/><path fill="#2CC4D9" d="m21 39-3 8h28l-3-8z"/>',
  ),
  'football': (
    'كورة',
    'Kora',
    '<circle cx="32" cy="32" r="21" fill="#FCF0DC"/><path fill="#02011E" d="m32 23 9 7-4 10H27l-4-10z"/><path d="M32 23V12m9 18 10-5M37 40l6 8M27 40l-6 8m2-18-10-5"/>',
  ),
  'felucca': (
    'فلوكة',
    'Felooka',
    '<path fill="#FCF0DC" d="M31 11 11 39h20zm5 9 13 19H36z"/><path fill="#FF3131" d="M11 43h43l-9 9H20z"/><path d="M32 39v4"/>',
  ),
  'pyramid': (
    'هرم',
    'Haram',
    '<circle cx="47" cy="20" r="7" fill="#FF3131"/><path fill="#FFD43B" d="M9 49 30 15l25 34z"/><path fill="#FCF0DC" d="m30 15 7 34h18z"/><path d="M18 35h9m-14 8h11"/>',
  ),
  'film-reel': (
    'بكرة فيلم',
    'Bakarat film',
    '<path fill="#FF3131" d="M35 41h17l5 10H35z"/><circle cx="30" cy="31" r="20" fill="#2CC4D9"/><circle cx="30" cy="31" r="3" fill="#02011E"/><path fill="#FCF0DC" d="M30 16a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 20a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM20 26a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm20 0a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"/>',
  ),
  'oud': (
    'عود',
    '3od',
    '<path fill="#FFD43B" d="m28 30 15-17 7 5-14 19z"/><path fill="#FCF0DC" d="m43 13 5-5 7 6-5 4z"/><path fill="#FF3131" d="M34 27c12 7 6 22-4 25-10 4-21-5-17-14 3-8 10-17 21-11z"/><circle cx="28" cy="37" r="4" fill="#02011E"/><path d="m21 44 26-29m-28 26 6 5"/>',
  ),
  'tarboosh': (
    'طربوش',
    'Tarboosh',
    '<path fill="#FF3131" d="m20 17-5 31q17 9 34 0l-5-31z"/><ellipse cx="32" cy="17" rx="12" ry="5" fill="#FFD43B"/><path d="M32 17q17 0 12 18m0 0-3 8m3-8 2 8"/>',
  ),
  'cat': (
    'قطة',
    'Otta',
    '<path fill="#FFD43B" d="M14 35V15l12 10h12l12-10v20c3 21-39 21-36 0z"/><path d="M23 34v2m18-2v2m-12 4 3 3 3-3M13 38l-5-2m5 8-5 2m43-8 5-2m-5 8 5 2"/>',
  ),
};

/// No picture chosen: a plain head and shoulders, as on the website.
const _none =
    '<circle cx="32" cy="25" r="8" fill="#2CC4D9"/><path fill="#2CC4D9" d="M16 47q1-13 16-13t16 13z"/>';

/// The profile picture for [avatarKey], [size] across. Decorative: the
/// name next to it says who it is.
class ProfileAvatar extends StatelessWidget {
  const ProfileAvatar(this.avatarKey, {super.key, this.size = 48});

  final String? avatarKey;
  final double size;

  @override
  Widget build(BuildContext context) {
    final shape = profileAvatars[avatarKey]?.$3 ?? _none;
    return ExcludeSemantics(
      child: SvgPicture.string(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" '
        'stroke="#02011E" stroke-width="3" stroke-linecap="round" '
        'stroke-linejoin="round"><circle cx="32" cy="32" r="29" '
        'fill="#FCF0DC"/>$shape</svg>',
        width: size,
        height: size,
      ),
    );
  }
}
