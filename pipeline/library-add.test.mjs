import test from 'node:test';
import assert from 'node:assert/strict';
import {applyLibraryAction} from './library-add.mjs';
import {libraryOf} from './check.mjs';
import {checkFootageStoryboard} from './timeline.js';

const footage = () => ({
  title: 'Library add',
  theme: 'modern',
  captions: 'heavy',
  footage: {file: 'footage.mp4', duration: 20},
});

test('a signature effect, an overlay, a caption and a transition land on the footage timeline', () => {
  const storyboard = footage();
  const effect = applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'moments', id: 'gta6_poster', at: 1.25});
  const overlay = applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'overlays', id: 'ghost-stack', at: 4});
  const caption = applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'captions', id: 'heavy', at: 6});
  const transition = applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'transitions', id: 'strip_wipe', at: 0});
  assert.equal(effect.applied, true);
  assert.equal(storyboard.effects[0].name, 'gta6_poster');
  assert.equal(storyboard.effects[0].at, 1.25);
  assert.equal(storyboard.effects[0].seconds, 3);
  assert.equal(storyboard.overlays[0].piece, 'overlays/ghost-stack');
  assert.equal(storyboard.overlays[0].start, 4);
  assert.equal(storyboard.overlays[0].end, 6.5);
  assert.equal(storyboard.captionTrack[0].style, 'heavy');
  assert.equal(storyboard.transitions[0].at, 0.05);
  assert.equal(caption.applied, true);
  assert.equal(transition.at, 0.05);
  const problems = checkFootageStoryboard(storyboard, libraryOf('modern'), libraryOf);
  assert.deepEqual(problems, []);
});

test('a theme filter uses the effect lane and a different look is named on the entry', () => {
  const storyboard = footage();
  applyLibraryAction(storyboard, {op: 'add', theme: 'gta6', category: 'effects', id: 'sunset_grade', at: 2});
  assert.equal(storyboard.effects[0].name, 'sunset_grade');
  assert.equal(storyboard.effects[0].theme, 'gta6');
  assert.equal(storyboard.theme, 'modern');
});

test('Use this look switches the storyboard theme and a font does not invent an entry', () => {
  const storyboard = footage();
  const look = applyLibraryAction(storyboard, {op: 'theme', theme: 'editorial'});
  assert.equal(storyboard.theme, 'editorial');
  assert.match(look.summary, /editorial/);
  const font = applyLibraryAction(storyboard, {op: 'add', theme: 'editorial', category: 'fonts', id: 'instrument-serif', at: 1});
  assert.equal(font.applied, false);
  assert.equal(storyboard.effects, undefined);
});

test('unknown pieces and a playhead past the end are refused', () => {
  const storyboard = footage();
  assert.throws(() => applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'overlays', id: 'not-a-piece', at: 1}), /not in the modern/);
  assert.throws(() => applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'overlays', id: 'ghost-stack', at: 20}), /past the end/);
  assert.equal(storyboard.overlays, undefined);
});

test('a split becomes numbered parts that cover the whole clip', () => {
  const storyboard = footage();
  const split = applyLibraryAction(storyboard, {op: 'split', at: 8});
  assert.equal(split.applied, true);
  assert.equal(storyboard.sections.length, 2);
  assert.equal(storyboard.sections[0].end, 8);
  assert.equal(storyboard.sections[1].start, 8);
  assert.equal(storyboard.sections[1].end, 20);
  applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'moments', id: 'gta6_poster', at: 1});
  const removed = applyLibraryAction(storyboard, {op: 'remove', kind: 'effects', index: 0});
  assert.equal(removed.applied, true);
  assert.equal(storyboard.effects.length, 0);
  assert.throws(() => applyLibraryAction(storyboard, {op: 'split', at: 0.1}), /playhead/);
});

test('a shot project receives the effect on the scene under the playhead', () => {
  const storyboard = {
    title: 'Shots',
    theme: 'modern',
    captions: 'heavy',
    shots: [{
      id: 'hook',
      narration: 'Hello there friend of mine.',
      duration: 4,
      candidates: [{visual: {piece: 'overlays/big-word'}, status: 'usable'}],
      pick: 0,
    }],
  };
  applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'moments', id: 'gta6_poster', at: 1});
  applyLibraryAction(storyboard, {op: 'add', theme: 'modern', category: 'three', id: 'lookbook-strips', at: 1});
  assert.equal(storyboard.shots[0].candidates[0].effect.name, 'gta6_poster');
  assert.equal(storyboard.shots[0].candidates[0].visual.piece, 'three/lookbook-strips');
});
