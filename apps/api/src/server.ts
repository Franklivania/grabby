import Fastify from 'fastify';
import { Readable } from 'node:stream';
import { chromium, type Browser, type LaunchOptions, type Page } from 'playwright';
import { extractDesignTokens, extractFromSnapshot, type DomSnapshotNode } from '@grabby/core';
import cors from '@fastify/cors';
import { capturePage, withPublicPage } from './capture';
import { validatePublicUrl } from './public-url';

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT ?? 3001);
const DOM_SILENCE_MS = 2000;
const REQUEST_TIMEOUT_MS = 45000;
const BROWSER_LAUNCH_TIMEOUT_MS = 30000;
const WEBGL_UNSUPPORTED_MESSAGE =
  'Seems like WebGL2 is not supported by your browser 😰 Please update it to access the experience.';
const LOCAL_DEV_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

if (!process.env.GROQ_API_KEY) {
  throw new Error('GROQ_API_KEY is required for /design endpoint');
}

type WebGlPageMetrics = {
  canvasCount: number;
  webglContextCount: number;
  rafSignalCount: number;
  meaningfulTextNodeCount: number;
};

const normalizeOrigin = (value: string): string => value.trim().replace(/\/+$/, '');

const parseOriginList = (value?: string): string[] =>
  (value ?? '')
    .split(',')
    .map((entry) => normalizeOrigin(entry))
    .filter((entry) => entry.length > 0);

const buildLaunchOptions = (overrides?: LaunchOptions): LaunchOptions => ({
  headless: true,
  timeout: BROWSER_LAUNCH_TIMEOUT_MS,
  args: ['--disable-gpu', '--disable-software-rasterizer'],
  ...overrides,
});

