import '../styles/main.scss';
import { getApiBaseUrl, scrapeDesign } from './scrape-session';
import { createAurora } from './aurora';
import {
  designMarkdown,
  planPrompt,
  type Capture,
  type StudioMode,
  type StudioPlan,
} from '@grabby/core';
import { packEntries, starterEntries, zipEntries } from './studio-export';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error('Missing interface element: ' + id);
  return value as T;
}
const setSkyVisible = createAurora(el<HTMLCanvasElement>('aurora'));
const form = el<HTMLFormElement>('composer'),
  brief = el<HTMLTextAreaElement>('brief'),
  followUp = el<HTMLInputElement>('prompt');
let prompt: HTMLInputElement | HTMLTextAreaElement = brief;
brief.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});
const messages = el('messages'),
  modes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]'));
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-tab]'));
const dialog = el<HTMLDialogElement>('reset-dialog'),
  select = el<HTMLSelectElement>('section-select'),
  image = el<HTMLImageElement>('screenshot');
const api = getApiBaseUrl();
let mode: StudioMode = 'auto',
  current: Capture | undefined,
  lastPlan: StudioPlan | undefined;
let active: AbortController | undefined,
  generation = 0;

// Remove any history left by the pre-studio UI; no new state is persisted.
try {
  sessionStorage.removeItem('grabby-session-history');
} catch {
  /* Storage can be unavailable. */
}

const options = el<HTMLButtonElement>('options');
const choices = el('choices');
const defaultPlaceholder = prompt.placeholder;
function showChoices(open: boolean) {
  if (options.hidden) return;
  choices.hidden = !open;
  options.setAttribute('aria-expanded', String(open));
  if (open) modes.find((button) => button.dataset.mode === mode)?.focus();
}
options.addEventListener('click', () => showChoices(choices.hidden));
form.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !options.hidden && !choices.hidden) {
    event.preventDefault();
    showChoices(false);
    options.focus();
  }
});
function dismissChoices(event: Event) {
  if (
    !choices.hidden &&
    event.target instanceof Node &&
    !choices.contains(event.target) &&
    !options.contains(event.target)
  )
    showChoices(false);
}
document.addEventListener('pointerdown', dismissChoices);
document.addEventListener('focusin', dismissChoices);
function setMode(next: StudioMode) {
  showChoices(false);
  const label = next.charAt(0).toUpperCase() + next.slice(1);
  options.title = 'Task mode: ' + label;
  options.setAttribute('aria-label', 'Choose task mode, current mode ' + label);
  el('composer-hint').textContent = label + ' mode. Enter to send. One website at a time.';
  prompt.placeholder =
    next === 'auto' ? defaultPlaceholder : label + ' · Paste a link or add instructions';
  mode = next;
  modes.forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === next)),
  );
}
modes.forEach((button) =>
  button.addEventListener('click', () => {
    setMode(button.dataset.mode as StudioMode);
    prompt.focus();
  }),
);
function setCompact(compact: boolean) {
  const focused = document.activeElement === prompt;
  prompt = compact ? followUp : brief;
  brief.hidden = compact;
  followUp.hidden = !compact;
  options.hidden = !compact;
  choices.hidden = compact;
  options.setAttribute('aria-expanded', 'false');
  el('brief-help').hidden = compact;
  el('examples').hidden = compact;
  document.querySelector('.skip')?.setAttribute('href', '#' + prompt.id);
  if (focused) prompt.focus();
}
function activate() {
  document.body.classList.add('active');
  setSkyVisible(false);
  el('welcome').hidden = true;
  if (!brief.hidden) {
    brief.value = '';
    setCompact(true);
    setMode(mode);
  }
  messages.hidden = false;
  el('reset').hidden = false;
}
const preferences = el<HTMLDialogElement>('preferences');
el('appearance').addEventListener('click', () => preferences.showModal());
preferences.addEventListener('change', (event) => {
  const option = event.target;
  if (option instanceof HTMLInputElement && option.checked)
    document.documentElement.dataset[option.name] = option.value;
});
document
  .querySelectorAll('iconify-icon')
  .forEach((icon) => icon.setAttribute('aria-hidden', 'true'));
