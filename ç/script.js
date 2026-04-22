/**
 * ============================================================
 * GRAVITY FLIP — script.js
 * Jogo de runner com inversão de gravidade
 * ============================================================
 */

'use strict';

/* ── Constantes de configuração ── */
const CONFIG = {
  GRAVITY:           0.55,       // aceleração gravitacional
  JUMP_VELOCITY:    -14,         // velocidade ao inverter (para cima)
  PLAYER_WIDTH:      24,
  PLAYER_HEIGHT:     24,
  PLAYER_X:          90,         // posição horizontal fixa do jogador
  OBSTACLE_WIDTH:    28,
  MIN_GAP:          120,         // espaço mínimo entre chão e teto do obstáculo
  OBSTACLE_MIN_H:    30,         // altura mínima de obstáculo
  BASE_SPEED:         5,         // velocidade inicial dos obstáculos
  MAX_SPEED:         12,         // velocidade máxima
  SPEED_RAMP:      0.0006,       // quanto a velocidade aumenta por frame
  SPAWN_INTERVAL:   90,          // frames entre spawns (base)
  MIN_SPAWN:        48,          // intervalo mínimo entre spawns
  PARTICLE_COUNT:   18,          // partículas por flip
  SCORE_INTERVAL:   6,           // frames para incrementar 1 ponto de score
  HUD_SCORE_ID:     'score-display',
  HUD_BEST_ID:      'best-display',
};

/* ── Estado global ── */
let canvas, ctx;
let gameState   = 'start';    // 'start' | 'playing' | 'gameover'
let animFrameId = null;

/* ── Dados do jogador ── */
const player = {
  x: 0, y: 0,
  vy: 0,
  gravDir: 1,       // 1 = normal, -1 = invertida
  width: CONFIG.PLAYER_WIDTH,
  height: CONFIG.PLAYER_HEIGHT,
  trail: [],        // rastro visual
};

/* ── Obstáculos e partículas ── */
let obstacles  = [];
let particles  = [];

/* ── Variáveis de controle do jogo ── */
let score      = 0;
let bestScore  = parseInt(localStorage.getItem('gf_best') || '0', 10);
let speed      = CONFIG.BASE_SPEED;
let frame      = 0;
let spawnTimer = 0;
let spawnInterval = CONFIG.SPAWN_INTERVAL;
let scoreTimer = 0;
let isNewBest  = false;

/* ── Cores ── */
const PALETTE = {
  bg:           '#03010a',
  bgLine:       'rgba(0,245,255,0.04)',
  player:       '#ffffff',
  playerGlow:   'rgba(0,245,255,0.9)',
  playerTrail:  'rgba(0,245,255,0.15)',
  obstacleA:    '#ff0055',
  obstacleB:    '#9d00ff',
  obstacleAlt:  '#ff6600',
  floorCeil:    '#00f5ff',
  floorGlow:    'rgba(0,245,255,0.2)',
  particleColors: ['#00f5ff','#ff00aa','#9d00ff','#ffe600','#00ff88'],
};

/* ── Referências DOM ── */
const screenStart    = document.getElementById('screen-start');
const screenGame     = document.getElementById('screen-game');
const screenGameover = document.getElementById('screen-gameover');
const btnPlay        = document.getElementById('btn-play');
const btnRetry       = document.getElementById('btn-retry');
const btnMenu        = document.getElementById('btn-menu');
const scoreDisplay   = document.getElementById(CONFIG.HUD_SCORE_ID);
const bestDisplay    = document.getElementById(CONFIG.HUD_BEST_ID);
const goScore        = document.getElementById('go-score');
const goBest         = document.getElementById('go-best');
const newRecord      = document.getElementById('new-record');
const gravArrow      = document.getElementById('grav-arrow');
const startBestVal   = document.getElementById('start-best-val');

/* ────────────────────────────────────────────────────────────
   ÁUDIO — Web Audio API sintético (sem arquivos externos)
   ────────────────────────────────────────────────────────── */
