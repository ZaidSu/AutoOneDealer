import { test } from "node:test";
import assert from "node:assert/strict";
import { auditTraining } from "../../src/lib/ai/training-audit.ts";

const base = { address: "3929 Forest Ln, Garland, TX 75042", phone: "(469) 888-0803", links: [{ label: "Credit application", url: "https://www.autoonemotorstx.com/finance" }] };

test("instructions that repeat Dealership info, repeat themselves, or fight the safety rules are pointed out", () => {
  const notes = auditTraining({ ...base, qa: [], instructions: [
    "Be friendly and short.",
    "Our phone is 469-888-0803.",
    "We are at 3929 Forest Ln in Garland.",
    "Apply here: autoonemotorstx.com/finance",
    "We're open Monday to Saturday 9 AM to 7 PM.",
    "We price all our vehicles at wholesale rates.",
    "We work with all types of credit.",
    "Cars sell fast, so tell them to come today.",
    "Shipping is $1 per mile.",
    "Be friendly and short.",
  ].join("\n") });
  const why = (t: string) => notes.find((n) => n.text.startsWith(t))?.why ?? "";
  assert.match(why("Our phone"), /phone number/);
  assert.match(why("We are at"), /address/);
  assert.match(why("Apply here"), /link/);
  assert.match(why("We're open"), /hours/i);
  assert.match(why("We price"), /wholesale/i);
  assert.match(why("We work with all"), /credit/);
  assert.match(why("Cars sell fast"), /pressure/);
  assert.match(why("Shipping is"), /Shipping/);
  assert.equal(notes.filter((n) => n.why.includes("twice")).length, 1);
  assert.equal(notes.some((n) => n.text === "Be friendly and short." && !n.why.includes("twice")), false, "a normal line is fine");
});

test("questions: near-duplicates and empty answers", () => {
  const notes = auditTraining({ ...base, instructions: "", qa: [
    { id: "a", question: "Is the car still available?", answer: "Yes, when would you like to see it?" },
    { id: "b", question: "Is this car still available??", answer: "Yes it is." },
    { id: "c", question: "Do you do financing?", answer: "We work with all types of credit." },
    { id: "d", question: "Where are you located?", answer: "" },
  ] });
  assert.ok(notes.find((n) => n.id === "b" && /same thing/.test(n.why)));
  assert.ok(notes.find((n) => n.id === "c" && /credit/.test(n.why)));
  assert.ok(notes.find((n) => n.id === "d" && /no real answer/.test(n.why)));
  assert.equal(notes.some((n) => n.id === "a"), false);
});
