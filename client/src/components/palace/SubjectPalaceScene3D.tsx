import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { PalaceEnvironmentId, PalaceObjectId } from '../../types/learning';
import type { SubjectColorId } from '../../types/subject';
import { getSubjectColorMeta } from '../../types/subject';
import {
  PALACE_OBJECTS_BY_ENVIRONMENT,
  type PalaceSectionState,
  type RoomObjectState,
} from '../../utils/memoryPalaceLayout';
import {
  computeIsometricCameraFraming,
  FOUNDATION_DEPTH,
  MODULE_PITCH,
  type CameraFraming,
  type PlacedSubjectRoom,
  type SubjectPalaceLayout,
} from '../../utils/subjectPalaceLayout';
import { BedroomEnvironment } from './BedroomEnvironment';
import {
  PalaceInteractiveContext,
  PropObject,
  type PalaceInteractionMode,
} from './LandmarkMeshes';
import { LibraryEnvironment } from './LibraryEnvironment';
import { RoomEnvironment } from './RoomEnvironment';

export type SubjectPalaceNavLevel = 'subject' | 'room';

export interface SubjectPalaceHoverInfo {
  materialTitle: string;
  topicTitle: string;
  environmentLabel: string;
  subtitle: string;
}

export interface SubjectPalaceScene3DProps {
  layout: SubjectPalaceLayout;
  subjectColor: SubjectColorId;
  level: SubjectPalaceNavLevel;
  selectedMaterialId: string | null;
  activeTopicSection: PalaceSectionState | null;
  activeTopicEnvironment: PalaceEnvironmentId;
  activeRoomMode: PalaceInteractionMode;
  selectedObjectId: PalaceObjectId | null;
  isDarkTheme: boolean;
  reducedMotion: boolean;
  resetSignal: number;
  onSelectRoom: (materialId: string, topicId: string) => void;
  onSelectObject: (objectId: PalaceObjectId | null) => void;
  onHoverInfoChange: (info: SubjectPalaceHoverInfo | null) => void;
}

const ENV_LABELS: Record<PalaceEnvironmentId, string> = {
  living_room: 'Living Room',
  bedroom: 'Bedroom',
  library: 'Library',
};

const NOOP_SELECT = () => {};

function setBodyPointer(active: boolean) {
  if (typeof document === 'undefined') return;
  document.body.style.cursor = active ? 'pointer' : '';
}

/**
 * Builds lightweight static RoomObjectState maps for each room environment so
 * overview rooms render the authentic detailed furniture & props from
 * RoomEnvironment, BedroomEnvironment, and LibraryEnvironment without requiring
 * per-material structure fetches upfront.
 */
function buildStaticObjectsForEnvironment(envId: PalaceEnvironmentId): {
  objectsById: Record<PalaceObjectId, RoomObjectState>;
  propObjects: RoomObjectState[];
} {
  const defs = PALACE_OBJECTS_BY_ENVIRONMENT[envId];
  const objectsById = {} as Record<PalaceObjectId, RoomObjectState>;
  const propObjects: RoomObjectState[] = [];

  for (const def of defs) {
    const state: RoomObjectState = {
      objectDef: def,
      assignment: null,
      concept: null,
      subtopicTitle: null,
      progress: null,
      status: null,
      relatedVisuals: [],
    };
    objectsById[def.objectId] = state;
    if (def.category === 'prop') {
      propObjects.push(state);
    }
  }

  return { objectsById, propObjects };
}

