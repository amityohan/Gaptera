import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';
import type { PalaceObjectId } from '../../types/learning';
import type { RoomObjectState } from '../../utils/memoryPalaceLayout';
import {
  SelectableObjectWrapper,
  type PalaceInteractionMode,
} from './LandmarkMeshes';
import { RoomShell, type RoomShellPalette } from './RoomShell';

interface BedroomEnvironmentProps {
  isDarkTheme?: boolean;
  mode: PalaceInteractionMode;
  objectsById: Record<PalaceObjectId, RoomObjectState>;
  selectedObjectId: PalaceObjectId | null;
  onSelectObject: (objectId: PalaceObjectId) => void;
  combinedMode?: boolean;
}

const BEDROOM_PLANKS = ['#d2b38c', '#c9a880', '#d7ba94', '#cda982'];

export function BedroomEnvironment({
  isDarkTheme = false,
  mode,
  objectsById,
  selectedObjectId,
  onSelectObject,
  combinedMode = false,
}: BedroomEnvironmentProps) {
  const palette: RoomShellPalette = useMemo(
    () => ({
      wallInteriorBack: isDarkTheme ? '#5d6b8a' : '#8596b8',
      wallInteriorLeft: isDarkTheme ? '#677494' : '#95a1c2',
      wallOuterShell: isDarkTheme ? '#2f3546' : '#e7e2da',
      trimColor: isDarkTheme ? '#dcd7ce' : '#f7f3ec',
      plinthColor: isDarkTheme ? '#232836' : '#d8d2c6',
      subfloorColor: '#8d7255',
      plankColors: BEDROOM_PLANKS,
    }),
    [isDarkTheme],
  );

  const trimColor = palette.trimColor;

  return (
    <group name="memory-palace-bedroom">
      <RoomShell palette={palette} combinedMode={combinedMode} />

      {/* Soft lavender & cream woven bedroom rug */}
      <group position={[0.15, 0.018, 0.35]}>
        <RoundedBox
          args={[3.2, 0.03, 2.7]}
          radius={0.014}
          smoothness={2}
          receiveShadow
        >
          <meshStandardMaterial color="#f2ece6" roughness={0.95} />
        </RoundedBox>
        <mesh position={[0, 0.016, -1.08]} receiveShadow>
          <boxGeometry args={[3.04, 0.005, 0.14]} />
          <meshStandardMaterial color="#9c93ba" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.016, 1.08]} receiveShadow>
          <boxGeometry args={[3.04, 0.005, 0.14]} />
          <meshStandardMaterial color="#9c93ba" roughness={0.92} />
        </mesh>
      </group>

      {/* 1. COZY BED WITH PILLOWS & BLANKET */}
      <SelectableObjectWrapper
        objectState={objectsById.bed}
        mode={mode}
        isSelected={selectedObjectId === 'bed'}
        onSelect={onSelectObject}
      >
        {/* Wooden bed legs */}
        {[
          [-0.82, -1.08],
          [0.82, -1.08],
          [-0.82, 1.08],
          [0.82, 1.08],
        ].map(([bx, bz], i) => (
          <mesh key={i} position={[bx, 0.12, bz]} castShadow>
            <cylinderGeometry args={[0.04, 0.03, 0.24, 10]} />
            <meshStandardMaterial color="#9c7553" roughness={0.7} />
          </mesh>
        ))}
        {/* Bed frame */}
        <RoundedBox
          args={[1.82, 0.24, 2.34]}
          radius={0.04}
          smoothness={3}
          position={[0, 0.32, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#b48a64" roughness={0.68} />
        </RoundedBox>
        {/* Slatted warm wood headboard */}
        <RoundedBox
          args={[1.86, 1.12, 0.14]}
          radius={0.04}
          smoothness={3}
          position={[0, 0.78, -1.16]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#a87e58" roughness={0.68} />
        </RoundedBox>
        {/* Plush mattress & cream duvet */}
        <RoundedBox
          args={[1.68, 0.26, 2.16]}
          radius={0.07}
          smoothness={3}
          position={[0, 0.56, 0.02]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#f6f1e9" roughness={0.92} />
        </RoundedBox>
        {/* Muted lavender folded throw blanket at foot of bed */}
        <RoundedBox
          args={[1.74, 0.2, 0.84]}
          radius={0.06}
          smoothness={3}
          position={[0, 0.62, 0.66]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#958bb8" roughness={0.92} />
        </RoundedBox>
        {/* Two plush sleeping pillows */}
        {[-0.44, 0.44].map((px, i) => (
          <RoundedBox
            key={i}
            args={[0.68, 0.2, 0.42]}
            radius={0.07}
            smoothness={3}
            position={[px, 0.76, -0.78]}
            rotation={[0.18, 0, 0]}
            castShadow
          >
            <meshStandardMaterial
              color={i === 0 ? '#ebe4f2' : '#dfe7f2'}
              roughness={0.92}
            />
          </RoundedBox>
        ))}
      </SelectableObjectWrapper>

      {/* 2. BEDSIDE TABLE */}
      <SelectableObjectWrapper
        objectState={objectsById.bedside_table}
        mode={mode}
        isSelected={selectedObjectId === 'bedside_table'}
        onSelect={onSelectObject}
      >
        {[
          [-0.26, -0.2],
          [0.26, -0.2],
          [-0.26, 0.2],
          [0.26, 0.2],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.14, lz]} castShadow>
            <cylinderGeometry args={[0.026, 0.02, 0.28, 10]} />
            <meshStandardMaterial color="#9c7553" roughness={0.7} />
          </mesh>
        ))}
        <RoundedBox
          args={[0.68, 0.36, 0.54]}
          radius={0.025}
          smoothness={2}
          position={[0, 0.44, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#c49b74" roughness={0.68} />
        </RoundedBox>
        <RoundedBox
          args={[0.56, 0.22, 0.024]}
          radius={0.01}
          smoothness={2}
          position={[0, 0.44, 0.27]}
        >
          <meshStandardMaterial color="#d2ab84" roughness={0.66} />
        </RoundedBox>
        <mesh position={[0, 0.44, 0.29]}>
          <sphereGeometry args={[0.026, 10, 10]} />
          <meshStandardMaterial color="#d4ad63" metalness={0.55} roughness={0.35} />
        </mesh>
      </SelectableObjectWrapper>

      {/* 3. ALARM CLOCK */}
      <SelectableObjectWrapper
        objectState={objectsById.alarm_clock}
        mode={mode}
        isSelected={selectedObjectId === 'alarm_clock'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.11, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, 0.06, 20]} />
          <meshStandardMaterial color="#6e86b0" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.11, 0.032]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.078, 0.078, 0.008, 20]} />
          <meshStandardMaterial color="#faf6ee" roughness={0.85} />
        </mesh>
        {/* Twin brass bells */}
        {[-0.065, 0.065].map((bx, i) => (
          <mesh key={i} position={[bx, 0.2, 0]} castShadow>
            <sphereGeometry args={[0.034, 12, 12]} />
            <meshStandardMaterial color="#d4ad63" metalness={0.6} roughness={0.32} />
          </mesh>
        ))}
        {/* Clock hands */}
        <mesh position={[0.01, 0.125, 0.038]} rotation={[0, 0, -0.5]}>
          <boxGeometry args={[0.01, 0.045, 0.006]} />
          <meshStandardMaterial color="#2a2833" />
        </mesh>
      </SelectableObjectWrapper>

      {/* 4. BEDSIDE LAMP */}
      <SelectableObjectWrapper
        objectState={objectsById.bedside_lamp}
        mode={mode}
        isSelected={selectedObjectId === 'bedside_lamp'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
          <sphereGeometry args={[0.095, 16, 16]} />
          <meshStandardMaterial color="#a49ac4" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.018, 0.02, 0.1, 10]} />
          <meshStandardMaterial color="#d2aa5f" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.145, 0.2, 18]} />
          <meshStandardMaterial
            color="#faf2e4"
            emissive="#ffe2a8"
            emissiveIntensity={0.42}
            roughness={0.88}
          />
        </mesh>
      </SelectableObjectWrapper>

      {/* 5. TALL WARDROBE */}
      <SelectableObjectWrapper
        objectState={objectsById.wardrobe}
        mode={mode}
        isSelected={selectedObjectId === 'wardrobe'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[1.38, 2.38, 0.68]}
          radius={0.03}
          smoothness={2}
          position={[0, 1.24, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#ebe4da" roughness={0.78} />
        </RoundedBox>
        {/* Top crown trim */}
        <RoundedBox
          args={[1.44, 0.08, 0.74]}
          radius={0.018}
          smoothness={2}
          position={[0, 2.44, 0]}
          castShadow
        >
          <meshStandardMaterial color="#c49b74" roughness={0.68} />
        </RoundedBox>
        {/* Double paneled doors & brass handles */}
        {[-0.33, 0.33].map((dx, i) => (
          <group key={i} position={[dx, 1.24, 0.345]}>
            <RoundedBox args={[0.6, 2.1, 0.025]} radius={0.012} smoothness={2}>
              <meshStandardMaterial color="#f5f0e8" roughness={0.82} />
            </RoundedBox>
            <mesh position={[i === 0 ? 0.22 : -0.22, 0.06, 0.028]}>
              <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
              <meshStandardMaterial color="#cfa75c" metalness={0.55} roughness={0.35} />
            </mesh>
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* 6. ARCHED FLOOR MIRROR */}
      <SelectableObjectWrapper
        objectState={objectsById.mirror}
        mode={mode}
        isSelected={selectedObjectId === 'mirror'}
        onSelect={onSelectObject}
      >
        <group rotation={[-0.12, 0, 0]} position={[0, 0.92, 0]}>
          <RoundedBox
            args={[0.66, 1.72, 0.065]}
            radius={0.08}
            smoothness={3}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#b48a64" roughness={0.66} />
          </RoundedBox>
          <mesh position={[0, 0, 0.036]}>
            <boxGeometry args={[0.52, 1.56, 0.008]} />
            <meshStandardMaterial
              color="#dceaf4"
              metalness={0.45}
              roughness={0.14}
              emissive="#c4dbf0"
              emissiveIntensity={0.22}
            />
          </mesh>
        </group>
      </SelectableObjectWrapper>

      {/* 7. BEDROOM STUDY DESK */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_desk}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_desk'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[1.56, 0.075, 0.78]}
          radius={0.025}
          smoothness={3}
          position={[0, 0.905, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#d2ab84" roughness={0.64} />
        </RoundedBox>
        {[
          [-0.66, -0.26],
          [-0.66, 0.26],
          [0.66, -0.26],
          [0.66, 0.26],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.44, lz]} castShadow>
            <cylinderGeometry args={[0.032, 0.024, 0.88, 10]} />
            <meshStandardMaterial color="#a87e58" roughness={0.72} />
          </mesh>
        ))}
        <RoundedBox
          args={[0.52, 0.22, 0.68]}
          radius={0.02}
          smoothness={2}
          position={[0.42, 0.76, 0]}
          castShadow
        >
          <meshStandardMaterial color="#e8e2d8" roughness={0.78} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 8. BEDROOM DESK CHAIR */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_chair}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_chair'}
        onSelect={onSelectObject}
      >
        {[
          [-0.2, -0.2],
          [0.2, -0.2],
          [-0.2, 0.2],
          [0.2, 0.2],
        ].map(([cx, cz], i) => (
          <mesh key={i} position={[cx, 0.25, cz]} castShadow>
            <cylinderGeometry args={[0.024, 0.02, 0.5, 10]} />
            <meshStandardMaterial color="#a87e58" roughness={0.72} />
          </mesh>
        ))}
        <RoundedBox
          args={[0.52, 0.08, 0.5]}
          radius={0.032}
          smoothness={3}
          position={[0, 0.52, 0]}
          castShadow
        >
          <meshStandardMaterial color="#a49ac4" roughness={0.88} />
        </RoundedBox>
        <RoundedBox
          args={[0.5, 0.4, 0.08]}
          radius={0.032}
          smoothness={3}
          position={[0, 0.78, 0.22]}
          rotation={[-0.1, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#958bb8" roughness={0.88} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 9. BEDROOM LAPTOP */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_laptop}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_laptop'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.52, 0.03, 0.36]}
          radius={0.01}
          smoothness={2}
          position={[0, 0.016, 0.02]}
          castShadow
        >
          <meshStandardMaterial color="#d2d8e2" metalness={0.35} roughness={0.4} />
        </RoundedBox>
        <group position={[0, 0.03, -0.14]} rotation={[-0.24, 0, 0]}>
          <RoundedBox
            args={[0.52, 0.34, 0.022]}
            radius={0.01}
            smoothness={2}
            position={[0, 0.17, 0]}
            castShadow
          >
            <meshStandardMaterial color="#c8ceda" metalness={0.35} roughness={0.4} />
          </RoundedBox>
          <mesh position={[0, 0.17, 0.013]}>
            <boxGeometry args={[0.46, 0.28, 0.005]} />
            <meshStandardMaterial
              color="#e2efff"
              emissive="#b6d6ff"
              emissiveIntensity={0.45}
            />
          </mesh>
        </group>
      </SelectableObjectWrapper>

      {/* 10. DESK BOOKS */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_books}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_books'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.36, 0.068, 0.26]}
          radius={0.01}
          smoothness={2}
          position={[0, 0.035, 0]}
          castShadow
        >
          <meshStandardMaterial color="#6e86b0" roughness={0.78} />
        </RoundedBox>
        <RoundedBox
          args={[0.32, 0.062, 0.23]}
          radius={0.01}
          smoothness={2}
          position={[0, 0.1, 0]}
          rotation={[0, 0.16, 0]}
          castShadow
        >
          <meshStandardMaterial color="#9c8eb8" roughness={0.78} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 11. WOVEN LAUNDRY BASKET */}
      <SelectableObjectWrapper
        objectState={objectsById.laundry_basket}
        mode={mode}
        isSelected={selectedObjectId === 'laundry_basket'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.22, 0.68, 20]} />
          <meshStandardMaterial color="#dfd3be" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.68, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.275, 0.025, 10, 22]} />
          <meshStandardMaterial color="#c9b89e" roughness={0.88} />
        </mesh>
        {/* Soft folded pastel towel peeking out */}
        <RoundedBox
          args={[0.28, 0.14, 0.24]}
          radius={0.05}
          smoothness={3}
          position={[0.04, 0.72, -0.02]}
          rotation={[0.2, 0.3, -0.15]}
          castShadow
        >
          <meshStandardMaterial color="#b4c4de" roughness={0.92} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 12. BEDROOM WINDOW & CURTAINS */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_window}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_window'}
        onSelect={onSelectObject}
      >
        <RoundedBox args={[0.12, 1.66, 1.76]} radius={0.02} smoothness={2} castShadow>
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </RoundedBox>
        <mesh position={[0.045, 0, 0]}>
          <boxGeometry args={[0.04, 1.44, 1.52]} />
          <meshStandardMaterial
            color="#dfeefc"
            emissive="#f4f0ff"
            emissiveIntensity={0.48}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0.072, 0, 0]}>
          <boxGeometry args={[0.03, 1.46, 0.05]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <mesh position={[0.072, 0.06, 0]}>
          <boxGeometry args={[0.03, 0.05, 1.54]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <RoundedBox
          args={[0.22, 0.07, 1.92]}
          radius={0.018}
          smoothness={2}
          position={[0.08, -0.84, 0]}
          castShadow
        >
          <meshStandardMaterial color="#efe8dc" roughness={0.72} />
        </RoundedBox>
        <mesh position={[0.16, 0.96, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 2.28, 12]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.55} roughness={0.35} />
        </mesh>
        {[-0.9, 0.9].map((zOffset, sideIdx) => (
          <group key={sideIdx} position={[0.14, -0.06, zOffset]}>
            {[-0.09, 0, 0.09].map((pleat, pIdx) => (
              <mesh key={pIdx} position={[pIdx === 1 ? 0.02 : 0, 0, pleat]} castShadow>
                <cylinderGeometry args={[0.07, 0.088, 1.98, 12]} />
                <meshStandardMaterial color="#e9e6f4" roughness={0.92} />
              </mesh>
            ))}
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* 13. WALL POSTERS (DIPTYCH) */}
      <SelectableObjectWrapper
        objectState={objectsById.wall_posters}
        mode={mode}
        isSelected={selectedObjectId === 'wall_posters'}
        onSelect={onSelectObject}
      >
        {[-0.44, 0.44].map((px, i) => (
          <group key={i} position={[px, 0, 0]}>
            <RoundedBox args={[0.68, 0.84, 0.05]} radius={0.016} smoothness={2} castShadow>
              <meshStandardMaterial color="#b48a64" roughness={0.68} />
            </RoundedBox>
            <mesh position={[0, 0, 0.028]}>
              <boxGeometry args={[0.56, 0.72, 0.008]} />
              <meshStandardMaterial color="#f7f2ea" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.04, 0.034]}>
              <circleGeometry args={[0.16, 20]} />
              <meshStandardMaterial
                color={i === 0 ? '#9c93ba' : '#7b9ec4'}
                roughness={0.85}
              />
            </mesh>
            <mesh position={[0, -0.18, 0.034]}>
              <boxGeometry args={[0.38, 0.14, 0.005]} />
              <meshStandardMaterial
                color={i === 0 ? '#dfbe86' : '#c79fa8'}
                roughness={0.85}
              />
            </mesh>
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* 14. BEDROOM POTTED PLANT */}
      <SelectableObjectWrapper
        objectState={objectsById.bedroom_plant}
        mode={mode}
        isSelected={selectedObjectId === 'bedroom_plant'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.19, 0.56, 18]} />
          <meshStandardMaterial color="#efe9df" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.55, 0]}>
          <cylinderGeometry args={[0.21, 0.21, 0.03, 14]} />
          <meshStandardMaterial color="#4e3829" roughness={0.95} />
        </mesh>
        {[
          { p: [0, 0.85, 0] as [number, number, number], s: [0.22, 0.17, 0.22] as [number, number, number], c: '#5d8e72' },
          { p: [-0.15, 0.76, 0.1] as [number, number, number], s: [0.18, 0.13, 0.18] as [number, number, number], c: '#6da081' },
          { p: [0.15, 0.78, -0.08] as [number, number, number], s: [0.18, 0.13, 0.18] as [number, number, number], c: '#518065' },
        ].map((leaf, i) => (
          <mesh key={i} position={leaf.p} scale={leaf.s} castShadow>
            <sphereGeometry args={[1, 12, 12]} />
            <meshStandardMaterial color={leaf.c} roughness={0.78} />
          </mesh>
        ))}
      </SelectableObjectWrapper>
    </group>
  );
}
