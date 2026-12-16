import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  APPROVED_UI_HEX_PALETTE,
  TALENT_HUNT_COLORS,
  TALENT_HUNT_RADII,
  TALENT_HUNT_SHADOWS,
  TALENT_HUNT_TYPOGRAPHY,
} from './design-tokens.ts';

test('TALENT_HUNT_COLORS matches the strictly protected monochrome palette', () => {
  assert.deepEqual(TALENT_HUNT_COLORS, {
    white: '#FFFFFF',
    primaryText: '#111111',
    black: '#000000',
    secondaryText: '#737373',
    cardBackground: '#FAFAFA',
    border: '#E5E5E5',
    mutedBackground: '#F5F5F5',
  });
});

test('globals.css defines only approved monochrome hex values and preserves natural media colour', () => {
  const globalsPath = path.resolve(import.meta.dirname, '../app/globals.css');
  const css = fs.readFileSync(globalsPath, 'utf8');

  const hexMatches = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  assert.ok(hexMatches.length > 0, 'Expected hex colour tokens in globals.css');

  const approvedLower = new Set(APPROVED_UI_HEX_PALETTE.map((hex) => hex.toLowerCase()));
  for (const hex of hexMatches) {
    assert.ok(
      approvedLower.has(hex.toLowerCase()),
      `Unexpected non-approved hex colour in globals.css: ${hex}`,
    );
  }

  assert.match(css, /\.talent-media\s*\{[^}]*filter:\s*none;/s);
  assert.equal(css.includes('grayscale('), false, 'UI globals must never force grayscale()');
  assert.equal(
    css.includes('linear-gradient('),
    false,
    'UI globals must avoid colourful gradients',
  );
});

test('typography, radii, and subtle shadow tokens are properly structured', () => {
  assert.match(TALENT_HUNT_TYPOGRAPHY.fontFamily.sans, /--font-inter/);
  assert.equal(Object.keys(TALENT_HUNT_TYPOGRAPHY.scale).length, 8);
  assert.equal(TALENT_HUNT_RADII.lg, '0.5rem');
  assert.ok(TALENT_HUNT_SHADOWS.subtle.includes('0.04'));
});
