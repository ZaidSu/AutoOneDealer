// "Helpful links" under Dealership info: each link has a name ("Cars for sale", "Credit application"), so the AI knows
// which one answers what the customer asked. Pure (no project imports), so it is unit tested.

export type HelpLink = { label: string; url: string };

/** Offered as ready-made rows on the form, so the usual ones only need their web address pasted in. */
export const SUGGESTED_LINKS = ["Cars for sale", "Credit application", "Directions (Google Maps)", "Google review", "Value your trade"] as const;

const MAX = 20;

/** A web address the AI can safely send: http(s) only, no spaces. "autoonemotorstx.com/finance" gets https:// added. */
export function cleanUrl(raw: unknown): string | null {
  let u = String(raw ?? "").trim().replace(/[)\].,;]+$/, "");
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/|$)/.test(u)) return null;
    u = `https://${u}`;
  }
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".") || /\s/.test(u)) return null;
    return u.slice(0, 500);
  } catch { return null; }
}

/** A name for a link that came without one (from the old one-box version): read from the address itself. */
export function guessLabel(url: string): string {
  const u = url.toLowerCase();
  if (/cars-for-sale|inventory|\/used|\/vehicles|\/cars\b/.test(u)) return "Cars for sale";
  if (/financ|credit|apply|pre-?qual|pre-?approv/.test(u)) return "Credit application";
  if (/g\.page\/.*review|writereview|\/review/.test(u)) return "Google review";
  if (/maps\.(google|app)|goo\.gl\/maps|maps\.app\.goo\.gl|\/maps\b|directions/.test(u)) return "Directions (Google Maps)";
  if (/trade|value-your|kbb|appraisal/.test(u)) return "Value your trade";
  if (/carfax/.test(u)) return "Carfax";
  if (/facebook|instagram|tiktok|youtube/.test(u)) return "Social media";
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "Link"; }
}

/** The saved list, cleaned: a name and a working address on every row, no duplicates, at most 20. */
export function cleanLinks(list: unknown): HelpLink[] {
  const out: HelpLink[] = [];
  for (const item of Array.isArray(list) ? list : []) {
    const url = cleanUrl((item as HelpLink)?.url);
    if (!url || out.some((l) => l.url === url)) continue;
    const label = String((item as HelpLink)?.label ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || guessLabel(url);
    out.push({ label, url });
    if (out.length >= MAX) break;
  }
  return out;
}

/** The old box was one block of text: "Label: https://..." or a bare address per line. */
export function linksFromText(text: string): HelpLink[] {
  const rows: HelpLink[] = [];
  for (const line of String(text ?? "").split(/\n+/)) {
    const m = /(https?:\/\/\S+|(?:www\.)?[\w-]+(?:\.[\w-]+)+\/\S*)/i.exec(line);
    if (!m) continue;
    const label = line.slice(0, m.index).replace(/[:\-–—|]+\s*$/, "").replace(/^[\s*•-]+/, "").trim();
    rows.push({ label, url: m[1] });
  }
  return cleanLinks(rows);
}

/** For the AI's instructions: which link to send for what. "" when there are none. */
export function linksBlock(list: HelpLink[] | undefined): string {
  const links = cleanLinks(list);
  if (!links.length) return "";
  return `LINKS YOU CAN SEND (copy the address exactly; never make up or change a link):
${links.map((l) => `- ${l.label}: ${l.url}`).join("\n")}
- When a link answers what the customer asked, send it: they want to see more cars or "what else do you have" -> the cars-for-sale link; financing, credit or applying -> the credit application link; where you are or directions -> the address plus the directions link. Send at most two links in one message, and only when they help.`;
}

/** The Google review link: the one set on the server, otherwise one named "review" in the list. */
export function reviewLink(list: HelpLink[] | undefined, fromServer?: string | null): string | null {
  const env = cleanUrl(fromServer);
  if (env) return env;
  return cleanLinks(list).find((l) => /review/i.test(l.label) || /g\.page\/.*review|writereview/i.test(l.url))?.url ?? null;
}
