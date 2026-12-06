import { ContactShadows, OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type {
  PalaceEnvironmentId,
  PalaceObjectId,
} from '../../types/learning';
import type { RoomObjectState } from '../../utils/memoryPalaceLayout';
import { BedroomEnvironment } from './BedroomEnvironment';
import { PropObject, type PalaceInteractionMode } from './LandmarkMeshes';
import { LibraryEnvironment } from './LibraryEnvironment';
import { RoomEnvironment } from './RoomEnvironment';

const DEFAULT_CAMERA_POSITION: [number, number, number] = [10.2, 8.8, 10.2];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [-0.05, 1.0, -0.05];

interface CameraRigProps {
  resetSignal: number;
  zoomDeltaSignal: { seq: number; factor: number };
}

function CameraRig({ resetSignal, zoomDeltaSignal }: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, size } = useThree();
  const baseZoom = Math.max(
    44,
    Math.min(76, Math.min(size.width, size.height) * 0.118),
  );

  useEffect(() => {
    camera.position.set(...DEFAULT_CAMERA_POSITION);
    camera.zoom = baseZoom;
    camera.updateProjectionMatrix();
    if (controlsRef.current) {
      controlsRef.current.target.set(...DEFAULT_CAMERA_TARGET);
      controlsRef.current.update();
    }
  }, [baseZoom, camera, resetSignal]);

  useEffect(() => {
    if (zoomDeltaSignal.seq === 0) return;
    const nextZoom = Math.max(
      36,
      Math.min(130, camera.zoom * zoomDeltaSignal.factor),
    );
    camera.zoom = nextZoom;
    camera.updateProjectionMatrix();
    controlsRef.current?.update();
  }, [camera, zoomDeltaSignal]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minZoom={36}
      maxZoom={130}
      minAzimuthAngle={0.14}
      maxAzimuthAngle={Math.PI / 2 - 0.14}
      minPolarAngle={0.45}
      maxPolarAngle={Math.PI / 2 - 0.18}
      target={DEFAULT_CAMERA_TARGET}
    />
  );
}

interface SceneErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  state: SceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface MemoryPalaceSceneProps {
  environmentId: PalaceEnvironmentId;
  mode: PalaceInteractionMode;
  roomObjects: RoomObjectState[];
  selectedObjectId: PalaceObjectId | null;
  onSelectObject: (objectId: PalaceObjectId | null) => void;
  resetSignal: number;
  zoomDeltaSignal: { seq: number; factor: number };
  isDarkTheme: boolean;
  fallback: ReactNode;
}

export function MemoryPalaceScene({
  environmentId,
  mode,
  roomObjects,
  selectedObjectId,
  onSelectObject,
  resetSignal,
  zoomDeltaSignal,
  isDarkTheme,
  fallback,
}: MemoryPalaceSceneProps) {
  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const { objectsById, propObjects } = useMemo(() => {
    const map = {} as Record<PalaceObjectId, RoomObjectState>;
    const props: RoomObjectState[] = [];
    for (const obj of roomObjects) {
      map[obj.objectDef.objectId] = obj;
      if (obj.objectDef.category === 'prop') {
        props.push(obj);
      }
    }
    return { objectsById: map, propObjects: props };
  }, [roomObjects]);

  const backgroundHex = isDarkTheme ? '#181c2a' : '#f4eee4';

  return (
    <SceneErrorBoundary fallback={fallback}>
      <Canvas
        orthographic
        shadows="percentage"
        dpr={[1, 2]}
        camera={{
          position: DEFAULT_CAMERA_POSITION,
          zoom: 66,
          near: 0.1,
          far: 80,
        }}
        gl={{
          antialias: true,
          powerPreference: 'default',
          preserveDrawingBuffer: true,
        }}
        onPointerMissed={() => onSelectObject(null)}
        className="h-full w-full touch-none"
      >
        <color attach="background" args={[backgroundHex]} />

        <ambientLight intensity={isDarkTheme ? 0.58 : 0.72} color="#fff7ea" />
        <hemisphereLight
          args={['#fff8ed', '#bda07c', isDarkTheme ? 0.45 : 0.55]}
        />
        <directionalLight
          position={[7.5, 11.5, 6.2]}
          intensity={isDarkTheme ? 1.15 : 1.3}
          color="#fff4e0"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={30}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={6}
          shadow-camera-bottom={-6}
          shadow-bias={-0.0005}
        />
        <directionalLight
          position={[-6, 5.5, 2.5]}
          intensity={0.38}
          color="#e5f1ff"
        />

        {environmentId === 'bedroom' ? (
          <BedroomEnvironment
            isDarkTheme={isDarkTheme}
            mode={mode}
            objectsById={objectsById}
            selectedObjectId={selectedObjectId}
            onSelectObject={(id) => onSelectObject(id)}
          />
        ) : environmentId === 'library' ? (
          <LibraryEnvironment
            isDarkTheme={isDarkTheme}
            mode={mode}
            objectsById={objectsById}
            selectedObjectId={selectedObjectId}
            onSelectObject={(id) => onSelectObject(id)}
          />
        ) : (
          <>
            <RoomEnvironment
              isDarkTheme={isDarkTheme}
              mode={mode}
              objectsById={objectsById}
              selectedObjectId={selectedObjectId}
              onSelectObject={(id) => onSelectObject(id)}
            />
            {propObjects.map((objState) => (
              <PropObject
                key={objState.objectDef.objectId}
                objectState={objState}
                mode={mode}
                isSelected={selectedObjectId === objState.objectDef.objectId}
                onSelect={(id) => onSelectObject(id)}
              />
            ))}
          </>
        )}

        <ContactShadows
          position={[-0.1, -0.33, -0.1]}
          opacity={isDarkTheme ? 0.42 : 0.28}
          scale={11.5}
          blur={2.2}
          far={4}
          resolution={256}
          frames={1}
        />

        <CameraRig
          resetSignal={resetSignal}
          zoomDeltaSignal={zoomDeltaSignal}
        />
      </Canvas>
    </SceneErrorBoundary>
  );
}
