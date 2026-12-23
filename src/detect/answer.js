// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// One detection as a plain message, the same from the worker and from the page. gray only on request, it is large
export function answer(finder, image, layout, now, wantGray) {
  const startedAt = performance.now(),
    found = finder.detect(image, layout, now);
  if (found && !wantGray) delete found.gray;
  return {
    found,
    state: finder.state,
    light: finder.light,
    glare: finder.glare,
    bend: finder.bendNow(),
    ms: performance.now() - startedAt,
  };
}
