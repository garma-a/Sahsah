import type { SVGProps } from "react";

const artwork = {
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V4H4v12h4" />
    </>
  ),
  dislike: <path d="M17 13V4h4v9zM17 13l-4 8c-1.7 0-3-1.3-3-3v-3H4.5a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 5.7 4H17" />,
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  gift: (
    <>
      <rect x="3" y="9" width="18" height="12" rx="1.5" />
      <path d="M2 9h20M12 9v12M12 9c-2-4-6-5-6-2 0 2 3 2 6 2zm0 0c2-4 6-5 6-2 0 2-3 2-6 2z" />
    </>
  ),
  home: <path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z" />,
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M17 6l3 3" />
    </>
  ),
  like: <path d="M7 11v9H3v-9zM7 11l4-8c1.7 0 3 1.3 3 3v3h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 18.3 20H7" />,
  packs: (
    <>
      <path d="M3 8l9-5 9 5v8l-9 5-9-5z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  pause: (
    <>
      <rect x="6" y="5" width="4" height="14" fill="currentColor" stroke="none" />
      <rect x="14" y="5" width="4" height="14" fill="currentColor" stroke="none" />
    </>
  ),
  play: <path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none" />,
  posters: (
    <>
      <rect x="6" y="3" width="14" height="16" rx="2" />
      <path d="M3 7v12a3 3 0 0 0 3 3h10M6 15l4-4 3 3 3-4 4 5" />
    </>
  ),
  refund: <path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" />,
  restart: <path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M10 3h4l.6 2.7 1.7 1 2.6-.8 2 3.4-2 1.9v1.6l2 1.9-2 3.4-2.6-.8-1.7 1L14 21h-4l-.6-2.7-1.7-1-2.6.8-2-3.4 2-1.9v-1.6l-2-1.9 2-3.4 2.6.8 1.7-1L10 3Z" />
    </>
  ),
  star: <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z" fill="currentColor" />,
  tokens: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9 9.5h4.5a2 2 0 0 1 0 4H10a2 2 0 0 0 0 4h5" />
    </>
  ),
  whatsapp: <path d="M21 12a9 9 0 0 1-13.3 7.9L3 21l1.2-4.5A9 9 0 1 1 21 12z" />,
  zoom: <path d="M4 9V4h5M20 15v5h-5" />,
};

export type IconName = keyof typeof artwork;

type IconProps = Omit<SVGProps<SVGSVGElement>, "name" | "children"> & { name: IconName };

export default function Icon({ name, ...props }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {artwork[name]}
    </svg>
  );
}
