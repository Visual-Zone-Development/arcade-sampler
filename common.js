// Small helpers every game in the sampler can use. Each game keeps its own look; these are just
// the plumbing (maths, text with an edge, particles, medals).

export const W = 1280
export const H = 800
export const TAU = Math.PI * 2
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const rand = (a, b) => a + Math.random() * (b - a)
export const pick = (list) => list[Math.floor(Math.random() * list.length)]
/**
 * The part of the screen a game can see, in its own 1280×800 units. The screen fills any shape, and
 * a game plays in the 1280×800 box in its middle, so on a 16:9 TV the view is 1422 wide (x = -71)
 * and on a 4:3 tablet 960 tall (y = -80). The hub keeps it current. Backgrounds cover it all;
 * what decides play stays inside 0..W × 0..H.
 */
export const view = { x: 0, y: 0, w: W, h: H }
/** Fill the whole view (a flat colour or a vertical gradient made for 0..H). */
export const fillView = (ctx) => ctx.fillRect(view.x, view.y, view.w, view.h)

const resampled = new WeakMap()
/**
 * A baked canvas resampled once to the pixels it covers on screen (it is drawn over w×h units at
 * the context's current scale). A backdrop baked at 2× for a sharp Deck costs four times the
 * pixels on a TV drawing at 1×, every frame; this one is a straight copy. Only for canvases that
 * never change after they are baked (a new bake is a new canvas). Returns img itself when it is
 * no bigger than the screen needs.
 */
export function sharp(ctx, img, w = W, h = H) {
  const m = ctx.getTransform()
  const k = Math.round(Math.hypot(m.a, m.b) * 100) / 100
  const pw = Math.ceil(w * k)
  const ph = Math.ceil(h * k)
  if (!(pw > 0) || img.width <= pw * 1.15) return img
  let c = resampled.get(img)
  if (!c || c.width !== pw || c.height !== ph) {
    c = document.createElement('canvas')
    c.width = pw
    c.height = ph
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, 0, 0, pw, ph)
    resampled.set(img, c)
  }
  return c
}

/**
 * A 1280×800 backdrop (a baked canvas, any resolution) drawn at 0, 0, with the rest of the view
 * filled from its own edges, so it reaches every edge of any screen with no seam. Each margin
 * repeats the box's outer `strip` units, mirrored back and forth (all of the margin's width by
 * default: one mirror image); a narrower strip keeps panels baked near the edge from being copied.
 * `src` is the part of img that covers the box (all of it by default); `bleed` reaches that much
 * further past the view's edges, for a screen shake. With `y` and `h` it is a band the full width
 * of the box (hills, a shore): repeated out to the sides, and up or down only where it meets the
 * box's top or bottom. `inside: false` draws only the margins.
 */
export function fillBackdrop(ctx, img, { src = [0, 0, img.width, img.height], bleed = 0, y = 0, h = H, strip = Infinity, inside = true } = {}) {
  // Drawn from a copy at the screen's own resolution (sharp()): the whole of img covers this many units.
  const full = sharp(ctx, img, (W * img.width) / src[2], (h * img.height) / src[3])
  const f = full.width / img.width
  const [sx, sy, sw, sh] = src.map((v) => v * f)
  img = full
  if (inside) ctx.drawImage(img, sx, sy, sw, sh, 0, y, W, h)
  const kx = sw / W
  const ky = sh / h
  const out = (n) => (n > 0 ? n + bleed : 0)
  const left = Math.min(W, out(-view.x))
  const right = Math.min(W, out(view.w + view.x - W))
  const top = y <= 0 ? Math.min(h, out(-view.y)) : 0
  const bottom = y + h >= H ? Math.min(h, out(view.h + view.y - H)) : 0
  // Copy k of a margin lies k strips out from the box's edge; even copies are the strip mirrored
  // about that edge, odd ones the right way round, so neighbours always meet on the same pixels.
  // (The hub puts the box's edges on whole device pixels, so they meet without a seam.)
  const m = ctx.getTransform()
  const px = Math.hypot(m.a, m.b) || 1
  const side = (len, size, horizontal, far) => {
    // (a whole number of device pixels wide, so the copies meet without a seam)
    const st = Math.max(1, Math.round(Math.min(strip, len, size) * px)) / px
    for (let k = 0; k * st < len; k++) {
      const w = Math.min(st, len - k * st)
      const odd = k % 2 === 1
      // In box units along the axis: the source span [b0, b0 + w] and the transform that places it.
      const b0 = far ? (odd ? size - st : size - w) : odd ? st - w : 0
      const t = far ? (odd ? (k + 1) * st : 2 * size + k * st) : odd ? -(k + 1) * st : -k * st
      ctx.save()
      if (horizontal) {
        ctx.translate(t, 0)
        if (!odd) ctx.scale(-1, 1)
        ctx.drawImage(img, sx + b0 * kx, sy, w * kx, sh, b0, y, w, h)
      } else {
        ctx.translate(0, y + t) // (along y the band's own top is 0)
        if (!odd) ctx.scale(1, -1)
        ctx.drawImage(img, sx, sy + b0 * ky, sw, w * ky, 0, b0, W, w)
      }
      ctx.restore()
    }
  }
  if (left > 0) side(left, W, true, false)
  if (right > 0) side(right, W, true, true)
  if (top > 0) side(top, h, false, false)
  if (bottom > 0) side(bottom, h, false, true)
}

