import { RoundedBox } from '@react-three/drei';
import { useMemo, useState } from 'react';
import type { AuthSceneTextures } from './authSceneTextures';

function setBodyPointer(active: boolean) {
  if (typeof document === 'undefined') return;
  document.body.style.cursor = active ? 'pointer' : '';
}

/* ── 1. Compact Tall Architectural Room Shell (5.2 × 5.2 × 4.35) ───────── */
export function CompactRoomShell({
  isDarkTheme,
  textures,
}: {
  isDarkTheme: boolean;
  textures: AuthSceneTextures;
}) {
  const outerShell = isDarkTheme ? '#10182b' : '#dbd2c7';
  const plinthColor = isDarkTheme ? '#0d1424' : '#cfc5b8';
  const trimColor = isDarkTheme ? '#23304f' : '#ebe4da';

  return (
    <group name="auth-compact-room-shell">
      {/* Crisp miniature base plinth */}
      <RoundedBox
        args={[5.62, 0.18, 5.62]}
        radius={0.03}
        smoothness={3}
        position={[-0.08, -0.1, -0.08]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={plinthColor} roughness={0.85} />
      </RoundedBox>

      {/* Textured wooden plank floor */}
      <mesh position={[0, 0, 0]} receiveShadow>
        <boxGeometry args={[5.24, 0.04, 5.24]} />
        <meshStandardMaterial
          map={textures.woodFloor}
          roughness={0.62}
          metalness={0.04}
        />
      </mesh>

      {/* Back Wall (Z = -2.62, height = 4.35) */}
      <group position={[0, 2.18, -2.72]}>
        <RoundedBox
          args={[5.54, 4.38, 0.2]}
          radius={0.02}
          smoothness={2}
          position={[-0.1, 0, -0.02]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={outerShell} roughness={0.88} />
        </RoundedBox>
        <mesh position={[0, 0, 0.095]} receiveShadow>
          <boxGeometry args={[5.26, 4.32, 0.02]} />
          <meshStandardMaterial map={textures.wallPlaster} roughness={0.92} />
        </mesh>
        {/* Baseboard */}
        <mesh position={[0, -2.06, 0.115]} receiveShadow>
          <boxGeometry args={[5.24, 0.2, 0.035]} />
          <meshStandardMaterial color={trimColor} roughness={0.78} />
        </mesh>
        {/* Top crown trim */}
        <mesh position={[0, 2.1, 0.115]}>
          <boxGeometry args={[5.26, 0.08, 0.04]} />
          <meshStandardMaterial color={trimColor} roughness={0.78} />
        </mesh>
      </group>

      {/* Left Wall (X = -2.62, height = 4.35) */}
      <group position={[-2.72, 2.18, 0]}>
        <RoundedBox
          args={[0.2, 4.38, 5.54]}
          radius={0.02}
          smoothness={2}
          position={[-0.02, 0, -0.1]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={outerShell} roughness={0.88} />
        </RoundedBox>
        <mesh position={[0.095, 0, 0]} receiveShadow>
          <boxGeometry args={[0.02, 4.32, 5.26]} />
          <meshStandardMaterial map={textures.wallPlaster} roughness={0.92} />
        </mesh>
        {/* Baseboard */}
        <mesh position={[0.115, -2.06, 0]} receiveShadow>
          <boxGeometry args={[0.035, 0.2, 5.24]} />
          <meshStandardMaterial color={trimColor} roughness={0.78} />
        </mesh>
        {/* Top crown trim */}
        <mesh position={[0.115, 2.1, 0]}>
          <boxGeometry args={[0.04, 0.08, 5.26]} />
          <meshStandardMaterial color={trimColor} roughness={0.78} />
        </mesh>
      </group>
    </group>
  );
}

/* ── 2. Floor-to-Ceiling Built-in Bookshelf (Left Wall) ────────────────── */
interface ShelfBookSpec {
  z: number;
  y: number;
  w: number;
  h: number;
  d: number;
  color: string;
  lean?: number;
}

const BOOK_PALETTE = [
  '#4e6e8f',
  '#c86d51',
  '#559e8a',
  '#d9a452',
  '#7464b8',
  '#e6dccb',
  '#3e4f73',
  '#b85c5c',
  '#6c8a6e',
  '#c99662',
];

export function FloorToCeilingBookshelf({
  isDarkTheme,
  textures,
  onHover,
}: {
  isDarkTheme: boolean;
  textures: AuthSceneTextures;
  onHover: (hovered: boolean) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const books = useMemo<ShelfBookSpec[]>(() => {
    const items: ShelfBookSpec[] = [];
    // Bay 1 (front-left, z: 0.22..1.92) & Bay 2 (back-left, z: -1.86..-0.16)
    const shelfYFront = [0.22, 0.9, 1.58, 2.26, 2.94];
    const shelfYBack = [1.58, 2.26, 2.94];

    // Fill Front Bay shelves
    shelfYFront.forEach((sy, sIdx) => {
      let curZ = 0.28;
      let count = 0;
      while (curZ < 1.8) {
        // Leave a tasteful gap on shelf 2 for cascading plant
        if (sIdx === 2 && curZ > 1.25) break;
        const thickness = 0.08 + ((sIdx * 7 + count * 13) % 5) * 0.016;
        const height = 0.36 + ((sIdx * 11 + count * 7) % 5) * 0.036;
        const depth = 0.32 + ((count * 3) % 3) * 0.04;
        const color = BOOK_PALETTE[(sIdx * 5 + count * 3) % BOOK_PALETTE.length];
        const lean = count === 6 && sIdx % 2 === 0 ? 0.14 : 0;
        items.push({
          z: curZ + thickness / 2,
          y: sy + height / 2,
          w: depth,
          h: height,
          d: thickness,
          color,
          lean,
        });
        curZ += thickness + 0.014 + (count === 4 ? 0.08 : 0);
        count++;
      }
    });

    // Fill Back Bay upper shelves (above lower storage cabinet)
    shelfYBack.forEach((sy, sIdx) => {
      let curZ = -1.78;
      let count = 0;
      while (curZ < -0.26) {
        if (sIdx === 1 && curZ > -0.78) break; // space for horizontal stack
        const thickness = 0.085 + ((sIdx * 5 + count * 11) % 4) * 0.018;
        const height = 0.35 + ((sIdx * 7 + count * 9) % 5) * 0.038;
        const depth = 0.32 + ((count * 5) % 3) * 0.035;
        const color = BOOK_PALETTE[(sIdx * 7 + count * 2 + 2) % BOOK_PALETTE.length];
        items.push({
          z: curZ + thickness / 2,
          y: sy + height / 2,
          w: depth,
          h: height,
          d: thickness,
          color,
        });
        curZ += thickness + 0.015;
        count++;
      }
    });

    return items;
  }, []);

  const cabinetColor = isDarkTheme ? '#3b4a69' : '#e6dfd4';
  const brassColor = '#d8ae60';

  return (
    <group
      position={[-2.24, 0.02, 0.04]}
      name="auth-bookshelf"
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        setBodyPointer(true);
        onHover(true);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        setHovered(false);
        setBodyPointer(false);
        onHover(false);
      }}
    >
      {/* Back wooden backing panel */}
      <mesh position={[-0.31, 1.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.04, 3.74, 4.02]} />
        <meshStandardMaterial
          map={textures.woodFurniture}
          color={isDarkTheme ? '#8a6b52' : '#c79c73'}
          roughness={0.78}
        />
      </mesh>

      {/* 3 Full-Height Vertical Uprights (back, center divider, front) */}
      {[-1.98, 0.04, 1.98].map((z, idx) => (
        <RoundedBox
          key={idx}
          args={[0.66, 3.76, 0.09]}
          radius={0.015}
          smoothness={2}
          position={[0, 1.88, z]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial map={textures.woodFurniture} roughness={0.62} />
        </RoundedBox>
      ))}

      {/* Decorative Top Cornice Ledge */}
      <RoundedBox
        args={[0.76, 0.09, 4.18]}
        radius={0.018}
        smoothness={2}
        position={[0.04, 3.78, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.58} />
      </RoundedBox>

      {/* Horizontal Shelves */}
      {[0.18, 0.86, 1.54, 2.22, 2.9, 3.6].map((y, idx) => (
        <RoundedBox
          key={idx}
          args={[0.62, 0.055, 3.94]}
          radius={0.012}
          smoothness={2}
          position={[0.01, y, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial map={textures.woodFurniture} roughness={0.64} />
        </RoundedBox>
      ))}

      {/* Lower Built-in Storage Cabinet in Back Bay (like Image 2!) */}
      <group position={[0.02, 0.56, -0.98]}>
        <RoundedBox args={[0.58, 0.94, 1.84]} radius={0.02} smoothness={2} castShadow receiveShadow>
          <meshStandardMaterial color={cabinetColor} roughness={0.76} />
        </RoundedBox>
        {/* Cabinet door seam & brass knobs */}
        <mesh position={[0.295, 0, 0]}>
          <boxGeometry args={[0.01, 0.84, 0.015]} />
          <meshStandardMaterial color={isDarkTheme ? '#20293d' : '#bfb5a6'} roughness={0.8} />
        </mesh>
        <mesh position={[0.31, 0.14, -0.14]} castShadow>
          <sphereGeometry args={[0.024, 10, 10]} />
          <meshStandardMaterial color={brassColor} roughness={0.35} metalness={0.55} />
        </mesh>
        <mesh position={[0.31, 0.14, 0.14]} castShadow>
          <sphereGeometry args={[0.024, 10, 10]} />
          <meshStandardMaterial color={brassColor} roughness={0.35} metalness={0.55} />
        </mesh>
      </group>

      {/* Small Terracotta Plant sitting on top of the lower cabinet */}
      <group position={[0.08, 1.05, -0.68]}>
        <mesh position={[0, 0.09, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.075, 0.18, 16]} />
          <meshStandardMaterial color="#d47a55" roughness={0.76} />
        </mesh>
        {[
          [0.06, 0.22, 0.04, 0.3],
          [-0.06, 0.24, -0.03, -0.35],
          [0.02, 0.26, -0.05, 0.2],
          [-0.04, 0.23, 0.06, -0.2],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[r, i * 1.4, r]} scale={[0.7, 1.3, 0.35]} castShadow>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#4fae93' : '#5fc2a4'} roughness={0.78} />
          </mesh>
        ))}
      </group>

      {/* 45+ Varied Vertical Books */}
      {books.map((b, i) => (
        <RoundedBox
          key={i}
          args={[b.w, b.h, b.d]}
          radius={0.01}
          smoothness={2}
          position={[0.04, b.y, b.z]}
          rotation={[b.lean ?? 0, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={b.color}
            emissive={hovered ? b.color : '#000000'}
            emissiveIntensity={hovered ? 0.16 : 0}
            roughness={0.72}
          />
        </RoundedBox>
      ))}

      {/* Horizontal Stacked Books on Back-Middle Shelf */}
      <group position={[0.04, 2.26, -0.46]}>
        <RoundedBox args={[0.34, 0.068, 0.44]} radius={0.01} smoothness={2} position={[0, 0.034, 0]} castShadow>
          <meshStandardMaterial color="#c86d51" roughness={0.72} />
        </RoundedBox>
        <RoundedBox args={[0.31, 0.062, 0.4]} radius={0.01} smoothness={2} position={[0.01, 0.098, 0.02]} rotation={[0, 0.12, 0]} castShadow>
          <meshStandardMaterial color="#e6dccb" roughness={0.76} />
        </RoundedBox>
        <RoundedBox args={[0.28, 0.058, 0.36]} radius={0.01} smoothness={2} position={[-0.01, 0.156, -0.01]} rotation={[0, -0.1, 0]} castShadow>
          <meshStandardMaterial color="#4e6e8f" roughness={0.72} />
        </RoundedBox>
      </group>

      {/* Cascading Trailing Ivy Plant on Front-Middle Shelf */}
      <group position={[0.14, 1.62, 1.56]}>
        <mesh position={[0, 0.08, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.085, 0.16, 14]} />
          <meshStandardMaterial color="#e8dfd2" roughness={0.72} />
        </mesh>
        {[
          [0.08, 0.18, 0.04],
          [0.18, 0.14, 0.12],
          [0.24, 0.02, 0.16],
          [0.26, -0.12, 0.18],
          [0.24, -0.26, 0.15],
          [0.14, 0.16, -0.08],
          [0.22, 0.06, -0.14],
          [0.25, -0.08, -0.16],
          [-0.04, 0.2, 0.06],
        ].map(([x, y, z], i) => (
          <mesh key={i} position={[x, y, z]} scale={[1.1, 0.65, 0.9]} castShadow>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? '#3f8f76' : '#55b093'}
              roughness={0.8}
            />
          </mesh>
        ))}
      </group>

      {/* Top Cornice Storytelling Props (Ceramic bowls, stacked vintage books, keepsake frame) */}
      <group position={[0.04, 3.83, 0]}>
        {/* Ceramic bowl + cup stack */}
        <mesh position={[0, 0.06, 0.55]} castShadow>
          <cylinderGeometry args={[0.14, 0.09, 0.11, 18]} />
          <meshStandardMaterial color="#e8dfd2" roughness={0.45} />
        </mesh>
        <mesh position={[0.02, 0.15, 0.55]} castShadow>
          <cylinderGeometry args={[0.09, 0.07, 0.09, 16]} />
          <meshStandardMaterial color="#5c7fa8" roughness={0.4} />
        </mesh>
        {/* Horizontal vintage book stack */}
        <RoundedBox args={[0.38, 0.07, 0.48]} radius={0.01} smoothness={2} position={[0, 0.035, -0.45]} castShadow>
          <meshStandardMaterial color="#7464b8" roughness={0.74} />
        </RoundedBox>
        <RoundedBox args={[0.34, 0.065, 0.44]} radius={0.01} smoothness={2} position={[0, 0.102, -0.43]} rotation={[0, 0.08, 0]} castShadow>
          <meshStandardMaterial color="#d9a452" roughness={0.74} />
        </RoundedBox>
        {/* Ceramic vase */}
        <mesh position={[0.02, 0.14, 1.25]} castShadow>
          <cylinderGeometry args={[0.075, 0.11, 0.28, 16]} />
          <meshStandardMaterial color="#c86d51" roughness={0.52} />
        </mesh>
        {/* Mini framed photo leaning on top */}
        <RoundedBox args={[0.04, 0.34, 0.28]} radius={0.008} smoothness={2} position={[-0.08, 0.17, -1.35]} rotation={[0, 0.18, -0.14]} castShadow>
          <meshStandardMaterial color="#4e3d32" roughness={0.65} />
        </RoundedBox>
      </group>

      {/* Warm Wall-Mounted Reading Sconce tucked beside the back bay (iconic warm pool from Image 2!) */}
      <group position={[0.32, 2.74, -1.94]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, 0.04, 14]} />
          <meshStandardMaterial color={brassColor} roughness={0.35} metalness={0.6} />
        </mesh>
        <mesh position={[0.08, -0.04, 0.04]} rotation={[0.3, 0, -0.4]}>
          <coneGeometry args={[0.11, 0.14, 16]} />
          <meshStandardMaterial color="#3c6e8c" roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[0.09, -0.09, 0.05]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial
            color="#fff0c4"
            emissive="#ffba59"
            emissiveIntensity={isDarkTheme ? 2.6 : 0.8}
          />
        </mesh>
        {isDarkTheme && (
          <pointLight
            position={[0.25, -0.18, 0.12]}
            color="#ff9e44"
            intensity={3.4}
            distance={5.2}
            decay={1.9}
          />
        )}
      </group>
    </group>
  );
}

/* ── 3. Detailed Recessed Window with Venetian Blinds & Sill Plants ────── */
export function DetailedWindow({
  isDarkTheme,
  textures,
}: {
  isDarkTheme: boolean;
  textures: AuthSceneTextures;
}) {
  const frameWood = isDarkTheme ? '#6d4b34' : '#c69362';
  const blindColor = isDarkTheme ? '#283657' : '#f4eee4';
  const slats = useMemo(() => Array.from({ length: 13 }, (_, i) => 0.88 - i * 0.085), []);

  return (
    <group position={[-0.08, 2.48, -2.56]} name="auth-window">
      {/* Sky / Starry Night backdrop */}
      <mesh position={[0, 0, -0.01]}>
        <planeGeometry args={[1.86, 1.98]} />
        <meshStandardMaterial
          map={textures.windowSky}
          emissive={isDarkTheme ? '#233b70' : '#fff7e6'}
          emissiveMap={textures.windowSky}
          emissiveIntensity={isDarkTheme ? 0.72 : 0.55}
          roughness={0.2}
        />
      </mesh>

      {/* Subtle glass reflection sheen */}
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={[1.84, 1.96]} />
        <meshPhysicalMaterial
          color={isDarkTheme ? '#7aa4f0' : '#ffffff'}
          transparent
          opacity={0.12}
          roughness={0.08}
          metalness={0.1}
        />
      </mesh>

      {/* Outer Frame */}
      <RoundedBox args={[2.06, 0.12, 0.14]} radius={0.015} smoothness={2} position={[0, 1.02, 0.05]} castShadow>
        <meshStandardMaterial color={frameWood} roughness={0.62} />
      </RoundedBox>
      <RoundedBox args={[0.12, 2.1, 0.14]} radius={0.015} smoothness={2} position={[-0.98, 0, 0.05]} castShadow>
        <meshStandardMaterial color={frameWood} roughness={0.62} />
      </RoundedBox>
      <RoundedBox args={[0.12, 2.1, 0.14]} radius={0.015} smoothness={2} position={[0.98, 0, 0.05]} castShadow>
        <meshStandardMaterial color={frameWood} roughness={0.62} />
      </RoundedBox>

      {/* Mullion Crossbars */}
      <mesh position={[0, 0, 0.03]}>
        <boxGeometry args={[0.055, 1.98, 0.045]} />
        <meshStandardMaterial color={frameWood} roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.18, 0.03]}>
        <boxGeometry args={[1.9, 0.055, 0.045]} />
        <meshStandardMaterial color={frameWood} roughness={0.65} />
      </mesh>

      {/* Top Wooden Blind Valence / Pelmet */}
      <RoundedBox args={[2.16, 0.16, 0.2]} radius={0.025} smoothness={3} position={[0, 1.06, 0.09]} castShadow>
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.58} />
      </RoundedBox>

      {/* Venetian Blind Slats (partially lowered across upper half) */}
      {slats.map((y, idx) => (
        <mesh key={idx} position={[0, y, 0.085]} rotation={[0.38, 0, 0]} castShadow>
          <boxGeometry args={[1.82, 0.055, 0.012]} />
          <meshStandardMaterial color={blindColor} roughness={0.7} />
        </mesh>
      ))}

      {/* Deep Protruding Wooden Windowsill */}
      <RoundedBox
        args={[2.18, 0.1, 0.34]}
        radius={0.02}
        smoothness={3}
        position={[0, -1.03, 0.14]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.58} />
      </RoundedBox>

      {/* 3 Miniature Sill Plants & Ceramic Vessel */}
      <group position={[-0.64, -0.98, 0.18]}>
        <mesh position={[0, 0.075, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.06, 0.15, 14]} />
          <meshStandardMaterial color="#d47a55" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.19, 0]} castShadow>
          <sphereGeometry args={[0.085, 12, 12]} />
          <meshStandardMaterial color="#4fae93" roughness={0.8} />
        </mesh>
      </group>
      <group position={[-0.36, -0.98, 0.19]}>
        <mesh position={[0, 0.065, 0]} castShadow>
          <cylinderGeometry args={[0.062, 0.055, 0.13, 14]} />
          <meshStandardMaterial color="#e8dfd2" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.16, 0]} scale={[0.7, 1.25, 0.7]} castShadow>
          <sphereGeometry args={[0.065, 12, 12]} />
          <meshStandardMaterial color="#5cc4a5" roughness={0.78} />
        </mesh>
      </group>
      <group position={[0.42, -0.98, 0.18]}>
        <mesh position={[0, 0.08, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.06, 0.16, 14]} />
          <meshStandardMaterial color="#738db5" roughness={0.5} />
        </mesh>
        {[
          [0.05, 0.21, 0.02, 0.35],
          [-0.05, 0.22, -0.02, -0.35],
          [0, 0.24, 0.04, 0.15],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[r, i * 2, r]} scale={[0.6, 1.3, 0.3]} castShadow>
            <sphereGeometry args={[0.065, 10, 10]} />
            <meshStandardMaterial color="#4da88e" roughness={0.78} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ── 4. Crafted Study Desk + Drawers + Monitor + Keyboard + Mug ────────── */
export function DetailedStudyDesk({
  position,
  isDarkTheme,
  textures,
}: {
  position: [number, number, number];
  isDarkTheme: boolean;
  textures: AuthSceneTextures;
}) {
  const brass = '#dbb160';
  const bezelColor = isDarkTheme ? '#313a54' : '#e8e3da';
  const matColor = isDarkTheme ? '#232c45' : '#dfd8cc';

  return (
    <group position={position} name="auth-study-desk">
      {/* Main Beveled Wooden Desktop (top surface at y = 0.90) */}
      <RoundedBox
        args={[2.56, 0.08, 1.02]}
        radius={0.022}
        smoothness={3}
        position={[0, 0.86, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.55} />
      </RoundedBox>

      {/* Under-desk Apron & Left Pencil Drawer */}
      <RoundedBox
        args={[1.66, 0.11, 0.88]}
        radius={0.015}
        smoothness={2}
        position={[-0.36, 0.77, -0.02]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.62} />
      </RoundedBox>
      {/* Left drawer pull */}
      <mesh position={[-0.4, 0.77, 0.435]} castShadow>
        <boxGeometry args={[0.18, 0.022, 0.025]} />
        <meshStandardMaterial color={brass} roughness={0.35} metalness={0.6} />
      </mesh>

      {/* Left Tapered Wooden Legs */}
      {[
        [-1.16, -0.4],
        [-1.16, 0.4],
      ].map(([x, z], idx) => (
        <mesh key={idx} position={[x, 0.42, z]} castShadow receiveShadow>
          <cylinderGeometry args={[0.044, 0.03, 0.84, 12]} />
          <meshStandardMaterial map={textures.woodFurniture} roughness={0.62} />
        </mesh>
      ))}
      {/* Left stretcher bar */}
      <mesh position={[-1.16, 0.18, 0]} castShadow>
        <boxGeometry args={[0.045, 0.045, 0.76]} />
        <meshStandardMaterial map={textures.woodFurniture} roughness={0.64} />
      </mesh>

      {/* Right-Hand 3-Drawer Pedestal Cabinet (like Image 2!) */}
      <group position={[0.88, 0.42, 0]}>
        <RoundedBox args={[0.74, 0.82, 0.94]} radius={0.02} smoothness={2} castShadow receiveShadow>
          <meshStandardMaterial map={textures.woodFurniture} roughness={0.6} />
        </RoundedBox>
        {[0.24, 0, -0.24].map((y, idx) => (
          <group key={idx} position={[0, y, 0.475]}>
            <RoundedBox args={[0.64, 0.2, 0.025]} radius={0.008} smoothness={2} castShadow>
              <meshStandardMaterial map={textures.woodFurniture} roughness={0.56} />
            </RoundedBox>
            <mesh position={[0, 0, 0.024]} castShadow>
              <boxGeometry args={[0.16, 0.022, 0.022]} />
              <meshStandardMaterial color={brass} roughness={0.32} metalness={0.65} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Desk Mat */}
      <RoundedBox args={[1.18, 0.01, 0.52]} radius={0.004} smoothness={2} position={[-0.22, 0.905, 0.16]} receiveShadow>
        <meshStandardMaterial color={matColor} roughness={0.92} />
      </RoundedBox>

      {/* Desktop Monitor (glowing Gaptera concept graph screen!) */}
      <group position={[-0.26, 0.9, -0.24]} rotation={[0, 0.12, 0]}>
        {/* Stand base */}
        <RoundedBox args={[0.3, 0.022, 0.22]} radius={0.008} smoothness={2} position={[0, 0.011, 0]} castShadow>
          <meshStandardMaterial color={bezelColor} roughness={0.45} metalness={0.2} />
        </RoundedBox>
        {/* Neck */}
        <mesh position={[0, 0.14, -0.04]} rotation={[-0.12, 0, 0]} castShadow>
          <boxGeometry args={[0.09, 0.24, 0.035]} />
          <meshStandardMaterial color={bezelColor} roughness={0.45} metalness={0.2} />
        </mesh>
        {/* Display housing */}
        <group position={[0, 0.36, 0.01]} rotation={[-0.06, 0, 0]}>
          <RoundedBox args={[0.78, 0.5, 0.05]} radius={0.025} smoothness={3} castShadow>
            <meshStandardMaterial color={bezelColor} roughness={0.42} metalness={0.18} />
          </RoundedBox>
          <mesh position={[0, 0, 0.027]}>
            <planeGeometry args={[0.7, 0.42]} />
            <meshStandardMaterial
              map={textures.monitorScreen}
              emissive={isDarkTheme ? '#4cc9f0' : '#ffffff'}
              emissiveMap={textures.monitorScreen}
              emissiveIntensity={isDarkTheme ? 1.15 : 0.32}
              roughness={0.22}
            />
          </mesh>
          {isDarkTheme && (
            <pointLight
              position={[0, 0, 0.34]}
              color="#4cc9f0"
              intensity={1.7}
              distance={3.0}
              decay={2}
            />
          )}
        </group>
      </group>

      {/* Compact Mechanical Keyboard */}
      <group position={[-0.36, 0.915, 0.12]} rotation={[0.04, 0.08, 0]}>
        <RoundedBox args={[0.52, 0.026, 0.18]} radius={0.008} smoothness={2} castShadow receiveShadow>
          <meshStandardMaterial color={isDarkTheme ? '#2c344d' : '#ede7dc'} roughness={0.6} />
        </RoundedBox>
        {[-0.05, 0, 0.05].map((z, r) => (
          <mesh key={r} position={[0, 0.017, z]} castShadow>
            <boxGeometry args={[0.46, 0.014, 0.036]} />
            <meshStandardMaterial color={r === 1 ? '#7464e8' : '#faf6ef'} roughness={0.65} />
          </mesh>
        ))}
      </group>

      {/* Wireless Mouse */}
      <mesh position={[0.0, 0.918, 0.14]} scale={[0.75, 0.55, 1.15]} castShadow>
        <sphereGeometry args={[0.048, 14, 12]} />
        <meshStandardMaterial color={isDarkTheme ? '#3f4968' : '#f4efe7'} roughness={0.5} />
      </mesh>

      {/* Ceramic Coffee Mug on Wooden Coaster */}
      <group position={[-0.82, 0.9, 0.24]}>
        <mesh position={[0, 0.008, 0]} receiveShadow>
          <cylinderGeometry args={[0.075, 0.075, 0.016, 16]} />
          <meshStandardMaterial color="#8f6342" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.072, 0]} castShadow>
          <cylinderGeometry args={[0.052, 0.046, 0.12, 18]} />
          <meshStandardMaterial color="#d47a55" roughness={0.42} />
        </mesh>
        <mesh position={[0.055, 0.072, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.028, 0.009, 8, 14, Math.PI]} />
          <meshStandardMaterial color="#d47a55" roughness={0.42} />
        </mesh>
      </group>

      {/* Wooden Pencil Cup with Stationery */}
      <group position={[0.42, 0.9, -0.3]}>
        <mesh position={[0, 0.065, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.045, 0.13, 14]} />
          <meshStandardMaterial color="#4e6e8f" roughness={0.58} />
        </mesh>
        {[
          [0.015, 0.14, 0.01, 0.15, '#f4c75e'],
          [-0.018, 0.15, -0.01, -0.18, '#ff9876'],
          [0.0, 0.145, -0.02, 0.08, '#55bfa6'],
        ].map(([x, y, z, r, c], i) => (
          <mesh key={i} position={[x as number, y as number, z as number]} rotation={[r as number, 0, r as number]} castShadow>
            <cylinderGeometry args={[0.008, 0.008, 0.16, 8]} />
            <meshStandardMaterial color={c as string} roughness={0.55} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ── 5. Ergonomic Upholstered Swivel Study Chair ───────────────────────── */
export function SwivelStudyChair({
  position,
  rotation = [0, 0, 0],
  isDarkTheme,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  isDarkTheme: boolean;
}) {
  const fabric = isDarkTheme ? '#42527a' : '#6f7ca6';
  const fabricDark = isDarkTheme ? '#313d5c' : '#58648c';
  const metal = isDarkTheme ? '#282f42' : '#4a4e5e';
  const spokes = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5);

  return (
    <group position={position} rotation={rotation} name="auth-swivel-chair">
      {/* 5-star caster base */}
      <mesh position={[0, 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.042, 0.048, 0.07, 14]} />
        <meshStandardMaterial color={metal} roughness={0.4} metalness={0.5} />
      </mesh>
      {spokes.map((angle, i) => (
        <group key={i} rotation={[0, angle, 0]}>
          <mesh position={[0, 0.085, 0.17]} rotation={[Math.PI / 2 - 0.12, 0, 0]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 0.34, 8]} />
            <meshStandardMaterial color={metal} roughness={0.42} metalness={0.5} />
          </mesh>
          {/* Caster wheel */}
          <mesh position={[0, 0.032, 0.33]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.028, 0.028, 0.024, 12]} />
            <meshStandardMaterial color="#1f2330" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Central gas lift piston */}
      <mesh position={[0, 0.29, 0]} castShadow>
        <cylinderGeometry args={[0.032, 0.038, 0.38, 14]} />
        <meshStandardMaterial color={metal} roughness={0.35} metalness={0.6} />
      </mesh>

      {/* Seat cushion (top at y = 0.56) */}
      <RoundedBox
        args={[0.64, 0.11, 0.6]}
        radius={0.045}
        smoothness={4}
        position={[0, 0.505, 0.02]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={fabric} roughness={0.88} />
      </RoundedBox>

      {/* Backrest spine */}
      <mesh position={[0, 0.68, -0.28]} rotation={[-0.22, 0, 0]} castShadow>
        <boxGeometry args={[0.1, 0.36, 0.04]} />
        <meshStandardMaterial color={metal} roughness={0.45} metalness={0.4} />
      </mesh>

      {/* Sculpted curved ergonomic backrest */}
      <RoundedBox
        args={[0.58, 0.56, 0.1]}
        radius={0.048}
        smoothness={4}
        position={[0, 0.89, -0.28]}
        rotation={[-0.08, 0, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={fabric} roughness={0.88} />
      </RoundedBox>
      {/* Backrest shell trim */}
      <RoundedBox
        args={[0.54, 0.5, 0.04]}
        radius={0.03}
        smoothness={3}
        position={[0, 0.89, -0.32]}
        rotation={[-0.08, 0, 0]}
      >
        <meshStandardMaterial color={fabricDark} roughness={0.82} />
      </RoundedBox>
    </group>
  );
}

/* ── 6. Gallery Wall Artwork + Rug + Sculptural Floor Plants + Props ───── */
export function EnvironmentalProps({
  isDarkTheme,
  textures,
}: {
  isDarkTheme: boolean;
  textures: AuthSceneTextures;
}) {
  const frameColor = isDarkTheme ? '#593d2b' : '#b58457';
  const matBorder = isDarkTheme ? '#2a334d' : '#fbf8f3';

  return (
    <group name="auth-environmental-props">
      {/* Large Woven Patterned Rug (exact 0..1 boxGeometry UV mapping for crisp single-border motif) */}
      <group position={[0.22, 0.028, 0.42]}>
        <mesh receiveShadow>
          <boxGeometry args={[3.05, 0.022, 2.65]} />
          <meshStandardMaterial map={textures.wovenRug} roughness={0.96} />
        </mesh>
        {/* Subtle fringe edges */}
        <mesh position={[-1.55, -0.004, 0]} receiveShadow>
          <boxGeometry args={[0.06, 0.01, 2.58]} />
          <meshStandardMaterial color={isDarkTheme ? '#3b4a70' : '#dfd5c5'} roughness={0.95} />
        </mesh>
        <mesh position={[1.55, -0.004, 0]} receiveShadow>
          <boxGeometry args={[0.06, 0.01, 2.58]} />
          <meshStandardMaterial color={isDarkTheme ? '#3b4a70' : '#dfd5c5'} roughness={0.95} />
        </mesh>
      </group>

      {/* Framed Gallery Wall Art (Back Wall, Right of Window) */}
      {/* Top tall constellation print */}
      <group position={[1.42, 3.04, -2.58]}>
        <RoundedBox args={[0.68, 0.88, 0.045]} radius={0.01} smoothness={2} castShadow>
          <meshStandardMaterial color={frameColor} roughness={0.62} />
        </RoundedBox>
        <mesh position={[0, 0, 0.025]}>
          <planeGeometry args={[0.58, 0.78]} />
          <meshStandardMaterial color={matBorder} roughness={0.85} />
        </mesh>
        <mesh position={[0, 0, 0.028]}>
          <planeGeometry args={[0.5, 0.68]} />
          <meshStandardMaterial map={textures.artConstellation} roughness={0.75} />
        </mesh>
      </group>
      {/* Middle botanical print */}
      <group position={[1.52, 2.02, -2.58]}>
        <RoundedBox args={[0.66, 0.72, 0.045]} radius={0.01} smoothness={2} castShadow>
          <meshStandardMaterial color={frameColor} roughness={0.62} />
        </RoundedBox>
        <mesh position={[0, 0, 0.026]}>
          <planeGeometry args={[0.54, 0.6]} />
          <meshStandardMaterial map={textures.artBotanical} roughness={0.78} />
        </mesh>
      </group>
      {/* Small abstract square print */}
      <group position={[2.16, 1.98, -2.58]}>
        <RoundedBox args={[0.42, 0.44, 0.04]} radius={0.01} smoothness={2} castShadow>
          <meshStandardMaterial color={frameColor} roughness={0.62} />
        </RoundedBox>
        <mesh position={[0, 0, 0.024]}>
          <planeGeometry args={[0.34, 0.36]} />
          <meshStandardMaterial map={textures.artAbstract} roughness={0.78} />
        </mesh>
      </group>

      {/* Lush Sculptural Floor Plant (Front-Right of Rug, like Image 2!) */}
      <group position={[1.42, 0.02, 1.15]}>
        <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.18, 0.48, 22]} />
          <meshStandardMaterial color={isDarkTheme ? '#3b5868' : '#e6ded2'} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.46, 0]} castShadow>
          <cylinderGeometry args={[0.27, 0.25, 0.055, 22]} />
          <meshStandardMaterial color={isDarkTheme ? '#2e4552' : '#d47a55'} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.03, 16]} />
          <meshStandardMaterial color="#423025" roughness={0.95} />
        </mesh>
        {/* 9 Broad Arched Calathea/Monstera Leaves */}
        {[
          { pos: [0.22, 0.72, 0.16], rot: [0.55, 0.4, -0.45], c: '#48a88b', s: [0.16, 0.34, 0.035] },
          { pos: [-0.24, 0.78, 0.14], rot: [0.45, -0.5, 0.55], c: '#58be9e', s: [0.15, 0.32, 0.035] },
          { pos: [0.18, 0.84, -0.2], rot: [-0.5, 0.6, -0.38], c: '#3f967c', s: [0.16, 0.35, 0.035] },
          { pos: [-0.18, 0.76, -0.22], rot: [-0.55, -0.5, 0.42], c: '#50b394', s: [0.15, 0.33, 0.035] },
          { pos: [0.02, 0.96, 0.18], rot: [0.42, 0.1, 0.08], c: '#61c7a6', s: [0.14, 0.32, 0.035] },
          { pos: [-0.04, 1.02, -0.06], rot: [-0.25, 0.3, -0.1], c: '#4fae90', s: [0.15, 0.36, 0.035] },
          { pos: [0.28, 0.62, -0.04], rot: [0.1, 0.2, -0.78], c: '#3d8f76', s: [0.14, 0.3, 0.03] },
          { pos: [-0.26, 0.64, -0.02], rot: [-0.1, -0.2, 0.75], c: '#55ba9a', s: [0.14, 0.28, 0.03] },
        ].map((l, idx) => (
          <mesh
            key={idx}
            position={l.pos as [number, number, number]}
            rotation={l.rot as [number, number, number]}
            scale={l.s as [number, number, number]}
            castShadow
          >
            <sphereGeometry args={[1, 12, 10]} />
            <meshStandardMaterial color={l.c} roughness={0.72} />
          </mesh>
        ))}
      </group>

      {/* Floor Book Stack + Small Potted Succulent (Front-Left of Rug, like Image 2!) */}
      <group position={[-0.82, 0.04, 1.48]} rotation={[0, 0.32, 0]}>
        <RoundedBox args={[0.52, 0.09, 0.38]} radius={0.012} smoothness={2} position={[0, 0.045, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#3c527a" roughness={0.74} />
        </RoundedBox>
        <RoundedBox args={[0.46, 0.08, 0.34]} radius={0.012} smoothness={2} position={[0.01, 0.13, 0.01]} rotation={[0, -0.14, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#c86d51" roughness={0.74} />
        </RoundedBox>
        {/* Small ceramic pot on top of stack */}
        <mesh position={[0.02, 0.24, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.072, 0.14, 14]} />
          <meshStandardMaterial color="#e6ded2" roughness={0.58} />
        </mesh>
        {[
          [0.04, 0.36, 0.02, 0.28],
          [-0.04, 0.38, -0.02, -0.32],
          [0.01, 0.4, -0.04, 0.14],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} rotation={[r, i * 2.1, r]} scale={[0.55, 1.35, 0.25]} castShadow>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#55bfa6' : '#459e86'} roughness={0.76} />
          </mesh>
        ))}
      </group>

      {/* Angled Wooden Book / Magazine Caddy beside Bookshelf Base */}
      <group position={[-1.46, 0.04, 0.88]} rotation={[0, 0.62, 0]}>
        <RoundedBox args={[0.46, 0.38, 0.36]} radius={0.025} smoothness={3} position={[0, 0.19, 0]} castShadow receiveShadow>
          <meshStandardMaterial map={textures.woodFurniture} roughness={0.62} />
        </RoundedBox>
        <RoundedBox args={[0.38, 0.24, 0.26]} radius={0.015} smoothness={2} position={[0, 0.28, 0.06]} castShadow>
          <meshStandardMaterial color={isDarkTheme ? '#1a2338' : '#7a573d'} roughness={0.85} />
        </RoundedBox>
        {/* Study binder peeking out */}
        <RoundedBox args={[0.32, 0.28, 0.05]} radius={0.008} smoothness={2} position={[0, 0.32, -0.02]} rotation={[-0.18, 0, 0]} castShadow>
          <meshStandardMaterial color="#f4c75e" roughness={0.72} />
        </RoundedBox>
      </group>

      {/* Right-Edge Cozy Study Floor Cluster (Book pile + small canister) */}
      <group position={[1.95, 0.04, 0.12]} rotation={[0, -0.25, 0]}>
        <RoundedBox args={[0.44, 0.08, 0.34]} radius={0.012} smoothness={2} position={[0, 0.04, 0]} castShadow>
          <meshStandardMaterial color="#c86d51" roughness={0.74} />
        </RoundedBox>
        <RoundedBox args={[0.4, 0.075, 0.3]} radius={0.012} smoothness={2} position={[0, 0.118, 0.01]} rotation={[0, 0.15, 0]} castShadow>
          <meshStandardMaterial color="#e8dfd2" roughness={0.78} />
        </RoundedBox>
        <mesh position={[-0.08, 0.22, 0.38]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, 0.16, 16]} />
          <meshStandardMaterial color={isDarkTheme ? '#3b4a69' : '#6c8a6e'} roughness={0.55} />
        </mesh>
      </group>

      {/* Scattered Study Flashcards / Notes on the Woven Rug */}
      {[
        { pos: [0.42, 0.046, 1.24], rot: 0.24, color: '#fffaf0', size: [0.24, 0.18] },
        { pos: [0.64, 0.046, 1.12], rot: -0.38, color: '#fef4d8', size: [0.18, 0.14] },
        { pos: [-0.22, 0.046, 1.56], rot: 0.52, color: '#eef5fe', size: [0.22, 0.16] },
      ].map((card, i) => (
        <mesh
          key={i}
          position={card.pos as [number, number, number]}
          rotation={[-Math.PI / 2, 0, card.rot]}
          receiveShadow
        >
          <planeGeometry args={card.size as [number, number]} />
          <meshStandardMaterial color={card.color} roughness={0.88} />
        </mesh>
      ))}
    </group>
  );
}
