const state = {
  currentQuestion: 0,
  answers: Array(APP_DATA.questions.length).fill(null),
  result: null,
  reportOpen: false,
};

const LAST_RESULT_KEY = "king_role_test_last_result";

const $ = (id) => document.getElementById(id);

const views = {
  start: $("startView"),
  instruction: $("instructionView"),
  quiz: $("quizView"),
  result: $("resultView"),
};

function showView(name) {
  Object.values(views).forEach((view) => view.classList.remove("active"));
  views[name].classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getLastResult() {
  try {
    const raw = localStorage.getItem(LAST_RESULT_KEY);
    if (!raw) return null;
    const result = JSON.parse(raw);
    return isValidLastResult(result) ? result : null;
  } catch (error) {
    return null;
  }
}

function saveLastResult(result) {
  try {
    const payload = createLastResultPayload(result);
    if (!payload) return;
    localStorage.setItem(LAST_RESULT_KEY, JSON.stringify(payload));
    renderLastResultCard();
  } catch (error) {
    // localStorage may be unavailable in some privacy modes.
  }
}

function clearLastResult() {
  try {
    localStorage.removeItem(LAST_RESULT_KEY);
    renderLastResultCard();
  } catch (error) {
    // Ignore storage failures so the test remains usable.
  }
}

function isValidLastResult(result) {
  if (!result || typeof result !== "object") return false;
  const requiredKeys = [
    "savedAt",
    "answers",
    "dimensionScores",
    "normalizedDimensionScores",
    "mainRole",
    "mainRoleScore",
    "subRole",
    "subRoleScore",
    "archetype",
    "tags",
    "recommendedHeroes",
    "subRoleRecommendedHeroes",
  ];

  const hasRequiredKeys = requiredKeys.every((key) => Object.prototype.hasOwnProperty.call(result, key));
  if (!hasRequiredKeys) return false;
  if (Number.isNaN(new Date(result.savedAt).getTime())) return false;
  if (!Array.isArray(result.answers) || result.answers.length !== APP_DATA.questions.length) return false;
  if (!Array.isArray(result.tags)) return false;
  if (!Array.isArray(result.recommendedHeroes)) return false;
  if (!Array.isArray(result.subRoleRecommendedHeroes)) return false;
  if (!result.dimensionScores || typeof result.dimensionScores !== "object") return false;
  if (!result.normalizedDimensionScores || typeof result.normalizedDimensionScores !== "object") return false;
  if (typeof result.mainRole !== "string" || !result.mainRole) return false;
  if (typeof result.mainRoleScore !== "number") return false;
  if (result.subRole !== null && typeof result.subRole !== "string") return false;
  if (result.subRoleScore !== null && typeof result.subRoleScore !== "number") return false;
  if (typeof result.archetype !== "string" || !result.archetype) return false;
  return true;
}

function createLastResultPayload(result) {
  if (!result) return null;
  const archetype = result.archetype || {};
  const resultCopy = getResultCopy(result.mainLane, archetype.name);
  const tags = normalizeTags(resultCopy?.keywordsText || archetype.keywords || []);

  return {
    savedAt: new Date().toISOString(),
    answers: state.answers.slice(),
    dimensionScores: { ...result.rawScores },
    normalizedDimensionScores: { ...result.normalizedScores },
    mainRole: result.mainLane,
    mainRoleScore: result.matchPercent,
    subRole: result.secondaryLane || null,
    subRoleScore: result.secondaryLane ? result.secondaryMatchPercent : null,
    archetype: archetype.name,
    tags,
    recommendedHeroes: Array.isArray(archetype.heroes) ? archetype.heroes.slice() : [],
    subRoleRecommendedHeroes: [],
    resultCopy,
  };
}

function normalizeTags(tags) {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  return String(tags)
    .split("/")
    .map((item) => item.trim())
    .filter(Boolean);
}

function renderLastResultCard() {
  const result = getLastResult();
  const card = $("lastResultCard");
  if (!card) return;

  if (!result) {
    card.hidden = true;
    return;
  }

  $("lastResultMainRole").textContent = result.mainRole;
  $("lastResultArchetype").textContent = result.archetype;
  $("lastResultSavedAt").textContent = formatSavedAt(result.savedAt);
  $("lastResultSubRoleRow").hidden = !result.subRole;
  $("lastResultSubRole").textContent = result.subRole || "";
  card.hidden = false;
}

function formatSavedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function viewLastResult() {
  const savedResult = getLastResult();
  if (!savedResult) {
    renderLastResultCard();
    return;
  }

  state.answers = savedResult.answers.slice();
  state.result = hydrateSavedResult(savedResult);
  renderResult();
  showView("result");
}

function hydrateSavedResult(savedResult) {
  const fallbackArchetype = {
    name: savedResult.archetype,
    summary: "",
    keywords: savedResult.tags,
    heroes: savedResult.recommendedHeroes,
    profile: {},
  };
  const storedArchetype = (APP_DATA.archetypes[savedResult.mainRole] || []).find(
    (item) => item.name === savedResult.archetype,
  );
  const archetype = {
    ...(storedArchetype || fallbackArchetype),
    name: savedResult.archetype,
    keywords: savedResult.tags,
    heroes: savedResult.recommendedHeroes,
  };

  return {
    rawScores: savedResult.dimensionScores,
    normalizedScores: savedResult.normalizedDimensionScores,
    laneScores: [],
    mainLane: savedResult.mainRole,
    secondaryLane: savedResult.subRole,
    matchPercent: savedResult.mainRoleScore,
    secondaryMatchPercent: savedResult.subRoleScore,
    archetype,
    resultCopy: savedResult.resultCopy || getResultCopy(savedResult.mainRole, savedResult.archetype),
  };
}

function resetQuizState() {
  state.currentQuestion = 0;
  state.answers = Array(APP_DATA.questions.length).fill(null);
  state.result = null;
  state.reportOpen = false;
}

function restartFromHome() {
  resetQuizState();
  showView("instruction");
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
    saveLastResult(state.result);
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
      const weightedScore = Object.entries(weights).reduce((sum, [dimensionId, weight]) => {
        return sum + (normalizedScores[dimensionId] || 0) * weight;
      }, 0);
      const max = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      const score = max ? weightedScore / max : 0;
      return { lane, score, percent: displayMatchPercent(score) };
    })
    .sort((a, b) => b.score - a.score);

  const first = laneScores[0];
  const second = laneScores[1];

  return {
    rawScores,
    maxScores,
    normalizedScores,
    laneScores,
    mainLane: first.lane,
    secondaryLane: second.lane,
    matchPercent: first.percent,
    secondaryMatchPercent: second.percent,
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
  const resultCopy = getResultCopy(mainLane, archetype.name) || state.result.resultCopy;

  $("resultLane").textContent = mainLane;
  $("resultTitle").textContent = fullTitle;
  $("resultMatch").textContent = `${matchPercent}%`;
  $("resultSummary").textContent = resultCopy?.shortComment || archetype.summary;
  $("reportTitle").textContent = `${mainLane}｜${fullTitle}`;
  $("reportLane").textContent = mainLane;
  $("reportArchetype").textContent = archetype.name;

  renderKeywords(resultCopy?.keywordsText || archetype.keywords);
  renderHeroes(archetype.heroes);
  renderSecondaryLane(secondaryLane, secondaryMatchPercent);
  renderReportCopy(resultCopy, archetype);
  drawRadar(normalizedScores);

  state.reportOpen = false;
  $("reportPanel").hidden = true;
  $("toggleReportButton").textContent = "展开完整报告";
}

