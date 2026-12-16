import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLUSTER_RADIUS,
  HIT_RADIUS,
  LEAVE_CLOSE_DELAY,
  OPEN_DELAY,
  SWITCH_REST_DELAY,
  TAP_RADIUS,
  pickHoverTarget,
} from '../src/utils/hoverTarget.js';

test('hoverTarget exports match exact simplified owner constants', () => {
  assert.equal(HIT_RADIUS, 14);
  assert.equal(TAP_RADIUS, 22);
  assert.equal(CLUSTER_RADIUS, 8);
  assert.equal(OPEN_DELAY, 90);
  assert.equal(SWITCH_REST_DELAY, 150);
  assert.equal(LEAVE_CLOSE_DELAY, 400);
});

test('pickHoverTarget returns nearest dot within 14px and null outside 14px', () => {
  const spots = [
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 130, y: 100 },
  ];

  // Outside 14px -> null
  assert.equal(pickHoverTarget({ x: 115, y: 100 }, spots), null);

  // Within 22px tap radius -> selects nearest dot cleanly
  assert.equal(pickHoverTarget({ x: 120, y: 100 }, spots, TAP_RADIUS)?.id, 'b');
  assert.equal(pickHoverTarget({ x: 78, y: 100 }, spots, TAP_RADIUS)?.id, 'a');
  assert.equal(pickHoverTarget({ x: 77, y: 100 }, spots, TAP_RADIUS), null);

  // Within 14px -> selects nearest dot
  assert.equal(pickHoverTarget({ x: 114, y: 100 }, spots)?.id, 'a');
  assert.equal(pickHoverTarget({ x: 118, y: 100 }, spots)?.id, 'b');
});

test('pickHoverTarget prefers listed and highest-popularity dot when dots are within 8px of each other', () => {
  const denseCluster = [
    { id: 'unlisted', x: 200, y: 200, isListed: false, popularity: 0 },
    { id: 'pop2', x: 204, y: 200, isListed: true, popularity: 2 },
    { id: 'pop3', x: 207, y: 200, isListed: true, popularity: 3 },
  ];

  // Pointer right on unlisted (200, 200): pop3 is 7px away (<8px from unlisted, <14px from pointer) -> pop3 wins
  assert.equal(pickHoverTarget({ x: 200, y: 200 }, denseCluster)?.id, 'pop3');

  // If unlisted and pop3 are 11px apart (> 8px from each other), hovering over unlisted selects unlisted cleanly
  const separated = [
    { id: 'unlisted', x: 300, y: 200, isListed: false, popularity: 0 },
    { id: 'pop3', x: 311, y: 200, isListed: true, popularity: 3 },
  ];
  assert.equal(pickHoverTarget({ x: 300, y: 200 }, separated)?.id, 'unlisted');
});
