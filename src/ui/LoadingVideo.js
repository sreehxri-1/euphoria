/**
 * Procedural 60fps "Avengers: Doomsday x Way to Latveria" Theme Motion Video
 * rendered on the loading screen canvas.
 */
export class LoadingVideo {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.running = true;
    this.t = 0;
    this.sparks = Array.from({ length: 65 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.06,
      vy: -0.08 - Math.random() * 0.16,
      size: 1 + Math.random() * 2.5,
      gold: Math.random() > 0.55,
    }));
    this._loop = this._loop.bind(this);
    this._last = performance.now();
    requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this._last) * 0.001);
    this._last = now;
    this.t += dt;
    this._draw(dt);
    requestAnimationFrame(this._loop);
  }

  _draw(dt) {
    const c = this.canvas;
    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(c.clientWidth * dpr);
    const h = Math.floor(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    if (w === 0 || h === 0) return;

    const cx = w * 0.5;
    const cy = h * 0.44;
    const minDim = Math.min(w, h);

    // Deep cosmic Doomsday emerald/crimson backdrop
    const bg = ctx.createRadialGradient(cx, cy, minDim * 0.03, cx, cy, minDim * 0.85);
    bg.addColorStop(0, "#0e3b28");
    bg.addColorStop(0.42, "#071812");
    bg.addColorStop(0.75, "#0d060a");
    bg.addColorStop(1, "#020403");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Rising sparks
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < -0.05) {
        s.y = 1.05;
        s.x = Math.random();
      }
      ctx.fillStyle = s.gold ? "rgba(240, 194, 80, 0.72)" : "rgba(22, 245, 136, 0.78)";
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.size * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotating Doomsday / Latveria Eclipse Rings
    ctx.save();
    ctx.translate(cx, cy);
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const rad = minDim * (0.19 + rIdx * 0.065);
      ctx.save();
      ctx.rotate(this.t * (rIdx % 2 === 0 ? 0.45 : -0.62) + rIdx);
      ctx.strokeStyle = rIdx === 1 ? "rgba(240, 194, 80, 0.65)" : "rgba(22, 245, 136, 0.65)";
      ctx.lineWidth = (2.5 - rIdx * 0.4) * dpr;
      ctx.setLineDash([rad * 0.28, rad * 0.12]);
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Stylized Avengers-Doomsday "A" Emblem inside Emerald Eclipse
    const pulse = 1 + 0.04 * Math.sin(this.t * 4.5);
    ctx.scale(pulse, pulse);
    const rEmb = minDim * 0.14;
    ctx.strokeStyle = "#e6b84c";
    ctx.lineWidth = 4.2 * dpr;
    ctx.shadowColor = "#16f588";
    ctx.shadowBlur = 22 * dpr;
    ctx.beginPath();
    ctx.arc(0, 0, rEmb, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#22f593";
    ctx.lineWidth = 5.0 * dpr;
    ctx.beginPath();
    ctx.moveTo(-rEmb * 0.48, rEmb * 0.62);
    ctx.lineTo(0.05 * rEmb, -rEmb * 0.78);
    ctx.lineTo(rEmb * 0.46, rEmb * 0.62);
    ctx.moveTo(-rEmb * 0.34, rEmb * 0.16);
    ctx.lineTo(rEmb * 0.56, rEmb * 0.16);
    ctx.stroke();
    ctx.restore();

    // Cinematic Title Sequence cycling during load
    const phase = Math.floor(this.t / 1.15) % 3;
    const titles = ["AVENGERS: DOOMSDAY", "WAY TO LATVERIA", "EUPHORIA AWAKENS"];
    const subs = [
      "MULTIVERSE INCURSION DETECTED",
      "A KINGDOM RISES FROM THE EARTH",
      "RCSS COMPUTER SCIENCE DEPARTMENT",
    ];
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2f7f4";
    ctx.font = `900 ${Math.round(minDim * 0.048)}px "Segoe UI", system-ui, sans-serif`;
    ctx.shadowColor = "rgba(22, 245, 136, 0.75)";
    ctx.shadowBlur = 18 * dpr;
    ctx.fillText(titles[phase], cx, cy + minDim * 0.32);

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#e6b84c";
    ctx.font = `700 ${Math.round(minDim * 0.020)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(subs[phase], cx, cy + minDim * 0.37);
    ctx.restore();
  }
}
