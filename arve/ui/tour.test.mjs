import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pageKind} from './tour.js';

test('the tour picks the home, timeline, and storyboard pages', () => {
  assert.equal(pageKind('/dashboard/', ''), 'home');
  assert.equal(pageKind('/dashboard', ''), 'home');
  assert.equal(pageKind('/pipeline/review/', '?project=demo'), 'review');
  assert.equal(pageKind('/pipeline/review/', ''), '');
  assert.equal(pageKind('/pipeline/storyboard/', '?project=demo'), 'storyboard');
  assert.equal(pageKind('/dashboard/styles.html', ''), '');
});
