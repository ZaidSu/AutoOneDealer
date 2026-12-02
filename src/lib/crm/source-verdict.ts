// "Keep or drop?" for each lead source (Carfax, Cars.com, CarGurus, OfferUp…): what it brought in, what it cost, and a
// plain-language call. Pure (no project imports), so it is unit tested.

export type SourceNumbers = {
  source: string;
  /** Different people who sent a lead in the range. */ people: number;
  /** People with a phone or email we can reach. */ reachable: number;
  /** People who wrote back (a text or an email reply). */ answered: number;
  /** People who got an appointment. */ visits: number;
  /** People who bought a car. */ sold: number;
};
export type Verdict = { tone: "keep" | "watch" | "drop" | "early"; label: string; why: string };
export type SourceRow = SourceNumbers & {
  /** What the source cost in this date range (its monthly cost times the months), or null when no cost is set. */ cost: number | null;
  costPerLead: number | null; costPerSale: number | null; answeredPct: number; verdict: Verdict;
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const s = (n: number, word: string) => `${n} ${n === 1 ? word : word === "person" ? "people" : `${word}s`}`;

/** Monthly cost -> cost for a range of `days` days. */
export const costForDays = (monthly: number | null | undefined, days: number) => (monthly && monthly > 0 ? (monthly * days) / 30.44 : null);

export function judgeSources(list: SourceNumbers[], monthlyCost: Record<string, number>, days: number): SourceRow[] {
  const rows = list.map((r) => {
    const cost = costForDays(monthlyCost[r.source], days);
    return { ...r, cost, costPerLead: cost !== null && r.people ? cost / r.people : null, costPerSale: cost !== null && r.sold ? cost / r.sold : null, answeredPct: pct(r.answered, r.people) };
  });
  const known = rows.filter((r) => r.source !== "Not known");
  const allPeople = known.reduce((n, r) => n + r.people, 0);
  const avgAnswered = pct(known.reduce((n, r) => n + r.answered, 0), allPeople);
  const paid = rows.filter((r) => r.costPerSale !== null);
  // Each paid source is compared with the OTHER paid sources that brought sales.
  const avgPerSaleWithout = (source: string) => {
    const others = paid.filter((p) => p.source !== source);
    return others.length ? others.reduce((n, p) => n + p.cost!, 0) / others.reduce((n, p) => n + p.sold, 0) : null;
  };

  return rows.map((r) => ({ ...r, verdict: verdictFor(r, { avgAnswered, avgPerSale: avgPerSaleWithout(r.source), days }) }))
    .sort((a, b) => b.sold - a.sold || b.people - a.people);
}

function verdictFor(r: SourceRow | Omit<SourceRow, "verdict">, ctx: { avgAnswered: number; avgPerSale: number | null; days: number }): Verdict {
  if (r.source === "Not known") return { tone: "early", label: "Source not known", why: "These customers have no \"Heard about us\" label. Set it on the customer page so they count toward a source." };
  if (r.people < 5 || ctx.days < 14) return { tone: "early", label: "Too early to tell", why: `Only ${s(r.people, "person")} so far${ctx.days < 14 ? " in a short date range" : ""}. Look again when it has about 20.` };

  if (r.sold > 0) {
    if (r.costPerSale !== null && ctx.avgPerSale !== null && r.costPerSale > ctx.avgPerSale * 2)
      return { tone: "watch", label: "Keep an eye on it", why: `${s(r.sold, "sale")}, but ${money(r.costPerSale)} per sale: about ${Math.round(r.costPerSale / ctx.avgPerSale)} times your other paid sources.` };
    return { tone: "keep", label: "Keep", why: `${s(r.sold, "sale")} from ${s(r.people, "person")}${r.costPerSale !== null ? `, ${money(r.costPerSale)} per sale` : r.cost === null ? ". Add what it costs to compare it with the others" : ""}.` };
  }
  // No sales yet.
  if (r.cost !== null && r.people >= 10) return { tone: "drop", label: "Think about dropping it", why: `${money(r.cost)} spent and ${s(r.people, "person")}, but no sales yet${r.visits ? ` (${r.visits} came in)` : ""}.` };
  if (r.people >= 10 && r.reachable < r.people * 0.6) return { tone: "watch", label: "Many can't be reached", why: `Only ${pct(r.reachable, r.people)}% left a phone or email we can use.` };
  if (r.people >= 10 && ctx.avgAnswered >= 10 && r.answeredPct < ctx.avgAnswered / 2) return { tone: "watch", label: "Few answer back", why: `Only ${r.answeredPct}% wrote back, against ${ctx.avgAnswered}% for your other sources.` };
  if (r.visits > 0) return { tone: "watch", label: "Close to working", why: `${s(r.visits, "person")} came in for a visit, but no sale yet.` };
  return { tone: "watch", label: "No sales yet", why: `${s(r.people, "person")} and no sales so far${r.cost === null ? ". It costs nothing set here, so it is cheap to keep watching" : ""}.` };
}
