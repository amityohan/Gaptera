import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { createAuthSceneTextures } from './authSceneTextures';
import { AuthStudyCharacter } from './AuthStudyCharacter';
import {
  CompactRoomShell,
  DetailedStudyDesk,
  DetailedWindow,
  EnvironmentalProps,
  FloorToCeilingBookshelf,
  SwivelStudyChair,
} from './AuthStudyFurniture';

export interface AuthSceneHoverHint {
  id: 'notebook' | 'books' | 'clock' | 'globe' | 'bookshelf' | 'lamp';
  tag: string;
  message: string;
  tone: 'violet' | 'mint' | 'amber' | 'blue';
}

export interface AuthStudyRoomSceneProps {
  isDarkTheme: boolean;
  reducedMotion: boolean;
  resetSignal: number;
  onHoverHintChange: (hint: AuthSceneHoverHint | null) => void;
}

const DEFAULT_CAMERA_POS: [number, number, number] = [9.4, 7.9, 9.4];
const DEFAULT_TARGET: [number, number, number] = [-0.14, 1.52, -0.14];

function setBodyPointer(active: boolean) {
  if (typeof document === 'undefined') return;
  document.body.style.cursor = active ? 'pointer' : '';
}

/* ── Camera Controller + Tight Framing + Smooth Reset ──────────────────── */
function CameraController({
  resetSignal,
  onDragChange,
}: {
  resetSignal: number;
  onDragChange: (dragging: boolean) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, size } = useThree();
  const isResettingRef = useRef(false);
  const targetPos = useMemo(() => new THREE.Vector3(...DEFAULT_CAMERA_POS), []);
  const targetLook = useMemo(() => new THREE.Vector3(...DEFAULT_TARGET), []);

  // Frame diorama generously (~80% of hero stage height/width) without clipping
  const baseZoom = useMemo(() => {
    const minDim = Math.min(size.width, size.height);
    return THREE.MathUtils.clamp(minDim * 0.126, 62, 92);
  }, [size.width, size.height]);

  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = baseZoom;
      camera.updateProjectionMatrix();
    }
  }, [camera, baseZoom]);

  useEffect(() => {
    if (resetSignal > 0) {
      isResettingRef.current = true;
    }
  }, [resetSignal]);

  useFrame((_, delta) => {
    if (!isResettingRef.current || !controlsRef.current) return;
    const step = 1 - Math.exp(-7 * Math.min(delta, 0.05));
    camera.position.lerp(targetPos, step);
    controlsRef.current.target.lerp(targetLook, step);

    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = THREE.MathUtils.lerp(camera.zoom, baseZoom, step);
      camera.updateProjectionMatrix();
    }

    controlsRef.current.update();

    if (
      camera.position.distanceTo(targetPos) < 0.03 &&
      controlsRef.current.target.distanceTo(targetLook) < 0.03
    ) {
      camera.position.copy(targetPos);
      controlsRef.current.target.copy(targetLook);
      if (camera instanceof THREE.OrthographicCamera) {
        camera.zoom = baseZoom;
        camera.updateProjectionMatrix();
      }
      controlsRef.current.update();
      isResettingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={DEFAULT_TARGET}
      enablePan={false}
      enableDamping
      dampingFactor={0.075}
      minZoom={52}
      maxZoom={128}
      minPolarAngle={Math.PI / 5.5}
      maxPolarAngle={Math.PI / 2.35}
      minAzimuthAngle={0.14}
      maxAzimuthAngle={Math.PI / 2 - 0.14}
      onStart={() => {
        isResettingRef.current = false;
        onDragChange(true);
      }}
      onEnd={() => onDragChange(false)}
    />
  );
}

/* ── Renderer Exposure Sync ────────────────────────────────────────────── */
function ToneMappingSync({ isDarkTheme }: { isDarkTheme: boolean }) {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = isDarkTheme ? 1.12 : 1.02;
  }, [gl, isDarkTheme]);
  return null;
}

