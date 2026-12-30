// The owner's switch for the card fee (on by default: the customer pays the card fee, never the dealership).
import { getSetting, setSetting } from "@/lib/db/data";

export async function getFeeOn(): Promise<boolean> {
  return (await getSetting("fee_card_on").catch(() => null)) !== "off";
}
export async function setFeeOn(on: boolean): Promise<void> {
  await setSetting("fee_card_on", on ? "on" : "off");
}
