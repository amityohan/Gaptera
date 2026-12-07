import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';
import type { PalaceObjectId } from '../../types/learning';
import type { RoomObjectState } from '../../utils/memoryPalaceLayout';
import {
  SelectableObjectWrapper,
  type PalaceInteractionMode,
} from './LandmarkMeshes';
import { RoomShell, type RoomShellPalette } from './RoomShell';

interface LibraryEnvironmentProps {
  isDarkTheme?: boolean;
  mode: PalaceInteractionMode;
  objectsById: Record<PalaceObjectId, RoomObjectState>;
  selectedObjectId: PalaceObjectId | null;
  onSelectObject: (objectId: PalaceObjectId) => void;
  combinedMode?: boolean;
}

const LIBRARY_PLANKS = ['#9e6f49', '#926440', '#a67750', '#966843'];

export function LibraryEnvironment({
  isDarkTheme = false,
  mode,
  objectsById,
  selectedObjectId,
  onSelectObject,
  combinedMode = false,
}: LibraryEnvironmentProps) {
  const palette: RoomShellPalette = useMemo(
    () => ({
      wallInteriorBack: isDarkTheme ? '#3f5a49' : '#52705b',
      wallInteriorLeft: isDarkTheme ? '#486552' : '#5d7c66',
      wallOuterShell: isDarkTheme ? '#2c313f' : '#dfd7c8',
      trimColor: isDarkTheme ? '#d6cebe' : '#f2eadc',
      plinthColor: isDarkTheme ? '#202430' : '#cdc2b0',
      subfloorColor: '#5c3c24',
      plankColors: LIBRARY_PLANKS,
    }),
    [isDarkTheme],
  );

  const trimColor = palette.trimColor;

  return (
    <group name="memory-palace-library">
      <RoomShell palette={palette} combinedMode={combinedMode} />

      {/* Warm heritage study rug */}
      <group position={[0.1, 0.018, 0.25]}>
        <RoundedBox args={[3.8, 0.03, 3.1]} radius={0.014} smoothness={2} receiveShadow>
          <meshStandardMaterial color="#eadec8" roughness={0.95} />
        </RoundedBox>
        <mesh position={[0, 0.016, 0]} receiveShadow>
          <boxGeometry args={[3.3, 0.005, 2.6]} />
          <meshStandardMaterial color="#8c4f43" roughness={0.93} />
        </mesh>
        <mesh position={[0, 0.019, 0]} receiveShadow>
          <boxGeometry args={[2.7, 0.005, 2.0]} />
          <meshStandardMaterial color="#efe3cd" roughness={0.95} />
        </mesh>
      </group>

      {/* 1. GRAND BACK BOOKSHELF */}
      <SelectableObjectWrapper
        objectState={objectsById.library_bookshelf_back}
        mode={mode}
        isSelected={selectedObjectId === 'library_bookshelf_back'}
        onSelect={onSelectObject}
      >
        {[-1.12, 0, 1.12].map((sx, i) => (
          <RoundedBox
            key={i}
            args={[0.09, 2.74, 0.54]}
            radius={0.015}
            smoothness={2}
            position={[sx, 1.38, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#6e482c" roughness={0.72} />
          </RoundedBox>
        ))}
        <mesh position={[0, 1.38, -0.25]} receiveShadow>
          <boxGeometry args={[2.24, 2.7, 0.04]} />
          <meshStandardMaterial color="#593821" roughness={0.85} />
        </mesh>
        {[0.14, 0.72, 1.3, 1.88, 2.42, 2.74].map((y, idx) => (
          <RoundedBox
            key={idx}
            args={[2.36, 0.065, 0.56]}
            radius={0.014}
            smoothness={2}
            position={[0, y, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#7d5334" roughness={0.68} />
          </RoundedBox>
        ))}
        {/* Brass rail for rolling ladder */}
        <mesh position={[0, 2.52, 0.3]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, 2.32, 10]} />
          <meshStandardMaterial color="#cfa555" metalness={0.65} roughness={0.3} />
        </mesh>
        {/* Packed vintage volumes across shelves */}
        {[
          { x: -0.92, y: 0.34, h: 0.34, c: '#8f463c' },
          { x: -0.8, y: 0.32, h: 0.3, c: '#3f6356' },
          { x: -0.68, y: 0.35, h: 0.36, c: '#c99848' },
          { x: -0.56, y: 0.31, h: 0.28, c: '#485b7a' },
          { x: -0.28, y: 0.34, h: 0.34, c: '#7a4d5c' },
          { x: 0.28, y: 0.33, h: 0.32, c: '#4f735f' },
          { x: 0.4, y: 0.35, h: 0.36, c: '#b36647' },
          { x: 0.52, y: 0.31, h: 0.28, c: '#d1a854' },
          { x: -0.9, y: 0.92, h: 0.32, c: '#4c5f7d' },
          { x: -0.78, y: 0.94, h: 0.36, c: '#9e5344' },
          { x: -0.66, y: 0.9, h: 0.28, c: '#597a63' },
          { x: 0.26, y: 0.93, h: 0.34, c: '#c48f45' },
          { x: 0.38, y: 0.91, h: 0.3, c: '#704d66' },
          { x: 0.5, y: 0.94, h: 0.36, c: '#3e6256' },
          { x: -0.88, y: 1.5, h: 0.34, c: '#c9964a' },
          { x: -0.76, y: 1.48, h: 0.3, c: '#8c443a' },
          { x: 0.32, y: 1.5, h: 0.34, c: '#465d78' },
          { x: 0.44, y: 1.48, h: 0.3, c: '#547862' },
          { x: -0.82, y: 2.08, h: 0.32, c: '#4e6f5c' },
          { x: -0.7, y: 2.06, h: 0.28, c: '#b06446' },
          { x: 0.36, y: 2.08, h: 0.32, c: '#cca050' },
          { x: 0.48, y: 2.06, h: 0.28, c: '#6e4c63' },
        ].map((b, i) => (
          <RoundedBox
            key={i}
            args={[0.1, b.h, 0.3]}
            radius={0.01}
            smoothness={2}
            position={[b.x, b.y, 0.03]}
            castShadow
          >
            <meshStandardMaterial color={b.c} roughness={0.78} />
          </RoundedBox>
        ))}
      </SelectableObjectWrapper>

      {/* 2. WEST BOOKSHELF (LEFT WALL) */}
      <SelectableObjectWrapper
        objectState={objectsById.library_bookshelf_left}
        mode={mode}
        isSelected={selectedObjectId === 'library_bookshelf_left'}
        onSelect={onSelectObject}
      >
        {[-0.72, 0.72].map((sx, i) => (
          <RoundedBox
            key={i}
            args={[0.08, 2.34, 0.52]}
            radius={0.014}
            smoothness={2}
            position={[sx, 1.19, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#6e482c" roughness={0.72} />
          </RoundedBox>
        ))}
        <mesh position={[0, 1.19, -0.24]} receiveShadow>
          <boxGeometry args={[1.4, 2.3, 0.04]} />
          <meshStandardMaterial color="#593821" roughness={0.85} />
        </mesh>
        {[0.14, 0.74, 1.34, 1.88, 2.35].map((y, idx) => (
          <RoundedBox
            key={idx}
            args={[1.5, 0.06, 0.54]}
            radius={0.014}
            smoothness={2}
            position={[0, y, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#7d5334" roughness={0.68} />
          </RoundedBox>
        ))}
        {[
          { x: -0.46, y: 0.34, h: 0.34, c: '#944a3f' },
          { x: -0.34, y: 0.32, h: 0.3, c: '#486b59' },
          { x: -0.22, y: 0.35, h: 0.36, c: '#cca050' },
          { x: 0.22, y: 0.94, h: 0.32, c: '#4c5f7d' },
          { x: 0.34, y: 0.92, h: 0.28, c: '#b36647' },
          { x: -0.4, y: 1.54, h: 0.32, c: '#547862' },
          { x: -0.28, y: 1.52, h: 0.28, c: '#8f463c' },
          { x: 0.26, y: 2.08, h: 0.3, c: '#c99848' },
        ].map((b, i) => (
          <RoundedBox
            key={i}
            args={[0.1, b.h, 0.3]}
            radius={0.01}
            smoothness={2}
            position={[b.x, b.y, 0.03]}
            castShadow
          >
            <meshStandardMaterial color={b.c} roughness={0.78} />
          </RoundedBox>
        ))}
      </SelectableObjectWrapper>

      {/* 3. ROLLING BOOKSHELF LADDER */}
      <SelectableObjectWrapper
        objectState={objectsById.bookshelf_ladder}
        mode={mode}
        isSelected={selectedObjectId === 'bookshelf_ladder'}
        onSelect={onSelectObject}
      >
        <group rotation={[-0.22, 0, 0]} position={[0, 1.25, 0]}>
          {[-0.2, 0.2].map((rx, i) => (
            <RoundedBox
              key={i}
              args={[0.045, 2.52, 0.06]}
              radius={0.01}
              smoothness={2}
              position={[rx, 0, 0]}
              castShadow
            >
              <meshStandardMaterial color="#966540" roughness={0.68} />
            </RoundedBox>
          ))}
          {[-0.95, -0.58, -0.21, 0.16, 0.53, 0.9].map((ry, idx) => (
            <RoundedBox
              key={idx}
              args={[0.4, 0.035, 0.055]}
              radius={0.008}
              smoothness={2}
              position={[0, ry, 0]}
              castShadow
            >
              <meshStandardMaterial color="#a8754d" roughness={0.66} />
            </RoundedBox>
          ))}
        </group>
      </SelectableObjectWrapper>

      {/* 4. STUDY BLACKBOARD */}
      <SelectableObjectWrapper
        objectState={objectsById.blackboard}
        mode={mode}
        isSelected={selectedObjectId === 'blackboard'}
        onSelect={onSelectObject}
      >
        <RoundedBox args={[1.66, 1.12, 0.07]} radius={0.02} smoothness={2} castShadow>
          <meshStandardMaterial color="#7d5334" roughness={0.68} />
        </RoundedBox>
        <mesh position={[0, 0, 0.038]}>
          <boxGeometry args={[1.48, 0.94, 0.008]} />
          <meshStandardMaterial color="#2c3e35" roughness={0.92} />
        </mesh>
        {/* Subtle chalk diagrams */}
        <mesh position={[-0.35, 0.16, 0.044]}>
          <boxGeometry args={[0.45, 0.018, 0.004]} />
          <meshStandardMaterial color="#e6e1d3" roughness={0.95} />
        </mesh>
        <mesh position={[-0.28, 0.04, 0.044]}>
          <boxGeometry args={[0.58, 0.015, 0.004]} />
          <meshStandardMaterial color="#dcd6c6" roughness={0.95} />
        </mesh>
        <mesh position={[0.36, 0.08, 0.044]}>
          <ringGeometry args={[0.12, 0.14, 18]} />
          <meshStandardMaterial color="#e6e1d3" roughness={0.95} />
        </mesh>
        {/* Wooden chalk ledge */}
        <RoundedBox
          args={[1.62, 0.055, 0.12]}
          radius={0.012}
          smoothness={2}
          position={[0, -0.55, 0.06]}
          castShadow
        >
          <meshStandardMaterial color="#6e482c" roughness={0.7} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 5. LIBRARY WINDOW */}
      <SelectableObjectWrapper
        objectState={objectsById.library_window}
        mode={mode}
        isSelected={selectedObjectId === 'library_window'}
        onSelect={onSelectObject}
      >
        <RoundedBox args={[0.12, 1.72, 1.66]} radius={0.02} smoothness={2} castShadow>
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </RoundedBox>
        <mesh position={[0.045, 0, 0]}>
          <boxGeometry args={[0.04, 1.5, 1.42]} />
          <meshStandardMaterial
            color="#e2eff5"
            emissive="#ffefd1"
            emissiveIntensity={0.45}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0.072, 0, 0]}>
          <boxGeometry args={[0.03, 1.52, 0.05]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <mesh position={[0.072, 0.12, 0]}>
          <boxGeometry args={[0.03, 0.05, 1.44]} />
          <meshStandardMaterial color={trimColor} roughness={0.7} />
        </mesh>
        <RoundedBox
          args={[0.24, 0.07, 1.82]}
          radius={0.018}
          smoothness={2}
          position={[0.08, -0.87, 0]}
          castShadow
        >
          <meshStandardMaterial color="#7d5334" roughness={0.68} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 6. VINTAGE CLOCK (ON WEST BOOKSHELF) */}
      <SelectableObjectWrapper
        objectState={objectsById.vintage_clock}
        mode={mode}
        isSelected={selectedObjectId === 'vintage_clock'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.4, 0.055, 0.18]}
          radius={0.015}
          smoothness={2}
          position={[0, 0.03, 0]}
          castShadow
        >
          <meshStandardMaterial color="#5e3b22" roughness={0.68} />
        </RoundedBox>
        <RoundedBox
          args={[0.32, 0.28, 0.14]}
          radius={0.048}
          smoothness={3}
          position={[0, 0.19, 0]}
          castShadow
        >
          <meshStandardMaterial color="#754c2e" roughness={0.66} />
        </RoundedBox>
        <mesh position={[0, 0.2, 0.074]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.098, 0.098, 0.016, 20]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.2, 0.082]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.084, 0.084, 0.008, 20]} />
          <meshStandardMaterial color="#faf3e3" roughness={0.85} />
        </mesh>
        <mesh position={[0.016, 0.215, 0.09]} rotation={[0, 0, -0.6]}>
          <boxGeometry args={[0.012, 0.055, 0.006]} />
          <meshStandardMaterial color="#2a2833" />
        </mesh>
      </SelectableObjectWrapper>

      {/* 7. COGNAC READING ARMCHAIR */}
      <SelectableObjectWrapper
        objectState={objectsById.reading_armchair}
        mode={mode}
        isSelected={selectedObjectId === 'reading_armchair'}
        onSelect={onSelectObject}
      >
        {[
          [-0.36, -0.36],
          [0.36, -0.36],
          [-0.36, 0.36],
          [0.36, 0.36],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.11, lz]} castShadow>
            <cylinderGeometry args={[0.036, 0.025, 0.22, 10]} />
            <meshStandardMaterial color="#5c3b24" roughness={0.72} />
          </mesh>
        ))}
        <RoundedBox
          args={[1.04, 0.28, 1.0]}
          radius={0.06}
          smoothness={3}
          position={[0, 0.34, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#9e5a3c" roughness={0.75} />
        </RoundedBox>
        <RoundedBox
          args={[0.8, 0.18, 0.82]}
          radius={0.06}
          smoothness={3}
          position={[0, 0.54, 0.04]}
          castShadow
        >
          <meshStandardMaterial color="#ad6545" roughness={0.72} />
        </RoundedBox>
        <RoundedBox
          args={[1.02, 0.82, 0.26]}
          radius={0.07}
          smoothness={3}
          position={[0, 0.78, -0.4]}
          rotation={[-0.12, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#965336" roughness={0.75} />
        </RoundedBox>
        {[-0.44, 0.44].map((ax, i) => (
          <RoundedBox
            key={i}
            args={[0.2, 0.44, 0.96]}
            radius={0.065}
            smoothness={3}
            position={[ax, 0.62, 0]}
            castShadow
          >
            <meshStandardMaterial color="#965336" roughness={0.75} />
          </RoundedBox>
        ))}
        <RoundedBox
          args={[0.34, 0.32, 0.15]}
          radius={0.055}
          smoothness={3}
          position={[0.1, 0.74, -0.18]}
          rotation={[0.2, -0.25, 0.12]}
          castShadow
        >
          <meshStandardMaterial color="#efe3cd" roughness={0.92} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 8. GRAND WRITING DESK */}
      <SelectableObjectWrapper
        objectState={objectsById.writing_desk}
        mode={mode}
        isSelected={selectedObjectId === 'writing_desk'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[1.82, 0.085, 0.92]}
          radius={0.025}
          smoothness={3}
          position={[0, 0.9, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#7d5334" roughness={0.62} />
        </RoundedBox>
        {/* Classic forest-green leather blotter inlay */}
        <mesh position={[0, 0.946, 0.04]} receiveShadow>
          <boxGeometry args={[1.1, 0.008, 0.58]} />
          <meshStandardMaterial color="#385746" roughness={0.82} />
        </mesh>
        {[-0.62, 0.62].map((px, i) => (
          <RoundedBox
            key={i}
            args={[0.48, 0.84, 0.8]}
            radius={0.022}
            smoothness={2}
            position={[px, 0.44, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#6b452a" roughness={0.68} />
          </RoundedBox>
        ))}
        {[-0.62, 0.62].map((px, side) =>
          [0.62, 0.28].map((dy, row) => (
            <mesh
              key={`${side}-${row}`}
              position={[px, dy, 0.415]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.012, 0.012, 0.14, 8]} />
              <meshStandardMaterial color="#d4ad63" metalness={0.6} roughness={0.32} />
            </mesh>
          )),
        )}
      </SelectableObjectWrapper>

      {/* 9. LIBRARY DESK CHAIR */}
      <SelectableObjectWrapper
        objectState={objectsById.library_chair}
        mode={mode}
        isSelected={selectedObjectId === 'library_chair'}
        onSelect={onSelectObject}
      >
        {[
          [-0.22, -0.22],
          [0.22, -0.22],
          [-0.22, 0.22],
          [0.22, 0.22],
        ].map(([cx, cz], i) => (
          <mesh key={i} position={[cx, 0.25, cz]} castShadow>
            <cylinderGeometry args={[0.028, 0.022, 0.5, 10]} />
            <meshStandardMaterial color="#6b452a" roughness={0.7} />
          </mesh>
        ))}
        <RoundedBox
          args={[0.56, 0.08, 0.54]}
          radius={0.028}
          smoothness={3}
          position={[0, 0.52, 0]}
          castShadow
        >
          <meshStandardMaterial color="#965336" roughness={0.78} />
        </RoundedBox>
        <RoundedBox
          args={[0.54, 0.48, 0.075]}
          radius={0.028}
          smoothness={3}
          position={[0, 0.8, 0.24]}
          rotation={[-0.08, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#6b452a" roughness={0.68} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 10. ANTIQUE GLOBE */}
      <SelectableObjectWrapper
        objectState={objectsById.library_globe}
        mode={mode}
        isSelected={selectedObjectId === 'library_globe'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.03, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.14, 0.06, 16]} />
          <meshStandardMaterial color="#6b452a" roughness={0.68} />
        </mesh>
        <mesh position={[0, 0.11, 0]} castShadow>
          <cylinderGeometry args={[0.022, 0.03, 0.12, 12]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.31, 0]} rotation={[0, 0.3, 0.28]} castShadow>
          <torusGeometry args={[0.19, 0.014, 10, 24, Math.PI * 1.25]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.31, 0]} castShadow>
          <sphereGeometry args={[0.165, 20, 20]} />
          <meshStandardMaterial color="#d9c69e" roughness={0.55} />
        </mesh>
        <mesh position={[0.08, 0.36, 0.12]}>
          <sphereGeometry args={[0.058, 10, 10]} />
          <meshStandardMaterial color="#7d8f69" roughness={0.72} />
        </mesh>
      </SelectableObjectWrapper>

      {/* 11. EMERALD BANKER'S DESK LAMP */}
      <SelectableObjectWrapper
        objectState={objectsById.library_desk_lamp}
        mode={mode}
        isSelected={selectedObjectId === 'library_desk_lamp'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.028, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, 0.056, 18]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.24, 0]} castShadow>
          <cylinderGeometry args={[0.018, 0.02, 0.4, 12]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        {/* Classic emerald banker's shade */}
        <RoundedBox
          args={[0.28, 0.12, 0.16]}
          radius={0.04}
          smoothness={3}
          position={[0, 0.44, 0.03]}
          rotation={[0.2, 0, 0]}
          castShadow
        >
          <meshStandardMaterial
            color="#2f7a53"
            emissive="#42a86e"
            emissiveIntensity={0.32}
            roughness={0.3}
          />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 12. STACKED LEATHER VOLUMES */}
      <SelectableObjectWrapper
        objectState={objectsById.stacked_books}
        mode={mode}
        isSelected={selectedObjectId === 'stacked_books'}
        onSelect={onSelectObject}
      >
        <RoundedBox args={[0.4, 0.075, 0.28]} radius={0.012} smoothness={2} position={[0, 0.04, 0]} castShadow>
          <meshStandardMaterial color="#7d3a34" roughness={0.76} />
        </RoundedBox>
        <RoundedBox args={[0.36, 0.07, 0.25]} radius={0.012} smoothness={2} position={[0.01, 0.112, 0]} rotation={[0, 0.12, 0]} castShadow>
          <meshStandardMaterial color="#3c5e4b" roughness={0.76} />
        </RoundedBox>
        <RoundedBox args={[0.32, 0.065, 0.23]} radius={0.012} smoothness={2} position={[-0.01, 0.178, 0]} rotation={[0, -0.15, 0]} castShadow>
          <meshStandardMaterial color="#b88c42" roughness={0.76} />
        </RoundedBox>
      </SelectableObjectWrapper>

      {/* 13. WALNUT FILING CABINET */}
      <SelectableObjectWrapper
        objectState={objectsById.filing_cabinet}
        mode={mode}
        isSelected={selectedObjectId === 'filing_cabinet'}
        onSelect={onSelectObject}
      >
        <RoundedBox
          args={[0.72, 1.24, 0.68]}
          radius={0.025}
          smoothness={2}
          position={[0, 0.64, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#6e482c" roughness={0.7} />
        </RoundedBox>
        {[0.24, 0.64, 1.04].map((dy, i) => (
          <group key={i} position={[0, dy, 0.345]}>
            <RoundedBox args={[0.6, 0.32, 0.022]} radius={0.01} smoothness={2}>
              <meshStandardMaterial color="#7f5536" roughness={0.66} />
            </RoundedBox>
            <mesh position={[0, 0.02, 0.022]}>
              <boxGeometry args={[0.14, 0.06, 0.014]} />
              <meshStandardMaterial color="#d4ad63" metalness={0.6} roughness={0.32} />
            </mesh>
          </group>
        ))}
      </SelectableObjectWrapper>

      {/* 14. LIBRARY FERN / PLANT */}
      <SelectableObjectWrapper
        objectState={objectsById.library_plant}
        mode={mode}
        isSelected={selectedObjectId === 'library_plant'}
        onSelect={onSelectObject}
      >
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.19, 0.52, 18]} />
          <meshStandardMaterial color="#3c5e4b" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.51, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.25, 0.018, 10, 20]} />
          <meshStandardMaterial color="#cfa75c" metalness={0.6} roughness={0.32} />
        </mesh>
        {[
          { p: [0, 0.84, 0] as [number, number, number], s: [0.24, 0.18, 0.24] as [number, number, number], c: '#487a58' },
          { p: [-0.18, 0.74, 0.12] as [number, number, number], s: [0.2, 0.13, 0.18] as [number, number, number], c: '#588c68' },
          { p: [0.18, 0.76, -0.08] as [number, number, number], s: [0.19, 0.13, 0.18] as [number, number, number], c: '#3e6e4e' },
          { p: [0.1, 0.68, 0.18] as [number, number, number], s: [0.18, 0.12, 0.17] as [number, number, number], c: '#609670' },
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
