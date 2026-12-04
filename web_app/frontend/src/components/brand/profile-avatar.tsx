import type { ReactNode } from "react";
import type { AvatarKey } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const navy = "var(--color-navy)";
const red = "var(--color-red)";
const cyan = "var(--color-cyan)";
const yellow = "var(--color-yellow)";
const green = "var(--color-green)";
const cream = "var(--color-cream)";

const icons = {
  fanous: { label: "فانوس", shape: <>
    <path fill={cream} d="M29 22v-5a3 3 0 0 1 6 0v5M24 48h16l3 5H21z" />
    <path fill={yellow} d="m23 28 5-8h8l5 8-2 20H25z" />
    <path fill={cyan} d="M23 28h18l-4 16H27z" /><path d="M32 29v15" />
  </> },
  teapot: { label: "برّاد شاي", shape: <>
    <path fill={cream} d="M44 27c18-6 17 14 0 14M21 31l-10-7-1 9 12 9" />
    <path fill={red} d="M21 24h25l3 8c4 19-29 24-30 6z" />
    <path fill={yellow} d="M21 24q12-15 25 0z" /><path d="M33 16v-4" />
  </> },
  falafel: { label: "طعمية", shape: <>
    <path fill={yellow} d="M12 30q19-16 40 0v10a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z" />
    <path fill={green} d="m12 32 7 4 7-5 7 5 8-5 11 2" />
    <circle cx="31" cy="27" r="11" fill={green} /><path d="M28 23h.1m7 6h.1m-9 2h.1" />
    <path d="M16 39h32" />
  </> },
  microphone: { label: "ميكروفون", shape: <>
    <rect x="23" y="10" width="18" height="30" rx="9" fill={yellow} />
    <path d="M18 30v3a14 14 0 0 0 28 0v-3M32 47v6m-9 0h18M24 21h7m-7 7h7m7-7h2m-2 7h2" />
  </> },
  cassette: { label: "شريط كاسيت", shape: <>
    <rect x="10" y="17" width="44" height="30" rx="5" fill={red} />
    <rect x="17" y="23" width="30" height="12" rx="6" fill={cream} />
    <circle cx="24" cy="29" r="3" fill={yellow} /><circle cx="40" cy="29" r="3" fill={yellow} />
    <path fill={cyan} d="m21 39-3 8h28l-3-8z" />
  </> },
  football: { label: "كورة", shape: <>
    <circle cx="32" cy="32" r="21" fill={cream} />
    <path fill={navy} d="m32 23 9 7-4 10H27l-4-10z" />
    <path d="M32 23V12m9 18 10-5M37 40l6 8M27 40l-6 8m2-18-10-5" />
  </> },
  felucca: { label: "فلوكة", shape: <>
    <path fill={cream} d="M31 11 11 39h20zm5 9 13 19H36z" />
    <path fill={red} d="M11 43h43l-9 9H20z" /><path d="M32 39v4" />
  </> },
  pyramid: { label: "هرم", shape: <>
    <circle cx="47" cy="20" r="7" fill={red} />
    <path fill={yellow} d="M9 49 30 15l25 34z" />
    <path fill={cream} d="m30 15 7 34h18z" /><path d="M18 35h9m-14 8h11" />
  </> },
  "film-reel": { label: "بكرة فيلم", shape: <>
    <path fill={red} d="M35 41h17l5 10H35z" />
    <circle cx="30" cy="31" r="20" fill={cyan} />
    <circle cx="30" cy="31" r="3" fill={navy} />
    <path fill={cream} d="M30 16a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 20a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM20 26a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm20 0a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" />
  </> },
  oud: { label: "عود", shape: <>
    <path fill={yellow} d="m28 30 15-17 7 5-14 19z" />
    <path fill={cream} d="m43 13 5-5 7 6-5 4z" />
    <path fill={red} d="M34 27c12 7 6 22-4 25-10 4-21-5-17-14 3-8 10-17 21-11z" />
    <circle cx="28" cy="37" r="4" fill={navy} /><path d="m21 44 26-29m-28 26 6 5" />
  </> },
  tarboosh: { label: "طربوش", shape: <>
    <path fill={red} d="m20 17-5 31q17 9 34 0l-5-31z" />
    <ellipse cx="32" cy="17" rx="12" ry="5" fill={yellow} />
    <path d="M32 17q17 0 12 18m0 0-3 8m3-8 2 8" />
  </> },
  cat: { label: "قطة", shape: <>
    <path fill={yellow} d="M14 35V15l12 10h12l12-10v20c3 21-39 21-36 0z" />
    <path d="M23 34v2m18-2v2m-12 4 3 3 3-3M13 38l-5-2m5 8-5 2m43-8 5-2m-5 8 5 2" />
  </> },
} satisfies Record<AvatarKey, { label: string; shape: ReactNode }>;

export const profileIcons = Object.entries(icons) as [AvatarKey, (typeof icons)[AvatarKey]][];

export default function ProfileAvatar({ avatarKey, className }: { avatarKey?: AvatarKey | null; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)}
      fill="none" stroke={navy} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="32" cy="32" r="29" fill={cream} />
      {avatarKey && Object.hasOwn(icons, avatarKey) ? icons[avatarKey].shape : (
        <><circle cx="32" cy="25" r="8" fill={cyan} /><path fill={cyan} d="M16 47q1-13 16-13t16 13z" /></>
      )}
    </svg>
  );
}
