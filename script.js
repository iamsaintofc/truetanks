(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const minimap = document.getElementById('minimap');
  const mctx = minimap.getContext('2d');
  const overlay = document.getElementById('overlay');

  let W, H;
  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  let game = null;
  const keys = {};
  const mouse = { x: W / 2, y: H / 2, down: false };

  window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  canvas.addEventListener('mousemove', e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  });
  canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
  window.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // ==================== ТАНК ====================
  class Tank {
    constructor(x, y, angle, isPlayer) {
      this.x = x;
      this.y = y;
      this.angle = angle;
      this.turretAngle = angle;
      this.isPlayer = isPlayer;
      this.width = 42;
      this.length = 56;
      this.speed = 0;
      this.maxSpeed = isPlayer ? 2.6 : 1.5;
      this.rotSpeed = isPlayer ? 0.045 : 0.03;
      this.hp = isPlayer ? 100 : 40;
      this.maxHp = this.hp;
      this.cooldown = 0;
      this.reloadTime = isPlayer ? 1.0 : 1.8;
      this.alive = true;
      this.color = isPlayer ? '#4a9b4a' : '#b0463a';
      this.turretColor = isPlayer ? '#5cb85c' : '#c0392b';
      this.turretRotSpeed = isPlayer ? 0.09 : 0.05;
      this.trackPhase = 0;
      this.hitFlash = 0;
      this.recoil = 0;
    }

    update(dt, player, tanks, bullets, particles) {
      if (!this.alive) return;

      if (this.isPlayer) {
        let moveDir = 0;
        if (keys['w'] || keys['arrowup']) moveDir = 1;
        if (keys['s'] || keys['arrowdown']) moveDir = -1;
        let turnDir = 0;
        if (keys['a'] || keys['arrowleft']) turnDir = -1;
        if (keys['d'] || keys['arrowright']) turnDir = 1;

        this.angle += turnDir * this.rotSpeed * dt;

        const targetSpeed = moveDir * this.maxSpeed;
        this.speed += (targetSpeed - this.speed) * 0.15 * dt;
        if (Math.abs(this.speed) < 0.01) this.speed = 0;

        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
        this.trackPhase += this.speed * dt * 0.15;

        const worldMouseX = mouse.x + game.camera.x;
        const worldMouseY = mouse.y + game.camera.y;
        const targetAngle = Math.atan2(worldMouseY - this.y, worldMouseX - this.x);
        let diff = targetAngle - this.turretAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.turretAngle += diff * Math.min(1, 0.15 * dt);

        if (mouse.down && this.cooldown <= 0) {
          this.fire(bullets, particles);
          this.cooldown = this.reloadTime;
        }
      } else if (player && player.alive) {
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const dist = Math.hypot(dx, dy);
        const targetAngle = Math.atan2(dy, dx);

        let diff = targetAngle - this.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.angle += Math.sign(diff) * Math.min(Math.abs(diff), this.rotSpeed * dt);

        let desiredSpeed = 0;
        if (dist > 280) desiredSpeed = this.maxSpeed;
        else if (dist < 180) desiredSpeed = -this.maxSpeed * 0.7;
        else desiredSpeed = this.maxSpeed * 0.3;

        this.speed += (desiredSpeed - this.speed) * 0.1 * dt;
        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
        this.trackPhase += this.speed * dt * 0.15;

        let tdiff = targetAngle - this.turretAngle;
        while (tdiff > Math.PI) tdiff -= Math.PI * 2;
        while (tdiff < -Math.PI) tdiff += Math.PI * 2;
        this.turretAngle += tdiff * Math.min(1, this.turretRotSpeed * dt);

        if (dist < 500 && Math.abs(tdiff) < 0.15 && this.cooldown <= 0 &&
            hasLineOfSight(this, player, tanks)) {
          this.fire(bullets, particles);
          this.cooldown = this.reloadTime + Math.random() * 0.5;
        }
      }

      if (this.cooldown > 0) this.cooldown -= dt / 60;
      if (this.hitFlash > 0) this.hitFlash -= dt / 60;
      if (this.recoil > 0) this.recoil -= dt / 60;

      const margin = 30;
      this.x = Math.max(margin, Math.min(game.worldW - margin, this.x));
      this.y = Math.max(margin, Math.min(game.worldH - margin, this.y));

      for (const t of tanks) {
        if (t === this || !t.alive) continue;
        const ddx = this.x - t.x;
        const ddy = this.y - t.y;
        const d = Math.hypot(ddx, ddy);
        const minD = 44;
        if (d < minD && d > 0.01) {
          const push = (minD - d) / 2;
          this.x += (ddx / d) * push;
          this.y += (ddy / d) * push;
        }
      }
    }

    fire(bullets, particles) {
      const offset = 32;
      const bx = this.x + Math.cos(this.turretAngle) * offset;
      const by = this.y + Math.sin(this.turretAngle) * offset;
      const ang = this.turretAngle + (Math.random() - 0.5) * 0.04;

      bullets.push({
        x: bx, y: by,
        vx: Math.cos(ang) * 11,
        vy: Math.sin(ang) * 11,
        angle: ang,
        owner: this,
        life: 3,
        damage: this.isPlayer ? 34 : 18,
        alive: true
      });
      this.recoil = 1;

      for (let i = 0; i < 6; i++) {
        const a = ang + (Math.random() - 0.5) * 1.2;
        particles.push({
          x: bx, y: by,
          vx: Math.cos(a) * (1 + Math.random() * 3),
          vy: Math.sin(a) * (1 + Math.random() * 3),
          life: 0.25, maxLife: 0.25,
          size: 3 + Math.random() * 3,
          color: '#ffcc33'
        });
      }
    }

    takeDamage(dmg, particles) {
      this.hp -= dmg;
      this.hitFlash = 1;

      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        particles.push({
          x: this.x, y: this.y,
          vx: Math.cos(a) * (1 + Math.random() * 3),
          vy: Math.sin(a) * (1 + Math.random() * 3),
          life: 0.5, maxLife: 0.5,
          size: 2 + Math.random() * 3,
          color: Math.random() < 0.5 ? '#f39c12' : '#c0392b'
        });
      }

      if (this.hp <= 0) {
        this.alive = false;
        this.hp = 0;
        for (let i = 0; i < 25; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 2 + Math.random() * 6;
          particles.push({
            x: this.x, y: this.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 1.0 + Math.random() * 0.8, maxLife: 1.8,
            size: 4 + Math.random() * 8,
            color: i % 3 === 0 ? '#f1c40f' : (i % 3 === 1 ? '#e67e22' : '#c0392b')
          });
        }
      }
    }

    draw(ctx) {
      if (!this.alive) return;
      ctx.save();
      ctx.translate(this.x, this.y);

      // тень
      ctx.save();
      ctx.rotate(this.angle);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      roundRect(ctx, -this.length / 2 + 3, -this.width / 2 + 3, this.length, this.width, 8);
      ctx.fill();
      ctx.restore();

      // корпус
      ctx.save();
      ctx.rotate(this.angle);
      ctx.fillStyle = '#222';
      ctx.fillRect(-this.length / 2 - 2, -this.width / 2, this.length + 4, 8);
      ctx.fillRect(-this.length / 2 - 2, this.width / 2 - 8, this.length + 4, 8);

      ctx.fillStyle = '#111';
      const phase = ((this.trackPhase % 1) + 1) % 1;
      for (let i = -this.length / 2; i < this.length / 2; i += 8) {
        const xoff = ((i + phase * 8) % this.length);
        ctx.fillRect(xoff - this.length / 2 - 2, -this.width / 2, 2, 8);
        ctx.fillRect(xoff - this.length / 2 - 2, this.width / 2 - 8, 2, 8);
      }

      const bodyColor = this.hitFlash > 0 ? '#fff' : this.color;
      ctx.fillStyle = bodyColor;
      roundRect(ctx, -this.length / 2, -this.width / 2 + 8, this.length, this.width - 16, 5);
      ctx.fill();

      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(-this.length / 2 + 8, -this.width / 2 + 12, this.length - 16, 3);
      ctx.fillRect(-this.length / 2 + 8, this.width / 2 - 15, this.length - 16, 3);

      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(-this.length / 2 + 4, -this.width / 2 + 10, this.length - 8, 4);
      ctx.restore();

      // башня
      ctx.save();
      const recoilOffset = this.recoil > 0 ? -this.recoil * 4 : 0;
      ctx.rotate(this.turretAngle);

      ctx.fillStyle = '#2c3e50';
      ctx.fillRect(10 + recoilOffset, -4, 34, 8);

      ctx.fillStyle = '#1a252f';
      ctx.fillRect(40 + recoilOffset, -5, 6, 10);

      const turretColor = this.hitFlash > 0 ? '#fff' : this.turretColor;
      ctx.fillStyle = turretColor;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.arc(-4, -4, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(-4, -6, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();

      // HP бар
      const barW = 44, barH = 5;
      const bx = this.x - barW / 2;
      const by = this.y - 42;

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

      ctx.fillStyle = this.isPlayer ? '#2ecc71' : '#e74c3c';
      ctx.fillRect(bx, by, barW * (this.hp / this.maxHp), barH);

      if (!this.isPlayer) {
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y - 52);
        ctx.lineTo(this.x - 6, this.y - 60);
        ctx.lineTo(this.x + 6, this.y - 60);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // ==================== УТИЛИТЫ ====================
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function hasLineOfSight(a, b, tanks) {
    for (const t of tanks) {
      if (t === a || t === b || !t.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const tdx = t.x - a.x, tdy = t.y - a.y;
      const proj = (tdx * dx + tdy * dy) / len;
      if (proj < 20 || proj > len - 20) continue;
      const perp = Math.abs(tdx * dy - tdy * dx) / len;
      if (perp < 25) return false;
    }
    return true;
  }

  function spawnEnemy(tanks, obstacles, worldW, worldH) {
    const player = tanks[0];
    let ex, ey, valid;
    let tries = 0;

    do {
      ex = 100 + Math.random() * (worldW - 200);
      ey = 100 + Math.random() * (worldH - 200);
      valid = Math.hypot(ex - player.x, ey - player.y) > 400;

      if (valid) {
        for (const o of obstacles) {
          if (Math.hypot(ex - o.x, ey - o.y) < 100) {
            valid = false;
            break;
          }
        }
      }
      tries++;
    } while (!valid && tries < 30);

    if (!valid) { ex = 200; ey = 200; }

    const enemy = new Tank(ex, ey, Math.random() * Math.PI * 2, false);
    const difficulty = Math.min(1, (game ? game.kills : 0) * 0.1);
    enemy.maxHp = Math.round(35 + difficulty * 25);
    enemy.hp = enemy.maxHp;
    enemy.maxSpeed = 1.3 + difficulty * 0.5;
    enemy.reloadTime = 1.9 - difficulty * 0.5;
    tanks.push(enemy);
  }

  // ==================== ИНИЦИАЛИЗАЦИЯ ====================
  function initGame() {
    const worldW = 2400;
    const worldH = 2400;

    const player = new Tank(worldW / 2, worldH / 2, 0, true);
    const tanks = [player];
    const bullets = [];
    const particles = [];
    const obstacles = [];

    for (let i = 0; i < 18; i++) {
      let ox, oy, valid;
      let tries = 0;

      do {
        ox = 200 + Math.random() * (worldW - 400);
        oy = 200 + Math.random() * (worldH - 400);
        valid = Math.hypot(ox - player.x, oy - player.y) > 250;

        if (valid) {
          for (const o of obstacles) {
            if (Math.hypot(ox - o.x, oy - o.y) < 180) {
              valid = false;
              break;
            }
          }
        }
        tries++;
      } while (!valid && tries < 50);

      obstacles.push({
        x: ox, y: oy,
        w: 60 + Math.random() * 50,
        h: 60 + Math.random() * 50,
        type: Math.random() < 0.5 ? 'building' : 'rock'
      });
    }

    game = {
      worldW, worldH,
      player, tanks, bullets, particles, obstacles,
      camera: { x: 0, y: 0 },
      score: 0,
      kills: 0,
      running: true,
      time: 0,
      gameOver: false,
      spawnTimer: 0
    };

    for (let i = 0; i < 5; i++) {
      spawnEnemy(tanks, obstacles, worldW, worldH);
    }

    game.camera.x = Math.max(0, Math.min(worldW - W, player.x - W / 2));
    game.camera.y = Math.max(0, Math.min(worldH - H, player.y - H / 2));
  }

  // ==================== ОБНОВЛЕНИЕ ====================
  function update(dt) {
    if (!game || !game.running) return;

    game.time += dt / 60;

    for (const t of game.tanks) {
      t.update(dt, game.player, game.tanks, game.bullets, game.particles);
    }

    for (const b of game.bullets) {
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt / 60;

      if (b.x < 0 || b.x > game.worldW || b.y < 0 || b.y > game.worldH) {
        b.alive = false;
        continue;
      }
      if (b.life <= 0) {
        b.alive = false;
        continue;
      }

      let hitObstacle = false;
      for (const o of game.obstacles) {
        if (b.x > o.x - o.w / 2 && b.x < o.x + o.w / 2 &&
            b.y > o.y - o.h / 2 && b.y < o.y + o.h / 2) {
          hitObstacle = true;
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * Math.PI * 2;
            game.particles.push({
              x: b.x, y: b.y,
              vx: Math.cos(a) * (1 + Math.random() * 2),
              vy: Math.sin(a) * (1 + Math.random() * 2),
              life: 0.3, maxLife: 0.3,
              size: 2 + Math.random() * 2,
              color: '#ecf0f1'
            });
          }
          break;
        }
      }
      if (hitObstacle) {
        b.alive = false;
        continue;
      }

      for (const t of game.tanks) {
        if (!t.alive || t === b.owner) continue;
        if (Math.hypot(b.x - t.x, b.y - t.y) < 32) {
          t.takeDamage(b.damage, game.particles);
          b.alive = false;
          if (b.owner === game.player) game.score += 10;
          if (!t.alive && b.owner === game.player) {
            game.score += 100;
            game.kills++;
            document.getElementById('killsNum').textContent = game.kills;
            document.getElementById('scoreNum').textContent = game.score;
          }
          break;
        }
      }
    }

    game.bullets = game.bullets.filter(b => b.alive);
    game.tanks = game.tanks.filter(t => t.alive || t === game.player);

    for (const p of game.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= dt / 60;
    }
    game.particles = game.particles.filter(p => p.life > 0);

    game.spawnTimer += dt / 60;
    const enemiesAlive = game.tanks.filter(t => !t.isPlayer && t.alive).length;
    if (enemiesAlive < 5 && game.spawnTimer > 3 && game.player.alive) {
      spawnEnemy(game.tanks, game.obstacles, game.worldW, game.worldH);
      game.spawnTimer = 0;
    }

    if (game.player.alive) {
      const targetX = game.player.x - W / 2;
      const targetY = game.player.y - H / 2;
      game.camera.x += (targetX - game.camera.x) * Math.min(1, 0.08 * dt);
      game.camera.y += (targetY - game.camera.y) * Math.min(1, 0.08 * dt);
      game.camera.x = Math.max(0, Math.min(game.worldW - W, game.camera.x));
      game.camera.y = Math.max(0, Math.min(game.worldH - H, game.camera.y));
    }

    if (!game.player.alive && !game.gameOver) {
      game.gameOver = true;
      game.running = false;
      showGameOver();
    }

    document.getElementById('hpFill').style.width =
      Math.max(0, (game.player.hp / game.player.maxHp) * 100) + '%';
    const reloadProgress = 1 - Math.max(0, game.player.cooldown / game.player.reloadTime);
    document.getElementById('reloadFill').style.width = (reloadProgress * 100) + '%';
  }

  // ==================== ОТРИСОВКА ====================
  function draw() {
    ctx.fillStyle = '#2c3e2e';
    ctx.fillRect(0, 0, W, H);

    if (!game) return;

    ctx.save();
    ctx.translate(-game.camera.x, -game.camera.y);

    const gridSize = 100;
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;

    const startX = Math.floor(game.camera.x / gridSize) * gridSize;
    const startY = Math.floor(game.camera.y / gridSize) * gridSize;

    for (let x = startX; x < game.camera.x + W + gridSize; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, game.camera.y);
      ctx.lineTo(x, game.camera.y + H);
      ctx.stroke();
    }
    for (let y = startY; y < game.camera.y + H + gridSize; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(game.camera.x, y);
      ctx.lineTo(game.camera.x + W, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 30; i++) {
      const px = (i * 137) % game.worldW;
      const py = (i * 219) % game.worldH;
      ctx.beginPath();
      ctx.arc(px, py, 30 + (i % 5) * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#555';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, game.worldW, game.worldH);

    for (const o of game.obstacles) {
      ctx.save();
      ctx.translate(o.x, o.y);

      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-o.w / 2 + 4, -o.h / 2 + 4, o.w, o.h);

      if (o.type === 'building') {
        ctx.fillStyle = '#5d4e37';
        ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);

        ctx.fillStyle = '#4a3d2a';
        ctx.fillRect(-o.w / 2, -o.h / 2, o.w, 8);

        ctx.fillStyle = 'rgba(255,220,100,0.4)';
        for (let i = 0; i < 2; i++) {
          for (let j = 0; j < 2; j++) {
            ctx.fillRect(
              -o.w / 2 + 10 + i * (o.w / 2 - 5),
              -o.h / 2 + 15 + j * (o.h / 2 - 5),
              12, 12
            );
          }
        }

        ctx.strokeStyle = '#3a2f1f';
        ctx.lineWidth = 2;
        ctx.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
      } else {
        ctx.fillStyle = '#5a5a5a';
        ctx.beginPath();
        ctx.moveTo(-o.w / 2 + 10, -o.h / 2);
        ctx.lineTo(o.w / 2 - 8, -o.h / 2 + 5);
        ctx.lineTo(o.w / 2, o.h / 2 - 8);
        ctx.lineTo(o.w / 2 - 12, o.h / 2);
        ctx.lineTo(-o.w / 2 + 5, o.h / 2 - 5);
        ctx.lineTo(-o.w / 2, -o.h / 2 + 12);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#3a3a3a';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.arc(-o.w / 4, -o.h / 4, o.w / 5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    for (const t of game.tanks) t.draw(ctx);

    for (const b of game.bullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      ctx.fillStyle = 'rgba(255,220,100,0.9)';
      ctx.fillRect(-14, -2, 14, 4);

      ctx.fillStyle = '#fff8c4';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,200,50,0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    for (const p of game.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.life / p.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // Прицел
    if (game.player.alive) {
      ctx.save();
      ctx.strokeStyle = '#f1c40f';
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(mouse.x - 18, mouse.y);
      ctx.lineTo(mouse.x - 6, mouse.y);
      ctx.moveTo(mouse.x + 6, mouse.y);
      ctx.lineTo(mouse.x + 18, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - 18);
      ctx.lineTo(mouse.x, mouse.y - 6);
      ctx.moveTo(mouse.x, mouse.y + 6);
      ctx.lineTo(mouse.x, mouse.y + 18);
      ctx.stroke();

      ctx.fillStyle = '#f1c40f';
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawMinimap();
  }

  function drawMinimap() {
    const mw = minimap.width;
    const mh = minimap.height;

    mctx.fillStyle = '#1a1a1a';
    mctx.fillRect(0, 0, mw, mh);

    const scaleX = mw / game.worldW;
    const scaleY = mh / game.worldH;

    mctx.fillStyle = '#444';
    for (const o of game.obstacles) {
      mctx.fillRect(o.x * scaleX - 2, o.y * scaleY - 2, 5, 5);
    }

    for (const t of game.tanks) {
      if (!t.alive || t.isPlayer) continue;
      mctx.fillStyle = '#e74c3c';
      mctx.beginPath();
      mctx.arc(t.x * scaleX, t.y * scaleY, 3, 0, Math.PI * 2);
      mctx.fill();
    }

    if (game.player.alive) {
      mctx.fillStyle = '#2ecc71';
      mctx.beginPath();
      mctx.arc(game.player.x * scaleX, game.player.y * scaleY, 4, 0, Math.PI * 2);
      mctx.fill();

      mctx.strokeStyle = '#2ecc71';
      mctx.lineWidth = 2;
      mctx.beginPath();
      mctx.moveTo(game.player.x * scaleX, game.player.y * scaleY);
      mctx.lineTo(
        (game.player.x + Math.cos(game.player.angle) * 40) * scaleX,
        (game.player.y + Math.sin(game.player.angle) * 40) * scaleY
      );
      mctx.stroke();
    }

    mctx.strokeStyle = 'rgba(255,255,255,0.3)';
    mctx.lineWidth = 1;
    mctx.strokeRect(
      game.camera.x * scaleX,
      game.camera.y * scaleY,
      W * scaleX,
      H * scaleY
    );
  }

  // ==================== ЦИКЛ ====================
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(2, (now - lastTime) / 16.666);
    lastTime = now;

    try {
      if (game && game.running) update(dt);
      draw();
    } catch (e) {
      console.error('Ошибка в игровом цикле:', e);
    }

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ==================== UI ====================
  function showGameOver() {
    overlay.style.display = 'flex';
    overlay.innerHTML = `
      <h1>💥 ТАНК УНИЧТОЖЕН</h1>
      <p style="font-size:22px;color:#f1c40f;">Счёт: ${game.score}</p>
      <p>Уничтожено врагов: ${game.kills}</p>
      <button id="restartBtn">ИГРАТЬ СНОВА</button>
    `;

    document.getElementById('restartBtn').onclick = () => {
      overlay.style.display = 'none';
      document.getElementById('scoreNum').textContent = '0';
      document.getElementById('killsNum').textContent = '0';
      initGame();
    };
  }

  document.getElementById('startBtn').onclick = () => {
    overlay.style.display = 'none';
    document.getElementById('scoreNum').textContent = '0';
    document.getElementById('killsNum').textContent = '0';
    initGame();
  };
})();
