import * as THREE from 'three';
import { createSeededRandom } from '../sim/simulation';

export interface ProceduralTextureBundle {
  woodTableMap: THREE.CanvasTexture;
  woodTableBump: THREE.CanvasTexture;
  woodTableRoughness: THREE.CanvasTexture;
  woodStandMap: THREE.CanvasTexture;
  woodStandBump: THREE.CanvasTexture;
  woodStandRoughness: THREE.CanvasTexture;
  ceramicMap: THREE.CanvasTexture;
  ceramicNormal: THREE.CanvasTexture;
  ceramicBump: THREE.CanvasTexture;
  ceramicRoughness: THREE.CanvasTexture;
  bambooMap: THREE.CanvasTexture;
  bambooBump: THREE.CanvasTexture;
  bambooRoughness: THREE.CanvasTexture;
  leafMap: THREE.CanvasTexture;
  leafAlpha: THREE.CanvasTexture;
  leafNormal: THREE.CanvasTexture;
  leafRoughness: THREE.CanvasTexture;
  roomBackdropMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  basinStandShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for procedural texture generation');
  }
  return [canvas, ctx];
}

/**
 * Convert a grayscale height canvas into a true tangent-space normal map via Sobel gradients.
 */
function buildNormalCanvasFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrap: boolean = true,
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d')!;
  const src = hctx.getImageData(0, 0, w, h).data;

  const [normalCanvas, nctx] = makeCanvas(w, h);
  const out = nctx.createImageData(w, h);

  const sampleH = (x: number, y: number): number => {
    const sx = wrap ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = wrap ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      out.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  return normalCanvas;
}

/**
 * High-resolution procedural Hydrocotyle tripartita (天胡荽) scalloped 3-lobed leaf PBR suite:
 * - Albedo tint with subtle palmate veins & translucent fresh margin
 * - Crisp scalloped/crenate serrated edge alphaMap
 * - Radial palmate vein + leaf blade doming tangent-space normalMap
 * - Waxy botanical cuticle roughnessMap
 */
function createHydrocotyleLeafTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  alpha: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const [albedoCanvas, actx] = makeCanvas(size, size);
  const [alphaCanvas, alctx] = makeCanvas(size, size);
  const [heightCanvas, hctx] = makeCanvas(size, size);
  const [roughCanvas, rctx] = makeCanvas(size, size);

  const lobeAngles = [Math.PI * 0.5, Math.PI * 1.18, Math.PI * 1.82];

  // Evaluates the authentic scalloped 3-lobed Hydrocotyle leaf boundary radius in pixels
  const leafBoundaryRadius = (angle: number): number => {
    let mainLobe = 0.28;
    for (const la of lobeAngles) {
      const diff = Math.atan2(Math.sin(angle - la), Math.cos(angle - la));
      const cosD = Math.max(0, Math.cos(diff));
      // Broad rounded clover lobe with a subtle central notch and fine crenated/serrated teeth
      const lobeCurve = 0.34 + 0.62 * Math.pow(cosD, 1.12);
      const crenation =
        Math.pow(cosD, 1.6) * (0.045 * Math.cos(diff * 9.0) + 0.02 * Math.cos(diff * 18.0));
      mainLobe = Math.max(mainLobe, lobeCurve + crenation);
    }
    return size * 0.44 * mainLobe;
  };

  const traceLeafPath = (ctx: CanvasRenderingContext2D, scale: number = 1.0) => {
    const steps = 220;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = leafBoundaryRadius(a) * scale;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // 1. Alpha silhouette (crisp serrated scalloped margin, black background -> white leaf)
  alctx.fillStyle = '#000000';
  alctx.fillRect(0, 0, size, size);
  alctx.fillStyle = '#ffffff';
  traceLeafPath(alctx, 1.0);
  alctx.fill();

  // 2. Albedo neutral botanical modulation map (white-centered so instanceColor drives hue cleanly)
  // Fill entire background with leaf edge color to avoid dark mipmap halo fringes around alphaTest!
  actx.fillStyle = '#dce8c6';
  actx.fillRect(0, 0, size, size);

  const albedoGrad = actx.createRadialGradient(cx, cy, size * 0.02, cx, cy, size * 0.44);
  albedoGrad.addColorStop(0.0, '#b5c994'); // deeper chlorophyll near petiole attachment
  albedoGrad.addColorStop(0.38, '#e8f1d4');
  albedoGrad.addColorStop(0.82, '#f6fae8'); // fresh sunlit upper lamina
  albedoGrad.addColorStop(1.0, '#d8e6bc'); // subtle translucent edge rim
  actx.fillStyle = albedoGrad;
  actx.fillRect(0, 0, size, size);

  // 3. Height map for Sobel normal generation (soft pillowed lobes + recessed palmate veins)
  hctx.fillStyle = '#707070';
  hctx.fillRect(0, 0, size, size);

  const domeGrad = hctx.createRadialGradient(cx, cy, size * 0.02, cx, cy, size * 0.44);
  domeGrad.addColorStop(0.0, '#4a4a4a'); // slight petiole dimple at center
  domeGrad.addColorStop(0.28, '#c2c2c2');
  domeGrad.addColorStop(0.75, '#e2e2e2'); // plump domed leaf tissue
  domeGrad.addColorStop(1.0, '#858585'); // beveled scalloped edge
  hctx.fillStyle = domeGrad;
  traceLeafPath(hctx, 1.0);
  hctx.fill();

  // 4. Waxy cuticle roughness map (smoother glossy lamina ~0.26 = 66, rougher vein grooves ~0.58 = 148)
  rctx.fillStyle = '#5c5c5c';
  rctx.fillRect(0, 0, size, size);

  const waxGrad = rctx.createRadialGradient(cx, cy, size * 0.02, cx, cy, size * 0.45);
  waxGrad.addColorStop(0.0, '#969696');
  waxGrad.addColorStop(0.35, '#545454'); // moist waxy lobe sheen
  waxGrad.addColorStop(0.84, '#4c4c4c');
  waxGrad.addColorStop(1.0, '#8e8e8e'); // slightly matte scalloped margin
  rctx.fillStyle = waxGrad;
  rctx.fillRect(0, 0, size, size);

  // Draw radiating palmate veins + branching secondary veinlets across all 3 lobes
  for (const la of lobeAngles) {
    const subOffsets = [-0.52, -0.26, 0.0, 0.26, 0.52];
    for (const off of subOffsets) {
      const va = la + off;
      const isPrimary = Math.abs(off) < 0.01;
      const maxLen = leafBoundaryRadius(va) * (isPrimary ? 0.90 : 0.82);

      // Slightly brighter translucent vascular vein on albedo
      actx.strokeStyle = isPrimary ? 'rgba(255, 255, 232, 0.48)' : 'rgba(240, 250, 212, 0.26)';
      actx.lineWidth = isPrimary ? 5.2 : 2.8;
      actx.lineCap = 'round';
      actx.beginPath();
      actx.moveTo(cx, cy);
      actx.quadraticCurveTo(
        cx + Math.cos(va + off * 0.14) * maxLen * 0.52,
        cy + Math.sin(va + off * 0.14) * maxLen * 0.52,
        cx + Math.cos(va) * maxLen,
        cy + Math.sin(va) * maxLen,
      );
      actx.stroke();

      // Recessed vein channel on height map (gives rich normal-mapped vein relief under light!)
      hctx.strokeStyle = isPrimary ? 'rgba(42, 42, 42, 0.72)' : 'rgba(60, 60, 60, 0.46)';
      hctx.lineWidth = isPrimary ? 6.5 : 3.4;
      hctx.lineCap = 'round';
      hctx.beginPath();
      hctx.moveTo(cx, cy);
      hctx.quadraticCurveTo(
        cx + Math.cos(va + off * 0.14) * maxLen * 0.52,
        cy + Math.sin(va + off * 0.14) * maxLen * 0.52,
        cx + Math.cos(va) * maxLen,
        cy + Math.sin(va) * maxLen,
      );
      hctx.stroke();

      // Slightly rougher groove along vein channels
      rctx.strokeStyle = isPrimary ? 'rgba(175, 175, 175, 0.58)' : 'rgba(145, 145, 145, 0.36)';
      rctx.lineWidth = isPrimary ? 6.0 : 3.2;
      rctx.beginPath();
      rctx.moveTo(cx, cy);
      rctx.quadraticCurveTo(
        cx + Math.cos(va + off * 0.14) * maxLen * 0.52,
        cy + Math.sin(va + off * 0.14) * maxLen * 0.52,
        cx + Math.cos(va) * maxLen,
        cy + Math.sin(va) * maxLen,
      );
      rctx.stroke();
    }
  }

  // Subtle organic epidermal micro-cell grain so close-up leaves never look plastic
  const rand = createSeededRandom(2026);
  for (let i = 0; i < 1600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 1.0 + rand() * 2.2;
    const bright = rand() > 0.5;
    hctx.fillStyle = bright ? 'rgba(225,225,225,0.08)' : 'rgba(70,70,70,0.08)';
    hctx.fillRect(px, py, rad, rad);
    rctx.fillStyle = bright ? 'rgba(130,130,130,0.12)' : 'rgba(65,65,65,0.12)';
    rctx.fillRect(px, py, rad * 1.4, rad * 1.4);
  }

  const normalCanvas = buildNormalCanvasFromHeight(heightCanvas, 2.6, false);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const alpha = new THREE.CanvasTexture(alphaCanvas);
  alpha.anisotropy = maxAnisotropy;

  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = maxAnisotropy;

  return { map, alpha, normal, roughness };
}

function createWeatheredWoodTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const [albedoCanvas, actx] = makeCanvas(w, h);
  const [bumpCanvas, bctx] = makeCanvas(w, h);
  const [roughCanvas, rctx] = makeCanvas(w, h);
  const rand = createSeededRandom(4011);

  // Warm weathered honey-walnut wood base
  const baseGrad = actx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0.0, '#784f30');
  baseGrad.addColorStop(0.32, '#92643d');
  baseGrad.addColorStop(0.68, '#b07e51');
  baseGrad.addColorStop(1.0, '#c49668');
  actx.fillStyle = baseGrad;
  actx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Satin hand-rubbed timber base roughness (~0.66)
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, w, h);

  // Horizontal planks with slight tone shifts & rich fibrous wood pores
  const plankCount = 5;
  const plankH = h / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 18;
    actx.fillStyle =
      toneShift > 0
        ? `rgba(255, 224, 185, ${toneShift / 260})`
        : `rgba(38, 20, 10, ${-toneShift / 220})`;
    actx.fillRect(0, y0, w, plankH);

    // Subtle per-plank oil-polish roughness shift
    const plankRough = Math.round(148 + (rand() - 0.5) * 28);
    rctx.fillStyle = `rgba(${plankRough},${plankRough},${plankRough},0.45)`;
    rctx.fillRect(0, y0, w, plankH);

    const fiberCount = 240;
    for (let f = 0; f < fiberCount; f++) {
      const fy = y0 + rand() * plankH;
      const amp = 1.4 + rand() * 5.2;
      const freq = 0.004 + rand() * 0.009;
      const phase = rand() * Math.PI * 2;
      const dark = rand() > 0.35;
      const alpha = 0.045 + rand() * 0.12;

      actx.strokeStyle = dark
        ? `rgba(38, 20, 10, ${alpha})`
        : `rgba(242, 208, 162, ${alpha * 0.72})`;
      actx.lineWidth = 0.7 + rand() * 2.1;
      actx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const yy = fy + Math.sin(x * freq + phase) * amp;
        if (x === 0) actx.moveTo(x, yy);
        else actx.lineTo(x, yy);
      }
      actx.stroke();

      bctx.strokeStyle = dark
        ? `rgba(48, 48, 48, ${alpha * 1.5})`
        : `rgba(212, 212, 212, ${alpha * 1.15})`;
      bctx.lineWidth = actx.lineWidth;
      bctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const yy = fy + Math.sin(x * freq + phase) * amp;
        if (x === 0) bctx.moveTo(x, yy);
        else bctx.lineTo(x, yy);
      }
      bctx.stroke();

      // Open wood pores are rougher (brighter in roughnessMap), burnished latewood smoother (darker)
      rctx.strokeStyle = dark
        ? `rgba(220, 220, 220, ${alpha * 1.45})`
        : `rgba(95, 95, 95, ${alpha * 1.1})`;
      rctx.lineWidth = actx.lineWidth;
      rctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const yy = fy + Math.sin(x * freq + phase) * amp;
        if (x === 0) rctx.moveTo(x, yy);
        else rctx.lineTo(x, yy);
      }
      rctx.stroke();
    }

    // Occasional rustic wood knot
    if (rand() > 0.45) {
      const kx = 140 + rand() * (w - 280);
      const ky = y0 + plankH * (0.25 + rand() * 0.5);
      const krx = 18 + rand() * 26;
      const kry = 6 + rand() * 8;
      const kGrad = actx.createRadialGradient(kx, ky, 2, kx, ky, krx);
      kGrad.addColorStop(0, 'rgba(38, 20, 10, 0.55)');
      kGrad.addColorStop(0.5, 'rgba(65, 38, 20, 0.25)');
      kGrad.addColorStop(1, 'rgba(65, 38, 20, 0)');
      actx.fillStyle = kGrad;
      actx.save();
      actx.translate(kx, ky);
      actx.scale(1, kry / krx);
      actx.beginPath();
      actx.arc(0, 0, krx, 0, Math.PI * 2);
      actx.fill();
      actx.restore();
    }

    // Plank seam
    if (p > 0) {
      actx.fillStyle = 'rgba(26, 13, 6, 0.58)';
      actx.fillRect(0, y0 - 1.5, w, 3);
      actx.fillStyle = 'rgba(245, 210, 168, 0.14)';
      actx.fillRect(0, y0 + 1.5, w, 1.5);

      bctx.fillStyle = '#1a1a1a';
      bctx.fillRect(0, y0 - 2, w, 4);

      rctx.fillStyle = '#f0f0f0';
      rctx.fillRect(0, y0 - 2, w, 4);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1.5);
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.5, 1.5);
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(1.5, 1.5);
  roughness.anisotropy = maxAnisotropy;

  return { map, bump, roughness };
}

function createWoodStandTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const [albedoCanvas, actx] = makeCanvas(w, h);
  const [bumpCanvas, bctx] = makeCanvas(w, h);
  const [roughCanvas, rctx] = makeCanvas(w, h);
  const rand = createSeededRandom(5021);

  actx.fillStyle = '#b4814e';
  actx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);
  // Hand-oiled turned oak saucer: silky satin roughness ~0.48..0.68
  rctx.fillStyle = '#8c8c8c';
  rctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 280; i++) {
    const y = rand() * h;
    const isDark = rand() > 0.35;
    const alpha = 0.06 + rand() * 0.14;
    const wave = 1.2 + rand() * 3.0;
    const phase = rand() * Math.PI * 2;
    const lw = 0.8 + rand() * 2.2;

    const strokeLine = (ctx: CanvasRenderingContext2D, style: string) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const yy = y + Math.sin((x / w) * Math.PI * 4 + phase) * wave;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    };

    strokeLine(
      actx,
      isDark ? `rgba(72, 40, 18, ${alpha})` : `rgba(248, 218, 174, ${alpha * 0.85})`,
    );
    strokeLine(bctx, isDark ? `rgba(52, 52, 52, ${alpha * 1.2})` : `rgba(202, 202, 202, ${alpha})`);
    strokeLine(
      rctx,
      isDark ? `rgba(185, 185, 185, ${alpha * 1.2})` : `rgba(92, 92, 92, ${alpha * 0.9})`,
    );
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAnisotropy;

  return { map, bump, roughness };
}

