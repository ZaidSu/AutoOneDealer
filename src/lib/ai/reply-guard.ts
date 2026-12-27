// The last check on everything the AI writes before a customer can see it. Pure (no project imports), so it is unit tested.
//
// The AI sometimes writes its own thinking into the message: "No text needed. The conversation has a natural close...",
// "Here's the next text: ...", or a note, then "---", then the real text. Customers received those. This module keeps only
// the words meant for the customer, turns "nothing to say" thinking into no message at all, and flags anything it had to
// cut so the reply waits for a person instead of going out by itself.
import { isNoReply } from "./status-rules.ts";

/** Added to every AI prompt that writes to a customer. */
export const OUTPUT_RULE = `- OUTPUT: write ONLY the words the customer will read, as the dealership, between <text> and </text>. Never explain your thinking, never describe the customer or the conversation, never write notes like "Here's the text", "No text needed" or "---". If nothing should be sent, write exactly <text>NO_REPLY</text>.`;

export type Guarded = {
  /** What can be shown to the customer ("" when nothing should be sent). */
  text: string;
  /** The AI decided there is nothing to say. */
  noReply: boolean;
  /** Something had to be cut out (the AI's own notes). The text should wait for a person instead of going out by itself. */
  leaked: boolean;
};

// Sentences that are the AI talking to itself, never to a customer.
const META = new RegExp([
  String.raw`\bthe customer(?:'s)?\b`,
  String.raw`\bthe dealership (?:wants|should|could|would)\b`,
  String.raw`\bthe conversation (?:has|is|was|seems|ended|reached)\b`,
  String.raw`\b(?:i|we) should (?:wait|send|give|not|reply|respond|ask)\b`,
  String.raw`\bi (?:don['’]t|do not) have enough information\b`,
  String.raw`\bif i (?:must|have to|need to) (?:send|reply|write)\b`,
  String.raw`\bbest move\b`,
  String.raw`\bsending another (?:message|text)\b`,
  String.raw`\bno (?:need|reason) to (?:send|reply|respond|text)\b`,
  String.raw`\bno (?:response|reply) yet from\b`,
  String.raw`\bnatural close\b`,
  String.raw`\bnext (?:text|message) (?:should|would|could)\b`,
  String.raw`\bkeep it (?:short|brief) and\b`,
  String.raw`^(?:note|notes|reasoning|analysis|thinking|draft|context)\s*:`,
].join("|"), "im");

const SILENCE = /^\W*(?:no (?:text|reply|response|message)(?: is)? (?:needed|necessary|required)|nothing (?:to send|else to say|more to say)|don['’]t send|do not send)\b/i;
const PREFACE = /^\s*(?:here(?:['’]s| is) (?:the|my|a)? ?(?:next |final |suggested )?(?:text|message|reply|response|email)(?: to send)?|(?:text|message|reply) to send)\s*:\s*/im;

const unquote = (s: string) => s.trim().replace(/^["“'`]+|["”'`]+$/g, "").trim();

/** Keeps only what the customer should read. `dealerName` is removed from the front ("Auto One Motors: ..."): the very first
 *  text to a number gets it added back on its own, and nobody else needs it. */
export function guardReply(raw: string, opts: { dealerName?: string } = {}): Guarded {
  let t = String(raw ?? "").replace(/\r/g, "").trim();
  let leaked = false;

  // 1. The message between <text> tags, when the AI used them; anything around them is its notes.
  const tagged = [...t.matchAll(/<(text|message)>([\s\S]*?)<\/\1>/gi)];
  if (tagged.length) {
    const outside = t.replace(/<(text|message)>[\s\S]*?<\/\1>/gi, "").trim();
    t = tagged.at(-1)![2].trim();
    if (outside.replace(/[\s.]/g, "").length > 0) leaked = true;
  } else t = t.replace(/<\/?(?:text|message)>/gi, "").trim();

  if (!t || isNoReply(t) || /^\W*NO[ _-]?REPLY\b/i.test(t)) return { text: "", noReply: true, leaked };
  if (SILENCE.test(t)) return { text: "", noReply: true, leaked: true };

  // 2. "Here's the text: ..." -> only what comes after the last such line.
  const pre = [...t.matchAll(new RegExp(PREFACE.source, "gim"))];
  if (pre.length) {
    const last = pre.at(-1)!;
    const before = t.slice(0, last.index).trim();
    t = t.slice((last.index ?? 0) + last[0].length).trim();
    if (before) leaked = true;
  }
  // 3. A note, then a "---" line, then the text -> the part after the last line of dashes.
  const parts = t.split(/\n\s*(?:-{3,}|\*{3,}|_{3,})\s*\n/);
  if (parts.length > 1) {
    const after = parts.at(-1)!.trim();
    if (after) { t = after; leaked = true; }
  }
  // 4. Paragraphs (or, in a one-paragraph reply, sentences) that are the AI's own thinking are dropped.
  const paragraphs = t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  let kept = paragraphs.filter((p) => !META.test(p));
  if (kept.length !== paragraphs.length) leaked = true;
  if (kept.length === 0 && paragraphs.length === 1) {
    const sentences = paragraphs[0].split(/(?<=[.!?])\s+/);
    const clean = sentences.filter((s) => !META.test(s));
    // Mostly thinking with a stray clean sentence is still thinking: send nothing.
    if (clean.length && clean.length >= sentences.length / 2) { kept = [clean.join(" ")]; leaked = true; }
  }
  t = kept.join("\n\n").trim();
  if (!t) return { text: "", noReply: true, leaked: true };

  // 5. Leftover wrapping: quotes, "Text:" labels, and the business name in front.
  t = unquote(t).replace(/^(?:text|message|reply|sms)\s*:\s*/i, "");
  if (opts.dealerName) {
    const name = opts.dealerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`^${name}\\s*[:\\-–—]\\s*`, "i"), "");
  }
  t = unquote(t);
  if (t.length < 2 || isNoReply(t)) return { text: "", noReply: true, leaked };
  return { text: t, noReply: false, leaked };
}

/** iMessage and Android reactions ("Liked “See you soon”", "Loved an image", "Reacted 👍 to ...") are not messages to answer. */
export function isReaction(text: string): boolean {
  const t = String(text ?? "").trim();
  return /^(?:liked|loved|disliked|laughed at|emphasized|questioned|reacted\s+\S+\s+to)\s+(?:["“”']|an? (?:image|photo|picture|video|attachment|message)\b)/i.test(t)
    || /^(?:removed an? \w+ from|removed a reaction)\b/i.test(t);
}

/** What shows in the conversation when a customer sends a picture or file with no words (the picture itself stays in Twilio). */
export const PICTURE_TEXT = "(Sent a picture or file)";
/** A text with no words in it: usually a picture or a voice note the AI can't see. A person should look at it. */
export const isBlankText = (text: string) => String(text ?? "").replace(/[\s​﻿]/g, "").length === 0 || String(text ?? "").trim() === PICTURE_TEXT;
