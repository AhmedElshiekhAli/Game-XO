"use strict";

/* ==========================================================================
   XO ARENA – Tic Tac Toe
   Sections: constants · game logic & AI · state · sound · rendering · flow
   ========================================================================== */

const STORAGE_KEY = "xoArena.v1";
const AI_DELAY_MS = 500;
const MEDIUM_MISTAKE_CHANCE = 0.3;
const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const CENTER = 4;
const CORNERS = [0, 2, 6, 8];
const SIDES = [1, 3, 5, 7];

// #region logic
const otherSymbol = (symbol) => (symbol === "X" ? "O" : "X");
const randomItem = (items) => items[Math.floor(Math.random() * items.length)];

function getWinningLine(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { symbol: board[a], line };
    }
  }
  return null;
}

function getEmptyCells(board) {
  return board.reduce((cells, value, index) => (value ? cells : [...cells, index]), []);
}

/** Returns the index that completes a line for `symbol`, or -1. */
function findCompletingMove(board, symbol) {
  for (const line of WIN_LINES) {
    const values = line.map((i) => board[i]);
    if (values.filter((v) => v === symbol).length === 2 && values.includes(null)) {
      return line[values.indexOf(null)];
    }
  }
  return -1;
}

/** Minimax with alpha-beta pruning. Faster wins and slower losses score higher. */
function minimax(board, depth, isMaximizing, aiSymbol, humanSymbol, alpha, beta) {
  const result = getWinningLine(board);
  if (result) return result.symbol === aiSymbol ? 10 - depth : depth - 10;
  const emptyCells = getEmptyCells(board);
  if (emptyCells.length === 0) return 0;

  let best = isMaximizing ? -Infinity : Infinity;
  for (const index of emptyCells) {
    board[index] = isMaximizing ? aiSymbol : humanSymbol;
    const score = minimax(board, depth + 1, !isMaximizing, aiSymbol, humanSymbol, alpha, beta);
    board[index] = null;
    if (isMaximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

function getEasyMove(board) {
  return randomItem(getEmptyCells(board));
}

function getMediumMove(board, aiSymbol, humanSymbol) {
  if (Math.random() < MEDIUM_MISTAKE_CHANCE) return getEasyMove(board);
  const winMove = findCompletingMove(board, aiSymbol);
  if (winMove !== -1) return winMove;
  const blockMove = findCompletingMove(board, humanSymbol);
  if (blockMove !== -1) return blockMove;
  if (!board[CENTER]) return CENTER;
  const freeCorners = CORNERS.filter((i) => !board[i]);
  if (freeCorners.length) return randomItem(freeCorners);
  return randomItem(SIDES.filter((i) => !board[i]));
}

function getHardMove(board, aiSymbol, humanSymbol) {
  const emptyCells = getEmptyCells(board);
  if (emptyCells.length === board.length) return randomItem([CENTER, ...CORNERS]); // skip the slow first search
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const index of emptyCells) {
    board[index] = aiSymbol;
    const score = minimax(board, 1, false, aiSymbol, humanSymbol, -Infinity, Infinity);
    board[index] = null;
    if (score > bestScore) { bestScore = score; bestMoves = [index]; }
    else if (score === bestScore) bestMoves.push(index);
  }
  return randomItem(bestMoves); // equally good moves are chosen at random for variety
}

function chooseAiMove(board, aiSymbol, difficulty) {
  const humanSymbol = otherSymbol(aiSymbol);
  const workingBoard = [...board];
  if (difficulty === "easy") return getEasyMove(workingBoard);
  if (difficulty === "hard") return getHardMove(workingBoard, aiSymbol, humanSymbol);
  return getMediumMove(workingBoard, aiSymbol, humanSymbol);
}
// #endregion logic

/* ---------- State & persistence ---------- */

const DEFAULT_DATA = {
  settings: { mode: "ai", difficulty: "medium", p1Name: "Player 1", p2Name: "Player 2", p1Symbol: "X", muted: false },
  scores: { p1: 0, p2: 0, draws: 0 },
  stats: { games: 0, streak: 0, bestStreak: 0, lastMoves: 0 },
};

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    return {
      settings: { ...DEFAULT_DATA.settings, ...saved.settings },
      scores: { ...DEFAULT_DATA.scores, ...saved.scores },
      stats: { ...DEFAULT_DATA.stats, ...saved.stats },
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, scores, stats }));
  } catch { /* storage unavailable: the game still works for this session */ }
}

const { settings, scores, stats } = loadData();
const round = { board: [], current: "X", over: false, winLine: null, moves: 0, aiTimer: null };

const $ = (id) => document.getElementById(id);
const isAiMode = () => settings.mode === "ai";
const symbolOf = (playerKey) => (playerKey === "p1" ? settings.p1Symbol : otherSymbol(settings.p1Symbol));
const playerKeyOf = (symbol) => (symbol === settings.p1Symbol ? "p1" : "p2");
const isAiTurn = () => isAiMode() && playerKeyOf(round.current) === "p2";

