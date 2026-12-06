import * as THREE from 'three';

export interface AuthSceneTextures {
  woodFurniture: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  wovenRug: THREE.CanvasTexture;
  wallPlaster: THREE.CanvasTexture;
  monitorScreen: THREE.CanvasTexture;
  artBotanical: THREE.CanvasTexture;
  artConstellation: THREE.CanvasTexture;
  artAbstract: THREE.CanvasTexture;
  windowSky: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWoodTexture(isDark: boolean, isFloor: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  const base = isFloor
    ? isDark
      ? '#473428'
      : '#c99b6d'
    : isDark
      ? '#6e4a32'
      : '#b98354';
  const grainDark = isFloor
    ? isDark
      ? 'rgba(26, 17, 12, 0.34)'
      : 'rgba(130, 82, 42, 0.22)'
    : isDark
      ? 'rgba(34, 19, 10, 0.32)'
      : 'rgba(120, 74, 38, 0.22)';
  const grainLight = isDark
    ? 'rgba(195, 145, 98, 0.12)'
    : 'rgba(255, 232, 198, 0.18)';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Fine horizontal wood grain streaks
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.11) * 0.5 + Math.cos(y * 0.043) * 0.5;
    ctx.fillStyle = wave > 0 ? grainDark : grainLight;
    ctx.fillRect(0, y, 256, 1 + (y % 3 === 0 ? 1 : 0));
  }

  // Subtle elongated grain knots/streaks
  for (let i = 0; i < 18; i++) {
    const x = (i * 47) % 256;
    const y = (i * 31) % 256;
    ctx.strokeStyle = grainDark;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - 30, y);
    ctx.quadraticCurveTo(x, y + (i % 2 === 0 ? 3 : -3), x + 36, y);
    ctx.stroke();
  }

  // Plank seams for flooring
  if (isFloor) {
    const plankCount = 6;
    const plankH = 256 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = Math.round(i * plankH);
      // Slight tone variation per plank
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,240,220,0.04)';
      ctx.fillRect(0, y, 256, plankH);

      // Horizontal bevel seam
      ctx.fillStyle = isDark ? 'rgba(12, 8, 6, 0.55)' : 'rgba(95, 62, 34, 0.28)';
      ctx.fillRect(0, y, 256, 2);

      // Staggered vertical plank joint
      const jointX = ((i * 97 + 42) % 210) + 20;
      ctx.fillRect(jointX, y, 1.5, plankH);
    }
  }

  return toTexture(canvas, isFloor ? 2 : 1, isFloor ? 2 : 1);
}

function createWovenRugTexture(isDark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  const bg = isDark ? '#27314f' : '#e8dfd1';
  const borderOuter = isDark ? '#3a4a73' : '#7b6ce8';
  const borderInner = isDark ? '#c67d4e' : '#d6825c';
  const accentMint = isDark ? '#4a8e8a' : '#55bfa6';
  const accentGold = isDark ? '#d9a45b' : '#e6b85c';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Outer & inner decorative borders
  ctx.strokeStyle = borderOuter;
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 232, 232);

  ctx.strokeStyle = borderInner;
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, 204, 204);

  ctx.strokeStyle = accentGold;
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, 188, 188);

  // Geometric corner medallions & center diamond motif
  ctx.fillStyle = borderInner;
  ctx.beginPath();
  ctx.moveTo(128, 66);
  ctx.lineTo(184, 128);
  ctx.lineTo(128, 190);
  ctx.lineTo(72, 128);
  ctx.closePath();
  ctx.globalAlpha = 0.24;
  ctx.fill();
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = borderInner;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner diamond
  ctx.fillStyle = accentMint;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  ctx.moveTo(128, 92);
  ctx.lineTo(160, 128);
  ctx.lineTo(128, 164);
  ctx.lineTo(96, 128);
  ctx.closePath();
  ctx.fill();

  // Decorative dots along border
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = accentGold;
  for (let i = 44; i <= 212; i += 24) {
    ctx.fillRect(i - 2, 18, 4, 4);
    ctx.fillRect(i - 2, 234, 4, 4);
    ctx.fillRect(18, i - 2, 4, 4);
    ctx.fillRect(234, i - 2, 4, 4);
  }

  // Woven textile grain overlay
  ctx.globalAlpha = 1;
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, 256, 1);
  }
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.025)';
    ctx.fillRect(x, 0, 1, 256);
  }

  return toTexture(canvas);
}

