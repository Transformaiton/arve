import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brandHtml} from './brand-html.mjs';

test('pages gain the ARVE shell once and lose the old product name', () => {
  const page = '<!doctype html><html><head><title>Master dashboard · ContentSkills</title></head><body><a class="brand"><span>ContentSkills</span>Library</a></body></html>';
  const once = brandHtml(page);
  assert.match(once, /\/arve\/ui\/shell\.js/);
  assert.match(once, /ARVE/);
  assert.equal(once.includes('ContentSkills'), false);
  const twice = brandHtml(once);
  assert.equal(twice, once);
});