const favicon = el<HTMLImageElement>('favicon');
favicon.onerror = () => {
  favicon.hidden = true;
};
function message(role: 'user' | 'agent', text: string, state = '') {
  const article = document.createElement('article');
  article.setAttribute('aria-label', role === 'user' ? 'You' : 'Grabby');
  article.className = 'message ' + role + ' ' + state;
  const content = document.createElement('div');
  content.className = 'message-content';
  content.textContent = text;
  article.append(content);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
  return { article, content };
}
function action(label: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quiet';
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}
function busy(value: boolean) {
  const transfer = document.activeElement === el(value ? 'send' : 'cancel');
  el('send').hidden = value;
  el('cancel').hidden = !value;
  if (transfer) el(value ? 'cancel' : 'prompt').focus();
  options.disabled = value;
  showChoices(false);
  prompt.readOnly = value;
  modes.forEach((button) => (button.disabled = value));
  form.setAttribute('aria-busy', String(value));
}
function feedback(text: string) {
  el('feedback').textContent = text;
}
function download(filename: string, value: string | Uint8Array, mime = 'text/plain;charset=utf-8') {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  const url = URL.createObjectURL(new Blob([buffer], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  feedback('Download started: ' + filename);
}
const slug = (capture: Capture) => new URL(capture.source).hostname.replace(/[^a-z0-9.-]/gi, '-');
function exportPack(capture: Capture, instruction: string) {
  download(
    slug(capture) + '-context.zip',
    zipEntries(packEntries(capture, instruction)),
    'application/zip',
  );
}
function exportStarter(capture: Capture, instruction: string) {
  download(
    slug(capture) + '-astro-starter.zip',
    zipEntries(starterEntries(capture, instruction)),
    'application/zip',
  );
}
function tab(name: string, focus = false) {
  tabs.forEach((button) => {
    const selected = button.dataset.tab === name;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    el('panel-' + button.dataset.tab).hidden = !selected;
    if (selected && focus) button.focus();
  });
}
tabs.forEach((button, i) => {
  button.addEventListener('click', () => tab(button.dataset.tab ?? 'content'));
  button.addEventListener('keydown', (event) => {
    const next =
      event.key === 'ArrowRight'
        ? (i + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (i + tabs.length - 1) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next !== -1) {
      event.preventDefault();
      tab(tabs[next]?.dataset.tab ?? 'content', true);
    }
  });
});
function renderSection() {
  const selected = current?.sections.find((section) => section.id === select.value);
  const dl = el('section-style');
  dl.replaceChildren();
  el('section-text').textContent = selected?.text ?? 'No section observations.';
  Object.entries(selected?.style ?? {}).forEach(([key, value]) => {
    const dt = document.createElement('dt'),
      dd = document.createElement('dd');
    dt.textContent = key;
    dd.textContent = value;
    dl.append(dt, dd);
  });
}
select.addEventListener('change', renderSection);
image.addEventListener('click', (event) => {
  if (!current?.screenshot) return;
  const rect = image.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * current.screenshot.width,
    y = ((event.clientY - rect.top) / rect.height) * current.screenshot.height;
  const hit = current.sections
    .filter((s) => x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height)
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
  if (hit) {
    select.value = hit.id;
    renderSection();
  }
});
const generate = el<HTMLButtonElement>('ai-generate');
const preview = el('ai-preview');
const aiStatus = el('ai-status');
let designJob: AbortController | undefined;
function clearDesign() {
  designJob?.abort();
  designJob = undefined;
  generate.disabled = false;
  el<HTMLDetailsElement>('ai-design').open = false;
  aiStatus.textContent = '';
  preview.textContent = '';
  preview.hidden = true;
  el('ai-download').hidden = true;
}
generate.addEventListener('click', async () => {
  if (!current || designJob) return;
  const job = new AbortController();
  designJob = job;
  generate.disabled = true;
  aiStatus.textContent = 'Generating DESIGN.md…';
  try {
    const text = await scrapeDesign(current.source, job.signal);
    if (job.signal.aborted) return;
    if (!text.trim()) throw new Error('The generator returned an empty document.');
    preview.textContent = text;
    preview.hidden = false;
    el('ai-download').hidden = false;
    aiStatus.textContent = 'Generated DESIGN.md is ready to review.';
  } catch (error) {
    if (!job.signal.aborted)
      aiStatus.textContent = error instanceof Error ? error.message : 'Generation failed.';
  } finally {
    if (designJob === job) {
      designJob = undefined;
      generate.disabled = false;
    }
  }
});
el('ai-download').addEventListener('click', () => {
  if (preview.textContent) download('DESIGN.md', preview.textContent, 'text/markdown');
});
function render(capture: Capture, plan: StudioPlan) {
  clearDesign();
  document.querySelectorAll('.message-actions[data-artifact]').forEach((node) => node.remove());
  current = capture;
  el('workbench').hidden = false;
  document.body.classList.add('has-artifact');
  el('source-title').textContent = capture.title;
  favicon.hidden = !capture.favicon;
  if (capture.favicon) favicon.src = capture.favicon;
  else favicon.removeAttribute('src');
  el('visual-label').textContent = 'Desktop capture';
  const link = el<HTMLAnchorElement>('source-url');
  link.href = capture.source;
  link.textContent = capture.source;
  el('content').textContent = capture.markdown || 'No readable content was captured.';
  el('warnings').textContent = capture.warnings.join(' ');
  el('visual-grid').hidden = !capture.screenshot;
  el('visual-empty').hidden = Boolean(capture.screenshot);
  el<HTMLButtonElement>('image-download').disabled = !capture.screenshot;
  image.removeAttribute('src');
  if (capture.screenshot) {
    image.src = 'data:image/jpeg;base64,' + capture.screenshot.data;
    el('visual-label').textContent =
      capture.screenshot.width +
      ' × ' +
      capture.screenshot.height +
      ' · Desktop' +
      (capture.screenshot.truncated ? ' (bounded)' : '');
  }
  select.replaceChildren();
  select.disabled = !capture.sections.length;
  capture.sections.forEach((section) =>
    select.add(new Option(section.label + ' · ' + section.id, section.id)),
  );
  renderSection();
  const design = el('design');
  design.replaceChildren();
  Object.entries(capture.tokens).forEach(([group, values]) => {
    const card = document.createElement('details');
    card.open = ['colors', 'fonts'].includes(group);
    card.className = 'token-group ' + group;
    const heading = document.createElement('summary');
    heading.textContent =
      (
        {
          colors: 'Color palette',
          fonts: 'Typography',
          fontSizes: 'Type scale',
          radii: 'Corner radii',
        } as Record<string, string>
      )[group] ?? group;
    const count = document.createElement('span');
    count.textContent = String(values.length);
    heading.append(count);
    card.append(heading);
    const list = document.createElement('div');
    list.className = 'token-list';
    for (const value of values) {
      const token = action('', async () => {
        try {
          await navigator.clipboard.writeText(value);
          feedback('Copied ' + value);
          token.classList.add('copied');
          window.setTimeout(() => token.classList.remove('copied'), 1400);
        } catch {
          feedback('Clipboard unavailable. Download Tokens JSON for the raw values.');
        }
      });
      token.className = 'token';
      token.title = 'Copy ' + value;
      const label = document.createElement('span');
      label.textContent = value;
      if (group === 'colors' && CSS.supports('color', value)) {
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.backgroundColor = value;
        token.append(swatch);
        const sample = document.createElement('canvas').getContext('2d');
        if (sample) {
          sample.fillStyle = value;
          sample.fillRect(0, 0, 1, 1);
          const rgba = Array.from(sample.getImageData(0, 0, 1, 1).data);
          if (rgba[3] === 255) rgba.pop();
          label.textContent =
            '#' +
            rgba
              .map((n) => n.toString(16).padStart(2, '0'))
              .join('')
              .toUpperCase();
        }
      } else if (group === 'fonts') {
        const sample = document.createElement('span');
        sample.className = 'type-sample';
        sample.setAttribute('aria-hidden', 'true');
        sample.textContent = 'Aa';
        sample.style.fontFamily = value;
        token.append(sample);
        label.textContent = value.split(',')[0]?.replace(/["']/g, '') || value;
      }
      token.setAttribute(
        'aria-label',
        'Copy ' + label.textContent + (label.textContent === value ? '' : ' · ' + value),
      );
      token.append(label);
      list.append(token);
    }
    if (!values.length) list.textContent = 'No values observed.';
    card.append(list);
    design.append(card);
  });
  const pages = el('pages');
  pages.replaceChildren();
  const origin = new URL(capture.source).origin;
  const internal = capture.links.filter((item) => {
    try {
      return new URL(item.url).origin === origin;
    } catch {
      return false;
    }
  });
  el('pages-count').textContent = internal.length + ' same-site links';
  for (const item of internal) {
    const button = action((item.label || new URL(item.url).pathname) + ' — ' + item.url, () => {
      setMode('capture');
      prompt.value = item.url;
      prompt.focus();
      feedback('Ready to capture this page.');
    });
    if (capture.favicon) {
      const icon = new Image(20, 20);
      icon.alt = '';
      icon.src = capture.favicon;
      icon.onerror = () => icon.remove();
      button.prepend(icon);
    }
    pages.append(button);
  }
  if (!internal.length) pages.textContent = 'No same-site links were discovered.';
  tab(
    plan.mode === 'inspect'
      ? 'visual'
      : plan.mode === 'explore'
        ? 'pages'
        : plan.mode === 'build'
          ? 'design'
          : 'content',
  );
}
function resultActions(content: HTMLElement, capture: Capture, plan: StudioPlan) {
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.dataset.artifact = 'true';
  actions.append(
    action('View results', () => {
      const selected = tabs.find((button) => button.getAttribute('aria-selected') === 'true');
      selected?.focus();
      selected?.scrollIntoView({ block: 'center' });
    }),
  );
  if (plan.mode === 'build')
    actions.append(
      action('Download Astro starter', () => exportStarter(capture, plan.instruction)),
    );
  content.append(actions);
  messages.scrollTop = messages.scrollHeight;
}
async function run(plan: StudioPlan, raw: string) {
  activate();
  message('user', raw);
  prompt.value = '';
  feedback('');
  const pending = message('agent', 'Connecting to the capture service…', 'loading');
  const controller = new AbortController();
  active = controller;
  const runId = ++generation;
  busy(true);
  let timeout: number | undefined;
  try {
    if (!api)
      throw new Error('Capture service URL is not configured. Set VITE_API_BASE_URL in apps/web.');
    timeout = window.setTimeout(() => controller.abort('timeout'), 150000);
    pending.content.textContent =
      'Capturing the page and collecting available context. A cold Render service may take longer.';
    const response = await fetch(api + '/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: plan.url, scope: plan.scope }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? 'Capture failed. Check the service and try again.');
    }
    const capture = (await response.json()) as Capture;
    if (generation !== runId) return;
    render(capture, plan);
    lastPlan = plan;
    pending.article.classList.remove('loading');
    pending.content.textContent =
      'Captured ' +
      capture.title +
      '. ' +
      capture.sections.length +
      ' sections and ' +
      capture.links.length +
      ' links found.' +
      (plan.mode === 'build'
        ? '\n\nExport an original animated Astro starter with the captured reference pack. It is a scaffold, not a completed AI implementation.'
        : '') +
      (plan.instruction
        ? '\n\nYour brief is saved in the export. Custom instructions aren’t run.'
        : '');
    resultActions(pending.content, capture, plan);
  } catch (error) {
    if (generation !== runId) return;
    pending.article.classList.remove('loading');
    pending.article.classList.add('error');
    pending.content.textContent = controller.signal.aborted
      ? controller.signal.reason === 'timeout'
        ? 'Capture timed out. Try again.'
        : 'Stopped waiting. The server may finish its bounded capture.'
      : error instanceof Error
        ? error.message
        : 'Capture failed.';
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    actions.append(
      action('Try again', () => {
        prompt.value = raw;
        prompt.focus();
      }),
    );
    pending.content.append(actions);
    messages.scrollTop = messages.scrollHeight;
  } finally {
    if (timeout !== undefined) window.clearTimeout(timeout);
    if (generation === runId) {
      active = undefined;
      busy(false);
    }
  }
}
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (active) return;
  const raw = prompt.value.trim();
  if (!raw) {
    feedback('Enter a website URL or follow-up instruction.');
    prompt.focus();
    return;
  }
  try {
    const plan = planPrompt(raw, mode, current?.source);
    if (
      current &&
      lastPlan &&
      plan.url === current.source &&
      !/https?:\/\//i.test(raw) &&
      plan.scope === lastPlan.scope
    ) {
      activate();
      message('user', raw);
      prompt.value = '';
      lastPlan = plan;
      tab(plan.mode === 'explore' ? 'pages' : plan.mode === 'capture' ? 'content' : 'design');
      const result = message(
        'agent',
        'Using the current capture. Your brief is preserved with the export; arbitrary instructions are not yet executed.',
      );
      resultActions(result.content, current, plan);
      feedback('');
      return;
    }
    void run(plan, raw);
  } catch (error) {
    feedback(error instanceof Error ? error.message : 'Invalid input.');
    prompt.focus();
  }
});
el('cancel').addEventListener('click', () => active?.abort('cancelled'));
document.querySelectorAll<HTMLButtonElement>('[data-example]').forEach((button) =>
  button.addEventListener('click', () => {
    const example = button.dataset.example;
    setMode(example === 'pack' ? 'inspect' : (example as StudioMode));
    prompt.placeholder =
      example === 'capture'
        ? 'https://example.com — extract the main content'
        : example === 'inspect'
          ? 'https://example.com — inspect typography and layout'
          : 'https://example.com — capture a context pack';
    prompt.focus();
  }),
);
el('pack').addEventListener('click', () => {
  if (current) exportPack(current, lastPlan?.instruction ?? '');
});
el('markdown').addEventListener('click', () => {
  if (current) download('content.md', current.markdown, 'text/markdown');
});
el('design-download').addEventListener('click', () => {
  if (current) download('DESIGN.md', designMarkdown(current), 'text/markdown');
});
el('tokens-download').addEventListener('click', () => {
  if (current) download('tokens.json', JSON.stringify(current.tokens, null, 2), 'application/json');
});
el('links-download').addEventListener('click', () => {
  if (current) download('links.json', JSON.stringify(current.links, null, 2), 'application/json');
});
el('image-download').addEventListener('click', () => {
  if (current?.screenshot)
    download(
      'preview.jpg',
      Uint8Array.from(atob(current.screenshot.data), (c) => c.charCodeAt(0)),
      'image/jpeg',
    );
});
el('copy').addEventListener('click', async () => {
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.markdown);
    feedback('Content copied.');
  } catch {
    feedback('Clipboard access was denied. Use Download instead.');
  }
});
el('reset').addEventListener('click', () => {
  dialog.showModal();
  el('keep-session').focus();
});
el('keep-session').addEventListener('click', () => dialog.close());
el('discard-session').addEventListener('click', () => {
  ++generation;
  active?.abort();
  active = undefined;
  current = undefined;
  lastPlan = undefined;
  clearDesign();
  messages.replaceChildren();
  favicon.hidden = true;
  favicon.removeAttribute('src');
  document.body.classList.remove('active', 'has-artifact');
  setSkyVisible(true);
  el('welcome').hidden = false;
  followUp.value = '';
  setCompact(false);
  messages.hidden = true;
  el('reset').hidden = true;
  el('workbench').hidden = true;
  image.removeAttribute('src');
  [
    'content',
    'pages',
    'design',
    'section-style',
    'section-text',
    'source-title',
    'source-url',
    'warnings',
  ].forEach((id) => el(id).replaceChildren());
  select.replaceChildren();
  el('source-url').removeAttribute('href');
  prompt.value = '';
  setMode('auto');
  busy(false);
  feedback('');
  dialog.close();
  prompt.focus();
});