/* ── Smooth Eased Isometric Camera Rig (Respects OrbitControls & Reduced Motion) ── */
function SubjectCameraRig({
  layout,
  level,
  selectedMaterialId,
  reducedMotion,
  resetSignal,
}: {
  layout: SubjectPalaceLayout;
  level: SubjectPalaceNavLevel;
  selectedMaterialId: string | null;
  reducedMotion: boolean;
  resetSignal: number;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, size } = useThree();
  const isAnimatingRef = useRef(true);
  const hasInitializedRef = useRef(false);

  const desiredFraming = useMemo<CameraFraming>(() => {
    if (level === 'room' && selectedMaterialId) {
      const room = layout.rooms.find((r) => r.materialId === selectedMaterialId);
      if (room) {
        return computeIsometricCameraFraming(
          room.bounds,
          size.width,
          size.height,
          0.86,
        );
      }
    }

    return computeIsometricCameraFraming(
      layout.bounds,
      size.width,
      size.height,
      0.84,
    );
  }, [layout, level, selectedMaterialId, size.width, size.height]);

  const targetPos = useMemo(
    () => new THREE.Vector3(...desiredFraming.position),
    [desiredFraming.position],
  );
  const targetLook = useMemo(
    () => new THREE.Vector3(...desiredFraming.target),
    [desiredFraming.target],
  );

  // Snap immediately on first mount or reduced-motion; smoothly interpolate on navigation & reset
  useEffect(() => {
    if ((!hasInitializedRef.current || reducedMotion) && controlsRef.current) {
      camera.position.copy(targetPos);
      controlsRef.current.target.copy(targetLook);
      if (camera instanceof THREE.OrthographicCamera) {
        camera.zoom = desiredFraming.zoom;
        camera.updateProjectionMatrix();
      }
      controlsRef.current.update();
      hasInitializedRef.current = true;
      isAnimatingRef.current = false;
      return;
    }
    isAnimatingRef.current = true;
  }, [
    camera,
    desiredFraming.zoom,
    reducedMotion,
    resetSignal,
    targetLook,
    targetPos,
  ]);

  useFrame((_, delta) => {
    if (!isAnimatingRef.current || !controlsRef.current) return;
    const step = 1 - Math.exp(-6.2 * Math.min(delta, 0.05));
    camera.position.lerp(targetPos, step);
    controlsRef.current.target.lerp(targetLook, step);

    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = THREE.MathUtils.lerp(
        camera.zoom,
        desiredFraming.zoom,
        step,
      );
      camera.updateProjectionMatrix();
    }

    controlsRef.current.update();

    if (
      camera.position.distanceTo(targetPos) < 0.04 &&
      controlsRef.current.target.distanceTo(targetLook) < 0.04 &&
      (!(camera instanceof THREE.OrthographicCamera) ||
        Math.abs(camera.zoom - desiredFraming.zoom) < 0.12)
    ) {
      camera.position.copy(targetPos);
      controlsRef.current.target.copy(targetLook);
      if (camera instanceof THREE.OrthographicCamera) {
        camera.zoom = desiredFraming.zoom;
        camera.updateProjectionMatrix();
      }
      controlsRef.current.update();
      isAnimatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan
      enableDamping
      dampingFactor={0.075}
      minZoom={10}
      maxZoom={96}
      minPolarAngle={Math.PI / 6}
      maxPolarAngle={Math.PI / 2.25}
      minAzimuthAngle={0.08}
      maxAzimuthAngle={Math.PI / 2 - 0.08}
      onStart={() => {
        isAnimatingRef.current = false;
      }}
    />
  );
}

/* ── Shared Modular Architectural Foundation Following Actual Room Footprint ── */
function ModularArchitecturalFoundation({
  rooms,
  isDarkTheme,
}: {
  rooms: readonly PlacedSubjectRoom[];
  isDarkTheme: boolean;
}) {
  const baseSlabColor = isDarkTheme ? '#1e2436' : '#d7cec2';
  const plinthTrimColor = isDarkTheme ? '#2a324a' : '#c6bcb0';
  const rimWidth = 0.14;
  const baseY = -(FOUNDATION_DEPTH / 2) - 0.04;

  return (
    <group name="subject-modular-foundation">
      {rooms.map((room) => (
        <group
          key={`foundation-${room.materialId}`}
          position={[room.tileCenterX, 0, room.tileCenterZ]}
        >
          {/* Flush per-module foundation slab matching the exact 6.68×6.68 tile */}
          <mesh position={[0, baseY, 0]} receiveShadow castShadow>
            <boxGeometry args={[MODULE_PITCH, FOUNDATION_DEPTH, MODULE_PITCH]} />
            <meshStandardMaterial color={baseSlabColor} roughness={0.86} />
          </mesh>

          {/* Subtle stepped plinth coping ONLY along exposed outer perimeter edges */}
          {!room.neighbors.posX && (
            <mesh
              position={[MODULE_PITCH / 2 + rimWidth / 2, baseY - 0.08, 0]}
              receiveShadow
            >
              <boxGeometry
                args={[rimWidth, FOUNDATION_DEPTH - 0.16, MODULE_PITCH]}
              />
              <meshStandardMaterial color={plinthTrimColor} roughness={0.84} />
            </mesh>
          )}
          {!room.neighbors.negX && (
            <mesh
              position={[-(MODULE_PITCH / 2 + rimWidth / 2), baseY - 0.08, 0]}
              receiveShadow
            >
              <boxGeometry
                args={[rimWidth, FOUNDATION_DEPTH - 0.16, MODULE_PITCH]}
              />
              <meshStandardMaterial color={plinthTrimColor} roughness={0.84} />
            </mesh>
          )}
          {!room.neighbors.posZ && (
            <mesh
              position={[0, baseY - 0.08, MODULE_PITCH / 2 + rimWidth / 2]}
              receiveShadow
            >
              <boxGeometry
                args={[MODULE_PITCH, FOUNDATION_DEPTH - 0.16, rimWidth]}
              />
              <meshStandardMaterial color={plinthTrimColor} roughness={0.84} />
            </mesh>
          )}
          {!room.neighbors.negZ && (
            <mesh
              position={[0, baseY - 0.08, -(MODULE_PITCH / 2 + rimWidth / 2)]}
              receiveShadow
            >
              <boxGeometry
                args={[MODULE_PITCH, FOUNDATION_DEPTH - 0.16, rimWidth]}
              />
              <meshStandardMaterial color={plinthTrimColor} roughness={0.84} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/* ── Composable Real Room Module (Full Detail in Both Overview & Focused Room) ── */
function ComposedSubjectRoom({
  room,
  environmentId,
  isFocused,
  isInteractive,
  showLivingRoomProps,
  objectsById,
  propObjects,
  mode,
  selectedObjectId,
  accentHex,
  isDarkTheme,
  onSelectRoom,
  onSelectObject,
  onHover,
}: {
  room: PlacedSubjectRoom;
  environmentId: PalaceEnvironmentId;
  isFocused: boolean;
  isInteractive: boolean;
  showLivingRoomProps: boolean;
  objectsById: Record<PalaceObjectId, RoomObjectState>;
  propObjects: readonly RoomObjectState[];
  mode: PalaceInteractionMode;
  selectedObjectId: PalaceObjectId | null;
  accentHex: string;
  isDarkTheme: boolean;
  onSelectRoom: () => void;
  onSelectObject: (objectId: PalaceObjectId) => void;
  onHover: (hovered: boolean) => void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={[room.x, 0, room.z]}
      name={`subject-room-${room.materialId}`}
      onClick={
        !isInteractive
          ? (e) => {
              e.stopPropagation();
              onSelectRoom();
            }
          : undefined
      }
      onPointerOver={
        !isInteractive
          ? (e) => {
              e.stopPropagation();
              setHovered(true);
              setBodyPointer(true);
              onHover(true);
            }
          : undefined
      }
      onPointerOut={
        !isInteractive
          ? (e) => {
              e.stopPropagation();
              setHovered(false);
              setBodyPointer(false);
              onHover(false);
            }
          : undefined
      }
    >
      <PalaceInteractiveContext.Provider value={isInteractive}>
        {environmentId === 'bedroom' ? (
          <BedroomEnvironment
            isDarkTheme={isDarkTheme}
            mode={mode}
            objectsById={objectsById}
            selectedObjectId={isInteractive ? selectedObjectId : null}
            onSelectObject={isInteractive ? onSelectObject : NOOP_SELECT}
            combinedMode
          />
        ) : environmentId === 'library' ? (
          <LibraryEnvironment
            isDarkTheme={isDarkTheme}
            mode={mode}
            objectsById={objectsById}
            selectedObjectId={isInteractive ? selectedObjectId : null}
            onSelectObject={isInteractive ? onSelectObject : NOOP_SELECT}
            combinedMode
          />
        ) : (
          <>
            <RoomEnvironment
              isDarkTheme={isDarkTheme}
              mode={mode}
              objectsById={objectsById}
              selectedObjectId={isInteractive ? selectedObjectId : null}
              onSelectObject={isInteractive ? onSelectObject : NOOP_SELECT}
              combinedMode
            />
            {showLivingRoomProps &&
              propObjects.map((objState) => (
                <PropObject
                  key={objState.objectDef.objectId}
                  objectState={objState}
                  mode={mode}
                  isSelected={
                    isInteractive &&
                    selectedObjectId === objState.objectDef.objectId
                  }
                  onSelect={isInteractive ? onSelectObject : NOOP_SELECT}
                />
              ))}
          </>
        )}
      </PalaceInteractiveContext.Provider>

      {/* Subtle architectural accent trim along open front edges when hovered or focused */}
      {(hovered || isFocused) && (
        <group>
          <mesh position={[0, -0.02, 3.21]}>
            <boxGeometry args={[6.44, 0.06, 0.08]} />
            <meshStandardMaterial
              color={accentHex}
              emissive={accentHex}
              emissiveIntensity={hovered ? 0.5 : 0.25}
              roughness={0.45}
            />
          </mesh>
          <mesh position={[3.21, -0.02, 0]}>
            <boxGeometry args={[0.08, 0.06, 6.44]} />
            <meshStandardMaterial
              color={accentHex}
              emissive={accentHex}
              emissiveIntensity={hovered ? 0.5 : 0.25}
              roughness={0.45}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/* ── Main Subject Palace 3D Scene Contents ─────────────────────────────── */
function SubjectPalaceContents(props: SubjectPalaceScene3DProps) {
  const {
    layout,
    subjectColor,
    level,
    selectedMaterialId,
    activeTopicSection,
    activeTopicEnvironment,
    activeRoomMode,
    selectedObjectId,
    isDarkTheme,
    reducedMotion,
    resetSignal,
    onSelectRoom,
    onSelectObject,
    onHoverInfoChange,
  } = props;

  const accentHex = getSubjectColorMeta(subjectColor).hex;

  // Static display object maps reused across all non-focused rooms (zero allocation per render)
  const staticEnvMaps = useMemo(
    () => ({
      living_room: buildStaticObjectsForEnvironment('living_room'),
      bedroom: buildStaticObjectsForEnvironment('bedroom'),
      library: buildStaticObjectsForEnvironment('library'),
    }),
    [],
  );

  const { activeObjectsById, activePropObjects } = useMemo(() => {
    const map = {} as Record<PalaceObjectId, RoomObjectState>;
    const propList: RoomObjectState[] = [];
    if (activeTopicSection) {
      for (const obj of activeTopicSection.objects) {
        map[obj.objectDef.objectId] = obj;
        if (obj.objectDef.category === 'prop') {
          propList.push(obj);
        }
      }
    }
    return { activeObjectsById: map, activePropObjects: propList };
  }, [activeTopicSection]);

  useEffect(() => {
    return () => setBodyPointer(false);
  }, []);

  // Sensible LOD for very large subjects (>8 PDFs): skip tiny tabletop props on distant overview rooms
  // while keeping all recognizable room furniture, walls, rugs, windows, and lighting intact.
  const isLargeSubject = layout.rooms.length > 8;

  return (
    <>
      {/* Consistent warm architectural dollhouse lighting across the entire structure */}
      <ambientLight
        intensity={isDarkTheme ? 0.5 : 0.72}
        color={isDarkTheme ? '#a7b8e8' : '#fff8f0'}
      />
      <hemisphereLight
        args={[
          isDarkTheme ? '#7b93e0' : '#f4f0ff',
          isDarkTheme ? '#1c1829' : '#e0d3be',
          isDarkTheme ? 0.44 : 0.52,
        ]}
      />
      <directionalLight
        position={[18, 28, 16]}
        intensity={isDarkTheme ? 0.94 : 1.18}
        color={isDarkTheme ? '#c7d2fe' : '#fff4e0'}
        castShadow={layout.rooms.length <= 6 || level === 'room'}
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight
        position={[-14, 16, -10]}
        intensity={isDarkTheme ? 0.36 : 0.34}
        color={isDarkTheme ? '#9a8cf2' : '#d8e3ff'}
      />

      <SubjectCameraRig
        layout={layout}
        level={level}
        selectedMaterialId={selectedMaterialId}
        reducedMotion={reducedMotion}
        resetSignal={resetSignal}
      />

      {/* Continuous Modular Foundation Following Exact Connected Room Footprint */}
      <ModularArchitecturalFoundation
        rooms={layout.rooms}
        isDarkTheme={isDarkTheme}
      />

      {/* Connected Representative Rooms (Exactly 1 Room per Structured PDF) */}
      {layout.rooms.map((room) => {
        const isFocused =
          level === 'room' && selectedMaterialId === room.materialId;
        const isLiveInteractive = isFocused && activeTopicSection !== null;

        const envId: PalaceEnvironmentId = isLiveInteractive
          ? activeTopicEnvironment
          : room.environmentId;
        const staticEnv = staticEnvMaps[envId] ?? staticEnvMaps.living_room;

        return (
          <ComposedSubjectRoom
            key={room.materialId}
            room={room}
            environmentId={envId}
            isFocused={isFocused}
            isInteractive={isLiveInteractive}
            showLivingRoomProps={isLiveInteractive || !isLargeSubject}
            objectsById={
              isLiveInteractive ? activeObjectsById : staticEnv.objectsById
            }
            propObjects={
              isLiveInteractive ? activePropObjects : staticEnv.propObjects
            }
            mode={isLiveInteractive ? activeRoomMode : 'practice'}
            selectedObjectId={isLiveInteractive ? selectedObjectId : null}
            accentHex={accentHex}
            isDarkTheme={isDarkTheme}
            onSelectRoom={() =>
              onSelectRoom(room.materialId, room.representativeTopicId)
            }
            onSelectObject={(id) => onSelectObject(id)}
            onHover={(hovered) =>
              onHoverInfoChange(
                hovered
                  ? {
                      materialTitle: room.materialTitle,
                      topicTitle: room.representativeTopicTitle,
                      environmentLabel: ENV_LABELS[room.environmentId],
                      subtitle: `${room.assignedCount}/${room.totalConcepts} concepts anchored · ${room.topicCount} ${room.topicCount === 1 ? 'topic' : 'topics'} · Click to focus`,
                    }
                  : null,
              )
            }
          />
        );
      })}
    </>
  );
}

export default function SubjectPalaceScene3D(props: SubjectPalaceScene3DProps) {
  const [isVisible, setIsVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  );

  useEffect(() => {
    const onVis = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  return (
    <Canvas
      orthographic
      shadows
      dpr={[1, 2]}
      frameloop={isVisible ? 'always' : 'demand'}
      camera={{ position: [18, 19, 18], zoom: 28, near: -120, far: 260 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      }}
      style={{ width: '100%', height: '100%', background: 'transparent' }}
      onPointerMissed={() => {
        if (props.level === 'room') {
          props.onSelectObject(null);
        }
      }}
    >
      <SubjectPalaceContents {...props} />
    </Canvas>
  );
}
