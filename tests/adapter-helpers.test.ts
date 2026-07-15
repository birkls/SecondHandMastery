import { describe, expect, it } from 'vitest';
import { extractIdFromUrl, parseDanishNumber } from '../src/main/adapters/helpers';

describe('parseDanishNumber', () => {
  it('parser danske talformater', () => {
    expect(parseDanishNumber('1.234')).toBe(1234);
    expect(parseDanishNumber('1 234')).toBe(1234);
    expect(parseDanishNumber('42')).toBe(42);
    expect(parseDanishNumber('12.345 ')).toBe(12345);
  });

  it('returnerer null for ugyldigt input', () => {
    expect(parseDanishNumber(null)).toBeNull();
    expect(parseDanishNumber(undefined)).toBeNull();
    expect(parseDanishNumber('abc')).toBeNull();
    expect(parseDanishNumber('')).toBeNull();
  });
});

describe('extractIdFromUrl', () => {
  const dbaPatterns = [/dba\.dk\/[^/]*\/id-(\d+)/i];
  const vintedPatterns = [/vinted\.dk\/items\/(\d+)/i];

  it('udtrækker DBA-annonce-id', () => {
    expect(extractIdFromUrl('https://www.dba.dk/sofa-3-pers/id-1098765432/', dbaPatterns)).toBe('1098765432');
  });

  it('udtrækker Vinted item-id', () => {
    expect(extractIdFromUrl('https://www.vinted.dk/items/4567890-jakke-north-face', vintedPatterns)).toBe('4567890');
  });

  it('returnerer null uden match', () => {
    expect(extractIdFromUrl('https://example.com/x', dbaPatterns)).toBeNull();
  });
});