function getPlayerName(playerKey) {
  if (playerKey === "p1") return settings.p1Name.trim() || "Player 1";
  return isAiMode() ? "Computer" : settings.p2Name.trim() || "Player 2";
}

/* ---------- Sound ---------- */

let audioContext = null;

function playTone(frequency, duration, { type = "sine", delay = 0, volume = 0.15 } = {}) {
  if (settings.muted) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  } catch { /* audio is optional */ }
}

const sounds = {
  moveX: () => playTone(520, 0.12, { type: "triangle" }),
  moveO: () => playTone(380, 0.12, { type: "triangle" }),
  click: () => playTone(660, 0.06, { volume: 0.08 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => playTone(f, 0.3, { delay: i * 0.12 })),
  draw: () => {
    playTone(300, 0.2, { type: "sawtooth", volume: 0.07 });
    playTone(230, 0.35, { type: "sawtooth", volume: 0.07, delay: 0.18 });
  },
};

/* ---------- Rendering ---------- */

const MARKS = {
  X: '<svg class="mark mark-x" viewBox="0 0 100 100" aria-hidden="true"><line x1="22" y1="22" x2="78" y2="78" pathLength="100"/><line x1="78" y1="22" x2="22" y2="78" pathLength="100"/></svg>',
  O: '<svg class="mark mark-o" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="30" pathLength="100"/></svg>',
};
const cells = [];

function buildBoard() {
  for (let index = 0; index < 9; index++) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.setAttribute("role", "gridcell");
    cell.addEventListener("click", () => handleCellClick(index));
    cells.push(cell);
    $("board").appendChild(cell);
  }
}

function renderBoard() {
  const locked = round.over || isAiTurn();
  cells.forEach((cell, index) => {
    const symbol = round.board[index];
    if ((cell.dataset.symbol || "") !== (symbol || "")) {
      cell.dataset.symbol = symbol || "";
      cell.innerHTML = symbol ? MARKS[symbol] : "";
    }
    const isWinning = round.winLine?.line.includes(index);
    cell.classList.toggle("filled", Boolean(symbol));
    cell.classList.toggle("win", Boolean(isWinning));
    cell.classList.toggle("win-x", Boolean(isWinning) && symbol === "X");
    cell.classList.toggle("win-o", Boolean(isWinning) && symbol === "O");
    cell.disabled = Boolean(symbol) || locked;
    cell.setAttribute("aria-label", `Cell ${index + 1}: ${symbol || "empty"}`);
  });
  $("board").classList.toggle("finished", round.over);
}

function renderSettings() {
  document.querySelectorAll(".segmented").forEach((group) => {
    group.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-pressed", String(settings[group.dataset.setting] === button.dataset.value));
    });
  });
  $("difficultyField").hidden = !isAiMode();
  $("muteBtn").textContent = settings.muted ? "🔇" : "🔊";
  $("muteBtn").setAttribute("aria-label", settings.muted ? "Unmute sound" : "Mute sound");
}

function renderPlayers() {
  ["p1", "p2"].forEach((key) => {
    const symbol = symbolOf(key);
    const badge = $(`badge-${key}`);
    badge.textContent = symbol;
    badge.className = `badge ${symbol.toLowerCase()}`;
    const input = $(`name-${key}`);
    const shownName = key === "p2" && isAiMode() ? "Computer" : settings[`${key}Name`];
    if (document.activeElement !== input) input.value = shownName;
    input.disabled = key === "p2" && isAiMode();
    $(`score-${key}`).textContent = scores[key];
    $(`card-${key}`).classList.toggle("active", !round.over && playerKeyOf(round.current) === key);
  });
  $("score-draws").textContent = scores.draws;
}

function renderTurn() {
  const indicator = $("turnIndicator");
  if (round.over) { indicator.textContent = ""; return; }
  const name = getPlayerName(playerKeyOf(round.current));
  const text = isAiTurn() ? `${name} is thinking…` : `${name}'s turn`;
  indicator.innerHTML = `<span class="chip ${round.current.toLowerCase()}">${round.current}</span>`;
  indicator.append(text);
}

function renderStats() {
  $("stat-games").textContent = stats.games;
  $("stat-rate").textContent = `${stats.games ? Math.round((scores.p1 / stats.games) * 100) : 0}%`;
  $("stat-streak").textContent = stats.bestStreak;
  $("stat-moves").textContent = stats.lastMoves;
}

function renderAll() {
  renderSettings();
  renderPlayers();
  renderTurn();
  renderBoard();
  renderStats();
}

function showBanner(message, className = "") {
  const banner = $("resultBanner");
  banner.hidden = true;
  void banner.offsetWidth; // restart the entrance animation
  banner.className = `banner ${className}`;
  banner.textContent = message;
  banner.hidden = false;
}

/* ---------- Game flow ---------- */

function startRound() {
  clearTimeout(round.aiTimer);
  Object.assign(round, { board: Array(9).fill(null), current: "X", over: false, winLine: null, moves: 0 });
  $("resultBanner").hidden = true;
  renderAll();
  scheduleAiMove();
}

