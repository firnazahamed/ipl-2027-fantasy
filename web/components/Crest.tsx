// A fantasy team's logo (the league crest, or one the owner uploaded). Decorative: the team or owner
// name is always written next to it.
export function TeamLogo({ src, size = 34, className = "" }: { src?: string | null; size?: number; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`team-crest ${className}`} src={src} alt="" width={size} height={size} loading="lazy" decoding="async" />;
}
