const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const livesEl = document.getElementById("lives");
const levelEl = document.getElementById("level");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");
const powerupOverlay = document.getElementById("powerup-overlay");
const powerupHud = document.getElementById("powerup-hud");
const powerupCards = [
  document.getElementById("powerup-0"),
  document.getElementById("powerup-1"),
];

const W = canvas.width;
const H = canvas.height;

const keys = {};
let state = "menu"; // menu | playing | paused | powerup | gameover
let score = 0;
let lives = 3;
let level = 1;
let frame = 0;
let nextPowerupScore = 2000;
let activePowerups = {};
let powerupChoices = [];
const POWERUP_SCORE_INTERVAL = 2000;

const POWERUP_LIBRARY = [
  {
    id: "rapid_fire",
    name: "Rapid Fire",
    desc: "Shoot faster",
    stackLabel: (s) => `x${s} fire rate`,
  },
  {
    id: "speed",
    name: "Speed Boost",
    desc: "Move faster",
    stackLabel: (s) => `x${s} speed`,
  },
  {
    id: "multishot",
    name: "Spread Shot",
    desc: "Fire extra bullets",
    stackLabel: (s) => `+${s} bullets`,
  },
  {
    id: "wide_shot",
    name: "Wide Beam",
    desc: "Wider bullets",
    stackLabel: (s) => `x${s} width`,
  },
  {
    id: "shield_repair",
    name: "Shield Repair",
    desc: "Restore all shields",
    stackLabel: (s) => `x${s} repairs`,
  },
  {
    id: "extra_life",
    name: "Extra Life",
    desc: "+1 life",
    stackLabel: (s) => `+${s} lives total`,
  },
  {
    id: "slow_aliens",
    name: "Slow Motion",
    desc: "Aliens move slower",
    stackLabel: (s) => `x${s} slow`,
  },
  {
    id: "pierce",
    name: "Piercing",
    desc: "Bullets pass through aliens",
    stackLabel: (s) => `x${s} pierce`,
  },
];

const player = {
  x: W / 2 - 20,
  y: H - 50,
  w: 40,
  h: 24,
  speed: 5,
  cooldown: 0,
};

let bullets = [];
let enemyBullets = [];
let aliens = [];
let alienDir = 1;
let alienSpeed = 1;
let alienDrop = 0;
let alienDropStep = 16;
let enemyShootInterval = 90;
let enemyShotsPerTick = 1;
let enemyBulletSpeed = 4;
let playerFireCooldown = 18;
let shields = [];
let shieldMaxHp = 3;

function getLevelDifficulty(lvl) {
  const tier = lvl - 1;
  return {
    alienSpeed: 0.7 + lvl * 0.18 + tier * tier * 0.02,
    alienDropStep: 14 + Math.min(lvl * 2, 20),
    enemyBulletSpeed: 3.2 + lvl * 0.45,
    enemyShootInterval: Math.max(28, 95 - lvl * 9),
    enemyShotsPerTick: lvl >= 8 ? 3 : lvl >= 5 ? 2 : 1,
    shieldBlockHp: Math.max(1, 3 - Math.floor(tier / 3)),
    playerFireCooldown: 18 + Math.floor(lvl / 4) * 3,
  };
}

const ALIEN_COLS = 11;
const ALIEN_ROWS = 5;
const ALIEN_W = 36;
const ALIEN_H = 24;
const ALIEN_PAD = 12;
const ALIEN_OFFSET_X = 60;
const ALIEN_OFFSET_Y = 80;

const COLORS = {
  player: "#39ff14",
  bullet: "#fff",
  enemyBullet: "#ff4444",
  aliens: ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#c77dff"],
  shield: "#39ff14",
  star: "#333",
};

document.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (["Space", "ArrowLeft", "ArrowRight", "KeyP", "Digit1", "Digit2"].includes(e.code)) {
    e.preventDefault();
  }
  if (state === "powerup") {
    if (e.code === "Digit1" || e.code === "ArrowLeft") selectPowerup(0);
    else if (e.code === "Digit2" || e.code === "ArrowRight") selectPowerup(1);
    return;
  }
  if (e.code === "Space") {
    if (state === "menu" || state === "gameover") startGame();
    else if (state === "playing") shoot();
  }
  if (e.code === "KeyP" && state === "playing") {
    state = "paused";
    showOverlay("PAUSED", "Press P to resume");
  } else if (e.code === "KeyP" && state === "paused") {
    state = "playing";
    hideOverlay();
  }
});

