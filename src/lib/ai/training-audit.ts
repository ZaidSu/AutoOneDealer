// "Clean-up suggestions" on Train your AI: things saved for the AI that repeat something it already has, fight its built-in
// safety rules, or are duplicates. Everything the AI is given is read on every message, so repeats only add noise and
// conflicting lines confuse it. Pure (no project imports), so it is unit tested.

export type AuditInput = {
  instructions: string;
  qa: { id: string; question: string; answer: string }[];
  address?: string; phone?: string; links?: { label: string; url: string }[];
};
export type AuditNote = { where: "instructions" | "question"; id?: string; text: string; why: string };

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
const STOP = new Set(["the", "and", "you", "your", "for", "are", "can", "does", "did", "have", "has", "what", "how", "this", "that", "with", "any", "our", "there", "they", "will"]);
const digits = (s: string) => s.replace(/\D/g, "");

/** Lines in the instructions the AI is told NOT to do by the built-in rules. */
const CONFLICTS: [RegExp, string][] = [
  [/\b(?:all|any) (?:types?|kinds?) of credit\b|\bbad credit (?:is )?(?:ok|okay|fine|welcome)|\bno credit (?:is )?(?:ok|okay|fine)|\beveryone (?:gets )?approved\b|\bguarantee/i, "The AI never promises credit approval (it can't see applications). This line fights that rule, so customers get mixed answers."],
  [/\b(?:sells?|go(?:es)?|move?s?) (?:fast|quick(?:ly)?)\b|\bwon['’]?t last\b|\bact fast\b|\bhurry\b/i, "The AI is told not to pressure customers (\"sells fast\", \"won't last\")."],
  [/\bwholesale\b/i, "\"Wholesale prices\" was in about 4 of every 10 emails in November. Keep it only if you want every customer to hear it; it can't be backed up if someone asks."],
  [/\b(?:hold|save|reserve)\b[^.]{0,30}\b(?:car|vehicle|it)\b/i, "Holding a car is set up only by a sales rep with a deposit; the AI is told not to offer holds."],
  [/\$\s?\d+(?:\.\d+)?\s*(?:a|per|\/)\s*mile/i, "The shipping price per mile is set under Dealership info → Shipping. A different rate here confuses the AI."],
];

export function auditTraining(input: AuditInput): AuditNote[] {
  const notes: AuditNote[] = [];
  const phone = digits(input.phone ?? "");
  const street = (input.address ?? "").toLowerCase().split(",")[0].trim();
  const urls = (input.links ?? []).map((l) => l.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
  const lines = String(input.instructions ?? "").split(/\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Map<string, string>();

  for (const line of lines) {
    const low = line.toLowerCase();
    if (/^other details\s*:?$/i.test(line)) continue;
    const same = seen.get(low);
    if (same) { notes.push({ where: "instructions", text: line, why: "This line is in the instructions twice." }); continue; }
    seen.set(low, line);
    if (phone.length === 10 && digits(line).includes(phone)) notes.push({ where: "instructions", text: line, why: "The phone number is already under Dealership info." });
    else if (street.length > 6 && low.includes(street)) notes.push({ where: "instructions", text: line, why: "The address is already under Dealership info." });
    else if (urls.some((u) => u && low.includes(u))) notes.push({ where: "instructions", text: line, why: "This link is already under Dealership info → Links the AI can send." });
    else if (/\b(?:mon(?:day)?|tue|wed|thu|fri|sat(?:urday)?|sun(?:day)?)\b.*\b\d{1,2}\s?(?:am|pm)\b|\bopen\b.*\b\d{1,2}\s?(?:am|pm)\b.*\b\d{1,2}\s?(?:am|pm)\b/i.test(line)) notes.push({ where: "instructions", text: line, why: "Opening hours are already under Dealership info (and holidays under Special days). Hours typed here go stale." });
    for (const [re, why] of CONFLICTS) if (re.test(line)) { notes.push({ where: "instructions", text: line, why }); break; }
  }

  const qs = input.qa.map((q) => ({ ...q, w: words(q.question) }));
  for (let i = 0; i < qs.length; i++) {
    const a = qs[i];
    if (a.answer.trim().length < 3) notes.push({ where: "question", id: a.id, text: a.question, why: "This question has no real answer." });
    for (let j = 0; j < i; j++) {
      const b = qs[j];
      const inter = [...a.w].filter((w) => b.w.has(w)).length;
      const union = new Set([...a.w, ...b.w]).size;
      if (union && inter / union >= 0.75) { notes.push({ where: "question", id: a.id, text: a.question, why: `Asks the same thing as "${b.question}". Keep one.` }); break; }
    }
    for (const [re, why] of CONFLICTS) if (re.test(a.answer)) { notes.push({ where: "question", id: a.id, text: a.question, why: `The answer: ${why}` }); break; }
  }
  return notes;
}