function createWallPlasterTexture(isDark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = isDark ? '#1a2540' : '#f4eee6';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle matte plaster speckle
  for (let i = 0; i < 420; i++) {
    const x = (i * 37) % 128;
    const y = (i * 73) % 128;
    const size = (i % 3) + 1;
    ctx.fillStyle =
      i % 2 === 0
        ? isDark
          ? 'rgba(130, 165, 230, 0.045)'
          : 'rgba(150, 130, 115, 0.04)'
        : isDark
          ? 'rgba(8, 12, 24, 0.07)'
          : 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(x, y, size, size);
  }

  return toTexture(canvas, 2, 2);
}

function createMonitorScreenTexture(isDark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 160);

  // Screen background (Gaptera knowledge workspace aesthetic)
  ctx.fillStyle = isDark ? '#11223a' : '#f7f5fe';
  ctx.fillRect(0, 0, 256, 160);

  // Top app bar
  ctx.fillStyle = isDark ? '#193254' : '#e9e4fb';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillStyle = '#ff9876';
  ctx.beginPath();
  ctx.arc(14, 11, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4c75e';
  ctx.beginPath();
  ctx.arc(26, 11, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#55bfa6';
  ctx.beginPath();
  ctx.arc(38, 11, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Left sidebar lines
  ctx.fillStyle = isDark ? '#162b48' : '#efeafd';
  ctx.fillRect(0, 22, 56, 138);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i === 1 ? '#7464e8' : isDark ? '#3a628e' : '#c6bee8';
    ctx.fillRect(10, 34 + i * 18, 36, 7);
  }

  // Concept graph nodes on main area
  const nodes = [
    { x: 112, y: 74, r: 14, color: '#7464e8' },
    { x: 176, y: 54, r: 11, color: '#55bfa6' },
    { x: 194, y: 108, r: 12, color: '#4cc9f0' },
    { x: 126, y: 126, r: 10, color: '#f4c75e' },
  ];

  // Connecting edges
  ctx.strokeStyle = isDark ? '#4cc9f0' : '#9c8ff0';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(nodes[0].x, nodes[0].y);
  ctx.lineTo(nodes[1].x, nodes[1].y);
  ctx.moveTo(nodes[0].x, nodes[0].y);
  ctx.lineTo(nodes[2].x, nodes[2].y);
  ctx.moveTo(nodes[0].x, nodes[0].y);
  ctx.lineTo(nodes[3].x, nodes[3].y);
  ctx.stroke();

  for (const n of nodes) {
    ctx.fillStyle = n.color;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? '#e6f6ff' : '#ffffff';
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  // Small note bars
  ctx.fillStyle = isDark ? '#58c8f5' : '#7464e8';
  ctx.fillRect(72, 34, 62, 6);
  ctx.fillStyle = isDark ? '#2e557d' : '#d8d2f4';
  ctx.fillRect(72, 44, 44, 4);

  return toTexture(canvas);
}

function createArtTexture(
  variant: 'botanical' | 'constellation' | 'abstract',
  isDark: boolean,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 160);

  if (variant === 'constellation') {
    ctx.fillStyle = isDark ? '#172546' : '#252d52';
    ctx.fillRect(0, 0, 128, 160);
    const pts = [
      [28, 42],
      [62, 32],
      [96, 56],
      [74, 96],
      [36, 114],
      [88, 128],
    ];
    ctx.strokeStyle = 'rgba(180, 210, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    pts.forEach(([x, y], i) => {
      ctx.fillStyle = i % 2 === 0 ? '#f6d88b' : '#9ad1ff';
      ctx.beginPath();
      ctx.arc(x, y, i === 2 ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (variant === 'botanical') {
    ctx.fillStyle = isDark ? '#e8dfd2' : '#fbf7ef';
    ctx.fillRect(0, 0, 128, 160);
    ctx.strokeStyle = '#3f7d68';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 142);
    ctx.quadraticCurveTo(58, 90, 68, 28);
    ctx.stroke();
    const leaves = [
      [44, 108, -0.5],
      [84, 96, 0.5],
      [42, 74, -0.45],
      [84, 64, 0.45],
      [48, 46, -0.4],
    ];
    ctx.fillStyle = '#55bfa6';
    leaves.forEach(([x, y, rot]) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  } else {
    ctx.fillStyle = isDark ? '#dfd5c8' : '#faf3ea';
    ctx.fillRect(0, 0, 128, 160);
    ctx.fillStyle = '#ff9876';
    ctx.beginPath();
    ctx.arc(64, 68, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7464e8';
    ctx.beginPath();
    ctx.arc(64, 140, 42, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f4c75e';
    ctx.fillRect(28, 104, 72, 6);
  }

  return toTexture(canvas);
}

function createWindowSkyTexture(isDark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  if (isDark) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0a1229');
    grad.addColorStop(0.55, '#13244a');
    grad.addColorStop(1, '#1e325c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Twinkling stars & warm distant lights
    for (let i = 0; i < 65; i++) {
      const x = (i * 53 + 17) % 244 + 6;
      const y = (i * 37 + 11) % 210 + 10;
      const r = i % 7 === 0 ? 2.2 : 1.2;
      ctx.fillStyle = i % 5 === 0 ? '#ffe4a3' : '#cfe3ff';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle distant foliage silhouette + warm firefly/city bokeh near bottom
    ctx.fillStyle = '#0c1730';
    ctx.beginPath();
    ctx.arc(46, 245, 48, Math.PI, 0);
    ctx.arc(130, 252, 56, Math.PI, 0);
    ctx.arc(216, 244, 50, Math.PI, 0);
    ctx.fill();

    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(255, 206, 118, 0.85)';
      ctx.beginPath();
      ctx.arc(18 + i * 15, 200 + ((i * 29) % 44), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#a6d2f8');
    grad.addColorStop(0.6, '#d9eefc');
    grad.addColorStop(1, '#fff3de');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Warm morning sun glow
    const sunGrad = ctx.createRadialGradient(188, 72, 6, 188, 72, 64);
    sunGrad.addColorStop(0, 'rgba(255, 248, 210, 0.95)');
    sunGrad.addColorStop(1, 'rgba(255, 248, 210, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(110, 0, 146, 146);

    // Soft clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.arc(72, 84, 24, 0, Math.PI * 2);
    ctx.arc(98, 78, 28, 0, Math.PI * 2);
    ctx.arc(124, 86, 22, 0, Math.PI * 2);
    ctx.fill();

    // Soft distant sage-green treetops along sill line
    ctx.fillStyle = '#8cc2a6';
    ctx.beginPath();
    ctx.arc(42, 246, 46, Math.PI, 0);
    ctx.arc(124, 252, 52, Math.PI, 0);
    ctx.arc(214, 244, 48, Math.PI, 0);
    ctx.fill();
  }

  return toTexture(canvas);
}

export function createAuthSceneTextures(isDark: boolean): AuthSceneTextures {
  const woodFurniture = createWoodTexture(isDark, false);
  const woodFloor = createWoodTexture(isDark, true);
  const wovenRug = createWovenRugTexture(isDark);
  const wallPlaster = createWallPlasterTexture(isDark);
  const monitorScreen = createMonitorScreenTexture(isDark);
  const artBotanical = createArtTexture('botanical', isDark);
  const artConstellation = createArtTexture('constellation', isDark);
  const artAbstract = createArtTexture('abstract', isDark);
  const windowSky = createWindowSkyTexture(isDark);

  const all = [
    woodFurniture,
    woodFloor,
    wovenRug,
    wallPlaster,
    monitorScreen,
    artBotanical,
    artConstellation,
    artAbstract,
    windowSky,
  ];

  return {
    woodFurniture,
    woodFloor,
    wovenRug,
    wallPlaster,
    monitorScreen,
    artBotanical,
    artConstellation,
    artAbstract,
    windowSky,
    dispose: () => {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
