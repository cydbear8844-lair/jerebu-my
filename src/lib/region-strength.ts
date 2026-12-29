import type { LevelId } from "./levels";

/** How strongly each region is painted: 0 is the colour of the ground, 1 that of its level. */
export type Strengths = Record<string, number>;

/** A region at another level than the lit one. */
export const FADED = 0.25;
/** A region beside the one that is pointed at. */
export const STEPPED_BACK = 0.6;

export function strengthsFor({
  levels,
  lit,
  pointedId,
  openId,
}: {
  levels: Record<string, LevelId>;
  lit: LevelId | null;
  pointedId: string | null;
  openId?: string;
}): Strengths {
  // Beside an open region the pointer picks nothing out, because that region is the subject.
  const pointed = openId ? null : pointedId;
  return Object.fromEntries(
    Object.entries(levels).map(([id, level]) => {
      if (id === pointed) return [id, 1];
      if (lit && level !== lit) return [id, FADED];
      return [id, pointed ? STEPPED_BACK : 1];
    }),
  );
}

/** Where each region is on its way, fast at first. `delays` holds a region back. */
export function strengthsAt(
  from: Strengths,
  to: Strengths,
  elapsedMs: number,
  durationMs: number,
  delays: Record<string, number> = {},
): Strengths {
  return Object.fromEntries(
    Object.entries(to).map(([id, end]) => {
      const start = from[id] ?? end;
      const time = elapsedMs - (delays[id] ?? 0);
      const part = durationMs > 0 ? Math.min(1, Math.max(0, time / durationMs)) : 1;
      return [id, part === 1 ? end : start + (end - start) * (1 - (1 - part) ** 2)];
    }),
  );
}