function getResultCopy(lane, archetypeName) {
  return window.RESULT_COPY?.[lane]?.[archetypeName] || null;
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

function renderReportCopy(copy, archetype) {
  renderParagraphs("personalityDetail", copy?.personality);
  renderParagraphs("laneFitDetail", copy?.laneFit);
  renderHeroDetails(copy?.heroes, archetype.heroes);
  renderParagraphs("playAdvice", copy?.advice);
}

function renderParagraphs(containerId, paragraphs = []) {
  const container = $(containerId);
  container.innerHTML = "";
  const list = Array.isArray(paragraphs) ? paragraphs : [];
  if (!list.length) {
    const empty = document.createElement("p");
    empty.textContent = "该部分文案还在整理中。";
    container.appendChild(empty);
    return;
  }

  list.forEach((paragraph) => {
    const item = document.createElement("p");
    item.innerHTML = formatInlineMarkdown(paragraph);
    container.appendChild(item);
  });
}

function renderHeroDetails(heroDetails = [], fallbackHeroes = []) {
  const container = $("heroDetailList");
  container.innerHTML = "";
  const details = Array.isArray(heroDetails) ? heroDetails : [];

  if (!details.length) {
    fallbackHeroes.forEach((hero) => {
      const item = document.createElement("article");
      item.className = "hero-detail-item";
      item.innerHTML = `<strong>${escapeHtml(hero)}</strong><p>${formatInlineMarkdown(APP_DATA.heroDescriptions[hero] || "适合你的分路定位与人格原型。")}</p>`;
      container.appendChild(item);
    });
    return;
  }

  details.forEach((hero) => {
    const heroDetail = normalizeHeroDetail(hero);
    const item = document.createElement("article");
    item.className = "hero-detail-item";
    item.innerHTML = `<strong>${escapeHtml(heroDetail.name)}</strong><p>${formatInlineMarkdown(heroDetail.text)}</p>`;
    container.appendChild(item);
  });
}

function normalizeHeroDetail(hero) {
  const detail = {
    name: hero?.name || "",
    text: hero?.text || "",
  };
  const heroNames = getKnownHeroNames();
  const fullName = heroNames.find((candidate) => {
    if (!candidate.startsWith(detail.name) || candidate === detail.name) return false;
    const suffix = candidate.slice(detail.name.length);
    return suffix && detail.text.startsWith(`${suffix}：`);
  });

  if (!fullName) return detail;
  return {
    name: fullName,
    text: detail.text.slice(`${fullName.slice(detail.name.length)}：`.length),
  };
}

function getKnownHeroNames() {
  const heroNames = new Set(Object.keys(APP_DATA.heroDescriptions || {}));
  Object.values(APP_DATA.archetypes || {}).forEach((archetypes) => {
    archetypes.forEach((archetype) => {
      (archetype.heroes || []).forEach((hero) => heroNames.add(hero));
    });
  });
  return [...heroNames].sort((a, b) => [...b].length - [...a].length);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatInlineMarkdown(value) {
  return escapeHtml(value).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function stripMarkdown(value) {
  return String(value).replace(/\*\*(.+?)\*\*/g, "$1");
}

function renderSecondaryLane(secondaryLane, secondaryMatchPercent) {
  const section = $("secondaryLaneSection");
  section.hidden = !secondaryLane;
  if (!secondaryLane) {
    $("secondaryLaneName").textContent = "";
    $("secondaryLaneMatch").textContent = "";
    return;
  }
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
  resetQuizState();
  renderQuestion();
  showView("start");
}

function drawRadar(scores) {
  const canvas = $("radarCanvas");
  const ctx = canvas.getContext("2d");
  drawRadarChart(ctx, scores, {
    width: canvas.width,
    height: canvas.height,
    centerX: canvas.width / 2,
    centerY: canvas.height / 2,
    radius: 135,
    labelOffset: 30,
    font: "15px sans-serif",
    clear: true,
  });
}

function drawRadarChart(ctx, scores, options) {
  const {
    width,
    height,
    centerX,
    centerY,
    radius,
    labelOffset,
    font,
    clear = false,
  } = options;
  const dimensions = APP_DATA.dimensions;

  if (clear) ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 1;
  ctx.font = font;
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

    const label = radarPoint(index, dimensions.length, radius + labelOffset, centerX, centerY);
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
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  const {
    mainLane,
    secondaryLane,
    matchPercent,
    secondaryMatchPercent,
    archetype,
    normalizedScores,
  } = state.result;
  const resultCopy = getResultCopy(mainLane, archetype.name);
  const title = `${APP_DATA.lanePosition[mainLane]}——${archetype.name}`;
  const heroText = archetype.heroes.length ? archetype.heroes.join(" / ") : "待补充";
  const keywords = resultCopy?.keywordsText || (Array.isArray(archetype.keywords) ? archetype.keywords.join(" / ") : archetype.keywords);
  const summary = stripMarkdown(resultCopy?.shortComment || archetype.summary);

  ctx.fillStyle = "#f6f1e8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#fffaf3";
  roundedRect(ctx, 54, 54, 972, 1812, 28);
  ctx.fill();
  ctx.strokeStyle = "#ded4c6";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#557a5a";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText("非官方娱乐测试", 92, 118);

  ctx.fillStyle = "#24211d";
  ctx.font = "bold 52px sans-serif";
  ctx.fillText("你适合在王者荣耀里玩", 92, 190);
  ctx.font = "bold 94px sans-serif";
  ctx.fillText(mainLane, 92, 305);

  ctx.fillStyle = "#b9832f";
  ctx.font = "bold 42px sans-serif";
  wrapCanvasText(ctx, title, 92, 374, 860, 52, 2);

  drawInfoBox(ctx, 92, 500, 426, 118, "主分路匹配度", `${matchPercent}%`, "#ecf1e8", "#557a5a");
  drawInfoBox(ctx, 562, 500, 374, 118, "副分路", `${secondaryLane} · ${secondaryMatchPercent}%`, "#f3f7f5", "#496d8b");

  ctx.fillStyle = "#24211d";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText("你的八维画像", 92, 704);
  drawRadarChart(ctx, normalizedScores, {
    width: canvas.width,
    height: canvas.height,
    centerX: 540,
    centerY: 930,
    radius: 178,
    labelOffset: 42,
    font: "26px sans-serif",
  });

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#716a61";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("推荐英雄", 92, 1198);
  ctx.fillStyle = "#24211d";
  ctx.font = "34px sans-serif";
  wrapCanvasText(ctx, heroText, 92, 1250, 860, 46, 2);

  ctx.fillStyle = "#716a61";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("短评", 92, 1392);
  ctx.fillStyle = "#24211d";
  ctx.font = "32px sans-serif";
  wrapCanvasText(ctx, summary, 92, 1444, 860, 48, 5);

  ctx.fillStyle = "#716a61";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("关键词", 92, 1704);
  ctx.fillStyle = "#594c3d";
  ctx.font = "28px sans-serif";
  wrapCanvasText(ctx, keywords, 92, 1752, 860, 40, 2);

  ctx.fillStyle = "#716a61";
  ctx.font = "24px sans-serif";
  ctx.fillText("结果反映人格倾向，不代表游戏水平。", 92, 1828);

  const link = document.createElement("a");
  link.download = "king-role-result.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function drawInfoBox(ctx, x, y, width, height, label, value, background, valueColor) {
  ctx.fillStyle = background;
  roundedRect(ctx, x, y, width, height, 18);
  ctx.fill();
  ctx.strokeStyle = "rgba(113, 106, 97, 0.2)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#716a61";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(label, x + 24, y + 38);
  ctx.fillStyle = valueColor;
  ctx.font = "bold 38px sans-serif";
  ctx.fillText(value, x + 24, y + 88);
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = Infinity) {
  const words = text.split("");
  let line = "";
  let currentY = y;
  let lines = 0;

  for (const word of words) {
    const testLine = line + word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      lines += 1;
      if (lines >= maxLines) return currentY;
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }

  if (line && lines < maxLines) {
    ctx.fillText(line, x, currentY);
    lines += 1;
  }
  return currentY + (lines ? lineHeight : 0);
}

$("startButton").addEventListener("click", () => {
  showView("instruction");
});
$("viewLastResultButton").addEventListener("click", viewLastResult);
$("restartFromHomeButton").addEventListener("click", restartFromHome);
$("beginQuizButton").addEventListener("click", () => {
  renderQuestion();
  showView("quiz");
});
$("prevButton").addEventListener("click", goToPreviousQuestion);
$("nextButton").addEventListener("click", goToNextQuestion);
$("toggleReportButton").addEventListener("click", toggleReport);
$("restartButton").addEventListener("click", restartTest);
$("saveImageButton").addEventListener("click", saveResultImage);
$("resultWhyButton").addEventListener("click", () => $("resultWhyDialog").showModal());
$("closeWhyDialogButton").addEventListener("click", () => $("resultWhyDialog").close());
$("resultWhyDialog").addEventListener("click", (event) => {
  if (event.target === $("resultWhyDialog")) $("resultWhyDialog").close();
});

showView("start");
renderLastResultCard();

