// Everything the AI knows about the dealership, written once and given to every kind of message it writes (texts, first
// texts, check-ins, emails and email follow-ups), so a setting saved under Dealership info or Train your AI reaches all of them.
import { DAYS, type AiTraining, type DealershipInfo } from "@/lib/ai/types";
import { dealership } from "@/lib/dealership";
import { hoursBlock } from "@/lib/ai/hours-block";
import { calendarTable, stamp } from "@/lib/ai/calendar";
import { dayKey } from "@/lib/utils/time";
import { linksBlock } from "@/lib/ai/links";
import { shippingRule } from "@/lib/ai/status-rules";

const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

/** `calendar: false` for messages that never set a visit (the after-purchase check-in). */
export function dealershipFacts(info: DealershipInfo, training: AiTraining, opts: { calendar?: boolean } = {}): string {
  const hours = info.hours.map((h, i) => `${DAYS[i]}: ${h.closed ? "Closed" : `${clock(h.open)} to ${clock(h.close)}`}`).join("\n");
  const today = dayKey(Date.now(), dealership.timeZone);
  const qa = training.qa.map((q) => `Q: ${q.question}\nA: ${q.answer}`).join("\n\n");
  return [
    "DEALERSHIP FACTS",
    `Name: ${dealership.name}`,
    `Address: ${info.address || "not given"}`,
    `Phone: ${info.phone || "not given"}`,
    `Website: ${info.website || "not given"}`,
    `Weekly hours:\n${hours}`,
    hoursBlock(info),
    opts.calendar === false ? "" : `TODAY IS ${stamp(Date.now(), dealership.timeZone)}. CALENDAR (take every date from here, never work out a date yourself):\n${calendarTable(today, 21, info.specialDays)}`,
    linksBlock(info.linkList),
    shippingRule(info.shippingPerMile),
    `\nDEALERSHIP INSTRUCTIONS\n${training.instructions.trim() || "none"}`,
    qa ? `\nQUESTIONS CUSTOMERS ASK, WITH THE ANSWERS TO GIVE (use these answers; they come before the general rules on the same topic, except the safety rules)\n${qa}` : "",
  ].filter(Boolean).join("\n");
}
