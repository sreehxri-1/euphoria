/**
 * Cinematic AI-Art Motion Intro Video for Loading Screen:
 * Showcases the Latverian Mountain Citadel, the Latverian Sovereign Monarch Character,
 * and the Ancient Emerald Astrolabe Core with Ken Burns motion, mist, sparks, and captions.
 * (No Doomsday branding on the loading screen.)
 */
export class LoadingVideo {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.running = true;
    this.t = 0;

    this.slides = [
      {
        src: "./assets/intro/citadel.jpg",
        title: "A FORGOTTEN REALM BEYOND THE PEAKS",
        sub: "THE ANCIENT CITADEL OF LATVERIA",
        zoomFrom: 1.0,
        zoomTo: 1.16,
        panX: 0.02,
      },
      {
        src: "./assets/intro/monarch.jpg",
        title: "THE SOVEREIGN MONARCH AWAKENS",
        sub: "GUARDIAN OF THE EMERALD SANCTUM",
        zoomFrom: 1.12,
        zoomTo: 1.0,
        panX: -0.02,
      },
      {
        src: "./assets/intro/core.jpg",
        title: "EUPHORIA — WAY TO LATVERIA",
        sub: "COMPUTER SCIENCE DEPT • RAJAGIRI COLLEGE OF SOCIAL SCIENCES",
        zoomFrom: 1.02,
        zoomTo: 1.18,
        panX: 0.0,
      },
    ];

    this.images = this.slides.map((s) => {
      const img = new Image();
      img.src = s.src;
      return img;
    });

    this.sparks = Array.from({ length: 55 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.04,
      vy: -0.06 - Math.random() * 0.14,
      size: 1.0 + Math.random() * 2.2,
      gold: Math.random() > 0.5,
    }));

    this._last = performance.now();
    this._loop = this._loop.bind(this);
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

  _drawSlide(img, slide, u, alpha, w, h) {
    if (!img.complete || img.naturalWidth === 0 || alpha <= 0.01) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;

    const zoom = slide.zoomFrom + (slide.zoomTo - slide.zoomFrom) * u;
    const baseScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
    const dw = img.naturalWidth * baseScale;
    const dh = img.naturalHeight * baseScale;
    const dx = (w - dw) * 0.5 + slide.panX * w * (u - 0.5);
    const dy = (h - dh) * 0.5;

    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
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

    ctx.fillStyle = "#020504";
    ctx.fillRect(0, 0, w, h);

    const slideDur = 2.6;
    const fadeDur = 0.65;
    const totalCycle = slideDur * this.slides.length;
    const ct = this.t % totalCycle;
    const idx = Math.floor(ct / slideDur);
    const localT = ct - idx * slideDur;
    const u = localT / slideDur;
    const nextIdx = (idx + 1) % this.slides.length;

    let alphaCurr = 1.0;
    let alphaNext = 0.0;
    if (localT > slideDur - fadeDur) {
      alphaNext = (localT - (slideDur - fadeDur)) / fadeDur;
      alphaCurr = 1.0 - alphaNext;
    }

    this._drawSlide(this.images[idx], this.slides[idx], u, alphaCurr, w, h);
    if (alphaNext > 0) {
      this._drawSlide(this.images[nextIdx], this.slides[nextIdx], 0.0, alphaNext, w, h);
    }

    // Moody emerald/dark vignette & cinematic letterbox bars
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(4, 24, 14, 0.12)");
    vig.addColorStop(1, "rgba(2, 5, 4, 0.88)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Floating emerald & gold sparks
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < -0.05) {
        s.y = 1.05;
        s.x = Math.random();
      }
      ctx.fillStyle = s.gold ? "rgba(240, 194, 80, 0.72)" : "rgba(22, 245, 136, 0.82)";
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.size * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cinema top & bottom bars
    const barH = Math.round(h * 0.08);
    ctx.fillStyle = "rgba(2, 4, 3, 0.92)";
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH * 1.45, w, barH * 1.45);

    // Story captions
    const activeSlide = alphaNext > 0.5 ? this.slides[nextIdx] : this.slides[idx];
    const minDim = Math.min(w, h);
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2f7f4";
    ctx.font = `900 ${Math.round(minDim * 0.042)}px "Segoe UI", system-ui, sans-serif`;
    ctx.shadowColor = "rgba(22, 245, 136, 0.8)";
    ctx.shadowBlur = 16 * dpr;
    ctx.fillText(activeSlide.title, w * 0.5, h - barH * 1.95);

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#e6b84c";
    ctx.font = `700 ${Math.round(minDim * 0.019)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(activeSlide.sub, w * 0.5, h - barH * 1.62);
    ctx.restore();
  }
}
