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
    button.innerHTML = `<span class="option-letter">${String.fromCharCode(65 + index)}</span><span>${option.text}</span>`;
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
  const dimensionScores = Object.fromEntries(APP_DATA.dimensions.map((dimension) => [dimension.id, 0]));

  state.answers.forEach((answerIndex, questionIndex) => {
    const option = APP_DATA.questions[questionIndex].options[answerIndex];
    Object.entries(option.scores).forEach(([dimensionId, score]) => {
      dimensionScores[dimensionId] += score;
    });
  });

  const laneScores = Object.entries(APP_DATA.laneWeights)
    .map(([lane, weights]) => {
      const score = Object.entries(weights).reduce((sum, [dimensionId, weight]) => {
        return sum + (dimensionScores[dimensionId] || 0) * weight;
      }, 0);
      return { lane, score };
    })
    .sort((a, b) => b.score - a.score);

  const topScore = laneScores[0].score || 1;
  const mainLane = laneScores[0].lane;
  const secondLane = laneScores[1];
  const secondaryLane = (topScore - secondLane.score) / topScore <= 0.15 ? secondLane.lane : null;

  return {
    dimensionScores,
    laneScores,
    mainLane,
    secondaryLane,
    matchPercent: Math.round((laneScores[0].score / topScore) * 88),
    archetype: findBestArchetype(mainLane, dimensionScores),
  };
}

function findBestArchetype(lane, dimensionScores) {
  const archetypes = APP_DATA.archetypes[lane];
  return archetypes
    .map((archetype) => {
      const score = Object.entries(archetype.profile).reduce((sum, [dimensionId, weight]) => {
        return sum + (dimensionScores[dimensionId] || 0) * weight;
      }, 0);
      return { ...archetype, fitScore: score };
    })
    .sort((a, b) => b.fitScore - a.fitScore)[0];
}

function renderResult() {
  const { mainLane, secondaryLane, matchPercent, archetype, dimensionScores } = state.result;
  const position = APP_DATA.lanePosition[mainLane];
  const fullTitle = `${position}——${archetype.name}`;
  const mainStyle = safeText(archetype.mainStyle, "待补充");
  const secondaryStyle = safeText(archetype.secondaryStyle, "待补充");

  $("resultLane").textContent = mainLane;
  $("resultTitle").textContent = fullTitle;
  $("resultMatch").textContent = `匹配度 ${matchPercent}%`;
  $("resultSummary").textContent = archetype.summary;
  renderKeywords(archetype.keywords);

  $("reportTitle").textContent = `${mainLane}｜${fullTitle}`;
  $("detailText").textContent = archetype.report;
  $("primaryPlaystyle").textContent = `主打法：${mainStyle}`;
  $("secondaryPlaystyle").textContent = `辅助打法：${secondaryStyle}`;
  $("fullReport").innerHTML = buildFullReport(mainLane, position, archetype, mainStyle, secondaryStyle)
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join("");

  renderHeroes(archetype.heroes);
  renderSecondaryLane(secondaryLane);
  drawRadar(dimensionScores);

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
    item.innerHTML = `<strong>${hero}</strong><span>${APP_DATA.heroDescriptions[hero] || "适合你的打法风格与团队定位。"}</span>`;
    $("heroList").appendChild(item);
  });
}

function renderSecondaryLane(secondaryLane) {
  const section = $("secondaryLaneSection");
  if (!secondaryLane) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  $("secondaryLaneText").textContent = `你的副分路倾向是 ${secondaryLane}。如果你想换一种节奏，也可以从这个方向尝试。`;
}

function buildFullReport(lane, position, archetype, mainStyle, secondaryStyle) {
  return [
    `从你的答题画像看，${archetype.report}`,
    `这类人格放在团队里，通常不是只看自己舒服不舒服，而是会不断判断“我现在做什么，能让整体更顺”。你会在自己的安全感、责任感和发挥空间之间找平衡，这也是你容易被队友依赖的地方。`,
    `对应到王者荣耀里，你的主分路是${lane}，定位更接近「${position}」。这不只是一个游戏位置，也代表你在团队中的自然分工：你习惯用自己的方式影响局面，而不是完全等待别人安排。`,
    `你的主打法是「${mainStyle}」，辅助打法是「${secondaryStyle}」。前者说明你最稳定的发力方式，后者说明你在局势变化时可以补上的第二种价值。`,
    `整体来说，你适合${lane}，不是因为某个单一偏好，而是因为你的决策方式、压力反应和团队位置感共同指向了这个方向。英雄推荐只参考打法风格与团队定位，实际选择还会受到外观、人设、手感和版本环境影响。`,
  ];
}

function safeText(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return value;
}

function toggleReport() {
  state.reportOpen = !state.reportOpen;
  $("reportPanel").hidden = !state.reportOpen;
  $("toggleReportButton").textContent = state.reportOpen ? "收起完整报告" : "展开完整报告";
  if (state.reportOpen) {
    setTimeout(() => drawRadar(state.result.dimensionScores), 0);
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
  const maxScore = Math.max(...Object.values(scores), 1);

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
    ctx.fillText(dimension.short, label.x, label.y);
  });

  ctx.beginPath();
  dimensions.forEach((dimension, index) => {
    const valueRadius = radius * ((scores[dimension.id] || 0) / maxScore);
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
  const { mainLane, matchPercent, archetype } = state.result;
  const title = `${APP_DATA.lanePosition[mainLane]}——${archetype.name}`;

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
  ctx.fillText(`关键词：${keywords}`, 72, 1020);
  ctx.fillText("英雄推荐仅参考打法风格与团队定位", 72, 1080);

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
