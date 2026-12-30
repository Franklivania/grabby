import type { Browser, Page } from 'playwright';
import type { Capture, Section } from '@grabby/core';
import { validatePublicUrl } from './public-url';

const WIDTH = 1280;
const HEIGHT = 900;
const MAX_HEIGHT = 6000;

export async function withPublicPage<T>(
  browser: Browser,
  source: string,
  collect: (page: Page) => Promise<T>,
): Promise<T> {
  const target = await validatePublicUrl(source);
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    acceptDownloads: false,
    serviceWorkers: 'block',
    javaScriptEnabled: true,
  });
  const timer = setTimeout(() => {
    void context.close().catch(() => undefined);
  }, 35000);
  try {
    const checked = new Map<string, Promise<URL>>();
    await context.route('**/*', async (route) => {
      try {
        const request = route.request();
        const url = new URL(request.url());
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          !['GET', 'HEAD'].includes(request.method())
        ) {
          await route.abort();
          return;
        }
        if (request.resourceType() === 'media' || request.resourceType() === 'websocket') {
          await route.abort();
          return;
        }
        let validation = checked.get(url.origin);
        if (!validation) {
          validation = validatePublicUrl(url.origin);
          if (checked.size < 80) checked.set(url.origin, validation);
        }
        await validation;
        await route.continue();
      } catch {
        await route.abort().catch(() => undefined);
      }
    });
    const page = await context.newPage();
    const response = await page.goto(target.href, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    if (!response || response.status() >= 400)
      throw new Error('The website returned an unavailable or blocked response.');
    await validatePublicUrl(page.url());
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => undefined);
    return await collect(page);
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => undefined);
  }
}

