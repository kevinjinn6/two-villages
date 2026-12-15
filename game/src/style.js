// Loads game/ui_style.yaml and applies one variant + era to an element as CSS custom properties
// (--tb-*), which game/src/ui.css reads. Nothing about the look is decided in code.
import { load } from '../vendor/js-yaml.mjs';

export async function loadYaml(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  try {
    return load(await r.text());
  } catch (e) {
    throw new Error(`${url}: ${e.message}`);
  }
}

export async function loadJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

// keys that pick a shape rather than a value: they become data-* attributes for the CSS
const SHAPE_KEYS = { name_style: 'nameStyle', arrow: 'arrow', choice_style: 'choiceStyle', panel_style: 'panelStyle' };   // panel_style: box | subtitle (2026-11-17)

export function tokens(style, variant, era) {
  const v = style.variants?.[variant];
  if (!v) throw new Error(`ui_style.yaml: no variant "${variant}" (have ${Object.keys(style.variants || {}).join(', ')})`);
  const t = v[era] || v['1982-12'];
  if (!t) throw new Error(`ui_style.yaml: variant ${variant} has no "${era}" section`);
  return t;
}

export function applyStyle(el, style, variant, era) {
  const t = tokens(style, variant, era);
  for (const d of Object.values(SHAPE_KEYS)) delete el.dataset[d];   // a shape the new era or variant doesn't set goes back to the default
  for (const [k, val] of Object.entries(t)) {
    if (SHAPE_KEYS[k]) { el.dataset[SHAPE_KEYS[k]] = val; continue; }
    if (val === null || val === undefined) {
      console.warn(`ui_style.yaml ${variant}/${era}/${k} is empty -- is a colour missing its quotes?`);
      continue;
    }
    let v = String(val);
    if (k.startsWith('font_')) v = style.fonts?.[val] || val;
    el.style.setProperty('--tb-' + k.replace(/_/g, '-'), v);
  }
  el.dataset.era = era;
  el.dataset.variant = variant;
}
