// Rock Paper Scissors — Vision
// Uses MediaPipe Tasks Vision HandLandmarker to detect hand landmarks and classify gestures

// CDN versions
const TASKS_VISION_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3";
const HAND_TASK_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// UI Elements
const videoEl = document.getElementById("webcam");
const canvasEl = document.getElementById("overlay");
const ctx = canvasEl.getContext("2d");
const playBtn = document.getElementById("playBtn");
const countdownEl = document.getElementById("countdown");
const resultTextEl = document.getElementById("resultText");
const playerEmojiEl = document.getElementById("playerEmoji");
const playerTextEl = document.getElementById("playerText");
const cpuEmojiEl = document.getElementById("cpuEmoji");
const cpuTextEl = document.getElementById("cpuText");
const scoreEl = document.getElementById("score");
const currentGestureEmojiEl = document.getElementById("currentGestureEmoji");
const currentGestureTextEl = document.getElementById("currentGestureText");
const gesturePillEl = document.getElementById("gesturePill");
const logListEl = document.getElementById("logList");

// Game State
let score = { you: 0, cpu: 0 };
let round = 0;
let runningCountdown = false;

// Vision State
let handLandmarker = null;
let runningMode = "VIDEO"; // IMAGE/VIDEO/LIVE_STREAM: using VIDEO for requestAnimationFrame loop
let lastVideoTime = -1;
let lastResults = null;

// Prediction Smoothing
const predictionsWindow = [];
const PREDICTION_WINDOW_SIZE = 12; // ~12 frames mode smoothing (~200-300ms)

// Gesture mappings
const GESTURE_EMOJI = {
  rock: "✊",
  paper: "✋",
  scissors: "✌️",
  unknown: "❓",
};

const GESTURE_TEXT = {
  rock: "Rock",
  paper: "Paper",
  scissors: "Scissors",
  unknown: "Unknown",
};

// Utility: compute mode of an array
function mode(arr) {
  if (!arr.length) return null;
  const counts = new Map();
  let best = arr[0];
  let bestCount = 0;
  for (const v of arr) {
    const c = (counts.get(v) || 0) + 1;
    counts.set(v, c);
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

async function loadHandLandmarker() {
  const vision = await import(TASKS_VISION_CDN);
  const fileset = await vision.FilesetResolver.forVisionTasks(
    `${TASKS_VISION_CDN}/wasm`
  );
  handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: HAND_TASK_URL,
    },
    runningMode,
    numHands: 1,
    minHandPresenceConfidence: 0.6,
    minHandDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6,
  });
}

async function setupCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  resizeCanvasToVideo();
}

function resizeCanvasToVideo() {
  const rect = videoEl.getBoundingClientRect();
  // Use actual video size if available, else fallback to CSS size
  const width = videoEl.videoWidth || rect.width;
  const height = videoEl.videoHeight || rect.height;
  canvasEl.width = width;
  canvasEl.height = height;
}

