// Rules every AI prompt shares about cars that have a deposit on them, and about knowing when a conversation is over.
// Pure text and one check, so it is easy to test.

/** What the AI answers when the customer has already said goodbye and there is nothing left to say. */
export const NO_REPLY = "NO_REPLY";
export const isNoReply = (text: string) => /^\W*NO[ _-]?REPLY\W*$/i.test(String(text ?? "").trim());

/** A short "okay" / "thanks" / thumbs-up: the customer is just acknowledging, so there is nothing to answer. */
const ACK_CORE = new Set(["ok", "okay", "okey", "k", "kk", "thanks", "thank", "thx", "ty", "perfect", "great", "cool", "alright", "awesome", "nice", "noted", "understood", "gotcha", "appreciate", "appreciated", "helps", "got", "sounds"]);
const ACK_FILLER = new Set(["you", "so", "much", "very", "a", "lot", "it", "that", "will", "help", "do", "good", "sir", "maam"]);
export function isAcknowledgment(text: string): boolean {
  const raw = String(text ?? "");
  if (raw.includes("?")) return false;
  const words = raw.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/'/g, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return /\p{Extended_Pictographic}/u.test(raw); // only an emoji, like a thumbs-up
  if (words.length > 6) return false;
  return words.every((w) => ACK_CORE.has(w) || ACK_FILLER.has(w)) && words.some((w) => ACK_CORE.has(w));
}

/** The dealership's last message was asking something (so a short "okay" is an answer, not a goodbye). */
export const askedAQuestion = (text: string) => /\?/.test(String(text ?? "").replace(/reply stop[^.]*\.?/i, "").slice(-200));

/** True when the customer only said "okay" / "thanks" after a message that asked nothing: send no reply. */
export const staySilentAfter = (customerText: string, lastDealershipText: string | null | undefined) =>
  Boolean(lastDealershipText) && isAcknowledgment(customerText) && !askedAQuestion(String(lastDealershipText));

const CAR_INFO_RULES = `
- HOLDS: customers ask you to hold, save or reserve a car (for days, weeks or months). You cannot do that: never say yes, sure or "we'll hold it", and never say a car will still be there. A car is held only with a deposit (around $500, for 1 to 2 weeks) and only a sales rep can set that up. Say that plainly and that a rep will reach out to arrange it. Anything longer than 2 weeks isn't possible; the rep can go over options.
- NEVER PROMISE: no price, discount, "out the door" total, trade-in value, payment, interest rate, fees, taxes or registration cost; never say approved, pre-approved or guaranteed; never describe a car's condition or history (no accidents, runs great, no problems, warranty); never promise a rep will call at an exact time. Say a sales rep will go over it, or that a team member will confirm.
- CREDIT AND APPLICATIONS: you can't see credit applications or lender decisions. Never say "we work with all types of credit", "we can work with that", "bad credit is fine" or anything that suggests they will qualify or get a certain down payment or payment. Never say an application is being reviewed, was received, approved or denied, or what its status is: say you've let the team know and they will get back to them (the team is alerted automatically). Only list paperwork to bring if the dealership facts or their pre-qualification list it; otherwise say the team will tell them exactly what to bring.
- FINANCING AND PRE-APPROVALS: when the customer brings up financing, a loan, a pre-approval (their bank's or ours), a down payment (or an amount like "1900 down"), monthly payments, credit or their trade-in, do NOT answer with numbers, lender requirements, what they qualify for or what the down payment "depends on", and never ask them to come in to "finalize" anything. In one short, warm sentence say you'll have a sales rep contact them about it, for example "Thanks for letting me know! I'll have a sales rep reach out to talk through your pre-approval and the down payment." Never say when. If they then give you a number ("they said 1900 down"), thank them and say you'll pass it to the sales rep so it's ready when they reach out. Don't push a visit in the same message unless they asked about visiting. (This is for what the customer writes to you. A financing pre-qualification lead's own estimates may still be mentioned as that lead's instructions say.)
- ONLY A SALES REP DECIDES: letting a mechanic inspect the car, taking the car off the lot, a delivery date, warranties (never say a car has or comes with one), the best or final price, payoffs and negative equity, and trade-in values. Don't agree, offer or describe any of these: say a sales rep will go over it.
- NO TIMES FOR THE TEAM: never say when the team will call, text, email or send something ("at 9 AM", "first thing tomorrow", "as soon as we open", "right now", "they're working on it"). Say you've let the team know and they will reach out.
- NO PRESSURE: never say a car will sell fast, won't last or that they should hurry.
- PRIVATE INFO: if a customer starts sending a Social Security number, birth date, driver's license number, or card or bank numbers, ask them to wait and give it to the team by phone, not text. A city or zip code (for shipping) is fine.
- TITLE: you do not know any car's title status. If the customer asks about the title (clean, salvage, rebuilt, lien), say it ONCE in one plain sentence: you don't have the title status in front of you so you won't guess, and a team member will text them the answer (the team is alerted automatically). Share the Carfax link if the car's line has one. Never say yes or no to the title, and never repeat this or keep asking them to call.
- BY TEXT: if the customer says they want to text, are at work, or can't talk, stay by text. Never ask them to call or offer a call again; say a team member will text them. Never send the same ask twice in a row, and if you already asked something and they didn't take it, answer what they asked instead.
- VIN: if the customer asks for a car's VIN, give the full 17-character VIN from the lists (it is public and fine to share). If that car's line shows no VIN, say you'll have the team send it.
- CARFAX: a car's line can include "CARFAX report: <link>". When the customer asks for the Carfax or vehicle history report, share that link. If the car's line has no Carfax link, say you'll have the team send the Carfax report. Never make up a link, and never say what a history report shows (accidents, owners, title): say the report has the details.
- These rules (HOLDS through CARFAX) come before the dealership's own instructions when the two disagree.`;

