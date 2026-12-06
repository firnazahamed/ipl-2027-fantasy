// IPL team logos (ESPNcricinfo image paths, from the 2026 squads page). A team without a logo
// here (a defunct one, say) keeps the text badge.
const TEAMS: Record<string, { name: string; logo: string }> = {
  CSK: { name: "Chennai Super Kings", logo: "/lsci/db/PICTURES/CMS/313400/313421.logo.png" },
  DC: { name: "Delhi Capitals", logo: "/lsci/db/PICTURES/CMS/313400/313422.logo.png" },
  GT: { name: "Gujarat Titans", logo: "/lsci/db/PICTURES/CMS/334700/334707.png" },
  KKR: { name: "Kolkata Knight Riders", logo: "/lsci/db/PICTURES/CMS/313400/313419.logo.png" },
  LSG: { name: "Lucknow Super Giants", logo: "/lsci/db/PICTURES/CMS/415000/415032.png" },
  MI: { name: "Mumbai Indians", logo: "/lsci/db/PICTURES/CMS/415900/415944.png" },
  PBKS: { name: "Punjab Kings", logo: "/lsci/db/PICTURES/CMS/414800/414846.png" },
  RR: { name: "Rajasthan Royals", logo: "/lsci/db/PICTURES/CMS/400400/400406.png" },
  RCB: { name: "Royal Challengers Bengaluru", logo: "/lsci/db/PICTURES/CMS/378000/378049.png" },
  SRH: { name: "Sunrisers Hyderabad", logo: "/lsci/db/PICTURES/CMS/414800/414845.png" },
};
const ALIAS: Record<string, string> = { PK: "PBKS", KXIP: "PBKS", DD: "DC" };
export const IPL_TEAMS = Object.keys(TEAMS);
export const teamName = (team: string | null) =>
  team ? TEAMS[ALIAS[team.toUpperCase()] ?? team.toUpperCase()]?.name ?? team : null;

export function TeamTag({ team }: { team: string | null }) {
  if (!team) return null;
  const code = ALIAS[team.toUpperCase()] ?? team.toUpperCase();
  const t = TEAMS[code];
  if (!t) return <span className={`team-tag team-${team.toLowerCase()}`}>{team}</span>;
  return (
    <img className="team-logo" src={`https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_80,q_50${t.logo}`}
      alt={t.name} title={t.name} width={22} height={22} loading="lazy" decoding="async" />
  );
}