function drawOverlay(results) {
  const width = canvasEl.width;
  const height = canvasEl.height;
  ctx.clearRect(0, 0, width, height);

  if (!results || !results.landmarks || results.landmarks.length === 0) return;
  const landmarks = results.landmarks[0];

  ctx.save();
  // Mirror to match the CSS mirrored video
  ctx.translate(width, 0);
  ctx.scale(-1, 1);

  // Draw connections
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(168,85,247,0.9)";

  const fingers = [
    [0, 1, 2, 3, 4], // thumb
    [0, 5, 6, 7, 8], // index
    [0, 9, 10, 11, 12], // middle
    [0, 13, 14, 15, 16], // ring
    [0, 17, 18, 19, 20], // pinky
  ];

  for (const chain of fingers) {
    ctx.beginPath();
    for (let i = 0; i < chain.length; i++) {
      const lm = landmarks[chain[i]];
      const x = lm.x * width;
      const y = lm.y * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Draw points
  ctx.fillStyle = "rgba(34,211,238,0.95)";
  for (const lm of landmarks) {
    ctx.beginPath();
    ctx.arc(lm.x * width, lm.y * height, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function getFingerStates(landmarks, handednessLabel) {
  // Return object: { thumb, index, middle, ring, pinky } booleans for extended/open
  const TH = { tip: 4, ip: 3, mcp: 2 };
  const IN = { tip: 8, pip: 6, mcp: 5 };
  const MI = { tip: 12, pip: 10, mcp: 9 };
  const RI = { tip: 16, pip: 14, mcp: 13 };
  const PI = { tip: 20, pip: 18, mcp: 17 };

  const thumb = (() => {
    // For right hand: thumb open if tip.x > ip.x
    // For left hand: thumb open if tip.x < ip.x
    const tipx = landmarks[TH.tip].x;
    const ipx = landmarks[TH.ip].x;
    if (handednessLabel === "Right") return tipx > ipx + 0.02; // small margin
    return tipx < ipx - 0.02;
  })();

  const fingerOpen = (tip, pip) => landmarks[tip].y < landmarks[pip].y - 0.02; // tip higher than pip

  const index = fingerOpen(IN.tip, IN.pip);
  const middle = fingerOpen(MI.tip, MI.pip);
  const ring = fingerOpen(RI.tip, RI.pip);
  const pinky = fingerOpen(PI.tip, PI.pip);

  return { thumb, index, middle, ring, pinky };
}

function classifyGesture(landmarks, handednessLabel) {
  if (!landmarks) return "unknown";
  const f = getFingerStates(landmarks, handednessLabel);
  const openCount = [f.thumb, f.index, f.middle, f.ring, f.pinky].filter(Boolean).length;

  // Rock: all closed (allow thumb ambiguous but prefer closed)
  const isRock = !f.index && !f.middle && !f.ring && !f.pinky && openCount <= 1;

  // Scissors: index + middle open; ring + pinky closed
  const isScissors = f.index && f.middle && !f.ring && !f.pinky;

  // Paper: most open (>=4)
  const isPaper = openCount >= 4;

  if (isRock) return "rock";
  if (isScissors) return "scissors";
  if (isPaper) return "paper";
  return "unknown";
}

function updateCurrentGestureUI(gesture) {
  currentGestureEmojiEl.textContent = GESTURE_EMOJI[gesture] || "❓";
  currentGestureTextEl.textContent = GESTURE_TEXT[gesture] || "Unknown";
  gesturePillEl.textContent =
    gesture === "unknown" ? "Waiting for hand…" : `${GESTURE_EMOJI[gesture]} ${GESTURE_TEXT[gesture]}`;
}

function onResults(results) {
  lastResults = results;

  // Draw overlay
  drawOverlay(results);

  // Update current gesture estimate for UI smoothing
  let gesture = "unknown";
  if (results && results.landmarks && results.landmarks.length > 0) {
    const landmarks = results.landmarks[0];
    const handedness = results.handedness && results.handedness[0] && results.handedness[0][0]
      ? results.handedness[0][0].categoryName
      : "Right"; // default
    gesture = classifyGesture(landmarks, handedness);
  }
  predictionsWindow.push(gesture);
  if (predictionsWindow.length > PREDICTION_WINDOW_SIZE) predictionsWindow.shift();
  const smoothed = mode(predictionsWindow.filter((g) => g !== "unknown")) || gesture;
  updateCurrentGestureUI(smoothed);
}

async function predictLoop() {
  if (!handLandmarker) return;
  const now = videoEl.currentTime;
  if (now !== lastVideoTime) {
    lastVideoTime = now;
    const results = handLandmarker.detectForVideo(videoEl, performance.now());
    onResults(results);
  }
  requestAnimationFrame(predictLoop);
}

function getStableGesture() {
  const recent = predictionsWindow.slice(-8); // last ~8 frames
  const filtered = recent.filter((g) => g !== "unknown");
  const choice = mode(filtered);
  return choice || "unknown";
}

function cpuRandomGesture() {
  const g = ["rock", "paper", "scissors"][Math.floor(Math.random() * 3)];
  return g;
}

function decideWinner(player, cpu) {
  if (player === "unknown") return "no_gesture";
  if (player === cpu) return "tie";
  if (
    (player === "rock" && cpu === "scissors") ||
    (player === "paper" && cpu === "rock") ||
    (player === "scissors" && cpu === "paper")
  )
    return "win";
  return "lose";
}

function updateScoreboard(player, cpu, outcome) {
  playerEmojiEl.textContent = GESTURE_EMOJI[player];
  playerTextEl.textContent = GESTURE_TEXT[player];
  cpuEmojiEl.textContent = GESTURE_EMOJI[cpu];
  cpuTextEl.textContent = GESTURE_TEXT[cpu];

  if (outcome === "win") {
    score.you += 1;
    resultTextEl.textContent = "You win!";
    resultTextEl.style.color = "#22c55e"; // green
  } else if (outcome === "lose") {
    score.cpu += 1;
    resultTextEl.textContent = "You lose!";
    resultTextEl.style.color = "#ef4444"; // red
  } else if (outcome === "tie") {
    resultTextEl.textContent = "It's a tie!";
    resultTextEl.style.color = "#e5e7eb";
  } else if (outcome === "no_gesture") {
    resultTextEl.textContent = "No gesture detected. Try again.";
    resultTextEl.style.color = "#f59e0b"; // amber
  }

  scoreEl.textContent = `Score: You ${score.you} — ${score.cpu} CPU`;
}

function addLogItem(player, cpu, outcome) {
  round += 1;
  const item = document.createElement("div");
  item.className = "log-item";

  const left = document.createElement("div");
  left.className = "log-left";
  left.innerHTML = `<span>#${round}</span><span>${GESTURE_EMOJI[player]} ${GESTURE_TEXT[player]}</span><span class="log-vs">vs</span><span>${GESTURE_EMOJI[cpu]} ${GESTURE_TEXT[cpu]}</span>`;

  const right = document.createElement("div");
  right.className = "log-right";
  let outcomeText = "";
  if (outcome === "win") outcomeText = "You won";
  else if (outcome === "lose") outcomeText = "You lost";
  else if (outcome === "tie") outcomeText = "Tie";
  else outcomeText = "No gesture";
  right.textContent = outcomeText;

  item.appendChild(left);
  item.appendChild(right);
  logListEl.appendChild(item); // with column-reverse, newest appears at top
}

async function startRound() {
  if (runningCountdown) return;
  runningCountdown = true;
  playBtn.disabled = true;
  resultTextEl.textContent = "Get ready!";
  resultTextEl.style.color = "#e5e7eb";

  countdownEl.classList.remove("hidden");
  let n = 3;
  countdownEl.textContent = String(n);
  const timer = setInterval(() => {
    n -= 1;
    if (n <= 0) {
      countdownEl.textContent = "0";
      clearInterval(timer);
      setTimeout(finishRound, 80); // slight delay to capture most recent frame
    } else {
      countdownEl.textContent = String(n);
    }
  }, 1000);
}

function finishRound() {
  countdownEl.classList.add("hidden");
  playBtn.disabled = false;
  runningCountdown = false;

  const player = getStableGesture();
  const cpu = cpuRandomGesture();
  const outcome = decideWinner(player, cpu);

  updateScoreboard(player, cpu, outcome);
  addLogItem(player, cpu, outcome);
}

async function main() {
  try {
    await setupCamera();
    await loadHandLandmarker();
    window.addEventListener("resize", resizeCanvasToVideo);
    requestAnimationFrame(predictLoop);
    playBtn.addEventListener("click", startRound);
  } catch (err) {
    console.error(err);
    resultTextEl.textContent = "Error: Unable to access camera or load model.";
    resultTextEl.style.color = "#ef4444";
  }
}

main();
