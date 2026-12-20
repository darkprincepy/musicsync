export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" fill="none" aria-hidden>
      <rect
        x="6"
        y="6"
        width="188"
        height="188"
        rx="50"
        fill="rgba(255,255,255,0.08)"
        stroke="#fff"
        strokeOpacity="0.4"
        strokeWidth="6"
      />
      <circle cx="82" cy="100" r="34" stroke="#fff" strokeWidth="10" />
      <circle cx="118" cy="100" r="34" stroke="#fff" strokeOpacity="0.55" strokeWidth="10" />
    </svg>
  );
}
