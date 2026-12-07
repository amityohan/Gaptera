import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';
import type { PalaceObjectId } from '../../types/learning';
import type { RoomObjectState } from '../../utils/memoryPalaceLayout';
import {
  SelectableObjectWrapper,
  type PalaceInteractionMode,
} from './LandmarkMeshes';

interface RoomEnvironmentProps {
  isDarkTheme?: boolean;
  mode: PalaceInteractionMode;
  objectsById: Record<PalaceObjectId, RoomObjectState>;
  selectedObjectId: PalaceObjectId | null;
  onSelectObject: (objectId: PalaceObjectId) => void;
  combinedMode?: boolean;
}

const PLANK_COLORS = ['#c99c6e', '#be8f61', '#cfa376', '#c39567'];

/**
 * Reusable stylized isometric miniature living room.
 * Architectural shell (plinth, plank floor, rug, cutaway walls) is non-selectable,
 * while all 8 composite furniture objects are individually selectable as single
 * logical entities in Customize Palace mode (and as landmarks in Practice Mode).
 */
export function RoomEnvironment({
  isDarkTheme = false,
  mode,
  objectsById,
  selectedObjectId,
  onSelectObject,
  combinedMode = false,
}: RoomEnvironmentProps) {
  const planks = useMemo(() => {
    const count = 12;
    const totalDepth = 6.32;
    const plankDepth = totalDepth / count;
    return Array.from({ length: count }, (_, i) => ({
      z: -3.16 + plankDepth * (i + 0.5),
      depth: plankDepth - 0.018,
      color: PLANK_COLORS[i % PLANK_COLORS.length],
    }));
  }, []);

  const wallInteriorBack = isDarkTheme ? '#567e7c' : '#6f9a97';
  const wallInteriorLeft = isDarkTheme ? '#5f8986' : '#78a3a0';
  const wallOuterShell = isDarkTheme ? '#2f3546' : '#e6e0d4';
  const trimColor = isDarkTheme ? '#dcd6ca' : '#f5f0e6';
  const plinthColor = isDarkTheme ? '#232836' : '#d5ccbc';

  return (
    <group name="memory-palace-room-environment">
      {/* === ARCHITECTURAL MODEL PLINTH & WOODEN PLANK FLOOR (Non-selectable) === */}
      {!combinedMode && (
        <RoundedBox
          args={[6.96, 0.28, 6.96]}
          radius={0.04}
          smoothness={3}
          position={[-0.12, -0.18, -0.12]}
          receiveShadow
          castShadow
        >
          <meshStandardMaterial color={plinthColor} roughness={0.85} />
        </RoundedBox>
      )}

      <mesh position={[0, -0.03, 0]} receiveShadow>
        <boxGeometry args={[6.4, 0.04, 6.4]} />
        <meshStandardMaterial color="#7d5a3b" roughness={0.9} />
      </mesh>

      {planks.map((plank, idx) => (
        <RoundedBox
          key={idx}
          args={[6.36, 0.05, plank.depth]}
          radius={0.012}
          smoothness={2}
          position={[0, -0.015, plank.z]}
          receiveShadow
        >
          <meshStandardMaterial color={plank.color} roughness={0.68} />
        </RoundedBox>
      ))}

      {/* Cozy Woven Area Rug */}
      <group position={[-0.65, 0.018, 0.68]}>
        <RoundedBox
          args={[3.35, 0.03, 2.55]}
          radius={0.014}
          smoothness={2}
          receiveShadow
        >
          <meshStandardMaterial color="#efe6d6" roughness={0.95} />
        </RoundedBox>
        <mesh position={[-1.25, 0.016, 0]} receiveShadow>
          <boxGeometry args={[0.14, 0.005, 2.46]} />
          <meshStandardMaterial color="#c97457" roughness={0.92} />
        </mesh>
        <mesh position={[1.25, 0.016, 0]} receiveShadow>
          <boxGeometry args={[0.14, 0.005, 2.46]} />
          <meshStandardMaterial color="#c97457" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.016, 0]} receiveShadow>
          <boxGeometry args={[2.1, 0.004, 1.9]} />
          <meshStandardMaterial color="#e6dac6" roughness={0.95} />
        </mesh>
      </group>

      {/* === BACK WALL (Z = -3.2, Non-selectable) === */}
      <group position={[0, 1.78, -3.34]}>
        {combinedMode ? (
          <mesh position={[-0.14, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[6.68, 3.6, 0.28]} />
            <meshStandardMaterial color={wallOuterShell} roughness={0.85} />
          </mesh>
        ) : (
          <RoundedBox
            args={[6.88, 3.6, 0.28]}
            radius={0.025}
            smoothness={2}
            position={[-0.14, 0, -0.02]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={wallOuterShell} roughness={0.85} />
          </RoundedBox>
        )}
        <mesh position={[0, 0, 0.13]} receiveShadow>
          <boxGeometry args={[6.44, 3.52, 0.04]} />
          <meshStandardMaterial color={wallInteriorBack} roughness={0.88} />
        </mesh>
        <mesh position={[0, -0.78, 0.16]} receiveShadow>
          <boxGeometry args={[6.42, 0.06, 0.04]} />
          <meshStandardMaterial color={trimColor} roughness={0.75} />
        </mesh>
        <mesh position={[0, -1.66, 0.165]} receiveShadow>
          <boxGeometry args={[6.42, 0.2, 0.05]} />
          <meshStandardMaterial color={trimColor} roughness={0.72} />
        </mesh>
      </group>

      {/* === LEFT WALL (X = -3.2, Non-selectable) === */}
      <group position={[-3.34, 1.78, 0]}>
        {combinedMode ? (
          <mesh position={[0, 0, -0.14]} castShadow receiveShadow>
            <boxGeometry args={[0.28, 3.6, 6.68]} />
            <meshStandardMaterial color={wallOuterShell} roughness={0.85} />
          </mesh>
        ) : (
          <RoundedBox
            args={[0.28, 3.6, 6.84]}
            radius={0.025}
            smoothness={2}
            position={[-0.02, 0, -0.14]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={wallOuterShell} roughness={0.85} />
          </RoundedBox>
        )}
        <mesh position={[0.13, 0, 0]} receiveShadow>
          <boxGeometry args={[0.04, 3.52, 6.44]} />
          <meshStandardMaterial color={wallInteriorLeft} roughness={0.88} />
        </mesh>
        <mesh position={[0.16, -0.78, 0]} receiveShadow>
          <boxGeometry args={[0.04, 0.06, 6.42]} />
          <meshStandardMaterial color={trimColor} roughness={0.75} />
        </mesh>
        <mesh position={[0.165, -1.66, 0]} receiveShadow>
          <boxGeometry args={[0.05, 0.2, 6.42]} />
          <meshStandardMaterial color={trimColor} roughness={0.72} />
        </mesh>
      </group>

      {/* === 1. WINDOW WITH CURTAINS (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.window}
        mode={mode}
        isSelected={selectedObjectId === 'window'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.12, 1.66, 1.82]}
          radius={0.02}
          smoothness={2}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </RoundedBox>
        <mesh position={[0.045, 0, 0]}>
          <boxGeometry args={[0.04, 1.44, 1.58]} />
          <meshStandardMaterial
            color="#d8eef9"
            emissive="#fff3d6"
            emissiveIntensity={0.48}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0.072, 0, 0]}>
          <boxGeometry args={[0.03, 1.46, 0.055]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <mesh position={[0.072, 0.06, 0]}>
          <boxGeometry args={[0.03, 0.055, 1.6]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <RoundedBox
          args={[0.24, 0.07, 1.98]}
          radius={0.018}
          smoothness={2}
          position={[0.08, -0.84, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e9dfd0" roughness={0.72} />
        </RoundedBox>
        <mesh
          position={[0.16, 0.96, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.022, 0.022, 2.38, 12]} />
          <meshStandardMaterial color="#c9a259" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0.16, 0.96, -1.21]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial color="#c9a259" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0.16, 0.96, 1.21]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial color="#c9a259" metalness={0.55} roughness={0.35} />
        </mesh>
        {[-0.94, 0.94].map((zOffset, sideIdx) => (
          <group key={sideIdx} position={[0.14, -0.08, zOffset]}>
            {[-0.1, 0, 0.1].map((pleat, pIdx) => (
              <mesh
                key={pIdx}
                position={[pIdx === 1 ? 0.025 : 0, 0, pleat]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[0.075, 0.095, 2.02, 12]} />
                <meshStandardMaterial color="#f6efe2" roughness={0.92} />
              </mesh>
            ))}
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* === 2. WALNUT BOOKSHELF (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.bookshelf}
        mode={mode}
        isSelected={selectedObjectId === 'bookshelf'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.08, 2.34, 0.52]}
          radius={0.015}
          smoothness={2}
          position={[-0.66, 1.19, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#8f6343" roughness={0.72} />
        </RoundedBox>
        <RoundedBox
          args={[0.08, 2.34, 0.52]}
          radius={0.015}
          smoothness={2}
          position={[0.66, 1.19, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#8f6343" roughness={0.72} />
        </RoundedBox>
        <mesh position={[0, 1.19, -0.24]} receiveShadow>
          <boxGeometry args={[1.3, 2.3, 0.04]} />
          <meshStandardMaterial color="#7b5336" roughness={0.82} />
        </mesh>
        {[0.14, 0.74, 1.34, 1.88, 2.35].map((y, idx) => (
          <RoundedBox
            key={idx}
            args={[1.38, 0.06, 0.54]}
            radius={0.014}
            smoothness={2}
            position={[0, y, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#9c6e4b" roughness={0.68} />
          </RoundedBox>
        ))}
        {[
          { x: -0.45, y: 0.34, h: 0.34, c: '#4f7a7c' },
          { x: -0.34, y: 0.31, h: 0.28, c: '#d27b5b' },
          { x: -0.23, y: 0.35, h: 0.36, c: '#e0b354' },
          { x: -0.12, y: 0.32, h: 0.3, c: '#5c6b8e' },
          { x: 0.28, y: 0.33, h: 0.32, c: '#869c77' },
          { x: 0.4, y: 0.3, h: 0.26, c: '#b86252' },
          { x: -0.42, y: 0.94, h: 0.3, c: '#d7a44b' },
          { x: -0.31, y: 0.96, h: 0.34, c: '#5d7c89' },
          { x: -0.2, y: 0.92, h: 0.26, c: '#c8725b' },
          { x: -0.44, y: 1.54, h: 0.32, c: '#537a6f' },
          { x: -0.33, y: 1.51, h: 0.26, c: '#d89a5c' },
          { x: -0.22, y: 1.55, h: 0.34, c: '#6e658f' },
          { x: -0.38, y: 2.08, h: 0.28, c: '#c87556' },
          { x: -0.26, y: 2.1, h: 0.32, c: '#5e8784' },
          { x: 0.22, y: 2.07, h: 0.26, c: '#d4ab54' },
          { x: 0.34, y: 2.09, h: 0.3, c: '#71688f' },
        ].map((b, i) => (
          <RoundedBox
            key={i}
            args={[0.09, b.h, 0.3]}
            radius={0.01}
            smoothness={2}
            position={[b.x, b.y, 0.02]}
            castShadow
          >
            <meshStandardMaterial color={b.c} roughness={0.78} />
          </RoundedBox>
        ))}
      </SelectableObjectWrapper>

      {/* === 3. MID-CENTURY CONSOLE (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.console_table}
        mode={mode}
        isSelected={selectedObjectId === 'console_table'}
        onSelect={onSelectObject}
      >
        {[
          [-0.66, -0.18],
          [0.66, -0.18],
          [-0.66, 0.18],
          [0.66, 0.18],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.16, lz]} castShadow>
            <cylinderGeometry args={[0.032, 0.022, 0.32, 10]} />
            <meshStandardMaterial color="#875c3c" roughness={0.7} />
          </mesh>
        ))}
        <RoundedBox
          args={[1.56, 0.56, 0.54]}
          radius={0.028}
          smoothness={3}
          position={[0, 0.58, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#b48358" roughness={0.68} />
        </RoundedBox>
        {[-0.36, 0.36].map((dx, i) => (
          <group key={i} position={[dx, 0.58, 0.275]}>
            <RoundedBox args={[0.66, 0.44, 0.025]} radius={0.012} smoothness={2}>
              <meshStandardMaterial color="#c49468" roughness={0.66} />
            </RoundedBox>
            <mesh position={[i === 0 ? 0.24 : -0.24, 0, 0.024]}>
              <sphereGeometry args={[0.026, 10, 10]} />
              <meshStandardMaterial
                color="#d4ad63"
                metalness={0.55}
                roughness={0.35}
              />
            </mesh>
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* === 4. STUDY DESK (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.study_desk}
        mode={mode}
        isSelected={selectedObjectId === 'study_desk'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[1.66, 0.075, 0.82]}
          radius={0.025}
          smoothness={3}
          position={[0, 0.905, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#c69567" roughness={0.64} />
        </RoundedBox>
        <mesh position={[-0.7, 0.44, -0.28]} castShadow>
          <cylinderGeometry args={[0.035, 0.026, 0.88, 10]} />
          <meshStandardMaterial color="#8c6141" roughness={0.72} />
        </mesh>
        <mesh position={[-0.7, 0.44, 0.28]} castShadow>
          <cylinderGeometry args={[0.035, 0.026, 0.88, 10]} />
          <meshStandardMaterial color="#8c6141" roughness={0.72} />
        </mesh>
        <RoundedBox
          args={[0.52, 0.84, 0.72]}
          radius={0.025}
          smoothness={2}
          position={[0.52, 0.44, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#ab7b51" roughness={0.7} />
        </RoundedBox>
        {[0.62, 0.28].map((dy, idx) => (
          <group key={idx} position={[0.52, dy, 0.365]}>
            <RoundedBox args={[0.42, 0.26, 0.02]} radius={0.01} smoothness={2}>
              <meshStandardMaterial color="#be8e62" roughness={0.66} />
            </RoundedBox>
            <mesh position={[0, 0, 0.024]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.012, 0.012, 0.14, 8]} />
              <meshStandardMaterial
                color="#d4ad63"
                metalness={0.55}
                roughness={0.35}
              />
            </mesh>
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* === 5. STUDY CHAIR (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.study_chair}
        mode={mode}
        isSelected={selectedObjectId === 'study_chair'}
        onSelect={onSelectObject}
      >
        {[
          [-0.22, -0.22],
          [0.22, -0.22],
          [-0.22, 0.22],
          [0.22, 0.22],
        ].map(([cx, cz], i) => (
          <mesh key={i} position={[cx, 0.25, cz]} castShadow>
            <cylinderGeometry args={[0.026, 0.02, 0.5, 10]} />
            <meshStandardMaterial color="#8a5f40" roughness={0.72} />
          </mesh>
        ))}
        <RoundedBox
          args={[0.56, 0.07, 0.54]}
          radius={0.028}
          smoothness={3}
          position={[0, 0.52, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e8dfd0" roughness={0.86} />
        </RoundedBox>
        <RoundedBox
          args={[0.54, 0.42, 0.07]}
          radius={0.028}
          smoothness={3}
          position={[0, 0.78, 0.24]}
          rotation={[-0.1, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#9c6e4b" roughness={0.7} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* === 6. PLUSH SOFA (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.sofa}
        mode={mode}
        isSelected={selectedObjectId === 'sofa'}
        onSelect={onSelectObject}
      >
        {[
          [-0.42, -0.88],
          [0.42, -0.88],
          [-0.42, 0.88],
          [0.42, 0.88],
        ].map(([sx, sz], i) => (
          <mesh key={i} position={[sx, 0.12, sz]} castShadow>
            <cylinderGeometry args={[0.036, 0.024, 0.24, 10]} />
            <meshStandardMaterial color="#7e5638" roughness={0.72} />
          </mesh>
        ))}
        <RoundedBox
          args={[1.04, 0.24, 2.08]}
          radius={0.05}
          smoothness={3}
          position={[0, 0.32, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#e4d8c5" roughness={0.88} />
        </RoundedBox>
        {[-0.44, 0.44].map((cz, i) => (
          <RoundedBox
            key={i}
            args={[0.88, 0.18, 0.84]}
            radius={0.06}
            smoothness={3}
            position={[0.06, 0.5, cz]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#efe5d5" roughness={0.9} />
          </RoundedBox>
        ))}
        <RoundedBox
          args={[0.26, 0.72, 2.08]}
          radius={0.07}
          smoothness={3}
          position={[-0.4, 0.72, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#dfd1bc" roughness={0.9} />
        </RoundedBox>
        {[-0.44, 0.44].map((cz, i) => (
          <RoundedBox
            key={i}
            args={[0.22, 0.48, 0.82]}
            radius={0.07}
            smoothness={3}
            position={[-0.22, 0.76, cz]}
            rotation={[0, 0, -0.14]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#f2e9da" roughness={0.92} />
          </RoundedBox>
        ))}
        {[-0.96, 0.96].map((az, i) => (
          <RoundedBox
            key={i}
            args={[0.98, 0.46, 0.22]}
            radius={0.07}
            smoothness={3}
            position={[0, 0.62, az]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#dfd1bc" roughness={0.9} />
          </RoundedBox>
        ))}
        <RoundedBox
          args={[0.16, 0.34, 0.36]}
          radius={0.055}
          smoothness={3}
          position={[-0.04, 0.72, -0.62]}
          rotation={[0.24, 0.32, -0.22]}
          castShadow
        >
          <meshStandardMaterial color="#e0ad48" roughness={0.92} />
        </RoundedBox>
        <RoundedBox
          args={[0.16, 0.32, 0.34]}
          radius={0.055}
          smoothness={3}
          position={[-0.03, 0.71, 0.62]}
          rotation={[-0.22, -0.28, -0.2]}
          castShadow
        >
          <meshStandardMaterial color="#cf7356" roughness={0.92} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* === 7. COFFEE TABLE (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.coffee_table}
        mode={mode}
        isSelected={selectedObjectId === 'coffee_table'}
        onSelect={onSelectObject}
      >
        {[
          [-0.54, -0.34],
          [0.54, -0.34],
          [-0.54, 0.34],
          [0.54, 0.34],
        ].map(([tx, tz], i) => (
          <mesh key={i} position={[tx, 0.24, tz]} castShadow>
            <cylinderGeometry args={[0.032, 0.022, 0.48, 10]} />
            <meshStandardMaterial color="#8c6141" roughness={0.7} />
          </mesh>
        ))}
        <RoundedBox
          args={[1.18, 0.04, 0.72]}
          radius={0.015}
          smoothness={2}
          position={[0, 0.2, 0]}
          receiveShadow
        >
          <meshStandardMaterial color="#b48358" roughness={0.72} />
        </RoundedBox>
        <RoundedBox
          args={[1.38, 0.075, 0.94]}
          radius={0.032}
          smoothness={3}
          position={[0, 0.505, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#c89769" roughness={0.64} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* === 8. STANDING FLOOR LAMP (Selectable Composite Object) === */}
      <SelectableObjectWrapper
        objectState={objectsById.floor_lamp}
        mode={mode}
        isSelected={selectedObjectId === 'floor_lamp'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.2, 0.22, 0.06, 20]} />
          <meshStandardMaterial color="#c59c52" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.98, 0]} castShadow>
          <cylinderGeometry args={[0.024, 0.028, 1.9, 12]} />
          <meshStandardMaterial color="#c59c52" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.96, 0]} castShadow>
          <cylinderGeometry args={[0.18, 0.26, 0.36, 20]} />
          <meshStandardMaterial
            color="#f8eedc"
            emissive="#ffdfa6"
            emissiveIntensity={0.35}
            roughness={0.85}
          />
        </mesh>
      </SelectableObjectWrapper>

      {/* === AMBIENT CORNER PLANT (Decorative) === */}
      <group position={[2.68, 0, -2.58]}>
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.22, 0.16, 0.44, 16]} />
          <meshStandardMaterial color="#c97457" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.43, 0]}>
          <cylinderGeometry args={[0.19, 0.19, 0.04, 14]} />
          <meshStandardMaterial color="#4e3829" roughness={0.95} />
        </mesh>
        {[
          { p: [0, 0.72, 0] as [number, number, number], r: [0.15, 0, 0.1] as [number, number, number], s: 0.22 },
          { p: [-0.12, 0.62, 0.1] as [number, number, number], r: [0.4, 0.4, 0.3] as [number, number, number], s: 0.18 },
          { p: [0.13, 0.64, -0.06] as [number, number, number], r: [-0.3, -0.3, -0.35] as [number, number, number], s: 0.19 },
          { p: [0.08, 0.56, 0.14] as [number, number, number], r: [0.5, -0.4, -0.2] as [number, number, number], s: 0.16 },
        ].map((leaf, i) => (
          <mesh key={i} position={leaf.p} rotation={leaf.r} castShadow>
            <sphereGeometry args={[leaf.s, 10, 10]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#558768' : '#659978'} roughness={0.82} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