/** Frame-rate independent smoothing toward a target: rate per second. */
export const approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt))

/** Medal 0–3 for a score against [bronze, silver, gold]. */
export const medalFor = (thresholds, score) => thresholds.filter((t) => score >= t).length
export const MEDAL_COLORS = [null, '#d98b4a', '#c9d3ea', '#ffd23f']
export const MEDAL_NAMES = ['No medal', 'Bronze', 'Silver', 'Gold']

/** Text with an outline, centred by default. font is a CSS font string. */
export function label(ctx, str, x, y, { font, color = '#fff', edge = 0, edgeColor = '#000', align = 'center', base = 'middle' } = {}) {
  ctx.font = font
  ctx.textAlign = align
  ctx.textBaseline = base
  if (edge) {
    ctx.lineJoin = 'round'
    ctx.lineWidth = edge
    ctx.strokeStyle = edgeColor
    ctx.strokeText(str, x, y)
  }
  ctx.fillStyle = color
  ctx.fillText(str, x, y)
}

/** A medal disc (level 0 draws an empty ring). */
export function drawMedal(ctx, x, y, r, level) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fillStyle = level ? MEDAL_COLORS[level] : 'rgba(255,255,255,0.08)'
  ctx.fill()
  ctx.lineWidth = Math.max(2, r * 0.2)
  ctx.strokeStyle = level ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.25)'
  ctx.stroke()
  if (level) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.beginPath()
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, TAU)
    ctx.fill()
  }
}

/**
 * Particles and screen shake for one game. shake honours Reduced shake / flash.
 *   const fx = createFx(settings); fx.burst(x, y, color); fx.update(dt); fx.draw(ctx)
 *   ctx.translate(...fx.offset()) before drawing the world
 */
export function createFx(settings, { max = 240 } = {}) {
  const parts = []
  let shake = 0
  return {
    burst(x, y, color, n = 14, speed = 320, { size = 5, life = 0.6, gravity = 600, square = false } = {}) {
      for (let i = 0; i < n && parts.length < max; i++) {
        const a = rand(0, TAU)
        const s = rand(speed * 0.3, speed)
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.6, life), max: life, color, size: rand(size * 0.6, size), gravity, square })
      }
    },
    shake(amount) {
      if (!settings.data.reducedShake) shake = Math.max(shake, amount)
    },
    offset: () => (shake > 0 ? [(Math.random() - 0.5) * 18 * shake, (Math.random() - 0.5) * 18 * shake] : [0, 0]),
    update(dt) {
      shake = Math.max(0, shake - dt * 2.5)
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]
        p.life -= dt
        if (p.life <= 0) {
          parts.splice(i, 1)
          continue
        }
        p.vy += p.gravity * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }
    },
    draw(ctx) {
      for (const p of parts) {
        ctx.globalAlpha = clamp(p.life / p.max, 0, 1)
        ctx.fillStyle = p.color
        if (p.square) ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
        else {
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, TAU)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    },
    clear() {
      parts.length = 0
      shake = 0
    }
  }
}
