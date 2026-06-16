const fs = require("fs");
const path = require("path");
const vm = require("vm");

const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "scoring-config.js");
const dataPath = path.join(rootDir, "data.js");
const configSource = fs.readFileSync(configPath, "utf8");
const dataSource = fs.readFileSync(dataPath, "utf8");
const context = { window: {} };

vm.createContext(context);
vm.runInContext(`${configSource}\n;globalThis.SCORING_CONFIG = SCORING_CONFIG;`, context);
vm.runInContext(`${dataSource}\n;globalThis.APP_DATA = APP_DATA;`, context);

const { laneWeights } = context.APP_DATA;
const dimensions = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8"];
const lanes = ["对抗路", "发育路", "中路", "打野", "游走"];

function laneScores(profile) {
  return lanes
    .map((lane) => {
      const weights = laneWeights[lane];
      const weightedScore = dimensions.reduce((sum, dimensionId) => {
        return sum + (profile[dimensionId] || 0) * weights[dimensionId];
      }, 0);
      const totalWeight = dimensions.reduce((sum, dimensionId) => sum + weights[dimensionId], 0);

      return {
        lane,
        score: weightedScore / totalWeight,
      };
    })
    .sort((a, b) => b.score - a.score);
}

function mulberry32(seed) {
  return function random() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits));
}

const theoreticalProfiles = [
  {
    expected: "对抗路",
    profile: { D1: 0.8, D2: 1.0, D3: 0.3, D4: 0.4, D5: 0.2, D6: 1.0, D7: 0.2, D8: 0.5 },
  },
  {
    expected: "发育路",
    profile: { D1: 0.3, D2: 0.4, D3: 0.4, D4: 1.0, D5: 0.5, D6: 0.5, D7: 1.0, D8: 0.8 },
  },
  {
    expected: "中路",
    profile: { D1: 0.5, D2: 0.3, D3: 1.0, D4: 0.6, D5: 0.7, D6: 0.3, D7: 0.8, D8: 0.8 },
  },
  {
    expected: "打野",
    profile: { D1: 1.0, D2: 0.3, D3: 0.7, D4: 0.4, D5: 0.3, D6: 0.8, D7: 0.2, D8: 1.0 },
  },
  {
    expected: "游走",
    profile: { D1: 0.5, D2: 0.7, D3: 0.7, D4: 0.3, D5: 1.0, D6: 0.2, D7: 0.5, D8: 0.6 },
  },
];

const theoreticalResults = theoreticalProfiles.map(({ expected, profile }) => {
  const scores = laneScores(profile);
  const top = scores[0];

  return {
    expected,
    actual: top.lane,
    passed: top.lane === expected,
    scores: Object.fromEntries(scores.map(({ lane, score }) => [lane, round(score)])),
  };
});

const random = mulberry32(20260616);
const randomProfiles = Array.from({ length: 10 }, () => {
  return Object.fromEntries(dimensions.map((dimensionId) => [dimensionId, round(random())]));
});

const randomResults = randomProfiles.map((profile) => ({
  profile,
  scores: laneScores(profile),
}));

const mainLaneCounts = Object.fromEntries(lanes.map((lane) => [lane, 0]));
const averageScores = Object.fromEntries(lanes.map((lane) => [lane, 0]));
const overlapPairs = [
  ["中路", "游走"],
  ["中路", "打野"],
  ["发育路", "中路"],
];
const overlapCounts = Object.fromEntries(overlapPairs.map(([a, b]) => [`${a}/${b}`, 0]));

randomResults.forEach(({ scores }) => {
  mainLaneCounts[scores[0].lane] += 1;

  scores.forEach(({ lane, score }) => {
    averageScores[lane] += score;
  });

  const topTwo = scores.slice(0, 2).map(({ lane }) => lane);
  overlapPairs.forEach(([a, b]) => {
    if (topTwo.includes(a) && topTwo.includes(b)) {
      overlapCounts[`${a}/${b}`] += 1;
    }
  });
});

const report = {
  matrix: laneWeights,
  theoretical: theoreticalResults,
  randomSummary: {
    sampleSize: randomResults.length,
    mainLaneRatio: Object.fromEntries(
      lanes.map((lane) => [lane, `${mainLaneCounts[lane]}/${randomResults.length}`]),
    ),
    averageScores: Object.fromEntries(
      lanes.map((lane) => [lane, round(averageScores[lane] / randomResults.length)]),
    ),
    overlaps: Object.fromEntries(
      Object.entries(overlapCounts).map(([pair, count]) => [pair, `${count}/${randomResults.length}`]),
    ),
  },
  randomDetails: randomResults.map(({ scores }, index) => ({
    sample: index + 1,
    top1: scores[0].lane,
    top2: scores[1].lane,
    scores: Object.fromEntries(scores.map(({ lane, score }) => [lane, round(score)])),
  })),
};

const failed = theoreticalResults.filter((result) => !result.passed);

console.log(JSON.stringify(report, null, 2));

if (failed.length > 0) {
  process.exitCode = 1;
}
