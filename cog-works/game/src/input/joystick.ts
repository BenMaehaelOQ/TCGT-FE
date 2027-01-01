/** Thumb offset → move axis (x right, z back), clamped to the unit disk. */
export function stickAxis(
  dx: number,
  dy: number,
  radius: number,
  deadzone = 0.18
): { x: number; z: number } {
  const len = Math.hypot(dx, dy);
  if (!(radius > 0) || len < radius * deadzone) return { x: 0, z: 0 };
  const k = 1 / Math.max(len, radius);
  return { x: dx * k, z: dy * k };
}
