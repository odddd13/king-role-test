const state = {
  currentQuestion: 0,
  answers: Array(APP_DATA.questions.length).fill(null),
  result: null,
  reportOpen: false,
};

const $ = (id) => document.getElementById(id);

const views = {
  start: $("startView"),
  quiz: $("quizView"),
  result: $("resultView"),
};

function showView(name) {
  Object.values(views).forEach((view) => view.classList.remove("active"));
  views[name].classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderQuestion() {
  const question = APP_DATA.questions[state.currentQuestion];
  const selected = state.answers[state.currentQuestion];
  const progress = Math.round(((state.currentQuestion + 1) / APP_DATA.questions.length) * 100);

  $("progressText").textContent = `第 ${state.currentQuestion + 1} / ${APP_DATA.questions.length} 题`;
  $("progressFill").style.width = `${progress}%`;
  $("questionTitle").textContent = question.title;
  $("questionText").textContent = question.text;

  $("optionsList").innerHTML = "";
  question.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `option-button${selected === index ? " selected" : ""}`;
    button.innerHTML = `<span class="option-letter">${option.letter}</span><span>${option.text}</span>`;
    button.addEventListener("click", () => {
      state.answers[state.currentQuestion] = index;
      renderQuestion();
    });
    $("optionsList").appendChild(button);
  });

  $("prevButton").disabled = state.currentQuestion === 0;
  $("nextButton").textContent =
    state.currentQuestion === APP_DATA.questions.length - 1 ? "查看结果" : "下一题";
}

function goToNextQuestion() {
  if (state.answers[state.currentQuestion] === null) {
    alert("先选一个最像你的答案，再进入下一题。");
    return;
  }

  if (state.currentQuestion === APP_DATA.questions.length - 1) {
    state.result = calculateResult();
    renderResult();
    showView("result");
    return;
  }

  state.currentQuestion += 1;
  renderQuestion();
}

function goToPreviousQuestion() {
  if (state.currentQuestion === 0) return;
  state.currentQuestion -= 1;
  renderQuestion();
}

function calculateResult() {
  const rawScores = Object.fromEntries(APP_DATA.dimensions.map((dimension) => [dimension.id, 0]));
  const maxScores = calculateDimensionMaxScores();

  state.answers.forEach((answerIndex, questionIndex) => {
    const option = APP_DATA.questions[questionIndex].options[answerIndex];
    Object.entries(option.scores).forEach(([dimensionId, score]) => {
      rawScores[dimensionId] += score;
    });
  });

  const normalizedScores = Object.fromEntries(
    APP_DATA.dimensions.map((dimension) => [
      dimension.id,
      maxScores[dimension.id] ? rawScores[dimension.id] / maxScores[dimension.id] : 0,
    ]),
  );

  const laneScores = Object.entries(APP_DATA.laneWeights)
    .map(([lane, weights]) => {
      const score = Object.entries(weights).reduce((sum, [dimensionId, weight]) => {
        return sum + (normalizedScores[dimensionId] || 0) * weight;
      }, 0);
      const max = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      return { lane, score, percent: displayMatchPercent(score / max) };
    })
    .sort((a, b) => b.score - a.score);

  const first = laneScores[0];
  const second = laneScores[1];
  const secondaryLane = (first.score - second.score) / first.score <= 0.15 ? second.lane : null;
  const secondaryMatchPercent = secondaryLane ? second.percent : null;

  return {
    rawScores,
    maxScores,
    normalizedScores,
    laneScores,
    mainLane: first.lane,
    secondaryLane,
    matchPercent: first.percent,
    secondaryMatchPercent,
    archetype: findBestArchetype(first.lane, normalizedScores),
  };
}

function calculateDimensionMaxScores() {
  const maxScores = Object.fromEntries(APP_DATA.dimensions.map((dimension) => [dimension.id, 0]));

  APP_DATA.questions.forEach((question) => {
    APP_DATA.dimensions.forEach((dimension) => {
      const optionMax = Math.max(...question.options.map((option) => option.scores[dimension.id] || 0));
      maxScores[dimension.id] += optionMax;
    });
  });

  return maxScores;
}

