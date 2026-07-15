import { describe, expect, it } from 'vitest';
import { extractJson } from '../src/main/ai/json';

describe('extractJson', () => {
  it('parser ren JSON', () => {
    expect(extractJson('{"a": 1}')).toEqual({ a: 1 });
  });

  it('parser JSON i markdown-kodeblok', () => {
    expect(extractJson('Her er svaret:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it('parser kodeblok uden sprogangivelse', () => {
    expect(extractJson('```\n{"b": true}\n```')).toEqual({ b: true });
  });

  it('finder JSON-objekt midt i løbende tekst', () => {
    expect(extractJson('Selvfølgelig! {"title": "Hej"} Håber det hjælper.')).toEqual({ title: 'Hej' });
  });

  it('kaster forståelig fejl ved ugyldigt svar', () => {
    expect(() => extractJson('bare tekst uden json')).toThrow('gyldig JSON');
  });

  it('håndterer nested braces korrekt', () => {
    const raw = 'x {"a": {"b": [1, 2]}, "c": "}"} y';
    expect(extractJson(raw)).toEqual({ a: { b: [1, 2] }, c: '}' });
  });
});
