import { Annoyed, Frown, Meh, Smile } from "lucide-react";
import type { LevelId } from "@/lib/levels";

const FACES: Record<Exclude<LevelId, "none">, typeof Smile> = {
  good: Smile,
  moderate: Meh,
  sensitive: Annoyed,
  unhealthy: Frown,
  "very-unhealthy": Frown,
  hazardous: Frown,
};

/** Always shown beside the level word, which is what assistive technology reads. */
export function LevelFace({ level }: { level: LevelId }) {
  if (level === "none") return null;
  const Face = FACES[level];
  return <Face className="reading-face" aria-hidden="true" />;
}