/* ── Subtle Cursor-Following Parallax Rig ──────────────────────────────── */
function ParallaxRoomRig({
  isDragging,
  reducedMotion,
  children,
}: {
  isDragging: boolean;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const targetY =
      reducedMotion || isDragging
        ? 0
        : THREE.MathUtils.clamp(state.pointer.x * 0.055, -0.055, 0.055);
    const targetX =
      reducedMotion || isDragging
        ? 0
        : THREE.MathUtils.clamp(-state.pointer.y * 0.025, -0.025, 0.025);
    const step = 1 - Math.exp(-4.5 * Math.min(delta, 0.05));
    groupRef.current.rotation.y = THREE.MathUtils.lerp(
      groupRef.current.rotation.y,
      targetY,
      step,
    );
    groupRef.current.rotation.x = THREE.MathUtils.lerp(
      groupRef.current.rotation.x,
      targetX,
      step,
    );
  });

  return <group ref={groupRef}>{children}</group>;
}

/* ── Interactive Architect Desk Lamp ───────────────────────────────────── */
function InteractiveDeskLamp({
  position,
  isOn,
  isDarkTheme,
  onToggle,
  onHover,
}: {
  position: [number, number, number];
  isOn: boolean;
  isDarkTheme: boolean;
  onToggle: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={position}
      name="auth-desk-lamp"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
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
      {/* Weighted base */}
      <mesh position={[0, 0.024, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.125, 0.145, 0.048, 20]} />
        <meshStandardMaterial
          color={hovered ? '#f4c75e' : '#d8ae60'}
          roughness={0.34}
          metalness={0.55}
        />
      </mesh>
      {/* Lower twin articulated arm */}
      <mesh position={[0.04, 0.25, -0.02]} rotation={[0.06, 0, -0.2]} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 0.44, 10]} />
        <meshStandardMaterial color="#d8ae60" roughness={0.35} metalness={0.55} />
      </mesh>
      {/* Brass elbow joint */}
      <mesh position={[0.09, 0.46, -0.04]} castShadow>
        <sphereGeometry args={[0.028, 12, 12]} />
        <meshStandardMaterial color="#c99b4a" roughness={0.32} metalness={0.6} />
      </mesh>
      {/* Upper arm reaching over desk & notebook */}
      <mesh position={[-0.08, 0.62, 0.08]} rotation={[0.45, 0, 0.72]} castShadow>
        <cylinderGeometry args={[0.013, 0.013, 0.46, 10]} />
        <meshStandardMaterial color="#d8ae60" roughness={0.35} metalness={0.55} />
      </mesh>
      {/* Iconic sculpted metal architect shade */}
      <group position={[-0.26, 0.7, 0.17]} rotation={[0.35, 0.2, 0.55]}>
        <mesh castShadow>
          <coneGeometry args={[0.155, 0.2, 22, 1, false]} />
          <meshStandardMaterial
            color={isOn ? '#486c96' : '#3a5473'}
            emissive={isOn ? '#ffbd59' : '#000000'}
            emissiveIntensity={isOn ? 0.24 : 0}
            roughness={0.42}
            metalness={0.28}
          />
        </mesh>
        {/* Glowing warm bulb */}
        <mesh position={[0, -0.075, 0]}>
          <sphereGeometry args={[0.052, 14, 14]} />
          <meshStandardMaterial
            color={isOn ? '#fff3cc' : '#b8b2a8'}
            emissive={isOn ? '#ffbe55' : '#000000'}
            emissiveIntensity={isOn ? (isDarkTheme ? 3.2 : 1.6) : 0}
            roughness={0.2}
          />
        </mesh>
        {isOn && (
          <pointLight
            position={[-0.05, -0.22, 0.06]}
            color="#ffaa48"
            intensity={isDarkTheme ? 5.8 : 2.1}
            distance={isDarkTheme ? 6.5 : 4.2}
            decay={1.85}
          />
        )}
      </group>
    </group>
  );
}

