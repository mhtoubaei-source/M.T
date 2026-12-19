import {
  SymbioteEngineCallbacks,
  SymbioteEngineOptions,
  SymbioteOrigin,
  SymbioteThemeMode,
} from './types';

interface TendrilBranch {
  /** Relative position along parent tendril (0.28..0.72) */
  anchorT: number;
  /** Side offset multiplier (+1 or -1) */
  side: 1 | -1;
  /** Angle offset relative to parent tangent (radians) */
  angleOffset: number;
  /** Relative length compared to parent tendril */
  lengthRatio: number;
  /** Curvature factor */
  curl: number;
  /** Wave phase offset */
  phase: number;
}

interface PrimaryTendril {
  angle: number;
  /** Speed / reach multiplier (0.72..1.38) */
  reachFactor: number;
  /** Maximum angular sweep bias */
  wobbleAmp: number;
  /** Spatial frequency along spine */
  waveFreq: number;
  /** Temporal animation speed */
  waveSpeed: number;
  /** Phase offset */
  phase: number;
  /** Root half-width in CSS px at peak expansion */
  baseWidth: number;
  /** Curl bias across length */
  curl: number;
  /** Whether this tendril carries a wet specular sheen ribbon */
  hasSheen: boolean;
  /** Optional micro-droplets flying just ahead of tip */
  dropletCount: number;
  dropletPhase: number;
  branches: TendrilBranch[];
}

interface CoreHarmonic {
  freq: number;
  amp: number;
  phase: number;
  speed: number;
}

const DEFAULT_OPTIONS: Required<SymbioteEngineOptions> = {
  durationMs: 920,
  revealFadeMs: 220,
  inkColor: '#06080F',
  edgeTintColor: '#0F172A',
  highlightColor: 'rgba(203, 213, 225, 0.22)',
};

/** Deterministic fast PRNG (Mulberry32) so tendrils look artfully balanced every load */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Computes exact distance from origin to the viewport rectangle border along angle theta */
function rayDistanceToViewport(
  ox: number,
  oy: number,
  w: number,
  h: number,
  theta: number
): number {
  const dx = Math.cos(theta);
  const dy = Math.sin(theta);
  let tMin = Infinity;

  if (dx > 1e-5) tMin = Math.min(tMin, (w - ox) / dx);
  else if (dx < -1e-5) tMin = Math.min(tMin, -ox / dx);

  if (dy > 1e-5) tMin = Math.min(tMin, (h - oy) / dy);
  else if (dy < -1e-5) tMin = Math.min(tMin, -oy / dy);

  return Number.isFinite(tMin) && tMin > 0 ? tMin : Math.hypot(w, h);
}

function getMaxCornerDistance(ox: number, oy: number, w: number, h: number): number {
  return Math.max(
    Math.hypot(ox, oy),
    Math.hypot(w - ox, oy),
    Math.hypot(ox, h - oy),
    Math.hypot(w - ox, h - oy)
  );
}

