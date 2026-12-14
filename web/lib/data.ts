// Loaders: fetch the rows each page needs. Pure shaping lives in views.ts.
import { cache } from "react";
import { select } from "./rest";

export type Season = { year: number; competition: string; status: "setup" | "live" | "complete";
  rules?: { lineup?: Partial<Record<"xi_size" | "max_overseas" | "min_batters" | "min_bowlers" | "min_wicketkeepers", number>> } };
export type SeasonOwner = { season: number; owner: string; team_name: string;
  logo?: string | null;       // path in the "team-logos" bucket (migration 011)
  logoUrl?: string | null };  // filled in on load: this season's logo, else the owner's latest earlier one
export type Week = { season: number; week_no: number; label: string | null; lock_at: string | null };
export type Match = {
  id: string; season: number; match_no: number; week_no: number | null;
  status: "scheduled" | "live" | "complete" | "abandoned";
  team1: string | null; team2: string | null; starts_at: string | null;
  winner_team_no: number | null; player_of_match: string | null;
  result?: string | null; venue?: string | null;   // migration 009: ESPN's result line and ground
  score1?: string | null; score2?: string | null;  // team 1 batted first, e.g. "220/4", "224/4 (19.1 ov)"
};
export type BatLine = { pos?: number; how: string; r: number; b: number; "4s": number; "6s": number; sr: number | null; pts: number[] };
export type BowlLine = { o: string; m: number; r: number; w: number; econ: number | null; dots: number; wd: number; nb: number; pts: number[] };
export type PlayerPoints = {
  match_id: string; player_id: string; team_no: number | null;
  batting: number; bowling: number; fielding: number; bonus: number; total: number;
  unsplit?: number;              // points with no split (2020-2021 owned players, from the old sheets)
  breakdown: { bat?: BatLine; bowl?: BowlLine } | null;
};
export type Slot = "C" | "VC" | "XI" | "SUB" | "BENCH";
export type Lineup = { season: number; week_no: number; owner: string; player_id: string; slot: Slot; position: number; updated_at?: string };
export type OwnerPoints = { match_id: string; owner: string; points: number; lines: Record<string, number> | null };
export type Adjustment = { season: number; owner: string; delta: number; reason: string; match_id: string | null };
export type Player = { id: string; name: string };
export type Honour = { season: number; competition: "IPL" | "WC"; place: number; owner: string };

export type SeasonBundle = {
  season: Season;
  owners: SeasonOwner[];
  weeks: Week[];
  matches: Match[];
  ownerPoints: OwnerPoints[];
  adjustments: Adjustment[];
  lineups: Lineup[];
  playerPoints: PlayerPoints[];
  players: Map<string, string>;
};

export const getSeasons = cache(async (): Promise<Season[]> =>
  select<Season>("seasons", { order: ["year.desc"] }));

/** The live season if there is one, else the latest. */
export const getCurrentYear = cache(async (): Promise<number | null> => {
  const seasons = await getSeasons();
  return (seasons.find((s) => s.status === "live") ?? seasons[0])?.year ?? null;
});

export const getPlayers = cache(async (): Promise<Map<string, string>> => {
  const rows = await select<Player>("players", { select: "id,name" });
  return new Map(rows.map((p) => [p.id, p.name]));
});

/** Public address of a logo in the "team-logos" storage bucket. */
export function logoUrl(path: string | null | undefined): string | null {
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  return path && base ? `${base}/storage/v1/object/public/team-logos/${path}` : null;
}

// Every season's teams ("*" so this still works before migration 011 adds the logo column).
const getAllTeams = cache(async (): Promise<SeasonOwner[]> => select<SeasonOwner>("season_owners", { order: ["season.desc"] }));

/** Team logos started with the 2027 season; earlier seasons never show one. */
export const FIRST_LOGO_SEASON = 2027;

/** An owner's logo for a season: that season's own, else the latest earlier season's (a new season starts with last year's). */
export const getTeamLogo = cache(async (year: number, owner: string): Promise<string | null> => {
  if (year < FIRST_LOGO_SEASON) return null;
  const rows = await getAllTeams();
  return logoUrl(rows.find((r) => r.owner === owner && r.season <= year && r.season >= FIRST_LOGO_SEASON && r.logo)?.logo);
});

export const getSeasonBundle = cache(async (year: number): Promise<SeasonBundle | null> => {
  const [season] = await select<Season>("seasons", { eq: { year } });
  if (!season) return null;
  const [owners, weeks, matches, adjustments, lineups, players] = await Promise.all([
    select<SeasonOwner>("season_owners", { eq: { season: year } }),
    select<Week>("weeks", { eq: { season: year }, order: ["week_no.asc"] }),
    select<Match>("matches", { eq: { season: year }, order: ["match_no.asc"] }),
    select<Adjustment>("point_adjustments", { eq: { season: year } }),
    select<Lineup>("lineups", { eq: { season: year } }),
    getPlayers(),
  ]);
  const ids = matches.map((m) => m.id);
  const [ownerPoints, playerPoints] = ids.length
    ? await Promise.all([
        select<OwnerPoints>("owner_match_points", { select: "match_id,owner,points,lines", in: { match_id: ids } }),
        select<PlayerPoints>("player_match_points", {
          select: "match_id,player_id,team_no,batting,bowling,fielding,bonus,total,breakdown", in: { match_id: ids } }),
      ])
    : [[], []];
  const withLogos = await Promise.all(owners.map(async (o) => ({ ...o, logoUrl: await getTeamLogo(year, o.owner) })));
  return { season, owners: withLogos, weeks, matches, ownerPoints, adjustments, lineups, playerPoints, players };
});

