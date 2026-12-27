import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TOUR } from "../../src/lib/tour.ts";

// Every stop must point at something that exists in the menu or top bar, or the tour would explain a thing it can't show.
test("every tour stop points at a real menu item or top bar control", () => {
  const shell = readFileSync(new URL("../../src/components/layout/AppShell.tsx", import.meta.url), "utf8");
  const links = new Set([...shell.matchAll(/href: "(\/[^"?#]*)"/g)].map((m) => m[1]));
  const groups = new Set([...shell.matchAll(/id: "([a-z]+)", label:/g)].map((m) => `group-${m[1]}`));
  const fixed = new Set([...shell.matchAll(/data-tour="([a-z]+)"/g)].map((m) => m[1]));
  const pageFiles: Record<string, string> = { "/dashboard": "src/components/dashboard/DashboardView.tsx", "/pipeline": "src/components/pipeline/PipelineView.tsx", "/inventory": "src/app/(app)/inventory/page.tsx" };
  for (const stop of TOUR) {
    if (!stop.target) continue;
    if (stop.page && stop.target !== "tour") {
      const file = pageFiles[stop.page];
      assert.ok(file, `tour stop "${stop.title}" opens ${stop.page}, which the test doesn't know`);
      // The Dashboard's "AI contacted" and "Upcoming appointments" parts live in TodayView.tsx.
      const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8") + (stop.page === "/dashboard" ? readFileSync(new URL("../../src/components/today/TodayView.tsx", import.meta.url), "utf8") : "");
      assert.ok(src.includes(`"${stop.target}"`), `tour stop "${stop.title}" points at ${stop.target}, which isn't on ${stop.page}`);
      continue;
    }
    assert.ok(links.has(stop.target) || groups.has(stop.target) || fixed.has(stop.target), `tour stop "${stop.title}" points at ${stop.target}, which isn't on screen`);
  }
  assert.equal(TOUR[0].target, null);
  assert.ok(TOUR.every((s) => s.body.length < 320), "each card stays short enough to read");
});
