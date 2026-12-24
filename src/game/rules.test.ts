import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addLeaderboardEntry,
  calculateBubblePoints,
  calculateMemoryClearBonus,
  calculateMemoryMatchScore,
  calculateNinjaAnswerScore,
  calculateReflexScore,
  computeAverageMs,
  computePlayerLevel,
  createMemoryDeck,
  generateNinjaQuestion,
  getBubbleDifficulty,
  getMemoryLevelConfig,
  getReflexRank,
  sanitizeNickname,
} from './rules';

test('computePlayerLevel scales cleanly across thresholds', () => {
  const start = computePlayerLevel(0);
  assert.equal(start.level, 1);
  assert.equal(start.currentXp, 0);

  const lvl2 = computePlayerLevel(180);
  assert.equal(lvl2.level, 2);
  assert.equal(lvl2.currentXp, 0);
  assert.equal(lvl2.neededXp, 300);

  const partial = computePlayerLevel(330);
  assert.equal(partial.level, 2);
  assert.equal(partial.currentXp, 150);
  assert.equal(partial.progressPct, 50);
});

test('sanitizeNickname trims whitespace and falls back when empty', () => {
  assert.equal(sanitizeNickname('   '), 'Player');
  assert.equal(sanitizeNickname('  Neo   Coder  '), 'Neo Coder');
  assert.equal(sanitizeNickname('ABCDEFGHIJKLMNOPQRSTUVWXYZ').length, 18);
});

test('addLeaderboardEntry sorts descending and caps per game', () => {
  let entries = [] as ReturnType<typeof addLeaderboardEntry>;
  for (let i = 1; i <= 15; i += 1) {
    entries = addLeaderboardEntry(entries, {
      id: `b-${i}`,
      gameId: 'bubble',
      nickname: `P${i}`,
      score: i * 10,
      level: 1,
      metricLabel: `${i} popped`,
      createdAt: i,
    });
  }
  assert.equal(entries.length, 12);
  assert.equal(entries[0].score, 150);
  assert.equal(entries[11].score, 40);
});

test('Bubble Pop scoring gives golden bonus and ramps difficulty', () => {
  const normal = calculateBubblePoints({ isGolden: false, combo: 0, radiusRatio: 1 });
  const golden = calculateBubblePoints({ isGolden: true, combo: 0, radiusRatio: 1 });
  const comboGolden = calculateBubblePoints({ isGolden: true, combo: 6, radiusRatio: 0.6 });
  assert.ok(golden > normal * 3);
  assert.ok(comboGolden > golden);

  const early = getBubbleDifficulty(0);
  const late = getBubbleDifficulty(25);
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(late.lifetimeScale < early.lifetimeScale);
  assert.ok(late.level > early.level);
});

test('Memory Master deck creates exact matching pairs for each level', () => {
  for (const lv of [1, 2, 3, 4]) {
    const cfg = getMemoryLevelConfig(lv);
    const deck = createMemoryDeck(lv);
    assert.equal(deck.length, cfg.pairs * 2);

    const counts = new Map<number, number>();
    for (const card of deck) {
      counts.set(card.pairId, (counts.get(card.pairId) ?? 0) + 1);
      assert.equal(card.flipped, false);
      assert.equal(card.matched, false);
    }
    assert.equal(counts.size, cfg.pairs);
    for (const count of counts.values()) {
      assert.equal(count, 2);
    }
  }

  assert.ok(calculateMemoryMatchScore(3, 2) > calculateMemoryMatchScore(1, 1));
  assert.ok(calculateMemoryClearBonus(6, 7, 15, 1) > calculateMemoryClearBonus(6, 20, 45, 1));
});

test('Speed Reflex rankings and scores order correctly', () => {
  assert.equal(getReflexRank(150).rank, 'Cyber Flash');
  assert.equal(getReflexRank(210).rank, 'Lightning');
  assert.equal(getReflexRank(260).rank, 'Razor Sharp');
  assert.equal(getReflexRank(320).rank, 'Quick Draw');
  assert.equal(getReflexRank(420).rank, 'Warming Up');

  assert.ok(calculateReflexScore(170) > calculateReflexScore(300));
  assert.equal(computeAverageMs([200, 250, 300]), 250);
  assert.equal(computeAverageMs([]), 0);
});

test('Number Ninja generates valid unique choices containing exact answer', () => {
  for (let lv = 1; lv <= 5; lv += 1) {
    for (let i = 0; i < 25; i += 1) {
      const q = generateNinjaQuestion(lv);
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      assert.ok(q.choices.includes(q.answer));
      assert.ok(Number.isInteger(q.answer));
      assert.ok(q.expression.length > 0);
    }
  }

  assert.ok(calculateNinjaAnswerScore(3, 6, 8) > calculateNinjaAnswerScore(1, 0, 2));
});
