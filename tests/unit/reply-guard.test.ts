import { test } from "node:test";
import assert from "node:assert/strict";
import { guardReply, isBlankText, isReaction } from "../../src/lib/ai/reply-guard.ts";

const D = { dealerName: "Auto One Motors" };

// Each of these was really sent to a customer in November 2026.
test("'Here's the next text:' is cut off and the business name in front is removed", () => {
  const g = guardReply("Here's the next text:\n\nAuto One Motors: Sure thing. Here's the link to the 2026 Honda Accord Hybrid: https://www.autoonemotorstx.com/details/x/1. Feel free to reach out.", D);
  assert.equal(g.noReply, false);
  assert.match(g.text, /^Sure thing\. Here's the link/);
  assert.doesNotMatch(g.text, /next text|Auto One Motors:/);
});

test("a note, then ---, then the text: only the text is kept, and it waits for a person", () => {
  const g = guardReply("I'll follow up with Monica about checking on the 2016 Toyota Corolla and confirm we have her number.\n\n---\n\nGot it, thanks Monica. Let me check with the team on that 2016 Corolla.", D);
  assert.equal(g.text, "Got it, thanks Monica. Let me check with the team on that 2016 Corolla.");
  assert.equal(g.leaked, true);
});

test("the AI explaining why it shouldn't text becomes no text at all", () => {
  for (const raw of [
    "No text needed. The conversation has a natural close—the customer said \"Thanks!\" which signals they're done for now. Sending another message would be pushy.",
    "The customer has confirmed their appointment for today (Tuesday, Nov 3) at 4:45 PM and liked the last two confirmations. There's no need to send another message right now.\n\nIf I must send a text, it should only be if there's new, useful information.\n\nHowever, if the dealership wants to se",
    "NO_REPLY",
    "<text>NO_REPLY</text>",
    "NO_REPLY - the customer said thanks",
  ]) {
    const g = guardReply(raw, D);
    assert.equal(g.noReply, true, raw.slice(0, 40));
    assert.equal(g.text, "");
  }
});

test("thinking first, then the real text: thinking dropped, held for a person", () => {
  const g = guardReply("No response yet from the customer after two messages. Since it's now 5:07 PM, I should give Ricky one more gentle nudge.\n\nAuto One Motors: No pressure at all, Ricky. We're here until 7 tonight.", D);
  assert.equal(g.text, "No pressure at all, Ricky. We're here until 7 tonight.");
  assert.equal(g.leaked, true);
  const h = guardReply("I don't have enough information to respond yet—it looks like Misael's message came through blank.\n\nHere's the text:\n\nAuto One Motors: Hey Misael, just making sure we got your message.", D);
  assert.equal(h.text, "Hey Misael, just making sure we got your message.");
  assert.equal(h.leaked, true);
});

test("<text> tags: only what is inside is kept", () => {
  assert.deepEqual(guardReply("<text>We're open until 7 PM today.</text>", D), { text: "We're open until 7 PM today.", noReply: false, leaked: false });
  const g = guardReply("Thinking about it, they want hours.\n<text>We're open until 7 PM today.</text>", D);
  assert.equal(g.text, "We're open until 7 PM today.");
  assert.equal(g.leaked, true);
});

test("normal replies pass through untouched", () => {
  for (const t of [
    "Yes, the 2019 Chrysler 300 S is still available at $22,995 with 46,732 miles. When would you like to come see it?",
    "Our address is 3929 Forest Ln, Garland, TX 75042. We're closed today but open tomorrow (Monday) at 9 AM if that works for you.",
    "Sí, estamos en 3929 Forest Ln, Garland TX 75042. ¿Cuándo te gustaría venir?",
  ]) assert.deepEqual(guardReply(t, D), { text: t, noReply: false, leaked: false });
  const email = "Hi Erika,\n\nThanks for your interest in the 2024 Lexus IS. It's priced at $30,995.\n\nThe team at Auto One Motors\n469-888-0803";
  assert.equal(guardReply(email, D).text, email);
});

test("reactions and blank texts are recognized", () => {
  assert.equal(isReaction("Liked “Got it-we'll see you at 4:45 PM today.”"), true);
  assert.equal(isReaction("Loved \"See you soon\""), true);
  assert.equal(isReaction("Loved an image"), true);
  assert.equal(isReaction("Reacted 👍 to \"See you then\""), true);
  assert.equal(isReaction("Liked the car a lot, is it still there?"), false);
  assert.equal(isBlankText(""), true);
  assert.equal(isBlankText("  \n "), true);
  assert.equal(isBlankText("ok"), false);
});
