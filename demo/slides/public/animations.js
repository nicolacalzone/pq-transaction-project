// The deck's animation engine.
//
// Five canvas scenes, one per part, drawn in the deck's light palette. They run
// on the 1440×810 stage and stay inside each slide's visual column. The break
// scene is driven by the real Factor / Send buttons, so the animation and the
// OBP result describe the same event.

const PAPER = '#f6f5f1';
const INK = '#141414';
const MUTED = '#6d6c66';
const LINE = '#ddd9d0';
const ACCENT = '#1f4bff';
const RED = '#d0453a';
const GOLD = '#b8791a';
const GREEN = '#1f8a4c';
const TAU = Math.PI * 2;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif';

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const lerp = (from, to, t) => from + (to - from) * t;
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const pulse = (t, speed = 1) => 0.5 + 0.5 * Math.sin(t * speed);

function text(ctx, value, x, y, options = {}) {
  const { size = 16, color = INK, weight = 500, align = 'center', mono = false, alpha = 1 } = options;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${size}px ${mono ? MONO : SANS}`;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function circle(ctx, x, y, radius, options = {}) {
  const { fill = null, stroke = null, width = 1, glow = null, alpha = 1 } = options;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

function ring(ctx, x, y, radius, color, width = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2, color, width = 1, alpha = 1, dash = null) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function token(ctx, x, y, width, height, label, options = {}) {
  const { stroke = LINE, fill = PAPER, color = INK, size = 14, alpha = 1 } = options;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRect(ctx, x, y, width, height, 8);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = alpha;
  text(ctx, label, x + width / 2, y + height / 2, { size, color, mono: true });
  ctx.restore();
}

function keyGlyph(ctx, x, y, color, scale = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-14, 0, 10, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(24, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(14, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(20, 5);
  ctx.stroke();
  ctx.restore();
}

function burst(ctx, x, y, progress, color, count = 18, distance = 70) {
  if (progress <= 0 || progress >= 1) return;
  const fade = 1 - progress;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * TAU + progress * 0.8;
    const spread = 0.55 + (0.45 * ((index * 37) % 100)) / 100;
    const radius = distance * easeOut(progress) * spread;
    circle(ctx, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 1.8, {
      fill: color,
      alpha: fade * 0.75,
    });
  }
}

class Scene {
  constructor(slide, selector, render) {
    this.slide = slide;
    this.selector = selector;
    this.render = render;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'scene';
    this.canvas.width = 1440 * DPR;
    this.canvas.height = 810 * DPR;
    this.canvas.style.width = '1440px';
    this.canvas.style.height = '810px';
    slide.prepend(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.scale(DPR, DPR);
    this.running = false;
    this.time = 0;
    this.last = 0;
    this.box = null;
    this.frame = this.frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.time = 0;
    this.last = performance.now();
    this.box = this.measure();
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
  }

  measure() {
    if (!this.selector) return null;
    const visual = this.slide.querySelector(this.selector);
    if (!visual) return null;
    const slideRect = this.slide.getBoundingClientRect();
    const rect = visual.getBoundingClientRect();
    const scale = slideRect.width / 1440 || 1;
    return {
      x: (rect.left - slideRect.left) / scale,
      y: (rect.top - slideRect.top) / scale,
      w: rect.width / scale,
      h: rect.height / scale,
    };
  }

  frame(now) {
    if (!this.running) return;
    const delta = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += delta;
    this.ctx.clearRect(0, 0, 1440, 810);
    this.render(this.ctx, this.time, delta);
    requestAnimationFrame(this.frame);
  }
}

// Part 1 — the payment rail. Particles travel You → Store → Bank, behind the
// three labels, so the flow row itself becomes the animation.
class FlowScene extends Scene {
  constructor(slide) {
    super(slide, null, (ctx, time) => this.draw(ctx, time));
    this.nodes = [];
  }

  start() {
    super.start();
    const slideRect = this.slide.getBoundingClientRect();
    const scale = slideRect.width / 1440 || 1;
    this.nodes = [...this.slide.querySelectorAll('.flow > div')].map((element) => {
      const rect = element.getBoundingClientRect();
      const who = element.querySelector('.who').getBoundingClientRect();
      return {
        x: (rect.left + rect.width / 2 - slideRect.left) / scale,
        y: (who.top + who.height / 2 - slideRect.top) / scale,
      };
    });
  }

  draw(ctx, time) {
    if (this.nodes.length < 3) return;
    const [first, second, third] = this.nodes;

    line(ctx, first.x, first.y, third.x, third.y, LINE, 1, 0.9);
    for (const node of this.nodes) {
      circle(ctx, node.x, node.y, 3, { fill: INK });
      ring(ctx, node.x, node.y, 7 + 5 * pulse(time * 2), ACCENT, 1, 0.1);
    }

    const cycle = 4.2;
    const phase = (time % cycle) / cycle;
    for (let index = 0; index < 9; index += 1) {
      const progress = (phase + index / 9) % 1;
      const position = this.travel(progress, first, second, third);
      const fade = Math.sin(progress * Math.PI);
      for (let trail = 1; trail <= 3; trail += 1) {
        const trailProgress = (progress - trail * 0.012 + 1) % 1;
        const trailPosition = this.travel(trailProgress, first, second, third);
        circle(ctx, trailPosition.x, trailPosition.y, 2.4, {
          fill: ACCENT,
          alpha: 0.16 * (1 - trail / 4),
        });
      }
      circle(ctx, position.x, position.y, 3, { fill: ACCENT, glow: ACCENT, alpha: 0.85 * fade + 0.15 });
      circle(ctx, position.x, position.y, 9, { stroke: ACCENT, width: 1, alpha: 0.14 * fade });
    }

    const settle = clamp01((phase - 0.55) / 0.4);
    text(ctx, '€250', third.x, third.y - 26, {
      size: 13,
      color: ACCENT,
      mono: true,
      alpha: settle,
    });
  }

  travel(progress, first, second, third) {
    if (progress < 0.45) {
      const t = ease(progress / 0.45);
      return { x: lerp(first.x, second.x, t), y: lerp(first.y, second.y, t) };
    }
    if (progress < 0.55) return { x: second.x, y: second.y };
    if (progress < 0.95) {
      const t = ease((progress - 0.55) / 0.4);
      return { x: lerp(second.x, third.x, t), y: lerp(second.y, third.y, t) };
    }
    return { x: third.x, y: third.y };
  }
}

// Part 2 — the seal. p and q drift in, merge into n, a key pair separates, a
// token is signed, then verified.
class SealScene extends Scene {
  constructor(slide) {
    super(slide, '#seal-visual', (ctx, time) => this.draw(ctx, time));
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const cycle = 8.4;
    const t = time % cycle;

    const appear = ease(clamp01(t / 1.2));
    const merge = ease(clamp01((t - 1.2) / 1.0));
    const keys = ease(clamp01((t - 2.2) / 1.0));
    const tokenIn = ease(clamp01((t - 3.2) / 0.8));
    const sign = ease(clamp01((t - 4.2) / 1.0));
    const verify = ease(clamp01((t - 5.6) / 1.2));
    const fade = t > 7.6 ? 1 - ease(clamp01((t - 7.6) / 0.8)) : 1;

    ctx.save();
    ctx.globalAlpha = fade;

    const modulusX = cx;
    const modulusY = cy - 42;

    // p and q
    const pX = lerp(cx - 150, modulusX, merge);
    const qX = lerp(cx + 150, modulusX, merge);
    const primeAlpha = appear * (1 - merge);
    circle(ctx, pX, modulusY, 34, { stroke: INK, width: 1.4, fill: PAPER, alpha: primeAlpha });
    text(ctx, 'p', pX, modulusY, { size: 22, mono: true, weight: 600, color: INK, alpha: primeAlpha });
    circle(ctx, qX, modulusY, 34, { stroke: INK, width: 1.4, fill: PAPER, alpha: primeAlpha });
    text(ctx, 'q', qX, modulusY, { size: 22, mono: true, weight: 600, color: INK, alpha: primeAlpha });

    // n
    if (merge > 0) {
      const radius = 26 + 22 * merge;
      circle(ctx, modulusX, modulusY, radius, { stroke: ACCENT, width: 1.6, fill: PAPER, alpha: merge });
      text(ctx, 'n', modulusX, modulusY, { size: 26 + 6 * merge, mono: true, weight: 600, color: ACCENT, alpha: merge });
      ring(ctx, modulusX, modulusY, radius + 10 + 18 * pulse(time * 2), ACCENT, 1, 0.12 * merge);
    }
    burst(ctx, modulusX, modulusY, clamp01((t - 2.0) / 0.8), ACCENT, 20, 80);

    // key pair
    const privateX = cx - 120;
    const publicX = cx + 120;
    const keyY = cy + 58;
    keyGlyph(ctx, privateX, keyY, INK, 1, keys);
    keyGlyph(ctx, publicX, keyY, ACCENT, 1, keys);
    text(ctx, 'private key', privateX, keyY + 30, { size: 12, color: MUTED, alpha: keys });
    text(ctx, 'public key', publicX, keyY + 30, { size: 12, color: MUTED, alpha: keys });

    // token + seal
    const tokenX = cx - 74;
    const tokenY = cy + 122;
    token(ctx, tokenX, tokenY, 148, 34, 'pay €250', { alpha: tokenIn });
    if (sign > 0) {
      line(ctx, privateX + 24, keyY + 6, tokenX + 74, tokenY, INK, 1, 0.5 * sign);
      circle(ctx, tokenX + 74, tokenY + 17, 10 + 6 * sign, {
        stroke: ACCENT,
        width: 1.5,
        alpha: sign,
      });
      text(ctx, 'signed', tokenX + 74, tokenY + 17, { size: 9, mono: true, color: ACCENT, alpha: sign });
    }
    burst(ctx, tokenX + 74, tokenY + 17, clamp01((t - 4.6) / 0.6), ACCENT, 14, 44);
    if (verify > 0) {
      line(ctx, publicX - 24, keyY + 6, tokenX + 74, tokenY, ACCENT, 1, 0.45 * verify);
      ring(ctx, tokenX + 74, tokenY + 17, 14 + 54 * verify, ACCENT, 1, 0.5 * (1 - verify));
      text(ctx, 'verified', tokenX + 74, tokenY + 60, { size: 12, color: ACCENT, alpha: verify });
    }

    ctx.restore();
  }
}

// Part 3 — the break. n cracks, splits into p and q, d is recovered; then the
// forged token travels to the merchant while the bank stays still.
class BreakScene extends Scene {
  constructor(slide) {
    super(slide, '#break-visual', (ctx, time) => this.draw(ctx, time));
    this.factorStart = -1;
    this.sendStart = -1;
    this.accepted = null;
  }

  factor() {
    this.factorStart = this.time;
    this.sendStart = -1;
    this.accepted = null;
  }

  send(accepted) {
    this.accepted = accepted;
    this.sendStart = this.time;
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;

    const factorProgress =
      this.factorStart >= 0 ? clamp01((time - this.factorStart) / 1.8) : 0;
    const crack = clamp01(factorProgress / 0.5);
    const split = ease(clamp01((factorProgress - 0.5) / 0.5));
    const recovered = clamp01((factorProgress - 0.75) / 0.25);

    const modulusX = cx;
    const modulusY = cy - 64;

    // n (or p/q after the split)
    if (split === 0) {
      const shake = crack > 0 ? Math.sin(time * 70) * 3 * (1 - crack) : 0;
      circle(ctx, modulusX + shake, modulusY, 46, { stroke: INK, width: 1.6, fill: PAPER });
      text(ctx, 'n', modulusX + shake, modulusY, { size: 28, mono: true, weight: 600, color: INK });
      if (crack > 0) {
        for (let index = 0; index < 4; index += 1) {
          const angle = (index / 4) * TAU + time;
          line(
            ctx,
            modulusX + Math.cos(angle) * 12,
            modulusY + Math.sin(angle) * 12,
            modulusX + Math.cos(angle) * 44,
            modulusY + Math.sin(angle) * 44,
            RED,
            1,
            0.55 * crack,
          );
        }
      }
    } else {
      const pX = modulusX - 92 * split;
      const qX = modulusX + 92 * split;
      circle(ctx, pX, modulusY, 32, { stroke: INK, width: 1.4, fill: PAPER });
      text(ctx, 'p', pX, modulusY, { size: 20, mono: true, weight: 600 });
      circle(ctx, qX, modulusY, 32, { stroke: INK, width: 1.4, fill: PAPER });
      text(ctx, 'q', qX, modulusY, { size: 20, mono: true, weight: 600 });
      text(ctx, 'recovered d', modulusX, modulusY + 56, {
        size: 12,
        color: ACCENT,
        alpha: recovered,
      });
    }
    burst(ctx, modulusX, modulusY, clamp01((factorProgress - 0.35) / 0.65), RED, 26, 100);

    // bank and merchant
    const bank = { x: cx - 108, y: cy + 96 };
    const merchant = { x: cx + 108, y: cy + 96 };
    circle(ctx, bank.x, bank.y, 26, { stroke: LINE, width: 1.4, fill: PAPER });
    text(ctx, 'bank', bank.x, bank.y + 40, { size: 12, color: MUTED });
    text(ctx, '€0.00', bank.x, bank.y + 58, { size: 12, color: MUTED, mono: true });
    circle(ctx, merchant.x, merchant.y, 26, {
      stroke: this.accepted === null ? LINE : this.accepted ? GREEN : RED,
      width: 1.4,
      fill: PAPER,
    });
    text(ctx, 'merchant', merchant.x, merchant.y + 40, { size: 12, color: MUTED });
    text(
      ctx,
      this.accepted === null ? 'waiting' : this.accepted ? 'ships' : 'rejected',
      merchant.x,
      merchant.y + 58,
      {
        size: 12,
        mono: true,
        color: this.accepted === null ? MUTED : this.accepted ? GREEN : RED,
      },
    );

    // forged receipts — an unlimited stream, not a single token
    if (this.sendStart >= 0) {
      const startX = box.x + box.w + 40;
      const elapsed = time - this.sendStart;
      const cycle = 1.1;
      for (let index = 0; index < 3; index += 1) {
        const phase = (((elapsed - index * 0.28) % cycle) + cycle) % cycle;
        const progress = phase / cycle;
        const travel = ease(progress);
        const tokenX = lerp(startX, merchant.x - 104, travel);
        const tokenY = merchant.y - 17;
        const alpha = Math.sin(progress * Math.PI);
        token(ctx, tokenX, tokenY, 96, 34, 'forged', {
          stroke: RED,
          color: RED,
          alpha,
        });
        ring(ctx, tokenX + 86, tokenY + 17, 8, RED, 1, alpha);
      }
      ring(
        ctx,
        merchant.x,
        merchant.y,
        26 + 26 * pulse(time * 3),
        this.accepted ? GREEN : RED,
        1,
        0.4,
      );
      burst(
        ctx,
        merchant.x,
        merchant.y,
        (elapsed % cycle) / cycle,
        this.accepted ? GREEN : RED,
        10,
        40,
      );
    }
  }
}

// Part 4 — the migration. Four lanes, classical and PQC side by side; packets
// keep moving the whole time.
class MigrationScene extends Scene {
  constructor(slide) {
    super(slide, '#migration-visual', (ctx, time) => this.draw(ctx, time));
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const left = box.x + 16;
    const right = box.x + box.w - 16;
    const top = box.y + 44;
    const gap = 82;
    const progress = clamp01(time / 9);

    for (let lane = 0; lane < 4; lane += 1) {
      const y = top + lane * gap;
      const laneProgress = clamp01(progress * 4 - lane);

      // classical track
      line(ctx, left, y, right, y, LINE, 1, 0.9);
      for (let packet = 0; packet < 5; packet += 1) {
        const phase = (time * 0.35 + packet / 5 + lane * 0.13) % 1;
        for (let trail = 1; trail <= 3; trail += 1) {
          const trailPhase = (phase - trail * 0.02 + 1) % 1;
          circle(ctx, lerp(left, right, trailPhase), y, 2, {
            fill: ACCENT,
            alpha: 0.14 * (1 - trail / 4),
          });
        }
        circle(ctx, lerp(left, right, phase), y, 2.4, { fill: ACCENT, alpha: 0.8 });
      }

      // PQC track
      const goldEnd = lerp(left, right, ease(laneProgress));
      if (laneProgress > 0) {
        line(ctx, left, y + 14, goldEnd, y + 14, GOLD, 1.4, 0.85);
        for (let packet = 0; packet < 3; packet += 1) {
          const phase = (time * 0.3 + packet / 3) % 1;
          if (phase <= laneProgress) {
            circle(ctx, lerp(left, right, phase), y + 14, 2.2, { fill: GOLD, alpha: 0.9 });
          }
        }
      }

      if (lane === 0) {
        // braid the tunnel: a sine wave braiding the two tracks
        if (laneProgress > 0) {
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let step = 0; step <= 40; step += 1) {
            const phase = step / 40;
            if (phase > laneProgress) break;
            const x = lerp(left, right, phase);
            const offset = Math.sin(phase * TAU * 5 + time * 2) * 7;
            if (step === 0) ctx.moveTo(x, y + 7 + offset);
            else ctx.lineTo(x, y + 7 + offset);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      if (lane === 1) {
        // re-wrap the vault: cards flip from blue to gold
        for (let card = 0; card < 5; card += 1) {
          const x = lerp(left + 20, right - 80, card / 4);
          const flip = clamp01(laneProgress * 5 - card);
          token(ctx, x, y + 26, 52, 24, '', {
            stroke: flip > 0.5 ? GOLD : ACCENT,
            fill: flip > 0.5 ? '#f3ead9' : PAPER,
          });
        }
      }

      if (lane === 2) {
        // stamp twice: each token gets a second seal
        for (let stamp = 0; stamp < 4; stamp += 1) {
          const x = lerp(left + 30, right - 70, stamp / 3);
          ring(ctx, x, y + 34, 7, ACCENT, 1, 0.8);
          ring(ctx, x, y + 34, 11, GOLD, 1, clamp01(laneProgress * 4 - stamp) * 0.9);
        }
      }

      if (lane === 3) {
        // isolate the laggards: a dashed quarantine box around a legacy node
        const legacyX = right - 34;
        const legacyY = y + 34;
        circle(ctx, legacyX, legacyY, 12, { stroke: INK, width: 1.2, fill: PAPER });
        if (laneProgress > 0.3) {
          ctx.save();
          ctx.globalAlpha = 0.7;
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = RED;
          ctx.lineWidth = 1;
          roundRect(ctx, legacyX - 24, legacyY - 24, 48, 48, 8);
          ctx.stroke();
          ctx.restore();
        }
      }

      // lane marker
      text(ctx, `0${lane + 1}`, left - 4, y - 12, { size: 10, color: MUTED, align: 'right', mono: true });
    }

    // zero dropped payments
    text(ctx, '0 dropped', right, box.y + box.h - 10, {
      size: 11,
      color: GREEN,
      align: 'right',
      mono: true,
    });
  }
}

// Part 5 — inside the provider. A key lifecycle ring with consumers around it;
// old keys retire as new ones are issued.
class ProviderScene extends Scene {
  constructor(slide) {
    super(slide, '#provider-visual', (ctx, time) => this.draw(ctx, time));
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2 - 6;
    const radius = Math.min(box.w, box.h) * 0.28;
    const stages = ['Generate', 'Distribute', 'Rotate', 'Retire'];
    const cycle = 8;
    const active = Math.floor((time % cycle) / (cycle / 4)) % 4;
    const stageProgress = ((time % cycle) % (cycle / 4)) / (cycle / 4);

    // ring
    ring(ctx, cx, cy, radius, LINE, 1, 0.9);
    ring(ctx, cx, cy, radius - 22, LINE, 1, 0.5);

    // stages
    for (let index = 0; index < 4; index += 1) {
      const angle = -Math.PI / 2 + (index / 4) * TAU;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const isActive = index === active;
      circle(ctx, x, y, isActive ? 7 : 4, {
        fill: isActive ? ACCENT : INK,
        glow: isActive ? ACCENT : null,
      });
      const align = Math.cos(angle) > 0.3 ? 'left' : Math.cos(angle) < -0.3 ? 'right' : 'center';
      const labelX = cx + Math.cos(angle) * (radius + 40);
      const labelY = cy + Math.sin(angle) * (radius + 40);
      text(ctx, stages[index], labelX, labelY, {
        size: 11,
        color: isActive ? ACCENT : MUTED,
        mono: true,
        align,
      });
    }
    const activeStageAngle = -Math.PI / 2 + (active / 4) * TAU;
    burst(
      ctx,
      cx + Math.cos(activeStageAngle) * radius,
      cy + Math.sin(activeStageAngle) * radius,
      stageProgress,
      ACCENT,
      10,
      30,
    );

    // arc highlight from the previous stage
    const arcStart = -Math.PI / 2 + ((active + 0) / 4) * TAU;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, arcStart, arcStart + (stageProgress * TAU) / 4);
    ctx.stroke();
    ctx.restore();

    // consumers
    const consumers = 6;
    for (let index = 0; index < consumers; index += 1) {
      const angle = (index / consumers) * TAU + time * 0.05;
      const x = cx + Math.cos(angle) * (radius + 58);
      const y = cy + Math.sin(angle) * (radius + 58);
      const activeAngle = -Math.PI / 2 + (active / 4) * TAU;
      const sourceX = cx + Math.cos(activeAngle) * radius;
      const sourceY = cy + Math.sin(activeAngle) * radius;
      line(ctx, sourceX, sourceY, x, y, LINE, 1, 0.45);
      const packetPhase = (time * 0.4 + index / consumers) % 1;
      circle(ctx, lerp(sourceX, x, packetPhase), lerp(sourceY, y, packetPhase), 2, {
        fill: ACCENT,
        alpha: 0.8,
      });
      circle(ctx, x, y, 4, { fill: PAPER, stroke: INK, width: 1.2 });
    }

    // key lifecycle dots: retire the old, issue the new
    const inner = radius - 44;
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * TAU + time * 0.12;
      const x = cx + Math.cos(angle) * inner;
      const y = cy + Math.sin(angle) * inner;
      const retiring = active === 3 && index % 3 === 0;
      circle(ctx, x, y, 2.6, {
        fill: retiring ? LINE : GOLD,
        alpha: retiring ? 0.5 : 0.9,
      });
    }
  }
}

// Part 4b — the flag. A verifier gate with two keys; the flag decides which
// keys are accepted. The result comes from the real RS256 forgery.
class FlagScene extends Scene {
  constructor(slide) {
    super(slide, '#flag-visual', (ctx, time) => this.draw(ctx, time));
    this.mode = 'rs256';
    this.result = null;
  }

  setMode(mode) {
    this.mode = mode;
    this.result = null;
  }

  setResult(accepted) {
    this.result = accepted;
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const cy = box.y + box.h / 2;
    const oldKey = { x: box.x + 34, y: cy - 36 };
    const newKey = { x: box.x + 34, y: cy + 36 };
    const gate = { x: box.x + box.w * 0.55, y: cy };
    const tokenX = box.x + box.w - 40;
    const acceptsOld = this.mode !== 'es256';
    const acceptsNew = this.mode !== 'rs256';

    line(ctx, oldKey.x + 24, oldKey.y, gate.x - 58, gate.y - 14, acceptsOld ? ACCENT : LINE, 1.2, acceptsOld ? 0.8 : 0.35);
    line(ctx, newKey.x + 24, newKey.y, gate.x - 58, gate.y + 14, acceptsNew ? GOLD : LINE, 1.2, acceptsNew ? 0.8 : 0.35);
    const resultColor = this.result === true ? GREEN : this.result === false ? RED : LINE;
    line(ctx, gate.x + 58, gate.y, tokenX - 34, cy, resultColor, 1.2, 0.8);

    keyGlyph(ctx, oldKey.x, oldKey.y, acceptsOld ? ACCENT : LINE, 0.85);
    text(ctx, 'RS256', oldKey.x, oldKey.y + 22, { size: 9, mono: true, color: MUTED });
    keyGlyph(ctx, newKey.x, newKey.y, acceptsNew ? GOLD : LINE, 0.85);
    text(ctx, 'ES256', newKey.x, newKey.y + 22, { size: 9, mono: true, color: MUTED });

    ctx.save();
    roundRect(ctx, gate.x - 58, gate.y - 32, 116, 64, 10);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = this.mode === 'hybrid' ? INK : this.mode === 'rs256' ? ACCENT : GOLD;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    text(ctx, 'verify', gate.x, gate.y - 8, { size: 11, weight: 600 });
    text(ctx, this.mode.toUpperCase(), gate.x, gate.y + 11, {
      size: 9,
      mono: true,
      color: this.mode === 'hybrid' ? INK : this.mode === 'rs256' ? ACCENT : GOLD,
    });

    token(ctx, tokenX - 34, cy - 16, 68, 32, 'pay', { stroke: resultColor });

    const sources = [];
    if (acceptsOld) sources.push({ key: oldKey, color: ACCENT, offset: -14 });
    if (acceptsNew) sources.push({ key: newKey, color: GOLD, offset: 14 });
    for (let index = 0; index < sources.length; index += 1) {
      const source = sources[index];
      const phase = (time * 0.7 + index * 0.5) % 1;
      circle(
        ctx,
        lerp(source.key.x + 24, gate.x - 58, phase),
        lerp(source.key.y, gate.y + source.offset, phase),
        2.4,
        { fill: source.color, alpha: 0.8 },
      );
    }

    if (this.result === true) {
      ring(ctx, tokenX, cy, 24 + 6 * pulse(time * 3), GREEN, 1.2, 0.7);
      text(ctx, 'accepted', tokenX, cy + 30, { size: 9, mono: true, color: GREEN });
    } else if (this.result === false) {
      ring(ctx, tokenX, cy, 24 + 6 * pulse(time * 3), RED, 1.2, 0.7);
      text(ctx, 'rejected', tokenX, cy + 30, { size: 9, mono: true, color: RED });
    }
  }
}

// Closing — a seal ring turning from classical to post-quantum.
class ClosingScene extends Scene {
  constructor(slide) {
    super(slide, '#closing-visual', (ctx, time) => this.draw(ctx, time));
  }

  draw(ctx, time) {
    const box = this.box;
    if (!box) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const radius = Math.min(box.w, box.h) * 0.3;
    const cycle = 8;
    const progress = (time % cycle) / cycle;

    ring(ctx, cx, cy, radius, LINE, 1, 0.8);

    const blueStart = -Math.PI / 2 + time * 0.35;
    const goldStart = Math.PI / 2 - time * 0.35;
    ctx.save();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = ACCENT;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, blueStart, blueStart + Math.PI * 0.9);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, goldStart, goldStart + Math.PI * 0.9);
    ctx.stroke();
    ctx.restore();

    ring(ctx, cx, cy, radius - 26, LINE, 1, 0.5);
    token(ctx, cx - 34, cy - 16, 68, 32, 'sig', {
      stroke: progress < 0.5 ? ACCENT : GOLD,
    });

    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * TAU + time * 0.2;
      const orbit = radius + 18 + 6 * Math.sin(time + index);
      circle(ctx, cx + Math.cos(angle) * orbit, cy + Math.sin(angle) * orbit, 2, {
        fill: index % 2 === 0 ? ACCENT : GOLD,
        alpha: 0.6,
      });
    }

    ring(
      ctx,
      cx,
      cy,
      radius + 8 + 6 * pulse(time * 2),
      progress < 0.5 ? ACCENT : GOLD,
      1,
      0.15,
    );
  }
}

// Scenes are found by the element they draw into, so inserting a slide never
// shifts the wrong animation onto the wrong slide.
function createScenes(slides) {
  const scenes = new Array(slides.length).fill(null);
  const place = (selector, factory) => {
    const index = slides.findIndex((slide) => slide.querySelector(selector));
    if (index >= 0) scenes[index] = factory(slides[index]);
  };
  place('.flow', (slide) => new FlowScene(slide));
  place('#seal-visual', (slide) => new SealScene(slide));
  place('#break-visual', (slide) => new BreakScene(slide));
  place('#migration-visual', (slide) => new MigrationScene(slide));
  place('#flag-visual', (slide) => new FlagScene(slide));
  place('#provider-visual', (slide) => new ProviderScene(slide));
  place('#closing-visual', (slide) => new ClosingScene(slide));
  return scenes;
}

export { createScenes };