function scheduleAiMove() {
  if (round.over || !isAiTurn()) return;
  round.aiTimer = setTimeout(() => {
    makeMove(chooseAiMove(round.board, round.current, settings.difficulty));
  }, AI_DELAY_MS);
}

function handleCellClick(index) {
  if (round.over || round.board[index] || isAiTurn()) return;
  makeMove(index);
}

function makeMove(index) {
  round.board[index] = round.current;
  round.moves++;
  sounds[round.current === "X" ? "moveX" : "moveO"]();

  const win = getWinningLine(round.board);
  if (win) return finishRound(win);
  if (getEmptyCells(round.board).length === 0) return finishRound(null);

  round.current = otherSymbol(round.current);
  renderAll();
  scheduleAiMove();
}

function finishRound(win) {
  round.over = true;
  round.winLine = win;
  stats.games++;
  stats.lastMoves = round.moves;

  if (win) {
    const winnerKey = playerKeyOf(win.symbol);
    scores[winnerKey]++;
    stats.streak = winnerKey === "p1" ? stats.streak + 1 : 0;
    stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
    sounds.win();
    showBanner(`🏆 ${getPlayerName(winnerKey)} wins!`, `win-${win.symbol.toLowerCase()}`);
  } else {
    scores.draws++;
    stats.streak = 0;
    sounds.draw();
    showBanner("🤝 It's a draw!");
  }
  saveData();
  renderAll();
}

function resetScores() {
  Object.assign(scores, DEFAULT_DATA.scores);
  Object.assign(stats, DEFAULT_DATA.stats);
  saveData();
  startRound();
}

function showScreen(screenId) {
  $("startScreen").hidden = screenId !== "startScreen";
  $("gameScreen").hidden = screenId !== "gameScreen";
}

/* ---------- Event wiring ---------- */

function bindEvents() {
  $("playBtn").addEventListener("click", () => {
    sounds.click();
    showScreen("gameScreen");
    startRound();
  });

  document.querySelectorAll(".segmented").forEach((group) => {
    group.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button || settings[group.dataset.setting] === button.dataset.value) return;
      settings[group.dataset.setting] = button.dataset.value;
      sounds.click();
      saveData();
      startRound();
    });
  });

  ["p1", "p2"].forEach((key) => {
    $(`name-${key}`).addEventListener("input", (event) => {
      settings[`${key}Name`] = event.target.value;
      saveData();
      renderTurn();
    });
  });

  $("restartBtn").addEventListener("click", () => { sounds.click(); startRound(); });
  $("newGameBtn").addEventListener("click", () => {
    sounds.click();
    clearTimeout(round.aiTimer);
    showScreen("startScreen");
  });
  $("resetScoresBtn").addEventListener("click", () => {
    $("confirmDialog").returnValue = ""; // so Esc can never reuse an earlier "confirm"
    $("confirmDialog").showModal();
  });
  $("confirmDialog").addEventListener("close", (event) => {
    if (event.target.returnValue === "confirm") resetScores();
  });
  $("muteBtn").addEventListener("click", () => {
    settings.muted = !settings.muted;
    saveData();
    renderSettings();
    sounds.click();
  });
}

// Players Data
const players = {
    X: {
        name: "",
        avatar: "😀"
    },
    O: {
        name: "",
        avatar: "🐱"
    }
};

// Avatar Selection
document.querySelectorAll(".avatar").forEach(button => {
    button.addEventListener("click", () => {
        const player = button.dataset.player;
        const avatar = button.dataset.avatar;

        document.querySelectorAll(
            `.avatar[data-player="${player}"]`
        ).forEach(btn => btn.classList.remove("selected"));

        button.classList.add("selected");
        players[player].avatar = avatar;
    });
});

// Start Game
document.getElementById("startGame").addEventListener("click", () => {
    const nameX = document.getElementById("playerX").value.trim();
    const nameO = document.getElementById("playerO").value.trim();
    const error = document.getElementById("errorMessage");

    if (!nameX || !nameO) {
        error.textContent = "Please enter both players' names!";
        return;
    }

    players.X.name = nameX;
    players.O.name = nameO;

    document.getElementById("playerXInfo").textContent =
        `${players.X.avatar} ${players.X.name} (X)`;

    document.getElementById("playerOInfo").textContent =
        `${players.O.avatar} ${players.O.name} (O)`;

    document.getElementById("players-screen").hidden = true;
    document.getElementById("players-info").hidden = false;

    // Reset game if you already have a reset function
    if (typeof resetGame === "function") {
        resetGame();
    }
});

// Change Players
document.getElementById("changePlayers").addEventListener("click", () => {
    document.getElementById("players-screen").hidden = false;
    document.getElementById("players-info").hidden = true;

    document.getElementById("playerX").value = players.X.name;
    document.getElementById("playerO").value = players.O.name;

    document.getElementById("errorMessage").textContent = "";
});
function updateTurnMessage(currentPlayer) {
    const player = players[currentPlayer];

    document.getElementById("turnMessage").textContent =
        `${player.avatar} ${player.name}'s Turn (${currentPlayer})`;
}
buildBoard();
bindEvents();
renderAll();