export async function capturePage(
  browser: Browser,
  source: string,
  scope: 'main' | 'full',
): Promise<Capture> {
  return withPublicPage(browser, source, async (page) => {
    const result = await page.evaluate(
      ({ scope, maxHeight }) => {
        const visible = (element: Element) => {
          const rect = element.getBoundingClientRect();
          const s = getComputedStyle(element);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            s.visibility === 'visible' &&
            s.display !== 'none' &&
            s.opacity !== '0'
          );
        };
        const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
        const escape = (text: string) => text.replace(/[\\`*_\[\]<>]/g, '\\$&');
        const root =
          scope === 'main'
            ? (document.querySelector('main, [role="main"], article') ?? document.body)
            : document.body;
        const excluded = (element: Element) =>
          scope === 'main' &&
          Boolean(element.closest('nav, footer, aside, header, [aria-hidden="true"]'));
        const webUrl = (input: string) => {
          try {
            const url = new URL(input, location.href);
            return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
              ? url.href
              : '';
          } catch {
            return '';
          }
        };
        const blocks: string[] = [];
        for (const el of Array.from(
          root.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,table'),
        ).slice(0, 700)) {
          if (!visible(el) || excluded(el) || el.parentElement?.closest('li,blockquote,pre,table'))
            continue;
          const text = clean(el instanceof HTMLElement ? el.innerText : el.textContent).slice(
            0,
            4000,
          );
          if (!text) continue;
          if (el.tagName === 'TABLE') {
            const rows = Array.from(el.querySelectorAll('tr'))
              .slice(0, 50)
              .map((row) =>
                Array.from(row.querySelectorAll('th,td'))
                  .slice(0, 20)
                  .map((cell) => escape(clean(cell.textContent)).replace(/\|/g, '\\|')),
              );
            const head = rows[0];
            if (head?.length)
              blocks.push(
                [
                  '| ' + head.join(' | ') + ' |',
                  '| ' + head.map(() => '---').join(' | ') + ' |',
                  ...rows
                    .slice(1)
                    .map((row) => '| ' + head.map((_, i) => row[i] ?? '').join(' | ') + ' |'),
                ].join('\n'),
              );
          } else if (/^H[1-6]$/.test(el.tagName))
            blocks.push('#'.repeat(Number(el.tagName[1])) + ' ' + escape(text));
          else if (el.tagName === 'LI') blocks.push('- ' + escape(text));
          else if (el.tagName === 'BLOCKQUOTE') blocks.push('> ' + escape(text));
          else if (el.tagName === 'PRE') blocks.push('    ' + escape(text));
          else blocks.push(escape(text));
        }
        const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
          .filter(visible)
          .slice(0, 400)
          .map((el) => ({
            label: clean(el.textContent).slice(0, 160),
            url: webUrl(el.href),
          }))
          .filter((item) => item.url);
        const uniqueLinks = [...new Map(links.map((link) => [link.url, link])).values()].slice(
          0,
          150,
        );
        const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'))
          .filter(visible)
          .slice(0, 60)
          .map((el) => ({
            alt: clean(el.alt).slice(0, 200),
            url: webUrl(el.currentSrc || el.src),
          }))
          .filter((item) => item.url);
        const counts = new Map<string, Map<string, number>>();
        function add(key: string, value: string) {
          if (!value || ['none', 'normal', '0px', 'rgba(0, 0, 0, 0)', '0s'].includes(value)) return;
          const map = counts.get(key) ?? new Map<string, number>();
          counts.set(key, map);
          map.set(value, (map.get(value) ?? 0) + 1);
        }
        const sampled = Array.from(
          document.querySelectorAll(
            'body, main, section, article, header, footer, h1, h2, h3, p, a, button, input, div',
          ),
        ).slice(0, 1000);
        for (const el of sampled) {
          if (!visible(el)) continue;
          const s = getComputedStyle(el);
          if (clean(el.textContent)) {
            add('colors', s.color);
            add('fonts', s.fontFamily);
            add('fontSizes', s.fontSize);
          }
          add('colors', s.backgroundColor);
          add('spacing', s.paddingTop);
          add('spacing', s.paddingInlineStart);
          add('spacing', s.gap);
          add('radii', s.borderRadius);
          add('shadows', s.boxShadow);
          if (s.animationName !== 'none')
            add(
              'motion',
              s.animationName + ' · ' + s.animationDuration + ' · ' + s.animationTimingFunction,
            );
          if (s.transitionDuration !== '0s')
            add(
              'motion',
              s.transitionProperty +
                ' · ' +
                s.transitionDuration +
                ' · ' +
                s.transitionTimingFunction,
            );
        }
        const top = (key: string) =>
          Array.from(counts.get(key) ?? [])
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map(([value]) => value);
        const sections: Section[] = Array.from(
          document.querySelectorAll(
            'header, main > *, section, article, footer, [role="main"] > *',
          ),
        )
          .filter((el) => visible(el) && el.getBoundingClientRect().height > 32)
          .slice(0, 50)
          .map((el, index) => {
            const rect = el.getBoundingClientRect(),
              s = getComputedStyle(el);
            return {
              id: 'section-' + (index + 1),
              label: clean(
                el.querySelector('h1,h2,h3')?.textContent ||
                  el.getAttribute('aria-label') ||
                  el.tagName.toLowerCase(),
              ).slice(0, 100),
              text: clean(el.textContent).slice(0, 1400),
              x: Math.max(0, rect.left + scrollX),
              y: Math.max(0, rect.top + scrollY),
              width: rect.width,
              height: rect.height,
              style: {
                color: s.color,
                background: s.backgroundColor,
                font: s.fontFamily,
                fontSize: s.fontSize,
                fontWeight: s.fontWeight,
                padding: s.padding,
                gap: s.gap,
                radius: s.borderRadius,
                shadow: s.boxShadow,
                transition: s.transitionDuration,
              },
            };
          });
        const bodyText = clean(
          root instanceof HTMLElement ? root.innerText : root.textContent,
        ).slice(0, 20000);
        const markdown = [
          '# ' + escape(document.title || location.hostname),
          '',
          'Source: ' + location.href,
          '',
          ...(blocks.length ? blocks : [escape(bodyText)]),
          '',
          '## Links',
          ...uniqueLinks.map(
            (link) =>
              '- [' +
              escape(link.label || link.url) +
              '](' +
              encodeURI(link.url).replace(/\(/g, '%28').replace(/\)/g, '%29') +
              ')',
          ),
          '',
          '## Images',
          ...images.map((image) => '- ' + escape(image.alt || 'Image') + ': ' + image.url),
        ]
          .join('\n\n')
          .slice(0, 100000);
        const pageHeight = Math.max(
          innerHeight,
          document.documentElement.scrollHeight,
          document.body.scrollHeight,
        );
        return {
          source: location.href,
          title: clean(document.title).slice(0, 200) || location.hostname,
          description: clean(
            document.querySelector('meta[name="description"]')?.getAttribute('content'),
          ).slice(0, 500),
          markdown,
          links: uniqueLinks,
          images,
          sections,
          height: Math.min(pageHeight, maxHeight),
          truncated: pageHeight > maxHeight,
          tokens: {
            colors: top('colors'),
            fonts: top('fonts'),
            fontSizes: top('fontSizes'),
            spacing: top('spacing'),
            radii: top('radii'),
            shadows: top('shadows'),
            motion: top('motion'),
          },
        };
      },
      { scope, maxHeight: MAX_HEIGHT },
    );
    const { height, truncated, ...content } = result;
    const warnings = ['Content and design observations are bounded samples of the rendered DOM.'];
    let screenshot: Capture['screenshot'];
    try {
      const data = await page.screenshot({
        type: 'jpeg',
        quality: 65,
        clip: { x: 0, y: 0, width: WIDTH, height },
        timeout: 8000,
        animations: 'disabled',
      });
      if (data.byteLength <= 1500000)
        screenshot = { data: data.toString('base64'), width: WIDTH, height, truncated };
      else warnings.push('Screenshot exceeded the size limit.');
      if (truncated) warnings.push('Screenshot limited to the first 6,000 pixels.');
    } catch {
      warnings.push('Screenshot could not be captured; content is still available.');
    }
    // Decode in the routed capture context. Only a small raster reaches the studio.
    const favicon = await page
      .evaluate(async () => {
        const icons = Array.from(
          document.querySelectorAll<HTMLLinkElement>(
            'link[rel~="icon" i], link[rel="apple-touch-icon" i]',
          ),
          (link) => link.href,
        );
        const candidates = [...new Set([...icons.slice(0, 3), location.origin + '/favicon.ico'])];
        for (const src of candidates) {
          if (!/^https?:|^data:image\//i.test(src)) continue;
          const icon = new Image();
          icon.crossOrigin = 'anonymous';
          icon.referrerPolicy = 'no-referrer';
          icon.src = src;
          try {
            const ready = await Promise.race([
              icon.decode().then(() => true),
              new Promise((resolve) => setTimeout(() => resolve(false), 550)),
            ]);
            if (!ready || !icon.naturalWidth) continue;
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 48;
            canvas.getContext('2d')!.drawImage(icon, 0, 0, 48, 48);
            return canvas.toDataURL('image/png');
          } catch {
            /* Try the next declared icon. */
          }
        }
        return undefined;
      })
      .catch(() => undefined);
    return {
      ...content,
      favicon:
        typeof favicon === 'string' &&
        favicon.length < 20000 &&
        /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(favicon)
          ? favicon
          : undefined,
      capturedAt: new Date().toISOString(),
      screenshot,
      warnings,
    };
  });
}
