// Texts that contain a single "smart" quote, long dash or the like are sent as Unicode, where one text holds 70 characters
// instead of 160, so the same words cost up to twice as much. Phones and the AI both produce these characters all the time.
// Plain look-alikes read exactly the same. Accents (Spanish) and emoji are left alone: they are part of the message.
// No project imports (unit tested directly).

const MAP: Record<string, string> = {
  "‘": "'", "’": "'", "‚": "'", "′": "'", "ʼ": "'",
  "“": '"', "”": '"', "„": '"', "″": '"',
  "–": "-", "—": " - ", "−": "-", "‐": "-", "‑": "-",
  "…": "...", "•": "-", "·": "-",
  " ": " ", " ": " ", " ": " ", "​": "", "﻿": "",
};

export function plainPunctuation(text: string): string {
  return text.replace(/[‘’‚′ʼ“”„″–—−‐‑…•·   ​﻿]/g, (c) => MAP[c] ?? c)
    .replace(/ {2,}/g, " ").replace(/ +\n/g, "\n");
}

const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = "^{}\\[~]|€";

/** How many billed text segments this message is (160 characters each, 70 when it has characters outside the GSM set). */
export function smsSegments(text: string): number {
  const chars = [...text];
  const gsm = chars.every((c) => GSM_BASIC.includes(c) || GSM_EXT.includes(c));
  if (!gsm) return Math.ceil(chars.length / (chars.length <= 70 ? 70 : 67)) || 1;
  const length = chars.reduce((n, c) => n + (GSM_EXT.includes(c) ? 2 : 1), 0);
  return length <= 160 ? 1 : Math.ceil(length / 153);
}