powerupCards.forEach((card, index) => {
  card.addEventListener("click", () => selectPowerup(index));
});

document.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

function showOverlay(title, sub) {
  overlayTitle.textContent = title;
  overlaySub.textContent = sub;
  overlay.classList.remove("hidden");
}

function hideOverlay() {
  overlay.classList.add("hidden");
}

function getPowerupStacks(id) {
  return activePowerups[id] || 0;
}

function applyPowerup(powerup) {
  activePowerups[powerup.id] = getPowerupStacks(powerup.id) + 1;
  if (powerup.id === "extra_life") {
    lives++;
  }
  if (powerup.id === "shield_repair") {
    repairShields();
  }
  if (powerup.id === "speed") {
    player.speed = 5 + getPowerupStacks("speed");
  }
  if (powerup.id === "slow_aliens") {
    applySlowAliens();
  }
  updateHUD();
  updatePowerupHud();
}

function repairShields() {
  shields.forEach((shield) => {
    shield.forEach((block) => {
      if (block.hp > 0) block.hp = shieldMaxHp;
    });
  });
}

function applySlowAliens() {
  const diff = getLevelDifficulty(level);
  const slow = getPowerupStacks("slow_aliens");
  alienSpeed = diff.alienSpeed * Math.pow(0.85, slow);
}

function getEffectiveFireCooldown() {
  const rapid = getPowerupStacks("rapid_fire");
  return Math.max(5, playerFireCooldown - rapid * 4);
}

