import { initials, photoUrl } from "@/lib/format";

/** A player's headshot, or their initials on a tinted disc when ESPN has no photo. */
export function Avatar({ name, image, size = "md" }: { name: string; image?: string | null; size?: "sm" | "md" | "lg" }) {
  const w = size === "lg" ? 160 : 80;
  return (
    <span className={`avatar avatar-${size}`} aria-hidden>
      {image
        ? <img src={photoUrl(image, w)} alt="" loading={size === "lg" ? "eager" : "lazy"} decoding="async" width={w} height={w} />
        : <span className="avatar-initials">{initials(name)}</span>}
    </span>
  );
}