/**
 * High-resolution ancient kiln-fired coarse charcoal stoneware PBR maps (古法窑变粗陶颗粒感):
 * Albedo mineral kiln speckles + Sobel normal + tactile grit bump + matte-satin roughness variation.
 */
function createStonewareTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoCanvas, actx] = makeCanvas(size, size);
  const [bumpCanvas, bctx] = makeCanvas(size, size);
  const [roughCanvas, rctx] = makeCanvas(size, size);
  const rand = createSeededRandom(6031);

  // Subtle kiln-fired charcoal-brown stoneware gradient
  const baseGrad = actx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0.0, '#2a2724');
  baseGrad.addColorStop(0.45, '#1f1d1b');
  baseGrad.addColorStop(0.82, '#24211e');
  baseGrad.addColorStop(1.0, '#181614');
  actx.fillStyle = baseGrad;
  actx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Matte-satin stoneware base roughness (~0.76)
  rctx.fillStyle = '#c2c2c2';
  rctx.fillRect(0, 0, size, size);

  // Hand-thrown potter's wheel horizontal striations
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.24) * 14 + Math.sin(y * 0.67) * 6 + (rand() - 0.5) * 9;
    const shade = Math.max(0, Math.min(255, Math.round(128 + wave)));
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.fillRect(0, y, size, 2);

    const aAlpha = Math.abs(wave) * 0.004;
    actx.fillStyle = wave > 0 ? `rgba(74, 65, 55, ${aAlpha})` : `rgba(8, 7, 6, ${aAlpha})`;
    actx.fillRect(0, y, size, 2);
  }

  // Subtle organic kiln-glaze clouds (窑变釉面柔和过渡)
  for (let c = 0; c < 42; c++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const gr = 24 + rand() * 58;
    const warmGlaze = rand() > 0.45;
    const grad = actx.createRadialGradient(gx, gy, 2, gx, gy, gr);
    grad.addColorStop(0, warmGlaze ? 'rgba(68, 56, 44, 0.22)' : 'rgba(14, 15, 14, 0.25)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.beginPath();
    actx.arc(gx, gy, gr, 0, Math.PI * 2);
    actx.fill();

    // Satin kiln-glaze pockets catch softer RoomEnvironment sheen (lower roughness)
    const rGrad = rctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
    rGrad.addColorStop(0, warmGlaze ? 'rgba(130, 130, 130, 0.35)' : 'rgba(230, 230, 230, 0.30)');
    rGrad.addColorStop(1, 'rgba(194, 194, 194, 0)');
    rctx.fillStyle = rGrad;
    rctx.beginPath();
    rctx.arc(gx, gy, gr, 0, Math.PI * 2);
    rctx.fill();
  }

  // Coarse clay grog mineral grains & kiln micro-pits (high-frequency stoneware tactility)
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.7 + rand() * 1.8;
    const isPit = rand() > 0.52;
    const bv = isPit ? 24 + rand() * 54 : 168 + rand() * 82;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.46)`;
    bctx.fillRect(x, y, r, r);

    const rv = isPit ? 215 + rand() * 38 : 135 + rand() * 75;
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.38)`;
    rctx.fillRect(x, y, r * 1.4, r * 1.4);

    if (rand() < 0.26) {
      actx.fillStyle = isPit
        ? `rgba(10, 9, 8, ${0.24 + rand() * 0.22})`
        : `rgba(92, 82, 68, ${0.14 + rand() * 0.16})`;
      actx.fillRect(x, y, r * 1.2, r * 1.2);
    }
  }

  const normalCanvas = buildNormalCanvasFromHeight(bumpCanvas, 2.8, true);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 2.2);
  map.anisotropy = maxAnisotropy;

  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(3.5, 2.2);
  normal.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3.5, 2.2);
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(3.5, 2.2);
  roughness.anisotropy = maxAnisotropy;

  return { map, normal, bump, roughness };
}

function createBambooTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const [albedoCanvas, actx] = makeCanvas(w, h);
  const [bumpCanvas, bctx] = makeCanvas(w, h);
  const [roughCanvas, rctx] = makeCanvas(w, h);
  const rand = createSeededRandom(7041);

  const grad = actx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#c48f4e');
  grad.addColorStop(0.5, '#dca562');
  grad.addColorStop(1, '#b1793a');
  actx.fillStyle = grad;
  actx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Natural bamboo outer skin has a subtle waxy sheen (roughness ~0.46..0.68)
  rctx.fillStyle = '#8e8e8e';
  rctx.fillRect(0, 0, w, h);

  // Fine longitudinal bamboo vascular fiber bundles
  for (let i = 0; i < 360; i++) {
    const y = rand() * h;
    const isDark = rand() > 0.38;
    const lw = 0.8 + rand() * 1.8;
    const alpha = 0.08 + rand() * 0.16;

    actx.fillStyle = isDark
      ? `rgba(94, 54, 18, ${alpha})`
      : `rgba(255, 236, 196, ${alpha * 0.72})`;
    actx.fillRect(0, y, w, lw);

    bctx.fillStyle = isDark ? `rgba(52, 52, 52, ${alpha * 1.4})` : `rgba(205, 205, 205, ${alpha})`;
    bctx.fillRect(0, y, w, lw);

    rctx.fillStyle = isDark ? `rgba(176, 176, 176, ${alpha * 1.3})` : `rgba(92, 92, 92, ${alpha})`;
    rctx.fillRect(0, y, w, lw);
  }

  // Subtle vertical bamboo node rings
  for (let nx = 96; nx < w; nx += 170) {
    actx.fillStyle = 'rgba(84, 46, 16, 0.24)';
    actx.fillRect(nx, 0, 3, h);
    bctx.fillStyle = 'rgba(220, 220, 220, 0.45)';
    bctx.fillRect(nx - 1, 0, 4, h);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAnisotropy;

  return { map, bump, roughness };
}

/**
 * Deeper warm sunlit indoor bokeh backdrop so the spotlight-lit bonsai pops like a glowing emerald jewel.
 */
function createWarmRoomBackdropTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0.0, '#8f755a');
  bg.addColorStop(0.38, '#ab8f70');
  bg.addColorStop(0.66, '#b89b79');
  bg.addColorStop(1.0, '#96795c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const topGlow = ctx.createRadialGradient(w * 0.5, h * 0.1, 18, w * 0.5, h * 0.24, w * 0.44);
  topGlow.addColorStop(0.0, 'rgba(255, 234, 188, 0.72)');
  topGlow.addColorStop(0.45, 'rgba(228, 196, 148, 0.28)');
  topGlow.addColorStop(1.0, 'rgba(155, 122, 88, 0.0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.filter = 'blur(28px)';

  ctx.fillStyle = 'rgba(244, 222, 186, 0.54)';
  ctx.fillRect(w * 0.02, 0, w * 0.1, h * 0.78);
  ctx.fillStyle = 'rgba(66, 44, 28, 0.55)';
  ctx.fillRect(w * 0.12, h * 0.02, w * 0.16, h * 0.76);

  ctx.fillStyle = 'rgba(238, 218, 186, 0.48)';
  ctx.beginPath();
  ctx.roundRect(w * 0.78, h * 0.14, w * 0.16, h * 0.48, 36);
  ctx.fill();

  ctx.fillStyle = 'rgba(82, 58, 38, 0.36)';
  ctx.beginPath();
  ctx.roundRect(w * 0.58, h * 0.26, w * 0.22, h * 0.42, 40);
  ctx.fill();

  const lowerShade = ctx.createLinearGradient(0, h * 0.54, 0, h);
  lowerShade.addColorStop(0, 'rgba(64, 42, 24, 0)');
  lowerShade.addColorStop(1, 'rgba(42, 26, 14, 0.65)');
  ctx.fillStyle = lowerShade;
  ctx.fillRect(0, h * 0.54, w, h * 0.46);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rich, heavy multi-falloff contact shadow grounding the wooden saucer onto the tabletop.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;

  // Wide soft ambient penumbra
  const wide = ctx.createRadialGradient(cx, cx, size * 0.16, cx, cx, size * 0.5);
  wide.addColorStop(0.0, 'rgba(10, 5, 2, 0.96)');
  wide.addColorStop(0.56, 'rgba(14, 7, 3, 0.78)');
  wide.addColorStop(0.76, 'rgba(18, 9, 4, 0.38)');
  wide.addColorStop(0.9, 'rgba(22, 12, 5, 0.12)');
  wide.addColorStop(1.0, 'rgba(22, 12, 5, 0.0)');
  ctx.fillStyle = wide;
  ctx.fillRect(0, 0, size, size);

  // Concentrated tight dark crease right along the wooden saucer base rim
  const rimCrease = ctx.createRadialGradient(cx, cx, size * 0.28, cx, cx, size * 0.39);
  rimCrease.addColorStop(0.0, 'rgba(6, 3, 1, 0.0)');
  rimCrease.addColorStop(0.55, 'rgba(6, 3, 1, 0.68)');
  rimCrease.addColorStop(1.0, 'rgba(6, 3, 1, 0.0)');
  ctx.fillStyle = rimCrease;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

/**
 * Tight soft contact shadow ring where the heavy charcoal ceramic belly rests in the wooden saucer.
 */
function createBasinStandShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const cx = size * 0.5;

  const grad = ctx.createRadialGradient(cx, cx, size * 0.2, cx, cx, size * 0.5);
  grad.addColorStop(0.0, 'rgba(4, 2, 1, 0.92)');
  grad.addColorStop(0.72, 'rgba(8, 4, 2, 0.80)');
  grad.addColorStop(0.88, 'rgba(12, 6, 3, 0.34)');
  grad.addColorStop(1.0, 'rgba(12, 6, 3, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

export function createProceduralTextureBundle(maxAnisotropy: number): ProceduralTextureBundle {
  const woodTable = createWeatheredWoodTextures(maxAnisotropy);
  const woodStand = createWoodStandTextures(maxAnisotropy);
  const stoneware = createStonewareTextures(maxAnisotropy);
  const bamboo = createBambooTextures(maxAnisotropy);
  const leaf = createHydrocotyleLeafTextures(maxAnisotropy);
  const roomBackdropMap = createWarmRoomBackdropTexture();
  const contactShadowMap = createContactShadowTexture();
  const basinStandShadowMap = createBasinStandShadowTexture();

  return {
    woodTableMap: woodTable.map,
    woodTableBump: woodTable.bump,
    woodTableRoughness: woodTable.roughness,
    woodStandMap: woodStand.map,
    woodStandBump: woodStand.bump,
    woodStandRoughness: woodStand.roughness,
    ceramicMap: stoneware.map,
    ceramicNormal: stoneware.normal,
    ceramicBump: stoneware.bump,
    ceramicRoughness: stoneware.roughness,
    bambooMap: bamboo.map,
    bambooBump: bamboo.bump,
    bambooRoughness: bamboo.roughness,
    leafMap: leaf.map,
    leafAlpha: leaf.alpha,
    leafNormal: leaf.normal,
    leafRoughness: leaf.roughness,
    roomBackdropMap,
    contactShadowMap,
    basinStandShadowMap,
    dispose: () => {
      woodTable.map.dispose();
      woodTable.bump.dispose();
      woodTable.roughness.dispose();
      woodStand.map.dispose();
      woodStand.bump.dispose();
      woodStand.roughness.dispose();
      stoneware.map.dispose();
      stoneware.normal.dispose();
      stoneware.bump.dispose();
      stoneware.roughness.dispose();
      bamboo.map.dispose();
      bamboo.bump.dispose();
      bamboo.roughness.dispose();
      leaf.map.dispose();
      leaf.alpha.dispose();
      leaf.normal.dispose();
      leaf.roughness.dispose();
      roomBackdropMap.dispose();
      contactShadowMap.dispose();
      basinStandShadowMap.dispose();
    },
  };
}