let audioCtx = null;

function getAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch(e) { audioCtx = null; }
  }
  return audioCtx;
}

function playFlipSound() {
  const ac = getAudio(); if (!ac) return;
  const o  = ac.createOscillator();
  const g  = ac.createGain();
  o.connect(g); g.connect(ac.destination);
  o.type = 'sine';
  o.frequency.setValueAtTime(220, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(660, ac.currentTime + 0.12);
  g.gain.setValueAtTime(0.25, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.18);
  o.start(ac.currentTime);
  o.stop(ac.currentTime + 0.2);
}

function playDeathSound() {
  const ac = getAudio(); if (!ac) return;
  [80, 60, 45].forEach((freq, i) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.type = 'sawtooth';
    const t = ac.currentTime + i * 0.08;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.start(t); o.stop(t + 0.25);
  });
}

function playScoreTick() {
  const ac = getAudio(); if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.connect(g); g.connect(ac.destination);
  o.type = 'sine';
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.05, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.06);
  o.start(ac.currentTime); o.stop(ac.currentTime + 0.07);
}

/* ────────────────────────────────────────────────────────────
   CANVAS E RESIZE
   ────────────────────────────────────────────────────────── */
function initCanvas() {
  canvas = document.getElementById('gameCanvas');
  ctx    = canvas.getContext('2d');
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
}

function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}

/* ────────────────────────────────────────────────────────────
   INICIALIZAÇÃO / RESET
   ────────────────────────────────────────────────────────── */
function resetGame() {
  score         = 0;
  speed         = CONFIG.BASE_SPEED;
  frame         = 0;
  spawnTimer    = 0;
  spawnInterval = CONFIG.SPAWN_INTERVAL;
  scoreTimer    = 0;
  isNewBest     = false;
  obstacles     = [];
  particles     = [];

  // Posição inicial do jogador — centro vertical
  player.x      = CONFIG.PLAYER_X;
  player.y      = canvas.height / 2 - CONFIG.PLAYER_HEIGHT / 2;
  player.vy     = 0;
  player.gravDir= 1;
  player.trail  = [];

  // Atualizar HUD
  scoreDisplay.textContent = '0';
  bestDisplay.textContent  = bestScore;
  gravArrow.classList.remove('flipped');
}

/* ────────────────────────────────────────────────────────────
   PARTÍCULAS
   ────────────────────────────────────────────────────────── */