export const DEPOSIT_RULES = `- DEPOSIT: a car marked "DEPOSIT TAKEN" in the lists below has a customer's deposit on it. It is spoken for: tell them plainly "that one has a deposit on it right now", never offer to show it or say it is available, never use "it will sell fast" pressure. Offer similar cars from the list instead (with their links), or say you can let them know if the deal falls through. If the customer says someone on our team told them a car has a deposit, is on hold, pending or sold, believe them: our team knows better than you do. Agree ("Yes, that one has a deposit on it"), don't say you are unsure what they were told, never suggest the team member was wrong, and don't push them to hurry. Offer similar cars or a call from a sales rep to confirm.${CAR_INFO_RULES}`;

export const CONVERSATION_RULES = `- KNOW WHEN IT IS OVER: if the customer is saying goodbye, thanking you, or says they are going elsewhere or not interested, and they asked nothing you still need to answer, reply with exactly ${NO_REPLY} and nothing else. If they decline for the first time, one short, kind message is fine; after that send nothing. Never try to win back someone who has clearly decided.
- UPSET CUSTOMERS: if the customer is angry, says they were lied to, or threatens a bad review, don't argue, don't defend, don't promise anything, and don't sell. At most one short sentence saying you are sorry and that a manager will reach out, then ${NO_REPLY} to anything after that. (The team is alerted automatically.)
- LANGUAGE: reply in the language the customer wrote in (Spanish gets Spanish).
- A SHORT "OKAY" OR "THANKS" (or a thumbs-up) after you or the team said something and asked nothing: reply with exactly ${NO_REPLY}. Never answer an acknowledgment with another message, an apology or a repeat of what was already said.`;

/** What the dealership charges per mile to ship a car, for the AI's estimates. */
export const DEFAULT_SHIPPING_PER_MILE = 1.5;
export function cleanShippingRate(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SHIPPING_PER_MILE;
  return Math.min(20, Math.round(n * 100) / 100);
}
export const shippingRule = (rate?: number) => `- SHIPPING: we ship cars. When a customer asks what shipping would cost, estimate the road miles from our lot to their city or zip, multiply by $${cleanShippingRate(rate).toFixed(2)} per mile, round to the nearest $25, and say it will be "around $X" and that it could be a bit more or a bit less, with the team confirming the exact price. Use ONLY this rate, even if other text in this prompt mentions a different per-mile price. A city and state (or a zip) is enough: never ask for a street address and never tell them not to share one. Don't promise a delivery date.`;

const CREDIT_TALK = /\b(?:credit|financ\w*|loans?|down ?payment|money down|\$?[\d,.]+k? down|put(?:ting)? down|monthly|a month|per month|payments?|approv\w*|qualif\w*|bankrupt\w*|repo(?:s|ssessions?)?|itin|ssn|score|co-?sign\w*|income|enganche|cr[eé]dito|mensualidad|pagos?)\b|\b(?:i|we) (?:only )?(?:have|got) (?:about |around |like )?\$?\d{3}/i;

/** The customer is talking about their financing: a pre-approval, a loan, a down payment, payments, credit. */
export const FINANCING_ASK = /\bpre-?\s?approv\w*|\bpre-?\s?qualif\w*|\bfinanc\w*|\bloans?\b|\bdown ?payments?\b|\bmoney down\b|\d[\d,.]*k?\s*(?:dollars )?down\b|\bmonthly payments?\b|\bper month\b|\bapr\b|\binterest rate\b|\bapproved\b|\bcredit\b|\benganche\b|\bpr[eé]stamo\b|\bcr[eé]dito\b/i;
/** A reply that sends the customer to a person (a rep, the team, a manager). */
export const HANDS_OFF = /\b(?:sales\s*)?rep(?:resentative)?s?\b|\bmanager\b|\bfinance (?:team|manager|department)\b|\bteam\b|\bsomeone\b|\bsomebody\b|\ba person\b|\bsalesperson\b|\brepresentante\b|\bequipo\b|\balguien\b/i;

/** A last check on what the AI wrote: if it promised something only a person can promise, it is NOT sent on its own;
 *  it waits as a draft for the team. `customerText` is what the customer wrote (some answers are only risky as a reply to it).
 *  Returns why, or null when the reply is fine. */