/* ── Interactive Brass & Enamel Globe ──────────────────────────────────── */
function InteractiveGlobe({
  position,
  reducedMotion,
  onHover,
}: {
  position: [number, number, number];
  reducedMotion: boolean;
  onHover: (hovered: boolean) => void;
}) {
  const sphereGroupRef = useRef<THREE.Group>(null);
  const spinVelocityRef = useRef(0);
  const [hovered, setHovered] = useState(false);

  useFrame((_, delta) => {
    if (!sphereGroupRef.current) return;
    const dt = Math.min(delta, 0.05);
    if (spinVelocityRef.current > 0.01) {
      sphereGroupRef.current.rotation.y += spinVelocityRef.current * dt;
      spinVelocityRef.current *= Math.exp(-2.0 * dt);
    } else if (!reducedMotion) {
      sphereGroupRef.current.rotation.y += 0.14 * dt;
    }
  });

  return (
    <group
      position={position}
      name="auth-globe"
      onClick={(e) => {
        e.stopPropagation();
        spinVelocityRef.current = reducedMotion ? 1.8 : 10.0;
      }}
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
      {/* Turned wooden base */}
      <mesh position={[0, 0.022, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.11, 0.135, 0.044, 18]} />
        <meshStandardMaterial color="#8f6342" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.09, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.026, 0.11, 12]} />
        <meshStandardMaterial color="#d8ae60" roughness={0.32} metalness={0.55} />
      </mesh>
      {/* Brass meridian arc */}
      <mesh position={[0, 0.28, 0]} rotation={[0, 0.35, -0.22]} castShadow>
        <torusGeometry args={[0.205, 0.014, 10, 26, Math.PI * 1.15]} />
        <meshStandardMaterial
          color={hovered ? '#f4c75e' : '#d8ae60'}
          roughness={0.32}
          metalness={0.55}
        />
      </mesh>
      {/* Tilted rotating globe */}
      <group position={[0, 0.28, 0]} rotation={[0.12, 0, -0.24]}>
        <group ref={sphereGroupRef}>
          <mesh castShadow>
            <sphereGeometry args={[0.175, 24, 24]} />
            <meshStandardMaterial
              color={hovered ? '#67a0eb' : '#4f86cf'}
              roughness={0.48}
            />
          </mesh>
          {/* Stylized sage continents */}
          <mesh position={[0.095, 0.055, 0.12]}>
            <sphereGeometry args={[0.065, 10, 10]} />
            <meshStandardMaterial color="#67c2a3" roughness={0.78} />
          </mesh>
          <mesh position={[-0.1, 0.03, 0.11]}>
            <sphereGeometry args={[0.058, 10, 10]} />
            <meshStandardMaterial color="#67c2a3" roughness={0.78} />
          </mesh>
          <mesh position={[0.03, -0.07, -0.13]}>
            <sphereGeometry args={[0.06, 10, 10]} />
            <meshStandardMaterial color="#67c2a3" roughness={0.78} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/* ── Interactive Open Notebook (Feynman Technique) ─────────────────────── */
