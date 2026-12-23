import Link from "next/link";
import type { Option, RetentionView, Slot } from "@/lib/retentions";
import { RETAIN_MARKUP } from "@/lib/retentions";
import { ownerStyle } from "@/lib/format";
import { Owner } from "./Shell";
import { TeamTag } from "./TeamTag";

const HOW: Record<Slot["how"], string | null> = { draft: null, retained: "Retained", rtm: "RTM" };

export function RetentionsBody({ view }: { view: RetentionView }) {
  if (!view) {
    return (
      <header className="page-head"><h1>Retentions</h1>
        <p className="hero-sub">Retention options appear once last season&apos;s draft order is loaded (scripts/load_draft_order.py).</p></header>
    );
  }
  const { from, to } = view;
  return (
    <>
      <header className="page-head">
        <p className="crumb"><Link href={`/${from}`}>{from}</Link></p>
        <h1>{to} retentions</h1>
        <p className="hero-sub">Each owner can keep one player from their {from} squad.</p>
        <ul className="rules-list">
          <li>Only your squad at the end of {from} counts: for each {from} round, whoever held that slot after trades.</li>
          <li>A player who went out injured can still be retained, as well as his replacement, unless he finished the season in another squad.</li>
          <li>He costs his {from} price plus {RETAIN_MARKUP}, and you give up that round&apos;s pick in {to}. For a player retained or RTM&apos;d in {from}, that&apos;s his price before the {RETAIN_MARKUP} retention markup.</li>
          <li>A late injury replacement with no {from} price is priced as the player he replaced.</li>
          <li>A player retained in both {from - 1} and {from} can&apos;t be retained again. Marked <span className="ret-flag">RTM only</span>.</li>
        </ul>
      </header>
      <div className="retentions">
        {view.owners.map((o) => (
          <section key={o.owner} className="panel squad ret-owner" data-owner={o.owner} style={ownerStyle(o.owner)} aria-label={`${o.owner}'s options`}>
            <div className="section-head"><h2><Owner owner={o.owner} team={o.team} /></h2>
              <p className="muted">{o.slots.reduce((n, s) => n + s.options.filter((p) => !p.rtmOnly).length, 0)} options</p></div>
            <div className="scroll">
              <table className="table ret-table">
                <thead><tr><th scope="col" className="num">Round</th><th scope="col">{from} pick</th><th scope="col">During {from}</th>
                  <th scope="col">Can retain, {to} price</th></tr></thead>
                <tbody>
                  {o.slots.map((s) => (
                    <tr key={s.round}>
                      <th scope="row" className="num">{s.round}</th>
                      <td><span className="ret-name">{s.pick.name}</span> <TeamTag team={s.pick.team} />
                        <span className="muted small"> {s.pick.price ?? "–"}{HOW[s.how] ? `, ${HOW[s.how]}` : ""}</span></td>
                      <td className="small">{s.path.length === 0 ? <span className="muted">Kept all season</span> : (
                        <ol className="ret-path">{s.path.map((p, i) => (
                          <li key={i}>W{p.week ?? "?"}: {p.out} out, <strong>{p.in}</strong> in <span className="muted">({p.kind.toLowerCase()})</span></li>
                        ))}</ol>
                      )}</td>
                      <td><span className="ret-options">{s.options.map((p) => <Choice key={p.id} p={p} />)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function Choice({ p }: { p: Option }) {
  return (
    <span className={`ret-choice${p.rtmOnly ? " off" : ""}`}>
      <Link href={`/players/${p.id}`}>{p.name}</Link>
      {p.rtmOnly ? <span className="ret-flag">RTM only</span>
        : p.nextPrice != null ? <span className="ret-price" title={p.priceFrom ? `Priced as ${p.priceFrom}, the player he replaced` : undefined}>{p.nextPrice}</span>
        : <span className="ret-flag" title="Not on the price list (a late signing): the admin sets his price">No price</span>}
      {p.priceFrom && <span className="muted small">priced as {p.priceFrom}</span>}
    </span>
  );
}
