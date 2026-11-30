import type { Metadata } from "next";
import { PlayerSearch } from "@/components/PlayerSearch";
import { getAllBundles, getAllPlayerSeasons, getAllSeasonPlayers, getPlayers } from "@/lib/data";
import { OWNER_COLOURS } from "@/lib/format";
import { playerIndex } from "@/lib/profile";

export const revalidate = 300;
export const metadata: Metadata = { title: "Players" };

export default async function PlayersRoute() {
  const [players, bundles, sp, history] = await Promise.all([getPlayers(), getAllBundles(), getAllSeasonPlayers(), getAllPlayerSeasons()]);
  const rows = playerIndex(players, bundles, sp, history);
  const latest = Math.max(...bundles.map((b) => b.season.year));
  return (
    <>
      <header className="page-head">
        <h1>Players</h1>
        <p className="hero-sub">Everyone the league has drafted, traded for or left in the pool since 2019. Tap a name for their profile.</p>
      </header>
      <PlayerSearch rows={rows} colours={OWNER_COLOURS} latest={latest} />
    </>
  );
}
