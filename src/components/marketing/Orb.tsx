/**
 * Hero centrepiece. Pure SVG/CSS rather than an image so it stays crisp and
 * adds nothing to the bundle — it stands in for the product render in the
 * reference design.
 */
export function Orb() {
  return (
    <div className="relative aspect-square w-full max-w-[520px] animate-float">
      <div className="absolute inset-[18%] rounded-full bg-gradient-to-br from-zinc-700 via-zinc-900 to-black shadow-[inset_0_0_80px_rgba(0,0,0,0.9)]" />
      <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="core" cx="50%" cy="50%">
            <stop offset="0%" stopColor="#8be9ff" />
            <stop offset="45%" stopColor="#1f9bd4" />
            <stop offset="100%" stopColor="#06263a" />
          </radialGradient>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5a6472" />
            <stop offset="50%" stopColor="#20242b" />
            <stop offset="100%" stopColor="#767f8c" />
          </linearGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="10" /></filter>
        </defs>

        <circle cx="200" cy="200" r="150" fill="none" stroke="url(#ring)" strokeWidth="26" opacity="0.9" />
        <circle cx="200" cy="200" r="150" fill="none" stroke="#c8f560" strokeWidth="1" opacity="0.25" />
        <ellipse cx="200" cy="200" rx="150" ry="52" fill="none" stroke="url(#ring)" strokeWidth="16"
                 transform="rotate(-24 200 200)" opacity="0.75" />

        <circle cx="200" cy="200" r="70" fill="#0b0f14" />
        <circle cx="200" cy="200" r="52" fill="url(#core)" filter="url(#soft)" opacity="0.95" />
        <circle cx="200" cy="200" r="34" fill="url(#core)" />
        <circle cx="200" cy="200" r="16" fill="#e8fbff" opacity="0.85" />

        <circle cx="286" cy="112" r="7" fill="#c8f560" />
        <circle cx="286" cy="112" r="14" fill="#c8f560" opacity="0.25" />
      </svg>
      <div className="pointer-events-none absolute inset-0 rounded-full bg-cyan-400/10 blur-3xl" />
    </div>
  );
}
