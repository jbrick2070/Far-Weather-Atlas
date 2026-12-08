"use strict";

// Exact distributions indexed by the rolled total. Sixes on the signal or Focus
// die add another face, up to two extra faces. Ordinary dice never add a face.
const bonusDistribution = [];
function visitBonus(sum, probability, rerolls) {
  for (let face = 1; face <= 6; face++) {
    const total = sum + face;
    if (face === 6 && rerolls > 0) {
      visitBonus(total, probability / 6, rerolls - 1);
    } else {
      bonusDistribution[total] = (bonusDistribution[total] || 0) + probability / 6;
    }
  }
}
visitBonus(0, 1, 2);

const pools = [null, bonusDistribution];
function poolDistribution(count) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError("Expected a positive dice count.");
  while (pools.length <= count) {
    const next = [];
    pools[pools.length - 1].forEach((probability, sum) => {
      for (let face = 1; face <= 6; face++) {
        next[sum + face] = (next[sum + face] || 0) + probability / 6;
      }
    });
    pools.push(next);
  }
  return pools[count];
}

function passChance(distribution, target) {
  return distribution.slice(Math.max(0, target)).reduce((sum, probability) => sum + probability, 0);
}

module.exports = { bonusDistribution, poolDistribution, passChance };
