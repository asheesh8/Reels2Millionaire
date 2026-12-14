import type { Modifier } from "@dnd-kit/core";

/** Keep pipeline rows moving straight up and down. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });
