import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  session: (
    <>
      <path d="M4 5v14M8 5v14M12 5v14" />
      <path d="M16 6l4 13" />
    </>
  ),
  music: (
    <>
      <path d="M4 6h12M4 10h12M4 14h7" />
      <circle cx="17" cy="17" r="2.4" />
      <path d="M19.4 17V8l3 1" />
    </>
  ),
  fun: (
    <>
      <path d="M4 20l4.2-11.5 7.3 7.3L4 20z" />
      <path d="M12 4.5v1.8M17.8 6.2l-1.2 1.2M19.5 12h-1.8M14.5 8.8c1.2-.9 2.4-.9 3.4 0" />
      <circle cx="19" cy="4.5" r=".6" />
      <circle cx="9.5" cy="3.8" r=".6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  queue: (
    <>
      <path d="M4 7h16M4 12h16M4 17h9" />
    </>
  ),
  chat: <path d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V7a2 2 0 012-2z" />,
  spatial: (
    <>
      <path d="M12 3a9 9 0 019 9" />
      <path d="M21 12a9 9 0 01-9 9" />
      <path d="M12 21a9 9 0 01-9-9" />
      <path d="M3 12a9 9 0 019-9" strokeOpacity=".45" />
      <path d="M19 3l2 .5-.5 2M5 21l-2-.5.5-2" />
      <circle cx="12" cy="12" r="2.2" />
    </>
  ),
  crown: <path d="M4 18h16M5 18L3.5 7l5 4L12 5l3.5 6 5-4L19 18" />,
  shuffle: (
    <>
      <path d="M3 7h3.5c5 0 5 10 10 10H21M3 17h3.5c1.8 0 3-.8 4-2M13.5 9c.9-1.3 2.2-2 4-2H21" />
      <path d="M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" />
    </>
  ),
  repeat: (
    <>
      <path d="M17 3l3 3-3 3" />
      <path d="M4 11V9a3 3 0 013-3h13" />
      <path d="M7 21l-3-3 3-3" />
      <path d="M20 13v2a3 3 0 01-3 3H4" />
    </>
  ),
  qr: (
    <>
      <rect x="3.5" y="3.5" width="6" height="6" rx="1" />
      <rect x="14.5" y="3.5" width="6" height="6" rx="1" />
      <rect x="3.5" y="14.5" width="6" height="6" rx="1" />
      <path d="M14.5 14.5h2.5v2.5M20.5 14.5v.01M14.5 20.5h.01M17.5 20.5h3v-3" />
    </>
  ),
  volume: (
    <>
      <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4z" />
      <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 9.5v4l2.5 1.5M9.5 3h5" />
    </>
  ),
  metronome: (
    <>
      <path d="M8.5 21h7l2-14.5a1 1 0 00-.5-1L13 3h-2L7 5.5a1 1 0 00-.5 1L8.5 21z" />
      <path d="M12 17l3-8" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 20c.4-3.6 3-5.5 6-5.5s5.6 1.9 6 5.5" />
      <path d="M16 5.5a3 3 0 010 6M18.5 14.8c1.6.8 2.5 2.3 2.7 4.2" />
    </>
  ),
  play: <path d="M7 4.5v15l12.5-7.5L7 4.5z" fill="currentColor" />,
  pause: (
    <>
      <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" />
      <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" />
    </>
  ),
  prev: (
    <>
      <path d="M18 5v14L8.5 12 18 5z" fill="currentColor" />
      <path d="M6 5v14" />
    </>
  ),
  next: (
    <>
      <path d="M6 5v14l9.5-7L6 5z" fill="currentColor" />
      <path d="M18 5v14" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" />
    </>
  ),
  moon: <path d="M20 14.2A8.2 8.2 0 019.8 4 8.2 8.2 0 1020 14.2z" />,
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7.5a2 2 0 002 2h2.5" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  everyone: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
    </>
  ),
};

export type IconName = keyof typeof PATHS | string;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

export function countryFlag(code?: string): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 127397 + c.charCodeAt(0)));
}
