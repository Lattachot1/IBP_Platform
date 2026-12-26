import { describe, expect, it } from 'vitest';

import { daysSince } from './stockAge';

describe('daysSince', () => {
  it('counts calendar days, whatever the time of day', () => {
    expect(daysSince('2026-12-09', new Date(2026, 11, 24, 0, 5))).toBe(15);
    expect(daysSince('2026-12-09', new Date(2026, 11, 24, 23, 55))).toBe(15);
    expect(daysSince('2026-12-24', new Date(2026, 11, 24, 12))).toBe(0);
  });

  it('crosses a year end', () => {
    expect(daysSince('2026-12-30', new Date(2027, 0, 2))).toBe(3);
  });
});