function InteractiveNotebook({
  position,
  onHover,
}: {
  position: [number, number, number];
  onHover: (hovered: boolean) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const targetY = hovered ? 0.042 : 0;
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY,
      1 - Math.exp(-9 * Math.min(delta, 0.05)),
    );
  });

  return (
    <group
      position={position}
      rotation={[0, -0.14, 0]}
      name="auth-notebook"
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
      <group ref={groupRef}>
        <RoundedBox args={[0.46, 0.02, 0.34]} radius={0.008} smoothness={2} castShadow receiveShadow>
          <meshStandardMaterial color={hovered ? '#8878f2' : '#7464e8'} roughness={0.68} />
        </RoundedBox>
        <RoundedBox
          args={[0.205, 0.024, 0.3]}
          radius={0.005}
          smoothness={2}
          position={[-0.11, 0.015, 0]}
          rotation={[0, 0, 0.04]}
          receiveShadow
        >
          <meshStandardMaterial color="#fffaf0" roughness={0.88} />
        </RoundedBox>
        <RoundedBox
          args={[0.205, 0.024, 0.3]}
          radius={0.005}
          smoothness={2}
          position={[0.11, 0.015, 0]}
          rotation={[0, 0, -0.04]}
          receiveShadow
        >
          <meshStandardMaterial color="#fffaf0" roughness={0.88} />
        </RoundedBox>
        {[-0.07, -0.02, 0.03, 0.08].map((z, idx) => (
          <mesh key={idx} position={[-0.11, 0.03, z]}>
            <boxGeometry args={[0.13, 0.003, 0.01]} />
            <meshStandardMaterial color="#968fb0" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0.1, 0.03, -0.02]}>
          <boxGeometry args={[0.09, 0.004, 0.08]} />
          <meshStandardMaterial color="#f4c75e" roughness={0.75} />
        </mesh>
      </group>
    </group>
  );
}

