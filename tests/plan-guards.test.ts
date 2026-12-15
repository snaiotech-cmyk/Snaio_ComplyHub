/**
 * Safety net: every company screen, action file and download checks the plan.
 * Reads the source files, so a new screen without a plan check fails this test.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { featureForPath } from "@/lib/plans";

const root = path.resolve("src/app");
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const rel = (f: string) => path.relative(root, f).replace(/\\/g, "/");
/** src/app/(app)/monthly/[id]/page.tsx -> /monthly/1 */
const routeOf = (f: string) => "/" + rel(f).replace(/^\(app\)\//, "").replace(/\/?(page\.tsx|actions\.ts)$/, "").replace(/\[[^\]]+\]/g, "1");

describe("plan checks in the code", () => {
  const appFiles = walk(path.join(root, "(app)")).filter((f) => /(page\.tsx|actions\.ts)$/.test(f));

  it("each company screen and action asks for the feature its route needs", () => {
    const problems: string[] = [];
    let checked = 0;
    for (const f of appFiles) {
      const src = fs.readFileSync(f, "utf8");
      const route = routeOf(f);
      const need = featureForPath(route);
      if (!need) continue;
      checked++;
      const dynamic = /requireUser\(featureFor(Resource|Doc)|requireWriter\(featureForResource|featuresForDoc\(/.test(src);
      const named = new RegExp(`require(User|Writer|Owner)\\("${need}"\\)`).test(src);
      const bare = /require(User|Writer|Owner)\(\)/.test(src);
      if (!(named || dynamic)) problems.push(`${rel(f)} (route ${route}) does not ask for "${need}"`);
      if (bare) problems.push(`${rel(f)} has a requireUser/Writer/Owner() without a feature`);
    }
    expect(problems).toEqual([]);
    expect(checked).toBeGreaterThan(25);
  });

  it("each download checks the plan", () => {
    const routes = walk(path.join(root, "api")).filter((f) => f.endsWith("route.ts") && !f.includes(`${path.sep}health${path.sep}`));
    expect(routes.length).toBeGreaterThan(5);
    const missing = routes.filter((f) => !/planDenied\(u[,)]/.test(fs.readFileSync(f, "utf8"))).map(rel);
    expect(missing).toEqual([]);
  });
});
