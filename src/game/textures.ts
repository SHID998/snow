import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  snowGround: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  woodSiding: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createAsphaltTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#333b48';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wet aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 38 + Math.floor(Math.random() * 34);
    const a = 0.25 + Math.random() * 0.3;
    ctx.fillStyle = `rgba(${v}, ${v + 6}, ${v + 15}, ${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Soft frost dust patches near edges
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 18 + Math.random() * 44;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(186, 206, 230, 0.09)');
    grad.addColorStop(1, 'rgba(186, 206, 230, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dashed lane divider down center
  ctx.fillStyle = 'rgba(232, 202, 130, 0.36)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(253, y, 6, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCobbleTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#474f5c';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 8;
  const rh = 512 / rows;
  const cw = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset + 3;
      const y = r * rh + 3;
      const shade = 78 + ((r * 17 + c * 31) % 24);
      ctx.fillStyle = `rgb(${shade + 6}, ${shade + 4}, ${shade + 10})`;
      ctx.beginPath();
      ctx.roundRect(x, y, cw - 6, rh - 6, 5);
      ctx.fill();

      // Subtle warm frost rim
      ctx.strokeStyle = 'rgba(200, 214, 232, 0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createSnowGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#e7eff8';
  ctx.fillRect(0, 0, 512, 512);

  // Soft wind-blown drifts
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 40 + Math.random() * 80;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    const cool = Math.random() > 0.45;
    grad.addColorStop(0, cool ? 'rgba(196, 216, 238, 0.28)' : 'rgba(255, 252, 248, 0.35)');
    grad.addColorStop(1, 'rgba(231, 239, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp snow sparkle grains
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.3 ? 'rgba(255,255,255,0.65)' : 'rgba(176,198,224,0.35)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAniso;
  return tex;
}

function createBrushedSteelTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f2b134';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal brushed scratches
  for (let i = 0; i < 420; i++) {
    const y = Math.random() * 256;
    const alpha = 0.04 + Math.random() * 0.1;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,244,210,${alpha})` : `rgba(140,86,12,${alpha})`;
    ctx.fillRect(0, y, 256, 1 + Math.random() * 1.5);
  }

  // Hazard chevron stripe along top lip
  ctx.fillStyle = 'rgba(34, 38, 46, 0.85)';
  ctx.fillRect(0, 0, 256, 28);
  ctx.fillStyle = '#f5bd3d';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 4, 28);
    ctx.lineTo(x - 12, 28);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 28, 44, 0.72)');
  grad.addColorStop(0.55, 'rgba(18, 28, 44, 0.34)');
  grad.addColorStop(1, 'rgba(18, 28, 44, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodSidingTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e7dfd3';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = 'rgba(80, 62, 48, 0.14)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(0, y + 2, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const asphalt = createAsphaltTexture(maxAniso);
  const cobble = createCobbleTexture(maxAniso);
  const snowGround = createSnowGroundTexture(maxAniso);
  const brushedSteel = createBrushedSteelTexture(maxAniso);
  const contactShadow = createContactShadowTexture();
  const woodSiding = createWoodSidingTexture(maxAniso);

  return {
    asphalt,
    cobble,
    snowGround,
    brushedSteel,
    contactShadow,
    woodSiding,
    dispose: () => {
      asphalt.dispose();
      cobble.dispose();
      snowGround.dispose();
      brushedSteel.dispose();
      contactShadow.dispose();
      woodSiding.dispose();
    },
  };
}