function easeInOutViscous(p: number): number {
  const clamped = Math.max(0, Math.min(1, p));
  // Smooth viscous curve: eager initial burst, rich fluid mid-crawl, decisive seal at end
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Pure HTML5 Canvas Symbiote / Venom Theme Transition Engine.
 * Zero external dependencies. Supports forward expand, reverse retraction,
 * instant mid-flight direction reversal, dynamic DPR resize, and reduced motion.
 */
export class SymbioteEngine {
  private readonly options: Required<SymbioteEngineOptions>;
  private readonly callbacks: SymbioteEngineCallbacks;

  private container: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private width = 0;
  private height = 0;
  private dpr = 1;

  private origin: SymbioteOrigin = { x: 0, y: 0 };
  private rawProgress = 0; // 0 = retracted (light), 1 = engulfed (dark)
  private direction: 1 | -1 = 1;
  private phase: 'idle' | 'active' | 'revealing' = 'idle';
  private revealElapsedMs = 0;
  private overlayOpacity = 1;
  private simTime = 0;
  private lastTimestamp = 0;
  private rafId: number | null = null;
  private targetTheme: SymbioteThemeMode = 'light';
  private seedCounter = 1337;

  private tendrils: PrimaryTendril[] = [];
  private coreHarmonics: CoreHarmonic[] = [];
  private reducedMotionMedia: MediaQueryList | null = null;
  private resizeListenerBound: (() => void) | null = null;
  private destroyed = false;

  constructor(callbacks: SymbioteEngineCallbacks, options?: SymbioteEngineOptions) {
    this.callbacks = callbacks;
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.initGeometry(this.seedCounter);
  }

  private initGeometry(seed: number): void {
    const rand = createSeededRandom(seed);

    this.coreHarmonics = [
      { freq: 3, amp: 0.085, phase: rand() * Math.PI * 2, speed: 1.55 },
      { freq: 5, amp: 0.062, phase: rand() * Math.PI * 2, speed: -2.1 },
      { freq: 8, amp: 0.038, phase: rand() * Math.PI * 2, speed: 2.75 },
      { freq: 13, amp: 0.022, phase: rand() * Math.PI * 2, speed: -3.4 },
    ];

    const count = 26;
    const tendrils: PrimaryTendril[] = [];

    for (let i = 0; i < count; i += 1) {
      const baseAngle = (i / count) * Math.PI * 2;
      const jitter = (rand() - 0.5) * ((Math.PI * 2) / count) * 0.62;
      const angle = baseAngle + jitter;
      const isMajor = i % 2 === 0 || rand() > 0.55;

      const branches: TendrilBranch[] = [];
      const branchCount = isMajor ? (rand() > 0.35 ? 2 : 1) : rand() > 0.55 ? 1 : 0;
      for (let b = 0; b < branchCount; b += 1) {
        branches.push({
          anchorT: 0.3 + rand() * 0.36,
          side: b % 2 === 0 ? (rand() > 0.5 ? 1 : -1) : (rand() > 0.5 ? -1 : 1),
          angleOffset: 0.38 + rand() * 0.45,
          lengthRatio: 0.28 + rand() * 0.24,
          curl: (rand() - 0.5) * 0.9,
          phase: rand() * Math.PI * 2,
        });
      }

      tendrils.push({
        angle,
        reachFactor: isMajor ? 1.05 + rand() * 0.35 : 0.72 + rand() * 0.32,
        wobbleAmp: isMajor ? 18 + rand() * 28 : 10 + rand() * 18,
        waveFreq: 1.8 + rand() * 2.1,
        waveSpeed: (rand() > 0.5 ? 1 : -1) * (2.2 + rand() * 2.1),
        phase: rand() * Math.PI * 2,
        baseWidth: isMajor ? 22 + rand() * 22 : 10 + rand() * 14,
        curl: (rand() - 0.5) * 1.15,
        hasSheen: isMajor && rand() > 0.2,
        dropletCount: isMajor ? 2 + Math.floor(rand() * 3) : rand() > 0.5 ? 1 : 0,
        dropletPhase: rand() * Math.PI * 2,
        branches,
      });
    }

    this.tendrils = tendrils;
  }

  public mount(initialTheme: SymbioteThemeMode): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.container) return;

    this.targetTheme = initialTheme;
    this.rawProgress = initialTheme === 'dark' ? 1 : 0;

    const container = document.createElement('div');
    container.className = 'symbiote-overlay';
    container.setAttribute('aria-hidden', 'true');
    container.dataset.active = 'false';

    const canvas = document.createElement('canvas');
    canvas.className = 'symbiote-canvas';
    container.appendChild(canvas);

    document.body.appendChild(container);
    this.container = container;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });

    this.reducedMotionMedia =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    this.updateSize();
    this.origin = this.getDefaultOrigin();

    this.resizeListenerBound = () => {
      this.updateSize();
      this.clampOrigin();
      if (this.phase !== 'idle') {
        this.renderFrame();
      }
    };
    window.addEventListener('resize', this.resizeListenerBound, { passive: true });
    window.addEventListener('orientationchange', this.resizeListenerBound, { passive: true });
  }

  public unmount(): void {
    this.destroyed = true;
    this.stopLoop();
    if (this.resizeListenerBound && typeof window !== 'undefined') {
      window.removeEventListener('resize', this.resizeListenerBound);
      window.removeEventListener('orientationchange', this.resizeListenerBound);
    }
    this.resizeListenerBound = null;
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    this.canvas = null;
    this.ctx = null;
  }

  public syncExternalTheme(theme: SymbioteThemeMode): void {
    if (this.phase !== 'idle') return;
    this.targetTheme = theme;
    this.rawProgress = theme === 'dark' ? 1 : 0;
  }

  public isAnimating(): boolean {
    return this.phase !== 'idle';
  }

  private getDefaultOrigin(): SymbioteOrigin {
    return {
      x: Math.round(this.width * 0.5),
      y: Math.round(this.height * 0.1),
    };
  }

  private clampOrigin(): void {
    this.origin = {
      x: Math.max(0, Math.min(this.width || 1, this.origin.x)),
      y: Math.max(0, Math.min(this.height || 1, this.origin.y)),
    };
  }

  private updateSize(): void {
    if (typeof window === 'undefined' || !this.canvas) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Cap DPR at 2 for razor-sharp visuals without GPU stall on 3x/4x mobile screens
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = Math.max(1, vw);
    this.height = Math.max(1, vh);
    this.dpr = dpr;

    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private prefersReducedMotion(): boolean {
    return Boolean(this.reducedMotionMedia?.matches);
  }

  /**
   * Starts or seamlessly reverses the Symbiote transition toward `target`.
   * Never ignores rapid repeated clicks!
   */
  public trigger(target: SymbioteThemeMode, origin?: SymbioteOrigin): void {
    if (this.destroyed) return;

    if (!this.container || !this.canvas || !this.ctx) {
      this.mount(this.targetTheme);
    }
    this.updateSize();

    if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) {
      this.origin = { x: origin.x, y: origin.y };
      this.clampOrigin();
    } else if (this.phase === 'idle') {
      this.origin = this.getDefaultOrigin();
    }

    // Reduced-motion fallback: immediate crisp theme switch (no thrashing tendrils)
    if (this.prefersReducedMotion()) {
      this.stopLoop();
      this.phase = 'idle';
      this.targetTheme = target;
      this.rawProgress = target === 'dark' ? 1 : 0;
      this.hideOverlay();
      this.callbacks.onCommitTheme(target);
      this.callbacks.onTransitionStateChange?.(false, target);
      return;
    }

    this.targetTheme = target;

    if (target === 'dark') {
      this.direction = 1;
      if (this.phase === 'idle') {
        // Fresh Light -> Dark expansion: give tendrils a slight fresh organic variation
        this.seedCounter = (this.seedCounter + 97) % 100000;
        this.initGeometry(this.seedCounter);
        this.rawProgress = 0;
        this.simTime = 0;
        this.overlayOpacity = 1;
        this.phase = 'active';
        this.showOverlay();
        this.renderFrame();
        this.startLoop();
      } else if (this.phase === 'revealing') {
        // Clicked dark again while reveal fade was almost finished -> keep dark cleanly
        this.callbacks.onCommitTheme('dark');
        this.callbacks.onTransitionStateChange?.(true, 'dark');
      } else {
        // Mid-flight reversal from retracting -> surging right back outward to engulf!
        this.overlayOpacity = 1;
        this.phase = 'active';
        this.showOverlay();
        this.callbacks.onTransitionStateChange?.(true, 'dark');
        this.startLoop();
      }
      this.callbacks.onTransitionStateChange?.(true, 'dark');
      return;
    }

    // target === 'light'
    this.direction = -1;
    if (this.phase === 'idle') {
      // Fresh Dark -> Light retraction:
      // 1) Immediately mask the entire viewport in solid obsidian ink
      // 2) Switch DOM underneath to Light Mode synchronously
      // 3) Animate tendrils curling & pulling inward back into the button!
      this.seedCounter = (this.seedCounter + 53) % 100000;
      this.initGeometry(this.seedCounter);
      this.rawProgress = 1;
      this.overlayOpacity = 1;
      this.simTime = 0;
      this.phase = 'active';
      this.showOverlay();
      this.renderFrame();
      this.callbacks.onCommitTheme('light');
      this.callbacks.onTransitionStateChange?.(true, 'light');
      this.startLoop();
    } else if (this.phase === 'revealing') {
      // User clicked back to light while the dark veil was dissolving!
      // Snap veil back to full opacity, switch DOM to light underneath, and peel back!
      this.overlayOpacity = 1;
      this.rawProgress = 1;
      this.phase = 'active';
      this.showOverlay();
      this.renderFrame();
      this.callbacks.onCommitTheme('light');
      this.callbacks.onTransitionStateChange?.(true, 'light');
      this.startLoop();
    } else {
      // Mid-flight reversal from expanding (DOM is still light) -> immediately retract inward!
      this.overlayOpacity = 1;
      this.phase = 'active';
      this.showOverlay();
      this.callbacks.onTransitionStateChange?.(true, 'light');
      this.startLoop();
    }
  }

  private showOverlay(): void {
    if (!this.container) return;
    this.container.dataset.active = 'true';
    this.container.style.opacity = String(this.overlayOpacity);
  }

  private hideOverlay(): void {
    if (!this.container) return;
    this.container.dataset.active = 'false';
    this.container.style.opacity = '1';
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) {
        this.rafId = null;
        return;
      }
      const rawDt = now - this.lastTimestamp;
      this.lastTimestamp = now;
      // Clamp dt to protect animation smoothness if tab loses focus briefly
      const dt = Math.min(48, Math.max(1, rawDt));
      this.simTime += dt * 0.001;

      if (this.phase === 'active') {
        const speedFactor = this.direction === 1 ? 1 : 1.06;
        this.rawProgress += (this.direction * dt * speedFactor) / this.options.durationMs;

        if (this.direction === 1 && this.rawProgress >= 1) {
          this.rawProgress = 1;
          this.renderFrame();
          // Peak full coverage achieved -> commit real Dark Mode underneath!
          this.callbacks.onCommitTheme('dark');
          this.phase = 'revealing';
          this.revealElapsedMs = 0;
        } else if (this.direction === -1 && this.rawProgress <= 0) {
          this.rawProgress = 0;
          this.phase = 'idle';
          this.hideOverlay();
          this.stopLoop();
          this.callbacks.onTransitionStateChange?.(false, 'light');
          return;
        } else {
          this.renderFrame();
        }
      } else if (this.phase === 'revealing') {
        this.revealElapsedMs += dt;
        const fadeT = clamp01(this.revealElapsedMs / this.options.revealFadeMs);
        // Smooth ease-out dissolve exposing the real Dark Mode UI beneath the liquid sheen
        this.overlayOpacity = 1 - fadeT * fadeT;
        if (this.container) {
          this.container.style.opacity = this.overlayOpacity.toFixed(3);
        }
        if (fadeT >= 1) {
          this.phase = 'idle';
          this.hideOverlay();
          this.stopLoop();
          this.callbacks.onTransitionStateChange?.(false, 'dark');
          return;
        }
      }

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderFrame(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.width;
    const h = this.height;
    const ox = this.origin.x;
    const oy = this.origin.y;
    const pRaw = clamp01(this.rawProgress);
    const p = easeInOutViscous(pRaw);

    ctx.clearRect(0, 0, w, h);

    if (pRaw <= 0.001) return;

    // Fast path for complete solid coverage frame (seamless swap moment)
    if (pRaw >= 0.996) {
      const solidGrad = ctx.createRadialGradient(ox, oy, 10, ox, oy, Math.hypot(w, h));
      solidGrad.addColorStop(0, this.options.inkColor);
      solidGrad.addColorStop(1, this.options.edgeTintColor);
      ctx.fillStyle = solidGrad;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const maxCornerDist = getMaxCornerDistance(ox, oy, w, h);
    // Core liquid mass swells to swallow every corner completely by p ~ 0.95
    const coreRadius = p * maxCornerDist * 1.18;
    // Tendrils leap aggressively ahead during expansion and whip tightly inward during retreat
    const tendrilSurge = Math.sin(pRaw * Math.PI);
    const t = this.simTime;

    // 1. Subtle dark viscous halo/feathered outer aura just ahead of the living ink
    const auraGrad = ctx.createRadialGradient(
      ox,
      oy,
      Math.max(1, coreRadius * 0.6),
      ox,
      oy,
      Math.max(10, coreRadius * 1.24 + tendrilSurge * 90)
    );
    auraGrad.addColorStop(0, 'rgba(6, 8, 15, 0.28)');
    auraGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
    auraGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = auraGrad;
    ctx.fillRect(0, 0, w, h);

    // Build shared dark liquid fill gradient centered near the origin
    const bodyGrad = ctx.createRadialGradient(
      ox,
      oy,
      Math.max(4, coreRadius * 0.15),
      ox,
      oy,
      Math.max(24, maxCornerDist * 1.1)
    );
    bodyGrad.addColorStop(0, '#04060B');
    bodyGrad.addColorStop(0.55, this.options.inkColor);
    bodyGrad.addColorStop(1, this.options.edgeTintColor);

    ctx.fillStyle = bodyGrad;

    // 2. Render primary creeping tendrils, secondary veins & detached droplets
    const sheenPaths: Array<Array<{ x: number; y: number }>> = [];
    const responsiveScale = Math.max(0.65, Math.min(1.35, Math.hypot(w, h) / 1450));

    for (let i = 0; i < this.tendrils.length; i += 1) {
      const tendril = this.tendrils[i];
      const edgeDist = rayDistanceToViewport(ox, oy, w, h, tendril.angle);
      const targetReach = Math.min(
        maxCornerDist * 1.22,
        Math.max(edgeDist * 1.05, maxCornerDist * 0.52) * tendril.reachFactor
      );

      // Lead length races ahead of the core mass during mid-transition
      const rawLead =
        coreRadius * 0.92 + tendrilSurge * (targetReach * 0.56 + 68 * responsiveScale);
      const totalLen = Math.max(
        0,
        Math.min(targetReach * (0.28 + pRaw * 0.92), rawLead)
      );

      if (totalLen < 6) continue;

      const spine = this.computeTendrilSpine(ox, oy, tendril, totalLen, pRaw, t, responsiveScale);
      this.fillTaperedRibbon(ctx, spine, tendril.baseWidth * responsiveScale * (0.45 + pRaw * 0.72), 1.4);

      // Store specular sheen centerline along major advancing whips
      if (tendril.hasSheen && pRaw > 0.06 && pRaw < 0.95) {
        sheenPaths.push(spine);
      }

      // Render secondary branching capillaries splitting off mid-length
      for (let b = 0; b < tendril.branches.length; b += 1) {
        const branch = tendril.branches[b];
        const anchorIdx = Math.min(
          spine.length - 2,
          Math.max(1, Math.floor(branch.anchorT * (spine.length - 1)))
        );
        const startPt = spine[anchorIdx];
        const nextPt = spine[anchorIdx + 1];
        const parentTangent = Math.atan2(nextPt.y - startPt.y, nextPt.x - startPt.x);
        const branchAngle = parentTangent + branch.side * branch.angleOffset;
        const branchLen = totalLen * branch.lengthRatio * (0.45 + tendrilSurge * 0.7);
        if (branchLen < 12) continue;

        const branchSpine = this.computeBranchSpine(
          startPt.x,
          startPt.y,
          branchAngle,
          branchLen,
          branch.curl,
          branch.phase,
          t
        );
        this.fillTaperedRibbon(
          ctx,
          branchSpine,
          tendril.baseWidth * responsiveScale * 0.36 * (0.5 + tendrilSurge * 0.5),
          0.9
        );
      }

      // Render flying detached ink droplets near the tip (pull back neatly as pRaw -> 0)
      if (tendril.dropletCount > 0 && pRaw > 0.08 && pRaw < 0.92) {
        const tip = spine[spine.length - 1];
        const prev = spine[Math.max(0, spine.length - 2)];
        const tipAngle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
        for (let d = 0; d < tendril.dropletCount; d += 1) {
          const offsetScale = (d + 1) * (14 + tendrilSurge * 28) * responsiveScale;
          const drift = Math.sin(t * 4.2 + tendril.dropletPhase + d * 1.9) * 8 * responsiveScale;
          const dx = tip.x + Math.cos(tipAngle) * offsetScale - Math.sin(tipAngle) * drift;
          const dy = tip.y + Math.sin(tipAngle) * offsetScale + Math.cos(tipAngle) * drift;
          const r = Math.max(1.8, (5.8 - d * 1.25) * responsiveScale * (0.55 + tendrilSurge * 0.55));
          ctx.beginPath();
          ctx.ellipse(dx, dy, r * 1.45, r * 0.78, tipAngle, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 3. Render undulating organic living core mass
    this.fillOrganicCore(ctx, ox, oy, coreRadius, t);

    // 4. Glossy wet Symbiote specular sheen along the living edges (signature Venom texture!)
    if (pRaw > 0.05 && pRaw < 0.94) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Thin rim sheen around the core body
      ctx.strokeStyle = this.options.highlightColor;
      ctx.lineWidth = Math.max(1.2, 2.2 * responsiveScale * tendrilSurge);
      ctx.globalAlpha = 0.75 * tendrilSurge;
      this.traceOrganicCorePath(ctx, ox, oy, Math.max(4, coreRadius * 0.94), t);
      ctx.stroke();

      // Liquid highlight threads streaking down major tendrils
      ctx.lineWidth = Math.max(1, 1.8 * responsiveScale);
      ctx.globalAlpha = 0.58 * tendrilSurge;
      for (let s = 0; s < sheenPaths.length; s += 1) {
        const pts = sheenPaths[s];
        const endIdx = Math.max(2, Math.floor(pts.length * 0.76));
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < endIdx; k += 1) {
          const offset = 2.4 * responsiveScale * (1 - k / endIdx);
          ctx.lineTo(pts[k].x - offset, pts[k].y - offset);
        }
        ctx.stroke();
      }

      // Subtle cool rim glint on the advancing wave front
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = Math.max(1.5, 3.2 * responsiveScale);
      ctx.globalAlpha = 0.55 * tendrilSurge;
      this.traceOrganicCorePath(ctx, ox, oy, Math.max(6, coreRadius * 0.985), t + 0.35);
      ctx.stroke();
      ctx.restore();
    }
  }

  private traceOrganicCorePath(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    baseRadius: number,
    t: number
  ): void {
    const segments = 64;
    const pts: Array<{ x: number; y: number }> = new Array(segments);

    for (let i = 0; i < segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      let mod = 1;
      for (let h = 0; h < this.coreHarmonics.length; h += 1) {
        const harm = this.coreHarmonics[h];
        mod += Math.sin(theta * harm.freq + harm.phase + t * harm.speed) * harm.amp;
      }
      const r = Math.max(0, baseRadius * mod);
      pts[i] = {
        x: ox + Math.cos(theta) * r,
        y: oy + Math.sin(theta) * r,
      };
    }

    ctx.beginPath();
    const startMidX = (pts[segments - 1].x + pts[0].x) * 0.5;
    const startMidY = (pts[segments - 1].y + pts[0].y) * 0.5;
    ctx.moveTo(startMidX, startMidY);

    for (let i = 0; i < segments; i += 1) {
      const next = pts[(i + 1) % segments];
      const midX = (pts[i].x + next.x) * 0.5;
      const midY = (pts[i].y + next.y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    ctx.closePath();
  }

  private fillOrganicCore(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    coreRadius: number,
    t: number
  ): void {
    if (coreRadius <= 1) return;
    this.traceOrganicCorePath(ctx, ox, oy, coreRadius, t);
    ctx.fill();
  }

  private computeTendrilSpine(
    ox: number,
    oy: number,
    tendril: PrimaryTendril,
    length: number,
    pRaw: number,
    t: number,
    scale: number
  ): Array<{ x: number; y: number }> {
    const steps = 11;
    const pts: Array<{ x: number; y: number }> = new Array(steps + 1);
    const cosA = Math.cos(tendril.angle);
    const sinA = Math.sin(tendril.angle);
    const perpX = -sinA;
    const perpY = cosA;

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const dist = length * u;
      // Sinuous crawling motion increases smoothly toward the tip
      const envelope = Math.sin(u * Math.PI * 0.85) * (0.45 + u * 0.85);
      const wave =
        Math.sin(u * tendril.waveFreq * Math.PI - t * tendril.waveSpeed + tendril.phase) *
        tendril.wobbleAmp *
        scale *
        envelope *
        (0.5 + Math.sin(pRaw * Math.PI) * 0.7);
      const curlOffset = Math.pow(u, 2.2) * tendril.curl * 46 * scale * (1 - pRaw * 0.35);
      const lateral = wave + curlOffset;

      pts[i] = {
        x: ox + cosA * dist + perpX * lateral,
        y: oy + sinA * dist + perpY * lateral,
      };
    }

    return pts;
  }

  private computeBranchSpine(
    sx: number,
    sy: number,
    angle: number,
    length: number,
    curl: number,
    phase: number,
    t: number
  ): Array<{ x: number; y: number }> {
    const steps = 6;
    const pts: Array<{ x: number; y: number }> = new Array(steps + 1);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const perpX = -sinA;
    const perpY = cosA;

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const dist = length * u;
      const lateral =
        Math.sin(u * Math.PI * 1.4 - t * 3.1 + phase) * 10 * u +
        u * u * curl * 22;
      pts[i] = {
        x: sx + cosA * dist + perpX * lateral,
        y: sy + sinA * dist + perpY * lateral,
      };
    }
    return pts;
  }

  /** Draws a smooth tapered organic ribbon around a spine polyline */
  private fillTaperedRibbon(
    ctx: CanvasRenderingContext2D,
    spine: Array<{ x: number; y: number }>,
    rootHalfWidth: number,
    tipHalfWidth: number
  ): void {
    const n = spine.length;
    if (n < 2) return;

    const left: Array<{ x: number; y: number }> = new Array(n);
    const right: Array<{ x: number; y: number }> = new Array(n);

    for (let i = 0; i < n; i += 1) {
      const curr = spine[i];
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(n - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      const u = i / (n - 1);
      // Organic muscular taper: thick bulbous root, slightly pinched neck, graceful whip tip
      const taper = Math.pow(1 - u, 1.38) * (1 + Math.sin(u * Math.PI * 2.2) * 0.14);
      const halfW = Math.max(tipHalfWidth * (1 - u * 0.75), rootHalfWidth * taper);

      left[i] = { x: curr.x + nx * halfW, y: curr.y + ny * halfW };
      right[i] = { x: curr.x - nx * halfW, y: curr.y - ny * halfW };
    }

    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i += 1) {
      const prev = left[i - 1];
      const curr = left[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
    }

    // Sharp rounded tip
    const tip = spine[n - 1];
    ctx.lineTo(tip.x, tip.y);

    for (let i = n - 1; i >= 1; i -= 1) {
      const curr = right[i];
      const prev = right[i - 1];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + prev.x) * 0.5, (curr.y + prev.y) * 0.5);
    }
    ctx.lineTo(right[0].x, right[0].y);
    ctx.closePath();
    ctx.fill();
  }
}