function displayMatchPercent(ratio) {
  return Math.round(Math.min(96, Math.max(70, 70 + ratio * 26)));
}

function findBestArchetype(lane, normalizedScores) {
  const archetypes = APP_DATA.archetypes[lane] || [];
  if (!archetypes.length) {
    return {
      name: "待确认原型",
      summary: "当前分路已计算完成，但该分路的人格原型还需要补充。",
      keywords: ["待确认"],
      heroes: [],
      profile: {},
    };
  }

  return archetypes
    .map((archetype) => {
      const profile = archetype.profile || {};
      const highScore = sumProfile(profile.high, normalizedScores, 3);
      const midScore = sumProfile(profile.mid, normalizedScores, 1.5);
      const lowScore = sumLowProfile(profile.low, normalizedScores, 2.5);
      return { ...archetype, fitScore: highScore + midScore + lowScore };
    })
    .sort((a, b) => b.fitScore - a.fitScore)[0];
}

function sumProfile(dimensionIds = [], scores, weight) {
  return dimensionIds.reduce((sum, dimensionId) => sum + (scores[dimensionId] || 0) * weight, 0);
}

function sumLowProfile(dimensionIds = [], scores, weight) {
  return dimensionIds.reduce((sum, dimensionId) => sum + (1 - (scores[dimensionId] || 0)) * weight, 0);
}

function renderResult() {
  const {
    mainLane,
    secondaryLane,
    matchPercent,
    secondaryMatchPercent,
    archetype,
    normalizedScores,
  } = state.result;
  const position = APP_DATA.lanePosition[mainLane];
  const fullTitle = `${position}——${archetype.name}`;

  $("resultLane").textContent = mainLane;
  $("resultTitle").textContent = fullTitle;
  $("resultMatch").textContent = `匹配度 ${matchPercent}%`;
  $("resultSummary").textContent = archetype.summary;
  $("reportTitle").textContent = `${mainLane}｜${fullTitle}`;
  $("reportLane").textContent = mainLane;
  $("reportArchetype").textContent = archetype.name;

  renderKeywords(archetype.keywords);
  renderHeroes(archetype.heroes);
  renderSecondaryLane(secondaryLane, secondaryMatchPercent);
  drawRadar(normalizedScores);

  state.reportOpen = false;
  $("reportPanel").hidden = true;
  $("toggleReportButton").textContent = "展开完整报告";
}

function renderKeywords(keywords) {
  $("keywordList").innerHTML = "";
  const keywordList = Array.isArray(keywords) ? keywords : String(keywords).split("/").map((item) => item.trim());
  keywordList.forEach((keyword) => {
    if (!keyword) return;
    const item = document.createElement("span");
    item.className = "keyword-pill";
    item.textContent = keyword;
    $("keywordList").appendChild(item);
  });
}

function renderHeroes(heroes) {
  $("heroList").innerHTML = "";
  heroes.forEach((hero) => {
    const item = document.createElement("li");
    item.innerHTML = `<strong>${hero}</strong><span>${APP_DATA.heroDescriptions[hero] || "适合你的分路定位与人格原型。"}</span>`;
    $("heroList").appendChild(item);
  });
}

function renderSecondaryLane(secondaryLane, secondaryMatchPercent) {
  const section = $("secondaryLaneSection");
  if (!secondaryLane) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  $("secondaryLaneName").textContent = secondaryLane;
  $("secondaryLaneMatch").textContent = `匹配度 ${secondaryMatchPercent}%`;
}

function toggleReport() {
  state.reportOpen = !state.reportOpen;
  $("reportPanel").hidden = !state.reportOpen;
  $("toggleReportButton").textContent = state.reportOpen ? "收起完整报告" : "展开完整报告";
  if (state.reportOpen) {
    setTimeout(() => drawRadar(state.result.normalizedScores), 0);
  }
}