function pickPowerupChoices() {
  const pool = [...POWERUP_LIBRARY];
  const choices = [];
  while (choices.length < 2 && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

function showPowerupOverlay(choices) {
  powerupChoices = choices;
  choices.forEach((powerup, index) => {
    const card = powerupCards[index];
    const stacks = getPowerupStacks(powerup.id);
    card.querySelector(".powerup-card-name").textContent = powerup.name;
    card.querySelector(".powerup-card-desc").textContent = powerup.desc;
    card.querySelector(".powerup-card-stack").textContent =
      stacks > 0 ? `Owned: ${powerup.stackLabel(stacks + 1)}` : "New powerup";
  });
  powerupOverlay.classList.remove("hidden");
}

function hidePowerupOverlay() {
  powerupOverlay.classList.add("hidden");
  powerupChoices = [];
}

function offerPowerups() {
  state = "powerup";
  showPowerupOverlay(pickPowerupChoices());
}

function selectPowerup(index) {
  if (state !== "powerup" || !powerupChoices[index]) return;
  applyPowerup(powerupChoices[index]);
  nextPowerupScore += POWERUP_SCORE_INTERVAL;
  hidePowerupOverlay();
  state = "playing";
  if (score >= nextPowerupScore) {
    offerPowerups();
  }
}

function checkPowerupMilestone() {
  if (state === "playing" && score >= nextPowerupScore) {
    offerPowerups();
  }
}

function updatePowerupHud() {
  const entries = POWERUP_LIBRARY.filter((p) => getPowerupStacks(p.id) > 0);
  if (entries.length === 0) {
    powerupHud.classList.add("hidden");
    powerupHud.innerHTML = "";
    return;
  }
  powerupHud.classList.remove("hidden");
  powerupHud.innerHTML = entries
    .map((p) => {
      const s = getPowerupStacks(p.id);
      return `<span class="powerup-badge">${p.name} ${p.stackLabel(s)}</span>`;
    })
    .join("");
}

function startGame() {
  score = 0;
  lives = 3;
  level = 1;
  nextPowerupScore = POWERUP_SCORE_INTERVAL;
  activePowerups = {};
  player.speed = 5;
  bullets = [];
  enemyBullets = [];
  initLevel();
  state = "playing";
  hideOverlay();
  hidePowerupOverlay();
  updateHUD();
  updatePowerupHud();
}

function initLevel() {
  const diff = getLevelDifficulty(level);
  aliens = [];
  for (let row = 0; row < ALIEN_ROWS; row++) {
    for (let col = 0; col < ALIEN_COLS; col++) {
      aliens.push({
        x: ALIEN_OFFSET_X + col * (ALIEN_W + ALIEN_PAD),
        y: ALIEN_OFFSET_Y + row * (ALIEN_H + ALIEN_PAD),
        w: ALIEN_W,
        h: ALIEN_H,
        row,
        alive: true,
        anim: 0,
      });
    }
  }
  alienDir = 1;
  alienSpeed = diff.alienSpeed;
  alienDropStep = diff.alienDropStep;
  alienDrop = 0;
  enemyShootInterval = diff.enemyShootInterval;
  enemyShotsPerTick = diff.enemyShotsPerTick;
  enemyBulletSpeed = diff.enemyBulletSpeed;
  playerFireCooldown = diff.playerFireCooldown;
  applySlowAliens();
  player.x = W / 2 - player.w / 2;
  bullets = [];
  enemyBullets = [];
  buildShields(diff.shieldBlockHp);
  if (getPowerupStacks("shield_repair") > 0) {
    repairShields();
  }
}

function buildShields(blockHp = 3) {
  shieldMaxHp = blockHp;
  shields = [];
  const shieldW = 70;
  const gap = (W - 4 * shieldW) / 5;
  for (let i = 0; i < 4; i++) {
    const sx = gap + i * (shieldW + gap);
    const sy = H - 130;
    const blocks = [];
    for (let by = 0; by < 5; by++) {
      for (let bx = 0; bx < 7; bx++) {
        if (by === 4 && (bx < 2 || bx > 4)) continue;
        if (by === 0 && bx === 3) continue;
        blocks.push({
          x: sx + bx * 10,
          y: sy + by * 8,
          w: 10,
          h: 8,
          hp: blockHp,
        });
      }
    }
    shields.push(blocks);
  }
}

function spawnBullet(x, y, w, h) {
  bullets.push({ x, y, w, h, speed: -8 });
}

function shoot() {
  if (player.cooldown > 0) return;
  const wideStacks = getPowerupStacks("wide_shot");
  const bulletW = 4 + wideStacks * 2;
  const bulletH = 12;
  const centerX = player.x + player.w / 2 - bulletW / 2;
  spawnBullet(centerX, player.y, bulletW, bulletH);

  const extraShots = getPowerupStacks("multishot");
  for (let i = 1; i <= extraShots; i++) {
    const offset = i * 14 * (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2);
    spawnBullet(
      Math.max(0, Math.min(W - bulletW, centerX + offset)),
      player.y,
      bulletW,
      bulletH
    );
  }

  player.cooldown = getEffectiveFireCooldown();
}

function enemyShoot() {
  const alive = aliens.filter((a) => a.alive);
  if (alive.length === 0) return;
  const shooter = alive[Math.floor(Math.random() * alive.length)];
  enemyBullets.push({
    x: shooter.x + shooter.w / 2 - 2,
    y: shooter.y + shooter.h,
    w: 4,
    h: 10,
    speed: enemyBulletSpeed,
  });
}

function updateHUD() {
  scoreEl.textContent = score;
  levelEl.textContent = level;
  livesEl.replaceChildren(
    ...Array.from({ length: lives }, () => {
      const heart = document.createElement("span");
      heart.className = "life-heart";
      heart.setAttribute("aria-hidden", "true");
      heart.textContent = "♥";
      return heart;
    })
  );
  livesEl.setAttribute("aria-label", `${lives} ${lives === 1 ? "life" : "lives"}`);
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function update() {
  if (state !== "playing") return;

  frame++;

  if (keys.ArrowLeft) player.x = Math.max(0, player.x - player.speed);
  if (keys.ArrowRight) player.x = Math.min(W - player.w, player.x + player.speed);
  if (player.cooldown > 0) player.cooldown--;

  bullets.forEach((b) => (b.y += b.speed));
  bullets = bullets.filter((b) => b.y + b.h > 0);

  enemyBullets.forEach((b) => (b.y += b.speed));
  enemyBullets = enemyBullets.filter((b) => b.y < H);

  let edgeHit = false;
  aliens.forEach((a) => {
    if (!a.alive) return;
    a.x += alienDir * alienSpeed;
    if (a.x <= 10 || a.x + a.w >= W - 10) edgeHit = true;
  });

  if (edgeHit) {
    alienDir *= -1;
    alienDrop = alienDropStep;
  }

  if (alienDrop > 0) {
    aliens.forEach((a) => {
      if (a.alive) a.y += 2;
    });
    alienDrop -= 2;
  }

  if (frame % enemyShootInterval === 0 && aliens.some((a) => a.alive)) {
    for (let i = 0; i < enemyShotsPerTick; i++) {
      enemyShoot();
    }
  }

  bullets.forEach((bullet) => {
    aliens.forEach((alien) => {
      if (!alien.alive) return;
      if (rectsOverlap(bullet, alien)) {
        alien.alive = false;
        score += (ALIEN_ROWS - alien.row) * 10;
        updateHUD();
        if (!getPowerupStacks("pierce")) {
          bullet.y = -100;
        }
        checkPowerupMilestone();
      }
    });

    shields.forEach((shield) => {
      shield.forEach((block) => {
        if (block.hp > 0 && rectsOverlap(bullet, block)) {
          block.hp--;
          bullet.y = -100;
        }
      });
    });
  });

  enemyBullets.forEach((bullet) => {
    if (rectsOverlap(bullet, player)) {
      bullet.y = H + 100;
      loseLife();
    }
    shields.forEach((shield) => {
      shield.forEach((block) => {
        if (block.hp > 0 && rectsOverlap(bullet, block)) {
          block.hp--;
          bullet.y = H + 100;
        }
      });
    });
  });

  const aliveAliens = aliens.filter((a) => a.alive);
  if (aliveAliens.length === 0) {
    level++;
    initLevel();
    updateHUD();
    return;
  }

  const lowest = Math.max(...aliveAliens.map((a) => a.y + a.h));
  if (lowest >= player.y - 10) {
    gameOver();
    return;
  }

  aliveAliens.forEach((a) => {
    if (rectsOverlap(a, player)) {
      gameOver();
    }
  });
}

function loseLife() {
  lives--;
  updateHUD();
  bullets = [];
  enemyBullets = [];
  player.x = W / 2 - player.w / 2;
  if (lives <= 0) {
    gameOver();
  }
}

function gameOver() {
  state = "gameover";
  hidePowerupOverlay();
  showOverlay("GAME OVER", `Score: ${score} — Press SPACE`);
}

function drawPlayer() {
  const { x, y, w, h } = player;
  ctx.fillStyle = COLORS.player;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(x + w / 2 - 4, y + 4, 8, 8);
}

function drawAlien(alien) {
  if (!alien.alive) return;
  const color = COLORS.aliens[alien.row % COLORS.aliens.length];
  const { x, y, w, h } = alien;
  alien.anim = frame % 30 < 15 ? 0 : 1;

  ctx.fillStyle = color;
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);

  const eyeY = y + (alien.anim ? 10 : 8);
  ctx.fillStyle = "#000";
  ctx.fillRect(x + 8, eyeY, 6, 6);
  ctx.fillRect(x + w - 14, eyeY, 6, 6);

  ctx.fillStyle = color;
  const legOffset = alien.anim ? 4 : 0;
  ctx.fillRect(x, y + h - 6, 8, 6);
  ctx.fillRect(x + w - 8, y + h - 6, 8, 6);
  ctx.fillRect(x + 10 + legOffset, y + h - 4, 6, 4);
  ctx.fillRect(x + w - 16 - legOffset, y + h - 4, 6, 4);
}

function drawShields() {
  shields.forEach((shield) => {
    shield.forEach((block) => {
      if (block.hp <= 0) return;
      const alpha = block.hp / shieldMaxHp;
      ctx.fillStyle = `rgba(57, 255, 20, ${0.3 + alpha * 0.7})`;
      ctx.fillRect(block.x, block.y, block.w, block.h);
    });
  });
}

function drawBullets() {
  ctx.fillStyle = COLORS.bullet;
  bullets.forEach((b) => ctx.fillRect(b.x, b.y, b.w, b.h));

  ctx.fillStyle = COLORS.enemyBullet;
  enemyBullets.forEach((b) => ctx.fillRect(b.x, b.y, b.w, b.h));
}

function drawStars() {
  for (let i = 0; i < 40; i++) {
    const sx = (i * 137 + frame * 0.1) % W;
    const sy = (i * 89) % (H - 100);
    ctx.fillStyle = i % 5 === 0 ? "#555" : COLORS.star;
    ctx.fillRect(sx, sy, 2, 2);
  }
}

function draw() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  drawStars();
  drawShields();
  aliens.forEach(drawAlien);
  drawBullets();
  drawPlayer();

  if (state === "menu") {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, W, H);
  }
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

showOverlay("SPACE INVADERS", "Press SPACE to start");
initLevel();
state = "menu";
updateHUD();
loop();
