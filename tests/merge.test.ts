import { describe, expect, it } from 'vitest';
import { deepMerge } from '../src/shared/merge';

describe('deepMerge', () => {
  const base = {
    a: 1,
    nested: { x: 'x', y: 'y', deeper: { z: true } },
    list: [1, 2, 3],
  };

  it('returnerer klon af base uden patch', () => {
    const result = deepMerge(base, undefined);
    expect(result).toEqual(base);
    expect(result).not.toBe(base);
    expect(result.nested).not.toBe(base.nested);
  });

  it('merger dybt uden at røre søskende-felter', () => {
    const result = deepMerge(base, { nested: { x: 'ny' } });
    expect(result.nested.x).toBe('ny');
    expect(result.nested.y).toBe('y');
    expect(result.nested.deeper.z).toBe(true);
  });

  it('erstatter arrays i stedet for at merge dem', () => {
    const result = deepMerge(base, { list: [9] });
    expect(result.list).toEqual([9]);
  });

  it('ignorerer undefined-værdier i patch', () => {
    const result = deepMerge(base, { a: undefined });
    expect(result.a).toBe(1);
  });

  it('muterer aldrig base', () => {
    deepMerge(base, { nested: { deeper: { z: false } } });
    expect(base.nested.deeper.z).toBe(true);
  });
});
