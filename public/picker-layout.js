// Keep the first server paint and subsequent swipes in exactly the same positions.
export function position(index, current, length, vertical) {
  const half = Math.floor(length / 2);
  const offset = (index - current + half + length) % length - half;
  const distance = Math.abs(offset);
  return {
    offset,
    size: vertical ? 1 - .075 * Math.min(3, distance) : [1.12, .89, .77][Math.min(2, distance)],
    fade: (vertical ? [1, .95, .9] : [1, .91, .67])[distance] ?? 0,
    layer: 5 - distance,
  };
}