/* ── Interactive Stacked Desk Books (Active Recall) ────────────────────── */
function InteractiveBookStack({
  position,
  onHover,
}: {
  position: [number, number, number];
  onHover: (hovered: boolean) => void;
}) {
  const topBookRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((_, delta) => {
    if (!topBookRef.current) return;
    const targetY = hovered ? 0.23 : 0.185;
    topBookRef.current.position.y = THREE.MathUtils.lerp(
      topBookRef.current.position.y,
      targetY,
      1 - Math.exp(-9 * Math.min(delta, 0.05)),
    );
  });

  return (
    <group
      position={position}
      rotation={[0, 0.2, 0]}
      name="auth-book-stack"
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
      {/* Bottom thick reference book */}
      <RoundedBox args={[0.42, 0.068, 0.32]} radius={0.01} smoothness={2} position={[0, 0.034, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#4e6e8f" roughness={0.72} />
      </RoundedBox>
      {/* Second book */}
      <RoundedBox args={[0.38, 0.062, 0.29]} radius={0.01} smoothness={2} position={[0.01, 0.098, 0.01]} rotation={[0, 0.14, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#c86d51" roughness={0.72} />
      </RoundedBox>
      {/* Third cream book */}
      <RoundedBox args={[0.36, 0.055, 0.27]} radius={0.01} smoothness={2} position={[-0.01, 0.155, -0.01]} rotation={[0, -0.08, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#e8dfd2" roughness={0.78} />
      </RoundedBox>
      {/* Top highlighted book (lifts on hover) */}
      <group ref={topBookRef} position={[0, 0.185, 0]} rotation={[0, 0.1, 0]}>
        <RoundedBox args={[0.33, 0.056, 0.24]} radius={0.01} smoothness={2} position={[0, 0.028, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            color={hovered ? '#5ccca8' : '#55bfa6'}
            roughness={0.68}
          />
        </RoundedBox>
      </group>
    </group>
  );
}

/* ── Interactive Wall Clock (Spaced Repetition) ────────────────────────── */
function InteractiveWallClock({
  position,
  reducedMotion,
  onHover,
}: {
  position: [number, number, number];
  reducedMotion: boolean;
  onHover: (hovered: boolean) => void;
}) {
  const minuteHandRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((state) => {
    if (reducedMotion || !minuteHandRef.current) return;
    minuteHandRef.current.rotation.z = -state.clock.getElapsedTime() * 0.25;
  });

  return (
    <group
      position={position}
      name="auth-wall-clock"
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
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.065, 28]} />
        <meshStandardMaterial
          color={hovered ? '#79a9ef' : '#b88456'}
          roughness={0.55}
        />
      </mesh>
      <mesh position={[0, 0, 0.036]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.265, 0.265, 0.01, 28]} />
        <meshStandardMaterial color="#fbf8f1" roughness={0.82} />
      </mesh>
      {[0, 1, 2, 3].map((i) => {
        const angle = (i * Math.PI) / 2;
        return (
          <mesh
            key={i}
            position={[Math.sin(angle) * 0.21, Math.cos(angle) * 0.21, 0.046]}
          >
            <boxGeometry args={[0.02, 0.048, 0.008]} />
            <meshStandardMaterial color="#4a4659" roughness={0.6} />
          </mesh>
        );
      })}
      <mesh position={[0.045, 0.04, 0.052]} rotation={[0, 0, -0.85]}>
        <boxGeometry args={[0.02, 0.12, 0.008]} />
        <meshStandardMaterial color="#1f1c2b" roughness={0.5} />
      </mesh>
      <mesh ref={minuteHandRef} position={[0, 0, 0.058]}>
        <boxGeometry args={[0.014, 0.18, 0.008]} />
        <meshStandardMaterial color="#7464e8" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0, 0.064]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.012, 12]} />
        <meshStandardMaterial color="#ff9876" roughness={0.4} />
      </mesh>
    </group>
  );
}

/* ── Main Diorama Scene Contents ───────────────────────────────────────── */
function StudyRoomDiorama({
  isDarkTheme,
  reducedMotion,
  resetSignal,
  onHoverHintChange,
}: AuthStudyRoomSceneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [lampOn, setLampOn] = useState(true);

  const textures = useMemo(
    () => createAuthSceneTextures(isDarkTheme),
    [isDarkTheme],
  );

  useEffect(() => {
    return () => {
      textures.dispose();
      setBodyPointer(false);
    };
  }, [textures]);

  return (
    <>
      <ToneMappingSync isDarkTheme={isDarkTheme} />

      {/* Physically balanced lighting with rich contrast in BOTH light and dark mode */}
      <ambientLight
        intensity={isDarkTheme ? 0.18 : 0.34}
        color={isDarkTheme ? '#7596d8' : '#fff6eb'}
      />
      <hemisphereLight
        args={[
          isDarkTheme ? '#4c73c4' : '#e8f1ff',
          isDarkTheme ? '#1a1524' : '#c9b398',
          isDarkTheme ? 0.32 : 0.48,
        ]}
      />

      {/* Primary Key Directional Light (Warm Morning Sun in Light Mode / Cool Moonlight in Dark Mode) */}
      <directionalLight
        position={isDarkTheme ? [-4.5, 10.5, 6.2] : [6.2, 11.8, 5.4]}
        intensity={isDarkTheme ? 1.05 : 1.75}
        color={isDarkTheme ? '#6793eb' : '#fff2db'}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-4.6}
        shadow-camera-right={4.6}
        shadow-camera-top={4.6}
        shadow-camera-bottom={-4.6}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      {/* Secondary Rim / Bounce Light for Edge Separation */}
      <directionalLight
        position={isDarkTheme ? [7.0, 5.0, -4.0] : [-6.5, 7.5, 3.5]}
        intensity={isDarkTheme ? 0.36 : 0.42}
        color={isDarkTheme ? '#9a8cf2' : '#d6e3ff'}
      />

      <CameraController resetSignal={resetSignal} onDragChange={setIsDragging} />

      <ParallaxRoomRig isDragging={isDragging} reducedMotion={reducedMotion}>
        <group position={[0, 0, 0]}>
          {/* Compact Tall Cutaway Room Shell */}
          <CompactRoomShell isDarkTheme={isDarkTheme} textures={textures} />

          {/* Floor-to-Ceiling Built-in Bookshelf (Left Wall) */}
          <FloorToCeilingBookshelf
            isDarkTheme={isDarkTheme}
            textures={textures}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'bookshelf',
                      tag: 'Memory Palace',
                      message: 'Give every concept a place.',
                      tone: 'violet',
                    }
                  : null,
              )
            }
          />

          {/* Detailed Recessed Window with Venetian Blinds & Sill Plants (Back Wall) */}
          <DetailedWindow isDarkTheme={isDarkTheme} textures={textures} />

          {/* Interactive Wall Clock (Back Wall, Right of Window) */}
          <InteractiveWallClock
            position={[2.22, 3.08, -2.56]}
            reducedMotion={reducedMotion}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'clock',
                      tag: 'Spaced Repetition',
                      message: 'Revisit knowledge before you forget it.',
                      tone: 'blue',
                    }
                  : null,
              )
            }
          />

          {/* Gallery Wall Art, Woven Rug, Floor Plants, Book Stacks & Cozy Props */}
          <EnvironmentalProps isDarkTheme={isDarkTheme} textures={textures} />

          {/* Crafted Wooden Study Desk Directly Under the Window */}
          <DetailedStudyDesk
            position={[0.28, 0.02, -1.78]}
            isDarkTheme={isDarkTheme}
            textures={textures}
          />

          {/* Interactive Open Notebook on Desk */}
          <InteractiveNotebook
            position={[0.42, 0.93, -1.52]}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'notebook',
                      tag: 'Feynman Technique',
                      message: 'Explain it in your own words.',
                      tone: 'amber',
                    }
                  : null,
              )
            }
          />

          {/* Interactive Stacked Study Books on Desk Left */}
          <InteractiveBookStack
            position={[-0.68, 0.92, -1.94]}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'books',
                      tag: 'Active Recall',
                      message: "Recall, don't just reread.",
                      tone: 'mint',
                    }
                  : null,
              )
            }
          />

          {/* Interactive Architect Desk Lamp on Desk Right */}
          <InteractiveDeskLamp
            position={[0.92, 0.92, -1.94]}
            isOn={lampOn}
            isDarkTheme={isDarkTheme}
            onToggle={() => setLampOn((prev) => !prev)}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'lamp',
                      tag: 'Study Lamp',
                      message: lampOn
                        ? 'Click to switch lamp off.'
                        : 'Click to switch lamp on.',
                      tone: 'amber',
                    }
                  : null,
              )
            }
          />

          {/* Interactive Spinning Globe on Right Drawer Pedestal */}
          <InteractiveGlobe
            position={[1.28, 0.92, -1.52]}
            reducedMotion={reducedMotion}
            onHover={(hovered) =>
              onHoverHintChange(
                hovered
                  ? {
                      id: 'globe',
                      tag: 'Memory Palace',
                      message: 'Give every concept a place. Click to spin.',
                      tone: 'violet',
                    }
                  : null,
              )
            }
          />

          {/* Ergonomic Swivel Chair + Seated Stylized Student Character */}
          <SwivelStudyChair
            position={[0.14, 0.02, -0.92]}
            rotation={[0, Math.PI - 0.24, 0]}
            isDarkTheme={isDarkTheme}
          />
          <AuthStudyCharacter
            position={[0.14, 0.02, -0.92]}
            rotation={[0, Math.PI - 0.24, 0]}
            isDarkTheme={isDarkTheme}
            reducedMotion={reducedMotion}
          />

          {/* Soft Grounded Contact Shadows */}
          <ContactShadows
            position={[0, 0.03, 0]}
            opacity={isDarkTheme ? 0.55 : 0.34}
            scale={7.6}
            blur={2.1}
            far={4.2}
          />
        </group>
      </ParallaxRoomRig>
    </>
  );
}

export default function AuthStudyRoomScene(props: AuthStudyRoomSceneProps) {
  const [isVisible, setIsVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  );

  useEffect(() => {
    const handleVisibility = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  return (
    <Canvas
      orthographic
      shadows="percentage"
      dpr={[1, 2]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={{ position: DEFAULT_CAMERA_POS, zoom: 74, near: -30, far: 60 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
      }}
      style={{ width: '100%', height: '100%', background: 'transparent' }}
    >
      <StudyRoomDiorama {...props} />
    </Canvas>
  );
}
