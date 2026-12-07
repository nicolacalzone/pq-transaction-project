const iframe = document.getElementById('deck');
const fields = document.getElementById('fields');
const slideLabel = document.getElementById('slide-label');
const status = document.getElementById('status');

const SELECTORS = [
  ['h1', 'Headline'],
  ['.cover-break', 'Break line'],
  ['.cover-project', 'Project line'],
  ['.lede', 'Lede'],
  ['.evidence', 'Evidence'],
  ['.source', 'Source'],
  ['.evidence-card blockquote', 'Quote'],
  ['.evidence-card h2', 'Statement headline'],
  ['.signatories', 'Signatories'],
  ['.evidence-note', 'Evidence note'],
  ['.evidence-band figcaption span', 'Image caption'],
  ['.flow .who', 'Flow name'],
  ['.flow .what', 'Flow action'],
  ['.note .label', 'Note label'],
  ['.note .value', 'Note value'],
  ['.step .t', 'Step title'],
  ['.step .d', 'Step detail'],
  ['.punch', 'Punchline'],
  ['.phase .name', 'Phase name'],
  ['.phase .desc', 'Phase detail'],
  ['.invariant', 'Invariant'],
  ['.switch-stop b', 'Switch label'],
  ['.switch-stop span', 'Switch sublabel'],
  ['.flag-sys', 'Flag system'],
  ['.flag-code', 'Flag'],
  ['.flag-accepts', 'Flag accepts'],
  ['.flag-window', 'Window note'],
  ['.jwks-block code', 'JWKS'],
  ['footer span', 'Footer'],
];

let deckDoc = null;
let deckWindow = null;
let booted = false;

function addField(element, label) {
  const wrapper = document.createElement('div');
  wrapper.className = 'field';
  const id = `field-${fields.children.length}`;
  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;
  const textarea = document.createElement('textarea');
  textarea.id = id;
  textarea.value = element.innerHTML.trim();
  textarea.addEventListener('input', () => {
    element.innerHTML = textarea.value;
  });
  wrapper.append(labelElement, textarea);
  fields.append(wrapper);
}

function collect() {
  if (!deckDoc) return;
  const slides = [...deckDoc.querySelectorAll('.slide')];
  const slide = deckDoc.querySelector('.slide.active');
  if (!slide) return;
  const index = slides.indexOf(slide);
  slideLabel.textContent = `slide ${index + 1} / ${slides.length}`;

  const totals = new Map();
  for (const [selector, label] of SELECTORS) {
    totals.set(label, (totals.get(label) ?? 0) + slide.querySelectorAll(selector).length);
  }

  const seen = new Map();
  fields.innerHTML = '';
  for (const element of slide.querySelectorAll('*')) {
    const match = SELECTORS.find(([selector]) => element.matches(selector));
    if (!match) continue;
    const [, label] = match;
    const number = (seen.get(label) ?? 0) + 1;
    seen.set(label, number);
    addField(element, totals.get(label) > 1 ? `${label} ${number}` : label);
  }
}

function go(key) {
  if (!deckWindow) return;
  deckWindow.dispatchEvent(new deckWindow.KeyboardEvent('keydown', { key }));
  setTimeout(collect, 180);
}

async function saveDeck() {
  if (!deckDoc) return;
  status.textContent = 'saving…';
  try {
    const clone = deckDoc.documentElement.cloneNode(true);
    clone.querySelector('body')?.classList.remove('embed');
    clone.removeAttribute('style');
    clone.querySelectorAll('canvas.scene').forEach((canvas) => canvas.remove());
    for (const id of ['pay-result', 'forge-result', 'flag-result']) {
      const element = clone.querySelector(`#${id}`);
      if (element) element.textContent = '';
    }
    const html = `<!DOCTYPE html>\n${clone.outerHTML}`;
    const response = await fetch('/api/save-deck', {
      method: 'POST',
      headers: { 'Content-Type': 'text/html' },
      body: html,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? response.status);
    status.textContent = `saved · ${payload.bytes} bytes`;
    setTimeout(() => {
      status.textContent = '';
    }, 4000);
  } catch (error) {
    status.textContent = `save failed: ${error.message}`;
  }
}

function boot() {
  if (booted) return;
  try {
    deckDoc = iframe.contentDocument;
    deckWindow = iframe.contentWindow;
    if (!deckDoc?.querySelector('.slide.active')) {
      setTimeout(boot, 120);
      return;
    }
    booted = true;
    collect();
  } catch {
    setTimeout(boot, 120);
  }
}

document.getElementById('prev').addEventListener('click', () => go('ArrowLeft'));
document.getElementById('next').addEventListener('click', () => go('ArrowRight'));
document.getElementById('save').addEventListener('click', saveDeck);
iframe.addEventListener('load', boot);
setTimeout(boot, 200);
