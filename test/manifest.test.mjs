import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('manifest is a hidden landscape phone game', () => {
  const m = JSON.parse(readFileSync(new URL('../kino-plugin.json', import.meta.url)));
  assert.equal(m.id, 'kino-ciudad');
  assert.equal(m.discoverable, false);
  assert.equal(m.screen.web.orientation, 'landscape');
});
