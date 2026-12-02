import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No endless animation on anything that stays on screen.
 *
 * In Chromium a running animation redraws the window each time its value
 * changes, a smooth one at the display's refresh rate, whatever its size.
 * While a thread worked, the sidebar's spinning and shining glyphs kept bb's
 * renderer, GPU process and WindowServer near a full core on a 120 Hz Mac;
 * slower or stepped motion still cost a third of that (see StatusGlyph and get-bb/bb#7233). So a looping utility or
 * an `infinite` keyframe may only sit on a spinner for an operation that ends
 * in seconds, on a hover, or on a working style that steps a few times a
 * second, and each one is listed below with its reason. A working style must
 * step: on a 120 Hz Mac a smooth square trace kept bb's GPU process at 25-38%
 * of a core, the stepped arc at 4-10%.
 * Anything new fails here until it is either made finite or listed.
 */

const ROOT = join(import.meta.dirname, "..");

/** Every shipped source file: src/**, minus tests, plus the app entry. */
function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path));
      continue;
    }
    if (/\.(test|spec)\.[jt]sx?$/.test(entry.name)) continue;
    if (/\.(tsx?|css)$/.test(entry.name)) files.push(path);
  }
  return files;
}

const SOURCES = [join(ROOT, "app.tsx"), ...sourceFiles(join(ROOT, "src"))];

/** Tailwind's looping utilities, bb's shine, and CSS `infinite`. */
const LOOPING = /\banimate-(?:spin|pulse|ping|bounce|shine[\w-]*)\b|\binfinite\b/g;

/** Uses that end on their own, with the count expected in each file. */
const ALLOWED: Record<string, { count: number; reason: string }> = {
  "src/ThreadTitle.tsx": { count: 1, reason: "spinner while a title is generated" },
  "src/ThreadInboxEmptyStates.tsx": { count: 1, reason: '"Loading threads…" while the list first loads' },
  "src/settings-ui.tsx": { count: 1, reason: "spinner while a setting saves" },
  "src/RateLimitRecovery.tsx": { count: 1, reason: "spinner while a retry is in flight" },
  "src/OpenPorts.tsx": { count: 1, reason: "spinner while a port stops" },
  "src/settle-button.css": { count: 1, reason: "star shimmer only while the settle button is hovered or focused" },
  "src/working-pulse.css": {
    count: 1,
    reason:
      "the working glyph's T3-style pulse: long holds and stepped ramps, synced, measured at 2-4 points of a core",
  },
  // One per style, two for the double arc: square trace, arc, comet, stepped
  // arc, satellite, ring of dots, halo, double arc (both arcs), aurora,
  // matrix, snake, thinking matrix, typing dots.
  "src/working-motion.css": {
    count: 14,
    reason: "owner-chosen working style, setting `workingMotion`; each moves in steps, checked below",
  },
};

function withoutComments(source: string): string {
  return source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/^\s*\/\/.*$/gm, "");
}

/** The working styles, which run for as long as a thread works. */
const WORKING_CSS = ["src/working-pulse.css", "src/working-motion.css"];

/** Each `@keyframes` body in the file, by name. */
function keyframesByName(css: string): Map<string, string> {
  return new Map([...css.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)].map(([, name, body]) => [name, body]));
}

/**
 * Whether a keyframes body steps between every pair of its frames: the
 * frame each interval starts from names a `steps()` timing. Without a 0%
 * frame the first interval takes the element's timing, which the shorthand
 * that named these keyframes did not step.
 */
function everyIntervalStepped(body: string): boolean {
  const frames = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, declarations]) =>
    selectors.split(",").map((selector) => ({
      offset: { from: 0, to: 100 }[selector.trim()] ?? Number.parseFloat(selector),
      stepped: /animation-timing-function:\s*steps\(/.test(declarations),
    })),
  );
  const starts = frames.filter(({ offset }) => offset < 100);
  return starts.some(({ offset }) => offset === 0) && starts.every(({ stepped }) => stepped);
}

describe("motion", () => {
  it("has no endless animation outside the listed short-lived spinners", () => {
    const found: Record<string, number> = {};
    for (const path of SOURCES) {
      const count = withoutComments(readFileSync(path, "utf8")).match(LOOPING)?.length ?? 0;
      if (count > 0) found[path.slice(ROOT.length + 1)] = count;
    }
    const expected = Object.fromEntries(Object.entries(ALLOWED).map(([path, { count }]) => [path, count]));
    expect(found).toEqual(expected);
  });

  it.each(WORKING_CSS)("steps every endless animation in %s", (file) => {
    const css = withoutComments(readFileSync(join(ROOT, file), "utf8"));
    const frames = keyframesByName(css);
    const endless = [...css.matchAll(/\banimation:([^;]*\binfinite\b[^;]*);/g)].map(([, shorthand]) =>
      shorthand.trim(),
    );
    expect(endless).not.toEqual([]);
    const smooth = endless.filter((shorthand) => {
      if (/\bsteps\(/.test(shorthand)) return false;
      const body = frames.get(shorthand.match(/bb-sidebar-working-[\w-]+/)?.[0] ?? "");
      return body === undefined || !everyIntervalStepped(body);
    });
    expect(smooth).toEqual([]);
    expect(css.match(/animation-timing-function:(?!\s*steps\()[^;]*/g) ?? []).toEqual([]);
  });

  it.each(WORKING_CSS)("holds %s still under reduced motion", (file) => {
    const css = withoutComments(readFileSync(join(ROOT, file), "utf8"));
    const motionBlock = css.match(/@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(motionBlock).toMatch(/\banimation:/);
    expect(css.replace(motionBlock, "")).not.toMatch(/\banimation(?:-name)?:/);
  });
});