const launchBrowserWithFallback = async (logger: typeof app.log): Promise<Browser> => {
  const launchAttempts: Array<{ label: string; options: LaunchOptions }> = [
    { label: 'playwright-chromium', options: buildLaunchOptions() },
    { label: 'system-chrome', options: buildLaunchOptions({ channel: 'chrome' }) },
  ];

  let lastError: unknown;
  for (const attempt of launchAttempts) {
    try {
      logger.info(`Trying browser launch strategy: ${attempt.label}`);
      return await chromium.launch(attempt.options);
    } catch (error) {
      lastError = error;
      logger.warn({ err: error }, `Browser launch strategy failed: ${attempt.label}`);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to launch browser.');
};

const validateUrl = (input: string): URL => {
  try {
    const parsed = new URL(input);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Only http and https URLs are supported.');
    }
    return parsed;
  } catch {
    throw new Error('Invalid URL provided.');
  }
};

const isWebGlHeavyPage = (metrics: WebGlPageMetrics): boolean => {
  const strongWebGlSignal =
    metrics.canvasCount >= 4 &&
    metrics.webglContextCount >= 1 &&
    metrics.meaningfulTextNodeCount < 180;
  const repeatedAnimationSignal =
    metrics.webglContextCount >= 1 &&
    metrics.rafSignalCount >= 2 &&
    metrics.meaningfulTextNodeCount < 220;
  const canvasDominantSignal = metrics.canvasCount >= 8 && metrics.meaningfulTextNodeCount < 120;

  return strongWebGlSignal || repeatedAnimationSignal || canvasDominantSignal;
};

const waitForDomSilence = async (page: Page): Promise<void> => {
  await page.evaluate(
    (silenceMs: number) =>
      new Promise<void>((resolve) => {
        let timer = window.setTimeout(done, silenceMs);
        const observer = new MutationObserver(() => {
          window.clearTimeout(timer);
          timer = window.setTimeout(done, silenceMs);
        });

        function done() {
          observer.disconnect();
          resolve();
        }

        observer.observe(document.body, { childList: true, subtree: true, attributes: true });
      }),
    DOM_SILENCE_MS,
  );
};

const configuredOrigins = parseOriginList(process.env.WEB_ORIGINS);

const allowedOrigins =
  configuredOrigins.length > 0
    ? configuredOrigins
    : process.env.NODE_ENV === 'production'
      ? []
      : LOCAL_DEV_ALLOWED_ORIGINS;

const allowedOriginSet = new Set(allowedOrigins.map((origin) => normalizeOrigin(origin)));

await app.register(cors, {
  origin: (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    const normalizedOrigin = normalizeOrigin(origin);
    callback(null, allowedOriginSet.has(normalizedOrigin));
  },
});

app.post<{ Body: { url?: string } }>('/scrape', async (request, reply) => {
  const bodyUrl = request.body?.url;
  if (!bodyUrl) {
    return reply.status(400).send({ error: 'A url field is required.' });
  }

  let target: URL;
  try {
    target = validateUrl(bodyUrl);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }

  let browser: Browser | null = null;
  let page: Page | null = null;

  try {
    browser = await launchBrowserWithFallback(request.log);
    page = await browser.newPage();

    await page.goto(target.toString(), { waitUntil: 'networkidle', timeout: REQUEST_TIMEOUT_MS });
    await waitForDomSilence(page);

    const webGlMetrics = await page.evaluate<WebGlPageMetrics>(() => {
      const canvases = Array.from(document.querySelectorAll('canvas'));
      let webglContextCount = 0;

      for (const canvas of canvases) {
        const webGlContext =
          canvas.getContext('webgl2') ??
          canvas.getContext('webgl') ??
          canvas.getContext('experimental-webgl');
        if (webGlContext) {
          webglContextCount += 1;
        }
      }

      const scriptContent = Array.from(document.scripts)
        .map((script) => script.textContent ?? '')
        .join('\n');
      const rafSignalCount = [
        scriptContent.includes('requestAnimationFrame('),
        scriptContent.includes('.requestAnimationFrame('),
        scriptContent.includes('cancelAnimationFrame('),
        scriptContent.includes('THREE.WebGLRenderer'),
      ].filter(Boolean).length;

      const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let meaningfulTextNodeCount = 0;
      let currentNode = textWalker.nextNode();

      while (currentNode) {
        if ((currentNode.textContent ?? '').trim().length > 25) {
          meaningfulTextNodeCount += 1;
        }
        currentNode = textWalker.nextNode();
      }

      return {
        canvasCount: canvases.length,
        webglContextCount,
        rafSignalCount,
        meaningfulTextNodeCount,
      };
    });

    if (isWebGlHeavyPage(webGlMetrics)) {
      request.log.info({ webGlMetrics }, 'WebGL-heavy page detected. Markdown generation skipped.');
      return reply.status(200).send({
        status: 'unsupported',
        reason: 'webgl-heavy-unsupported',
        message: WEBGL_UNSUPPORTED_MESSAGE,
      });
    }

    const snapshot = await page.evaluate<DomSnapshotNode[]>(() => {
      const isVisible = (element: Element): boolean => {
        const style = window.getComputedStyle(element);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0' &&
          element.getBoundingClientRect().height > 0 &&
          element.getBoundingClientRect().width > 0
        );
      };

      const result: DomSnapshotNode[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ALL);
      let current: Node | null = walker.currentNode;

      while (current) {
        if (current.nodeType === Node.TEXT_NODE && current.textContent?.trim()) {
          const parent = current.parentElement;
          if (parent && isVisible(parent)) {
            result.push({
              type: 'text',
              value: current.textContent,
              parentTag: parent.tagName,
            });
          }
        }

        if (current.nodeType === Node.ELEMENT_NODE) {
          const element = current as HTMLElement;
          if (element.tagName === 'A' && isVisible(element)) {
            result.push({
              type: 'link',
              text: element.textContent ?? '',
              href: element.getAttribute('href') ?? '',
              parentTag: element.parentElement?.tagName ?? element.tagName,
            });
          }
        }

        current = walker.nextNode();
      }

      return result;
    });

    const { markdown } = extractFromSnapshot(snapshot);
    reply
      .header('Content-Type', 'text/markdown; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="grabby-output.md"')
      .send(markdown);
  } catch (error) {
    request.log.error(error);
    reply.status(500).send({
      error:
        'Unable to scrape this URL right now. Browser launch failed or timed out on this machine.',
    });
  } finally {
    if (page) {
      await page.close();
    }
    if (browser) {
      await browser.close();
    }
  }
});