function restartTest() {
  state.currentQuestion = 0;
  state.answers = Array(APP_DATA.questions.length).fill(null);
  state.result = null;
  state.reportOpen = false;
  renderQuestion();
  showView("start");
}

function drawRadar(scores) {
  const canvas = $("radarCanvas");
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = 135;
  const dimensions = APP_DATA.dimensions;

  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 1;
  ctx.font = "15px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let level = 1; level <= 4; level += 1) {
    ctx.beginPath();
    dimensions.forEach((dimension, index) => {
      const point = radarPoint(index, dimensions.length, radius * (level / 4), centerX, centerY);
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.strokeStyle = "rgba(25, 42, 70, 0.12)";
    ctx.stroke();
  }

  dimensions.forEach((dimension, index) => {
    const outer = radarPoint(index, dimensions.length, radius, centerX, centerY);
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(outer.x, outer.y);
    ctx.strokeStyle = "rgba(25, 42, 70, 0.12)";
    ctx.stroke();

    const label = radarPoint(index, dimensions.length, radius + 30, centerX, centerY);
    ctx.fillStyle = "#31415f";
    ctx.fillText(dimension.short || dimension.name || dimension.id, label.x, label.y);
  });

  ctx.beginPath();
  dimensions.forEach((dimension, index) => {
    const valueRadius = radius * Math.min(scores[dimension.id] || 0, 1);
    const point = radarPoint(index, dimensions.length, valueRadius, centerX, centerY);
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(45, 106, 79, 0.2)";
  ctx.strokeStyle = "#2d6a4f";
  ctx.lineWidth = 3;
  ctx.fill();
  ctx.stroke();
}

function radarPoint(index, total, radius, centerX, centerY) {
  const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius,
  };
}

function saveResultImage() {
  if (!state.result) return;

  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d");
  const { mainLane, secondaryLane, matchPercent, secondaryMatchPercent, archetype } = state.result;
  const title = `${APP_DATA.lanePosition[mainLane]}——${archetype.name}`;
  const heroText = archetype.heroes.length ? archetype.heroes.join(" / ") : "待补充";

  ctx.fillStyle = "#f6f1e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1f2a44";
  ctx.font = "bold 52px sans-serif";
  ctx.fillText("你适合在王者荣耀里玩", 72, 130);
  ctx.font = "bold 84px sans-serif";
  ctx.fillText(mainLane, 72, 240);

  ctx.font = "bold 42px sans-serif";
  wrapCanvasText(ctx, title, 72, 330, 760, 54);

  ctx.fillStyle = "#2d6a4f";
  ctx.font = "bold 46px sans-serif";
  ctx.fillText(`匹配度 ${matchPercent}%`, 72, 500);

  ctx.fillStyle = "#1f2a44";
  ctx.font = "34px sans-serif";
  wrapCanvasText(ctx, archetype.summary, 72, 600, 760, 52);

  ctx.fillStyle = "#53627c";
  ctx.font = "28px sans-serif";
  const keywords = Array.isArray(archetype.keywords) ? archetype.keywords.join(" / ") : archetype.keywords;
  ctx.fillText(`关键词：${keywords}`, 72, 980);
  ctx.fillText(`推荐英雄：${heroText}`, 72, 1040);
  if (secondaryLane) ctx.fillText(`副分路：${secondaryLane} ${secondaryMatchPercent}%`, 72, 1100);

  const link = document.createElement("a");
  link.download = "king-role-result.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split("");
  let line = "";
  let currentY = y;

  words.forEach((word) => {
    const testLine = line + word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  });

  if (line) ctx.fillText(line, x, currentY);
}

$("startButton").addEventListener("click", () => {
  renderQuestion();
  showView("quiz");
});
$("prevButton").addEventListener("click", goToPreviousQuestion);
$("nextButton").addEventListener("click", goToNextQuestion);
$("toggleReportButton").addEventListener("click", toggleReport);
$("restartButton").addEventListener("click", restartTest);
$("saveImageButton").addEventListener("click", saveResultImage);

showView("start");