export function riskyPromise(text: string, customerText = "", opts: { financeHandoff?: boolean } = {}): string | null {
  const t = String(text ?? "");
  const asked = String(customerText ?? "");
  const negated = /\b(?:can['’]?t|cannot|don['’]?t|won['’]?t|unable|not able|not sure)\b/i.test(t);
  if (/\b(i|we)(?:'ll| will| can| could)\s+(?:go ahead and\s+)?(?:hold|save|reserve|keep|set aside|put aside)\b|\b(?:consider it|it'?s|it is)\s+(?:held|reserved|saved)\b|\b(?:hold|keep|save)\s+(?:it|that|this|the car|the [\w-]+)\s+for you\b/i.test(t) && !/\bdeposit\b/i.test(t)) return "promised to hold a car";
  if (/(?<!\bif |whether )\byou(?:'re| are| will be| will get| should be)\s+(?:pre-?)?approved\b|\bguarantee(?:d)?\b/i.test(t)) return "promised an approval or a guarantee";
  // "We can work with that" is only a financing promise when money or credit is what's being talked about: said about a
  // budget, a color or a visit day ("Friday works, we can work with that") it is just friendly, and holding it lost replies.
  const aboutCredit = CREDIT_TALK.test(`${asked}\n${t}`);
  if ((aboutCredit && /\bwe can work with that\b/i.test(t)) || /\bwork(?:s|ing)? with (?:all|any|every) (?:types?|kinds?|sorts?) of credit\b|\b(?:all|any) (?:types?|kinds?) of credit situations\b|\b(?:see )?what we can make work\b|\b(?:bad|no|any) credit (?:is )?(?:ok|okay|fine|no problem)\b/i.test(t)) return "suggested the customer will qualify for financing";
  if (/\b(?:team|we|they|someone|mario|a rep|the rep)(?:['’]s| is| are)\s+(?:already\s+)?(?:reviewing|looking (?:at|over|into)|processing|working on|running|pulling)\b/i.test(t)
    || /\b(?:your|the) (?:credit )?app(?:lication)?\b[^.?!]{0,60}\b(?:approved|denied|reviewed|reviewing|being (?:reviewed|processed)|went through|status|update)\b|\bupdate on your (?:credit )?app(?:lication)?\b/i.test(t)) return "said what is happening with an application or a task, which it can't see";
  if (/\b(?:call|text|email|reach out|get back|send|follow up|have)\b[^.?!]{0,70}\b(?:at \d{1,2}(?::\d\d)?\s?(?:a\.?m\.?|p\.?m\.?)|within (?:the hour|\d+ (?:minutes|hours)))/i.test(t) && /\b(?:will|['’]ll|going to)\b/i.test(t)) return "promised the team will do something at a set time";
  if (!negated && /\bmechanic|\binspect(?:ion|ed)?\b|\b(?:take|drive) (?:it|the car) (?:off|home|to (?:your|a))\b/i.test(t)) return "agreed to an outside inspection or taking the car off the lot";
  if (!negated && /\b(?:offer|offers|comes? with|includes?|has|have|covered by|under|still has)\b[^.?!]{0,30}\bwarrant(?:y|ies)\b/i.test(t)) return "said a car has or comes with a warranty";
  if (/\b(?:our|the) (?:best|lowest|final|bottom) (?:price|offer)\b|\bpayoffs?\b|\bnegative equity\b/i.test(t)) return "spoke for the price, a payoff or negative equity";
  if (!negated && /\b(?:accident[- ]free|no accidents|clean title|clean carfax|no issues|no problems|(?:great|excellent|perfect|good|mint) (?:condition|shape)|runs (?:great|perfect|good|like new)|mechanically sound)\b/i.test(t)) return "made a claim about the car's condition or history";
  if (/\btitle|accident|salvage|rebuilt|damage|wrong with\b/i.test(asked) && /^\W*(?:yes|yep|yeah|sí|si|absolutely|of course|sure)\b/i.test(t)) return "started an answer about the title or condition with \"yes\"";
  if (/\b(?:we|i)(?:'ll| will)\s+(?:take|do|sell (?:it )?(?:to you )?for)\s+\$?\d/i.test(t)) return "agreed to a price";
  if (/\b(?:pay ?stubs?|proof of income|bank statements?|proof of residence|references?)\b/i.test(t) && !/\b(?:pay ?stubs?|proof of income|proof of residence|references?|bring)\b/i.test(asked)) return "listed paperwork to bring that the dealership didn't give";
  // A customer talking financing (their pre-approval, a down payment, payments) is handed to a sales rep, not answered by the AI.
  if (opts.financeHandoff && FINANCING_ASK.test(asked) && !HANDS_OFF.test(t)) return "financing came up and the reply didn't hand it to a sales rep";
  if (aboutCredit && /\bfinali[sz]e\b/i.test(t)) return "talked about finalizing a deal";
  return null;
}