function spawnParticles(x, y, dir) {
  for (let i = 0; i < CONFIG.PARTICLE_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd   = 1.5 + Math.random() * 4;
    const color = PALETTE.particleColors[Math.floor(Math.random() * PALETTE.particleColors.length)];
    particles.push({
      x, y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd * (dir === -1 ? -0.7 : 0.7),
      life: 1,
      decay: 0.025 + Math.random() * 0.03,
      size: 2 + Math.random() * 3,
      color,
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x    += p.vx;
    p.y    += p.vy;
    p.vx   *= 0.92;
    p.vy   *= 0.92;
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = p.life;
    ctx.fillStyle   = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur  = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.shadowBlur  = 0;
}

/* ────────────────────────────────────────────────────────────
   OBSTÁCULOS
   ────────────────────────────────────────────────────────── */
function spawnObstacle() {
  const h      = canvas.height;
  const minH   = CONFIG.OBSTACLE_MIN_H;
  const gap    = CONFIG.MIN_GAP + Math.max(0, 60 - score / 8); // gap diminui com score
  const maxH   = h - gap - minH;
  const topH   = minH + Math.random() * (maxH - minH);
  const botY   = topH + gap;
  const botH   = h - botY;
  const colors = [PALETTE.obstacleA, PALETTE.obstacleB, PALETTE.obstacleAlt];
  const color  = colors[Math.floor(Math.random() * colors.length)];

  obstacles.push({
    x:     canvas.width + 10,
    topH,
    botY,
    botH,
    w:     CONFIG.OBSTACLE_WIDTH,
    color,
    passed: false,
  });
}

function updateObstacles() {
  // Ajustar intervalo de spawn com dificuldade
  spawnInterval = Math.max(
    CONFIG.MIN_SPAWN,
    CONFIG.SPAWN_INTERVAL - score * 0.4
  );

  spawnTimer++;
  if (spawnTimer >= spawnInterval) {
    spawnTimer = 0;
    spawnObstacle();
  }

  for (let i = obstacles.length - 1; i >= 0; i--) {
    obstacles[i].x -= speed;
    if (obstacles[i].x + obstacles[i].w < -10) {
      obstacles.splice(i, 1);
    }
  }
}

function drawObstacles() {
  obstacles.forEach(ob => {
    const r = 4;

    // Glow
    ctx.shadowColor = ob.color;
    ctx.shadowBlur  = 16;
    ctx.fillStyle   = ob.color;

    // Barra do teto
    roundRect(ctx, ob.x, 0, ob.w, ob.topH, [0, 0, r, r]);
    ctx.fill();

    // Barra do chão
    roundRect(ctx, ob.x, ob.botY, ob.w, ob.botH, [r, r, 0, 0]);
    ctx.fill();

    // Highlight (brilho lateral)
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, ob.x, 0, 4, ob.topH, [0, 0, 0, 0]);
    ctx.fill();
    roundRect(ctx, ob.x, ob.botY, 4, ob.botH, [0, 0, 0, 0]);
    ctx.fill();
  });
  ctx.shadowBlur = 0;
}

/* helper: rect com bordas arredondadas seletivas */
function roundRect(ctx, x, y, w, h, radii) {
  const [tl, tr, br, bl] = radii;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

/* ────────────────────────────────────────────────────────────
   JOGADOR
   ────────────────────────────────────────────────────────── */
function updatePlayer() {
  // Física de gravidade
  player.vy += CONFIG.GRAVITY * player.gravDir;
  player.y  += player.vy;

  // Limites: chão e teto (bordas do canvas)
  const floor = canvas.height - CONFIG.PLAYER_HEIGHT;
  const ceil  = 0;

  if (player.gravDir === 1 && player.y >= floor) {
    player.y  = floor;
    player.vy = 0;
  }
  if (player.gravDir === -1 && player.y <= ceil) {
    player.y  = ceil;
    player.vy = 0;
  }

  // Rastro (trail)
  player.trail.unshift({ x: player.x, y: player.y, alpha: 0.5 });
  if (player.trail.length > 10) player.trail.pop();
}

function drawPlayer() {
  const pw = player.width;
  const ph = player.height;
  const cx = player.x + pw / 2;
  const cy = player.y + ph / 2;

  // Rastro
  player.trail.forEach((t, i) => {
    ctx.globalAlpha = t.alpha * (1 - i / player.trail.length) * 0.4;
    ctx.fillStyle   = PALETTE.playerTrail;
    ctx.fillRect(t.x, t.y, pw * (1 - i * 0.07), ph);
  });
  ctx.globalAlpha = 1;

  // Glow externo
  ctx.shadowColor = PALETTE.playerGlow;
  ctx.shadowBlur  = 22;
  ctx.fillStyle   = PALETTE.player;

  // Corpo — losango levemente rotacionado conforme velocidade
  const tilt = Math.min(0.4, Math.max(-0.4, player.vy * 0.035));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  ctx.beginPath();
  ctx.moveTo(0, -ph / 2);
  ctx.lineTo(pw / 2, 0);
  ctx.lineTo(0, ph / 2);
  ctx.lineTo(-pw / 2, 0);
  ctx.closePath();
  ctx.fill();

  // Núcleo brilhante interno
  ctx.shadowBlur = 6;
  ctx.fillStyle  = 'rgba(0,245,255,0.6)';
  ctx.beginPath();
  ctx.moveTo(0, -ph / 4);
  ctx.lineTo(pw / 4, 0);
  ctx.lineTo(0, ph / 4);
  ctx.lineTo(-pw / 4, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
  ctx.shadowBlur = 0;
}

/* ────────────────────────────────────────────────────────────
   COLISÃO AABB
   ────────────────────────────────────────────────────────── */
function checkCollision() {
  const px = player.x + 4;
  const py = player.y + 4;
  const pw = player.width  - 8;
  const ph = player.height - 8;

  for (const ob of obstacles) {
    const ox = ob.x;
    const ow = ob.w;

    // Obstáculo do teto
    if (rectsOverlap(px, py, pw, ph, ox, 0, ow, ob.topH)) return true;
    // Obstáculo do chão
    if (rectsOverlap(px, py, pw, ph, ox, ob.botY, ow, ob.botH)) return true;
  }

  // Colisão com as bordas do canvas
  if (player.y < 0 || player.y + player.height > canvas.height) return true;

  return false;
}

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/* ────────────────────────────────────────────────────────────
   FUNDO E LINHAS
   ────────────────────────────────────────────────────────── */
let bgOffset = 0;

function drawBackground() {
  const w = canvas.width;
  const h = canvas.height;

  // Fundo sólido
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, w, h);

  // Grade animada (scroll horizontal)
  bgOffset = (bgOffset + speed * 0.3) % 48;
  ctx.strokeStyle = PALETTE.bgLine;
  ctx.lineWidth   = 1;
  ctx.globalAlpha = 1;

  // Linhas verticais
  for (let x = -bgOffset; x < w + 48; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  // Linhas horizontais
  for (let y = 0; y < h + 48; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Chão (linha de baixo)
  ctx.shadowColor = PALETTE.floorCeil;
  ctx.shadowBlur  = 10;
  ctx.strokeStyle = PALETTE.floorCeil;
  ctx.lineWidth   = 2;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(w, h);
  ctx.stroke();

  // Teto (linha de cima)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Gradientes de profundidade no chão e teto
  const gradTop = ctx.createLinearGradient(0, 0, 0, 24);
  gradTop.addColorStop(0, PALETTE.floorGlow);
  gradTop.addColorStop(1, 'transparent');
  ctx.fillStyle = gradTop;
  ctx.fillRect(0, 0, w, 24);

  const gradBot = ctx.createLinearGradient(0, h - 24, 0, h);
  gradBot.addColorStop(0, 'transparent');
  gradBot.addColorStop(1, PALETTE.floorGlow);
  ctx.fillStyle = gradBot;
  ctx.fillRect(0, h - 24, w, 24);
}

/* ────────────────────────────────────────────────────────────
   PONTUAÇÃO
   ────────────────────────────────────────────────────────── */
function updateScore() {
  scoreTimer++;
  if (scoreTimer >= CONFIG.SCORE_INTERVAL) {
    scoreTimer = 0;
    score++;
    scoreDisplay.textContent = score;

    // Tick de som a cada 10 pontos
    if (score % 10 === 0) playScoreTick();

    // Piscar o score visualmente
    scoreDisplay.style.transform = 'scale(1.2)';
    setTimeout(() => { scoreDisplay.style.transform = ''; }, 100);
  }
}

/* ────────────────────────────────────────────────────────────
   AÇÃO: INVERTER GRAVIDADE
   ────────────────────────────────────────────────────────── */
function flipGravity() {
  if (gameState !== 'playing') return;

  player.gravDir *= -1;
  player.vy       = CONFIG.JUMP_VELOCITY * player.gravDir;

  // Partículas
  spawnParticles(
    player.x + player.width / 2,
    player.y + player.height / 2,
    player.gravDir
  );

  // Som
  playFlipSound();

  // Indicador HUD
  if (player.gravDir === -1) {
    gravArrow.classList.add('flipped');
  } else {
    gravArrow.classList.remove('flipped');
  }
}

/* ────────────────────────────────────────────────────────────
   LOOP PRINCIPAL DO JOGO
   ────────────────────────────────────────────────────────── */
function gameLoop() {
  if (gameState !== 'playing') return;

  // Aumentar velocidade progressivamente
  speed = Math.min(CONFIG.MAX_SPEED, CONFIG.BASE_SPEED + frame * CONFIG.SPEED_RAMP);
  frame++;

  updatePlayer();
  updateObstacles();
  updateParticles();
  updateScore();

  // Verificar colisão
  if (checkCollision()) {
    endGame();
    return;
  }

  // Desenhar
  drawBackground();
  drawObstacles();
  drawParticles();
  drawPlayer();

  animFrameId = requestAnimationFrame(gameLoop);
}

/* ────────────────────────────────────────────────────────────
   ESTADOS DO JOGO
   ────────────────────────────────────────────────────────── */
function startGame() {
  gameState = 'playing';
  showScreen(screenGame);
  resetGame();
  if (animFrameId) cancelAnimationFrame(animFrameId);
  animFrameId = requestAnimationFrame(gameLoop);
}

function endGame() {
  gameState = 'gameover';
  cancelAnimationFrame(animFrameId);
  animFrameId = null;
  playDeathSound();

  // Verificar novo recorde
  if (score > bestScore) {
    bestScore  = score;
    isNewBest  = true;
    localStorage.setItem('gf_best', bestScore);
  }

  // Atualizar tela de game over
  goScore.textContent = score;
  goBest.textContent  = bestScore;
  startBestVal.textContent = bestScore;

  if (isNewBest) {
    newRecord.classList.add('show');
    goBest.style.animation = 'pulse 0.6s ease-in-out infinite';
  } else {
    newRecord.classList.remove('show');
    goBest.style.animation = '';
  }

  // Animação de transição pequena
  setTimeout(() => showScreen(screenGameover), 120);
}

function goToMenu() {
  gameState = 'start';
  if (animFrameId) cancelAnimationFrame(animFrameId);
  animFrameId = null;
  startBestVal.textContent = bestScore;
  showScreen(screenStart);
}

/* ────────────────────────────────────────────────────────────
   GERENCIAMENTO DE TELAS
   ────────────────────────────────────────────────────────── */
function showScreen(target) {
  [screenStart, screenGame, screenGameover].forEach(s => s.classList.remove('active'));
  target.classList.add('active');
}

/* ────────────────────────────────────────────────────────────
   EVENTOS DE ENTRADA
   ────────────────────────────────────────────────────────── */
function handleInput(e) {
  // Prevenir scroll / zoom no mobile
  if (e.cancelable) e.preventDefault();

  if (gameState === 'playing') {
    flipGravity();
  }
}

function setupInputListeners() {
  // Toque (mobile)
  canvas.addEventListener('touchstart', handleInput, { passive: false });
  // Mouse (desktop)
  canvas.addEventListener('mousedown', handleInput);

  // Botões de menu
  btnPlay.addEventListener('click',  () => { getAudio(); startGame(); });
  btnRetry.addEventListener('click', () => { getAudio(); startGame(); });
  btnMenu.addEventListener('click',  () => goToMenu());

  // Touch nos botões de menu — inicializar audio
  btnPlay.addEventListener('touchstart',  () => getAudio(), { passive: true });
  btnRetry.addEventListener('touchstart', () => getAudio(), { passive: true });
}

/* ────────────────────────────────────────────────────────────
   INICIALIZAÇÃO
   ────────────────────────────────────────────────────────── */
function init() {
  initCanvas();
  setupInputListeners();

  // Atualizar best na tela inicial
  startBestVal.textContent = bestScore;
  bestDisplay.textContent  = bestScore;

  // Mostrar tela inicial
  showScreen(screenStart);
}

// Aguardar DOM pronto
document.addEventListener('DOMContentLoaded', init);
