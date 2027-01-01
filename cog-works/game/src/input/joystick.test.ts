import { describe, expect, it } from 'vitest';
import { InputMap } from './InputMap';
import { stickAxis } from './joystick';

describe('stickAxis', () => {
  it('ignores the deadzone', () => {
    expect(stickAxis(4, 3, 50)).toEqual({ x: 0, z: 0 });
  });
  it('maps up to forward (-z) and clamps to the unit disk', () => {
    const up = stickAxis(0, -200, 50);
    expect(up.z).toBeCloseTo(-1);
    const diag = stickAxis(300, 300, 50);
    expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(1);
  });
});

describe('InputMap.moveAxis', () => {
  it('prefers the joystick, falls back to keys, and clears on blur', () => {
    const input = new InputMap();
    input.handleKeyDown('KeyW');
    expect(input.moveAxis()).toEqual({ x: 0, z: -1 });
    input.setTouchAxis(0.5, 0.5);
    expect(input.moveAxis()).toEqual({ x: 0.5, z: 0.5 });
    input.setTouchAxis(0, 0);
    expect(input.moveAxis()).toEqual({ x: 0, z: -1 });
    input.setTouchAxis(1, 0);
    input.clearStuck();
    expect(input.moveAxis()).toEqual({ x: 0, z: 0 });
  });
});
