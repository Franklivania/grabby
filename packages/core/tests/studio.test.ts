import { describe, expect, it } from 'bun:test';
import { planPrompt } from '../src/studio';
describe('studio intent routing', () => {
  it('routes plain URLs to content capture', () =>
    expect(planPrompt('https://example.com', 'auto').mode).toBe('capture'));
  it('routes an inspection brief and preserves the requested scope', () => {
    const plan = planPrompt('Inspect the entire page https://example.com', 'auto');
    expect(plan.mode).toBe('inspect');
    expect(plan.scope).toBe('full');
  });
  it('resolves follow-up tasks against the current source', () =>
    expect(planPrompt('Build an Astro starter', 'auto', 'https://example.com').mode).toBe('build'));
  it('respects explicit modes', () =>
    expect(planPrompt('https://example.com design', 'capture').mode).toBe('capture'));
  it('requires a source and rejects multiple URLs', () => {
    expect(() => planPrompt('Make a starter', 'auto')).toThrow();
    expect(() => planPrompt('https://example.com https://example.org', 'auto')).toThrow();
  });
});