export const getHonours = cache(async (): Promise<Honour[]> =>
  select<Honour>("honours", { order: ["season.desc", "place.asc"] }));

export const getAllBundles = cache(async (): Promise<SeasonBundle[]> => {
  const seasons = await getSeasons();
  const bundles = await Promise.all(seasons.map((s) => getSeasonBundle(s.year)));
  return bundles.filter((b): b is SeasonBundle => b !== null);
});

export const getPlayerHistory = cache(async (id: string) => {
  const [players, points, lineups] = await Promise.all([
    getPlayers(),
    select<PlayerPoints>("player_match_points", { eq: { player_id: id } }),
    select<Lineup>("lineups", { eq: { player_id: id } }),
  ]);
  const name = players.get(id);
  if (!name) return null;
  const matchIds = points.map((p) => p.match_id);
  const matches = matchIds.length ? await select<Match>("matches", { in: { id: matchIds } }) : [];
  return { id, name, points, lineups, matches };
});

// ── From the old apps' Google Sheets (migration 003) ─────────────────────────
export type Role = "BAT" | "BOWL" | "AR" | "WK";
export type SeasonPlayer = {
  season: number; player_id: string; ipl_team: string | null; role: Role | null;
  overseas: boolean | null; price: number | null; drafted: boolean | null; in_unsold_pool: boolean;
  acquired: "retained" | "rtm" | null;
};
export type Trade = {
  id: number; season: number; week_no: number | null; proposer: string; counterparty: string | null;
  status: string; kind: "unsold" | "injury" | "swap" | null; note: string | null;
};
export type TradeItem = { trade_id: number; player_id: string; from_owner: string | null; to_owner: string | null };
export type PlayerSeason = { player_id: string; season: number; points: number | null; owners: string[] };
export type PastStanding = { season: number; owner: string; team_name: string | null; rank: number; points: number; cumulative: number[] };

export const getSeasonPlayers = cache(async (year: number): Promise<SeasonPlayer[]> =>
  select<SeasonPlayer>("season_players", { eq: { season: year } }));

export const getTrades = cache(async (year: number): Promise<{ trades: Trade[]; items: TradeItem[] }> => {
  const trades = await select<Trade>("trades", { eq: { season: year }, order: ["week_no.asc", "id.asc"] });
  const items = trades.length ? await select<TradeItem>("trade_items", { in: { trade_id: trades.map((t) => t.id) } }) : [];
  return { trades, items };
});

export const getPastStandings = cache(async (): Promise<PastStanding[]> =>
  select<PastStanding>("past_standings", { order: ["season.desc", "rank.asc"] }));

/** Everything the player profile needs beyond match rows. */
export const getPlayerExtras = cache(async (id: string) => {
  const [seasons, history] = await Promise.all([
    select<SeasonPlayer>("season_players", { eq: { player_id: id }, order: ["season.desc"] }),
    select<PlayerSeason>("player_seasons", { eq: { player_id: id }, order: ["season.asc"] }),
  ]);
  return { seasons, history, image: await playerImage(id) };
});

/** ESPN image paths by player id. Empty if migration 007 (players.image) hasn't been run yet. */
export const getPlayerImages = cache(async (): Promise<Map<string, string>> => {
  try {
    const rows = await select<{ id: string; image: string | null }>("players", { select: "id,image" });
    return new Map(rows.filter((r) => r.image).map((r) => [r.id, r.image!]));
  } catch {
    return new Map();
  }
});

async function playerImage(id: string): Promise<string | null> {
  try {
    const [row] = await select<{ image: string | null }>("players", { select: "image", eq: { id } });
    return row?.image ?? null;
  } catch {
    return null;
  }
}

/** Every player with a season row, for the player search. */
export const getAllSeasonPlayers = cache(async (): Promise<SeasonPlayer[]> =>
  select<SeasonPlayer>("season_players", { order: ["season.desc"] }));

/** Seasons with sheet data (prices, pools, trades), newest first; `priced` = had a draft price list. */
export const getMarketYears = cache(async (): Promise<{ all: number[]; priced: number[] }> => {
  const rows = await select<{ season: number; drafted: boolean | null; in_unsold_pool: boolean }>("season_players",
    { select: "season,drafted,in_unsold_pool" });
  // Trades and unsold pages: seasons with a pool on record (2023 has only its price list).
  const all = [...new Set(rows.filter((r) => r.in_unsold_pool).map((r) => r.season))].sort((a, b) => b - a);
  const priced = [...new Set(rows.filter((r) => r.drafted).map((r) => r.season))].sort((a, b) => b - a);
  return { all, priced };
});

export const getAllPlayerSeasons = cache(async (): Promise<PlayerSeason[]> =>
  select<PlayerSeason>("player_seasons", { order: ["season.asc"] }));