// Studio capture is deliberately opt-in on public production deployments.
// URL validation alone is not a DNS-rebinding-safe network boundary.
const captureDisabled =
  (process.env.NODE_ENV === 'production' || process.env.RENDER === 'true') &&
  process.env.CAPTURE_PUBLIC_EGRESS_ENFORCED !== 'true';
let captureBusy = false;
app.post<{ Body: { url?: string; scope?: 'main' | 'full' } }>(
  '/capture',
  {
    bodyLimit: 8192,
    schema: {
      body: {
        type: 'object',
        required: ['url'],
        additionalProperties: false,
        properties: {
          url: { type: 'string', minLength: 1, maxLength: 2048 },
          scope: { type: 'string', enum: ['main', 'full'] },
        },
      },
    },
  },
  async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (captureDisabled) {
      return reply
        .status(503)
        .send({ error: 'Studio capture is not enabled on this deployment yet.' });
    }
    if (captureBusy)
      return reply
        .status(429)
        .header('Retry-After', '10')
        .send({ error: 'The capture service is busy. Retry shortly.' });
    const { url, scope = 'main' } = request.body;
    if (!url) return reply.status(400).send({ error: 'A URL is required.' });
    try {
      await validatePublicUrl(url);
    } catch {
      return reply
        .status(400)
        .send({ error: 'Use a supported public HTTP(S) website without authentication.' });
    }
    if (captureBusy)
      return reply
        .status(429)
        .header('Retry-After', '10')
        .send({ error: 'The capture service is busy. Retry shortly.' });
    captureBusy = true;
    let browser: Browser | undefined;
    try {
      browser = await launchBrowserWithFallback(request.log);
      const capture = await capturePage(browser, url, scope);
      return reply.send(capture);
    } catch {
      return reply.status(502).send({
        error:
          'The website could not be captured within the service limits. Check the URL or retry.',
      });
    } finally {
      await browser?.close().catch(() => undefined);
      captureBusy = false;
    }
  },
);
app.post<{ Body: { url?: string } }>('/design', async (request, reply) => {
  reply.header('Cache-Control', 'no-store');
  if (captureDisabled || !process.env.GROQ_API_KEY)
    return reply
      .status(503)
      .send({ error: 'AI design generation is not configured on this server.' });
  const url = request.body?.url;
  if (typeof url !== 'string' || url.length > 2048)
    return reply.status(400).send({ error: 'A public URL is required.' });
  try {
    await validatePublicUrl(url);
  } catch {
    return reply.status(400).send({ error: 'Use a public HTTP(S) website.' });
  }
  if (captureBusy)
    return reply
      .status(429)
      .header('Retry-After', '10')
      .send({ error: 'The capture service is busy. Retry shortly.' });
  captureBusy = true;
  let browser: Browser | undefined;
  try {
    const { generateDesignMd } = await import('./design-ai');
    browser = await launchBrowserWithFallback(request.log);
    const rawData = await withPublicPage(browser, url, extractDesignTokens);
    const stream = new Readable({
      read() {
        // data is pushed asynchronously from generateDesignMd
      },
    });

    reply
      .header('Content-Type', 'text/plain; charset=utf-8')
      .header('Transfer-Encoding', 'chunked')
      .header('X-Content-Type-Options', 'nosniff');

    const generationPromise = generateDesignMd(rawData, (chunk) => {
      stream.push(chunk);
    });

    generationPromise
      .then(() => {
        stream.push(null);
      })
      .catch((streamError) => {
        stream.destroy(
          streamError instanceof Error ? streamError : new Error('DESIGN stream failed.'),
        );
      });

    return reply.send(stream);
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      error:
        'Unable to generate DESIGN.md right now. Browser launch failed, model streaming failed, or request timed out.',
    });
  } finally {
    await browser?.close().catch(() => undefined);
    captureBusy = false;
  }
});

app.get('/health', async () => ({ ok: true }));

app.listen({ port: PORT, host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
