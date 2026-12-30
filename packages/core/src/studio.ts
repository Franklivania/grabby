export type StudioMode = 'auto' | 'capture' | 'inspect' | 'explore' | 'build';
export type JobMode = Exclude<StudioMode, 'auto'>;
export type Section = {
  id: string;
  label: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style: Record<string, string>;
};
export type Capture = {
  favicon?: string;
  source: string;
  title: string;
  description: string;
  capturedAt: string;
  markdown: string;
  links: { label: string; url: string }[];
  images: { alt: string; url: string }[];
  tokens: {
    colors: string[];
    fonts: string[];
    fontSizes: string[];
    spacing: string[];
    radii: string[];
    shadows: string[];
    motion: string[];
  };
  sections: Section[];
  screenshot?: { data: string; width: number; height: number; truncated: boolean };
  warnings: string[];
};
export type StudioPlan = {
  url: string;
  mode: JobMode;
  scope: 'main' | 'full';
  instruction: string;
};

export function planPrompt(prompt: string, mode: StudioMode, previousUrl?: string): StudioPlan {
  const matches = prompt.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  const urls = [...new Set(matches.map((value) => value.replace(/[),.;!?]+$/, '')))];
  if (urls.length > 1) throw new Error('Start with one website URL at a time.');
  const url = urls[0] ?? previousUrl;
  if (!url) throw new Error('Paste a full website URL, including https://, to get started.');
  const parsed = new URL(url);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password)
    throw new Error('Use a public HTTP or HTTPS URL without credentials.');
  const instruction = prompt.replace(urls[0] ?? '', '').trim();
  const requested =
    mode === 'auto'
      ? /\b(build|astro|starter|implement|adapt)\b/i.test(instruction)
        ? 'build'
        : /\b(explore|discover|pages|sitemap|crawl)\b/i.test(instruction)
          ? 'explore'
          : /\b(design|inspect|visual|colors?|colours?|typography|screenshot|tokens|palette|motion)\b/i.test(
                instruction,
              )
            ? 'inspect'
            : 'capture'
      : mode;
  return {
    url: parsed.href,
    mode: requested,
    scope: /\b(entire|full|whole)\s+(page|site)\b/i.test(instruction) ? 'full' : 'main',
    instruction,
  };
}

export function designMarkdown(capture: Capture): string {
  return [
    '# Design observations',
    '',
    'Source: ' + capture.source,
    'Captured: ' + capture.capturedAt,
    '',
    'Values are observed computed styles, not an authoritative design system.',
    '',
    ...Object.entries(capture.tokens).flatMap(([key, values]) => [
      '## ' + key,
      '',
      ...values.map((value) => '- ' + value),
      '',
    ]),
    '## Sections',
    '',
    ...capture.sections.flatMap((section) => [
      '### ' + section.label,
      ...Object.entries(section.style).map(([key, value]) => '- ' + key + ': ' + value),
      '',
    ]),
  ].join('\n');
}
