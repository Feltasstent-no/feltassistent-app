// Renders fixed example series with DigitalTarget to SVG/PNG for visual review (docs only, no app data).
// Usage: node scripts/render-target-examples.mjs <prefix>
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import DigitalTarget from '../src/components/DigitalTarget';
import { buildTargetView, type TargetShotInput, type ZoomMode } from '../src/lib/target-display';
import type { ShotDirection } from '../src/lib/scorecard/types';

const shot = (notation: string, direction: ShotDirection | null): TargetShotInput => ({ notation, direction, uncertain: false, confidence: null });

const EXAMPLES: { key: string; zoom: ZoomMode; shots: TargetShotInput[] }[] = [
  { key: '52-4-serien', zoom: 'auto', shots: [shot('X.3', 'S'), shot('*.7', 'NW'), shot('*.6', 'NE'), shot('X.3', 'W'), shot('*.5', 'SW')] },
  { key: 'innertiere-8-retninger', zoom: 'detail', shots: (['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const).map((d, i) => shot(`*.${5 + (i % 5)}`, d)) },
  { key: 'overlappende-treff', zoom: 'detail', shots: [shot('9.3', 'E'), shot('9.3', 'E'), shot('9.3', 'E'), shot('X.2', 'N'), shot('X.2', 'N')] },
  { key: 'ulike-desimaler-samme-ring', zoom: 'normal', shots: ['9.0', '9.2', '9.4', '9.6', '9.8', '9.9'].map((n) => shot(n, 'E')) },
  { key: 'manglende-retning-og-desimal', zoom: 'auto', shots: [shot('9', 'W'), shot('10', 'N'), shot('9.4', null), shot('*.7', null), shot('X.5', 'C'), shot('8.6', 'SE')] },
];

const prefix = process.argv[2] ?? 'for';
const dir = 'docs/p3b1b/skjermbilder';
mkdirSync(dir, { recursive: true });
for (const ex of EXAMPLES) {
  const markup = renderToStaticMarkup(createElement(DigitalTarget, { view: buildTargetView(ex.shots), zoom: ex.zoom, label: ex.key }));
  const [, , w, h] = (markup.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 200 200').split(' ').map(Number);
  const svg = markup
    .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}" `)
    .replace(/var\(--text-muted\)/g, '#475569')
    .replace(/var\(--border-default\)/g, '#cbd5e1');
  const base = `${dir}/${prefix}-${ex.key}`;
  writeFileSync(`${base}.svg`, svg);
  try {
    execFileSync('convert', ['-background', 'white', '-density', '288', `${base}.svg`, `${base}.png`]);
  } catch {
    console.log(`PNG ikke laget for ${ex.key}`);
  }
  console.log(`${base}.svg`);
}
