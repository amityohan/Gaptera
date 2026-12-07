import { Html, RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import type { Group } from 'three';
import type { PalaceObjectId } from '../../types/learning';
import {
  LANDMARK_STATUS_META,
  type PropObjectId,
  type RoomObjectState,
} from '../../utils/memoryPalaceLayout';

export type PalaceInteractionMode = 'customize' | 'practice';

/**
 * Allows the combined Subject Memory Palace overview to render real, detailed
 * room environments without per-object hover/click interception. Defaults to
 * true so standalone and focused rooms remain fully interactive.
 */
export const PalaceInteractiveContext = createContext<boolean>(true);

interface SelectableObjectWrapperProps {
  objectState: RoomObjectState;
  mode: PalaceInteractionMode;
  isSelected: boolean;
  onSelect: (objectId: PalaceObjectId) => void;
  children: ReactNode;
}

/**
 * Wraps any composite 3D furniture or prop object with mode-aware hover,
 * selection, subtle status indicator, and accessible floating label.
 *
 * - Practice Mode: only assigned objects are interactive and show status markers.
 * - Customize Mode: all 20 physical objects are selectable; unassigned objects
 *   stay clean until hovered or selected (no permanent floating pins).
 */
export function SelectableObjectWrapper({
  objectState,
  mode,
  isSelected,
  onSelect,
  children,
}: SelectableObjectWrapperProps) {
  const [hovered, setHovered] = useState(false);
  const liftGroupRef = useRef<Group | null>(null);
  const allowInteraction = useContext(PalaceInteractiveContext);

  const isAssigned = Boolean(
    objectState?.assignment && objectState?.concept && objectState?.status,
  );
  const isInteractive = allowInteraction && (mode === 'customize' || isAssigned);
  const statusMeta = objectState?.status
    ? LANDMARK_STATUS_META[objectState.status]
    : null;

  const isWallMounted =
    objectState?.objectDef.wallMounted === true ||
    objectState?.objectDef.objectId === 'picture_frame' ||
    objectState?.objectDef.objectId === 'window';

  useFrame((_, delta) => {
    if (!allowInteraction) return;
    const group = liftGroupRef.current;
    if (!group || !objectState) return;
    const isFurniture = objectState.objectDef.category === 'furniture';
    const liftSelected = isFurniture ? 1.025 : 1.065;
    const liftHovered = isFurniture ? 1.015 : 1.04;
    const targetScale =
      isInteractive && isSelected
        ? liftSelected
        : isInteractive && hovered
          ? liftHovered
          : 1;
    const step = Math.min(1, delta * 12);
    const next = group.scale.x + (targetScale - group.scale.x) * step;
    group.scale.setScalar(next);
  });

  if (!objectState) return null;

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    if (!isInteractive) return;
    event.stopPropagation();
    setHovered(true);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    if (!isInteractive) return;
    event.stopPropagation();
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!isInteractive) return;
    event.stopPropagation();
    onSelect(objectState.objectDef.objectId);
  };

  // Show status ring for assigned objects in both modes;
  // show soft violet selection/hover ring for unassigned objects ONLY when hovered/selected in Customize mode.
  const showIndicator =
    allowInteraction &&
    (isAssigned || (mode === 'customize' && (hovered || isSelected)));
  const ringColor = isAssigned
    ? statusMeta!.hexColor
    : '#7464e8';
  const ringEmissive = isAssigned
    ? statusMeta!.emissiveColor
    : '#5b4cd6';
  const ringIntensity = isSelected ? 0.85 : hovered ? 0.55 : 0.24;

  const showTooltip =
    isInteractive &&
    hovered &&
    (mode === 'customize' || isAssigned);

  return (
    <group
      position={objectState.objectDef.position}
      rotation={[0, objectState.objectDef.rotationY, 0]}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
    >
      {/* Subtle status / selection indicator */}
      {showIndicator ? (
        isWallMounted ? (
          <mesh
            position={
              objectState.objectDef.objectId === 'window' ||
              objectState.objectDef.objectId === 'bedroom_window' ||
              objectState.objectDef.objectId === 'library_window'
                ? [0.18, -0.84, 0]
                : objectState.objectDef.objectId === 'blackboard'
                  ? [0, -0.62, 0.05]
                  : [0, -0.44, 0.04]
            }
          >
            <boxGeometry
              args={
                objectState.objectDef.objectId === 'window' ||
                objectState.objectDef.objectId === 'bedroom_window' ||
                objectState.objectDef.objectId === 'library_window'
                  ? [0.06, 0.055, 1.25]
                  : objectState.objectDef.objectId === 'blackboard'
                    ? [0.85, 0.05, 0.04]
                    : [0.42, 0.045, 0.035]
              }
            />
            <meshStandardMaterial
              color={ringColor}
              emissive={ringEmissive}
              emissiveIntensity={ringIntensity}
              roughness={0.4}
            />
          </mesh>
        ) : (
          <group position={[0, 0.01, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry
                args={[
                  objectState.objectDef.baseRadius * 0.82,
                  objectState.objectDef.baseRadius *
                    (isSelected || hovered ? 1.05 : 0.96),
                  32,
                ]}
              />
              <meshStandardMaterial
                color={ringColor}
                emissive={ringEmissive}
                emissiveIntensity={ringIntensity}
                roughness={0.45}
              />
            </mesh>
            {isAssigned ? (
              <mesh
                position={[
                  objectState.objectDef.baseRadius * 0.88,
                  0.055,
                  objectState.objectDef.baseRadius * 0.34,
                ]}
              >
                <sphereGeometry
                  args={[isSelected || hovered ? 0.058 : 0.046, 14, 14]}
                />
                <meshStandardMaterial
                  color={ringColor}
                  emissive={ringEmissive}
                  emissiveIntensity={isSelected ? 0.95 : 0.45}
                  roughness={0.35}
                />
              </mesh>
            ) : null}
            {/* Subtle outer due-for-revision halo (preserves knowledge-status color) */}
            {isAssigned && objectState.progress?.isDueForRevision ? (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
                <ringGeometry
                  args={[
                    objectState.objectDef.baseRadius * 1.09,
                    objectState.objectDef.baseRadius * 1.17,
                    32,
                  ]}
                />
                <meshStandardMaterial
                  color="#e5a93b"
                  emissive="#c98a1c"
                  emissiveIntensity={0.45}
                  roughness={0.4}
                />
              </mesh>
            ) : null}
          </group>
        )
      ) : null}

      {/* Physical 3D object meshes */}
      <group ref={liftGroupRef}>{children}</group>

      {/* Minimal accessible floating tooltip on hover or selection */}
      {showTooltip ? (
        <Html
          position={[0, objectState.objectDef.tooltipOffsetY, 0]}
          center
          zIndexRange={[20, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="w-max max-w-[220px] rounded-lg border border-border-strong bg-surface/95 px-2.5 py-1.5 text-left shadow-lg backdrop-blur-xs">
            {isAssigned && objectState.concept && statusMeta ? (
              <>
                <p className="truncate font-display text-xs font-bold text-text-primary">
                  {objectState.concept.title}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-text-secondary">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusMeta.hexColor }}
                    aria-hidden="true"
                  />
                  <span>{statusMeta.label}</span>
                  <span className="text-text-muted">
                    · {objectState.objectDef.objectLabel}
                  </span>
                </div>
              </>
            ) : (
              <>
                <p className="truncate font-display text-xs font-bold text-text-primary">
                  {objectState.objectDef.objectLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-text-muted">
                  Unassigned · Click to assign concept
                </p>
              </>
            )}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function PropGeometry({ kind }: { kind: PropObjectId }) {
  switch (kind) {
    case 'computer':
      return (
        <group>
          <RoundedBox
            args={[0.56, 0.032, 0.38]}
            radius={0.01}
            smoothness={2}
            position={[0, 0.018, 0.02]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#cfd4dc" metalness={0.35} roughness={0.42} />
          </RoundedBox>
          <mesh position={[0, 0.036, 0.01]}>
            <boxGeometry args={[0.44, 0.006, 0.18]} />
            <meshStandardMaterial color="#454c5c" roughness={0.8} />
          </mesh>
          <group position={[0, 0.032, -0.15]} rotation={[-0.24, 0, 0]}>
            <RoundedBox
              args={[0.56, 0.36, 0.024]}
              radius={0.01}
              smoothness={2}
              position={[0, 0.18, 0]}
              castShadow
            >
              <meshStandardMaterial color="#c4cad4" metalness={0.35} roughness={0.4} />
            </RoundedBox>
            <mesh position={[0, 0.18, 0.014]}>
              <boxGeometry args={[0.5, 0.3, 0.005]} />
              <meshStandardMaterial
                color="#dbeeff"
                emissive="#a6d2ff"
                emissiveIntensity={0.45}
                roughness={0.2}
              />
            </mesh>
          </group>
        </group>
      );

    case 'desk_lamp':
      return (
        <group>
          <mesh position={[0, 0.026, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.13, 0.15, 0.052, 18]} />
            <meshStandardMaterial color="#c79e54" metalness={0.55} roughness={0.36} />
          </mesh>
          <mesh position={[-0.03, 0.2, -0.02]} rotation={[0.12, 0, 0.22]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.36, 10]} />
            <meshStandardMaterial color="#c79e54" metalness={0.55} roughness={0.36} />
          </mesh>
          <mesh position={[0.02, 0.42, 0.03]} rotation={[-0.28, 0, -0.35]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.32, 10]} />
            <meshStandardMaterial color="#c79e54" metalness={0.55} roughness={0.36} />
          </mesh>
          <group position={[0.09, 0.47, 0.09]} rotation={[0.35, 0, -0.38]}>
            <mesh castShadow>
              <coneGeometry args={[0.14, 0.17, 18]} />
              <meshStandardMaterial color="#4e7d75" roughness={0.55} />
            </mesh>
            <mesh position={[0, -0.06, 0]}>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial
                color="#fff6dd"
                emissive="#ffe29c"
                emissiveIntensity={0.7}
              />
            </mesh>
          </group>
        </group>
      );

    case 'globe':
      return (
        <group>
          <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.11, 0.14, 0.06, 16]} />
            <meshStandardMaterial color="#875c3c" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.11, 0]} castShadow>
            <cylinderGeometry args={[0.024, 0.032, 0.12, 12]} />
            <meshStandardMaterial color="#c79e54" metalness={0.55} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.31, 0]} rotation={[0, 0.3, 0.28]} castShadow>
            <torusGeometry args={[0.19, 0.014, 10, 24, Math.PI * 1.25]} />
            <meshStandardMaterial color="#c79e54" metalness={0.6} roughness={0.35} />
          </mesh>
          <group position={[0, 0.31, 0]} rotation={[0.25, 0.4, 0.25]}>
            <mesh castShadow>
              <sphereGeometry args={[0.165, 20, 20]} />
              <meshStandardMaterial color="#6ca5b5" roughness={0.5} />
            </mesh>
            <mesh position={[0.08, 0.05, 0.12]}>
              <sphereGeometry args={[0.06, 10, 10]} />
              <meshStandardMaterial color="#7da674" roughness={0.7} />
            </mesh>
            <mesh position={[-0.1, -0.02, 0.11]}>
              <sphereGeometry args={[0.055, 10, 10]} />
              <meshStandardMaterial color="#8bb07c" roughness={0.7} />
            </mesh>
          </group>
        </group>
      );

    case 'radio':
      return (
        <group>
          <RoundedBox
            args={[0.44, 0.26, 0.22]}
            radius={0.032}
            smoothness={3}
            position={[0, 0.14, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#966542" roughness={0.68} />
          </RoundedBox>
          <RoundedBox
            args={[0.22, 0.18, 0.02]}
            radius={0.012}
            smoothness={2}
            position={[-0.08, 0.14, 0.11]}
          >
            <meshStandardMaterial color="#efe5d2" roughness={0.9} />
          </RoundedBox>
          <mesh position={[0.11, 0.18, 0.112]}>
            <boxGeometry args={[0.12, 0.055, 0.01]} />
            <meshStandardMaterial
              color="#fff1cf"
              emissive="#ffd788"
              emissiveIntensity={0.45}
            />
          </mesh>
          {[0.08, 0.15].map((kx, i) => (
            <mesh
              key={i}
              position={[kx, 0.095, 0.12]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <cylinderGeometry args={[0.022, 0.022, 0.024, 12]} />
              <meshStandardMaterial color="#d2aa5f" metalness={0.55} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0.16, 0.34, -0.04]} rotation={[0, 0, -0.18]}>
            <cylinderGeometry args={[0.006, 0.008, 0.28, 8]} />
            <meshStandardMaterial color="#c6ccd4" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      );

    case 'books':
      return (
        <group>
          <RoundedBox
            args={[0.42, 0.075, 0.3]}
            radius={0.012}
            smoothness={2}
            position={[0, 0.04, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#455f80" roughness={0.78} />
          </RoundedBox>
          <RoundedBox
            args={[0.38, 0.07, 0.27]}
            radius={0.012}
            smoothness={2}
            position={[0.01, 0.112, -0.01]}
            rotation={[0, 0.14, 0]}
            castShadow
          >
            <meshStandardMaterial color="#c97254" roughness={0.78} />
          </RoundedBox>
          <RoundedBox
            args={[0.34, 0.065, 0.25]}
            radius={0.012}
            smoothness={2}
            position={[-0.01, 0.178, 0.01]}
            rotation={[0, -0.18, 0]}
            castShadow
          >
            <meshStandardMaterial color="#558272" roughness={0.78} />
          </RoundedBox>
        </group>
      );

    case 'notebook':
      return (
        <group>
          <RoundedBox
            args={[0.44, 0.024, 0.32]}
            radius={0.008}
            smoothness={2}
            position={[0, 0.015, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#587c78" roughness={0.8} />
          </RoundedBox>
          <RoundedBox
            args={[0.195, 0.026, 0.29]}
            radius={0.006}
            smoothness={2}
            position={[-0.105, 0.035, 0]}
            rotation={[0, 0, -0.04]}
            castShadow
          >
            <meshStandardMaterial color="#fbf6ec" roughness={0.92} />
          </RoundedBox>
          <RoundedBox
            args={[0.195, 0.026, 0.29]}
            radius={0.006}
            smoothness={2}
            position={[0.105, 0.035, 0]}
            rotation={[0, 0, 0.04]}
            castShadow
          >
            <meshStandardMaterial color="#fbf6ec" roughness={0.92} />
          </RoundedBox>
          <mesh
            position={[0.04, 0.06, 0.02]}
            rotation={[Math.PI / 2, 0, -0.58]}
            castShadow
          >
            <cylinderGeometry args={[0.012, 0.01, 0.28, 10]} />
            <meshStandardMaterial color="#c99e52" metalness={0.6} roughness={0.32} />
          </mesh>
        </group>
      );

    case 'clock':
      return (
        <group>
          <RoundedBox
            args={[0.38, 0.055, 0.16]}
            radius={0.015}
            smoothness={2}
            position={[0, 0.03, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#7d5336" roughness={0.68} />
          </RoundedBox>
          <RoundedBox
            args={[0.3, 0.26, 0.13]}
            radius={0.045}
            smoothness={3}
            position={[0, 0.18, 0]}
            castShadow
          >
            <meshStandardMaterial color="#966542" roughness={0.66} />
          </RoundedBox>
          <mesh position={[0, 0.19, 0.068]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.095, 0.095, 0.016, 20]} />
            <meshStandardMaterial color="#cfa75c" metalness={0.55} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.19, 0.076]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.082, 0.082, 0.008, 20]} />
            <meshStandardMaterial color="#faf4e8" roughness={0.85} />
          </mesh>
          <mesh position={[0.018, 0.205, 0.084]} rotation={[0, 0, -0.6]}>
            <boxGeometry args={[0.012, 0.055, 0.006]} />
            <meshStandardMaterial color="#2a2833" />
          </mesh>
          <mesh position={[-0.012, 0.185, 0.084]} rotation={[0, 0, 1.2]}>
            <boxGeometry args={[0.01, 0.045, 0.006]} />
            <meshStandardMaterial color="#2a2833" />
          </mesh>
        </group>
      );

    case 'vase':
      return (
        <group>
          <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
            <sphereGeometry args={[0.115, 18, 16]} />
            <meshStandardMaterial color="#e6dac8" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.23, 0]} castShadow>
            <cylinderGeometry args={[0.052, 0.075, 0.12, 16]} />
            <meshStandardMaterial color="#e6dac8" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.295, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.052, 0.012, 10, 18]} />
            <meshStandardMaterial color="#d27a5a" roughness={0.6} />
          </mesh>
          {[
            { r: [0.18, 0, 0.2] as [number, number, number], h: 0.22, c: '#6e9a78' },
            { r: [-0.15, 0, -0.22] as [number, number, number], h: 0.25, c: '#d9a959' },
          ].map((stem, i) => (
            <group key={i} position={[0, 0.3, 0]} rotation={stem.r}>
              <mesh position={[0, stem.h / 2, 0]}>
                <cylinderGeometry args={[0.007, 0.007, stem.h, 8]} />
                <meshStandardMaterial color="#6e7a5c" />
              </mesh>
              <mesh position={[0, stem.h, 0]}>
                <sphereGeometry args={[0.036, 10, 10]} />
                <meshStandardMaterial color={stem.c} roughness={0.85} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'picture_frame':
      return (
        <group>
          <RoundedBox
            args={[0.92, 0.72, 0.06]}
            radius={0.02}
            smoothness={2}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#8f6241" roughness={0.68} />
          </RoundedBox>
          <mesh position={[0, 0, 0.032]}>
            <boxGeometry args={[0.78, 0.58, 0.01]} />
            <meshStandardMaterial color="#f6efe3" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0, 0.039]}>
            <boxGeometry args={[0.64, 0.44, 0.006]} />
            <meshStandardMaterial color="#cfe2df" roughness={0.85} />
          </mesh>
          <mesh position={[0.16, 0.1, 0.044]}>
            <circleGeometry args={[0.068, 18]} />
            <meshStandardMaterial color="#e4b152" roughness={0.8} />
          </mesh>
          <mesh position={[-0.08, -0.1, 0.045]} rotation={[0, 0, 0.08]}>
            <boxGeometry args={[0.42, 0.16, 0.005]} />
            <meshStandardMaterial color="#679385" roughness={0.85} />
          </mesh>
        </group>
      );

    case 'storage_box':
      return (
        <group>
          <RoundedBox
            args={[0.64, 0.34, 0.44]}
            radius={0.03}
            smoothness={3}
            position={[0, 0.18, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#a6754d" roughness={0.72} />
          </RoundedBox>
          <RoundedBox
            args={[0.67, 0.09, 0.47]}
            radius={0.03}
            smoothness={3}
            position={[0, 0.38, 0]}
            castShadow
          >
            <meshStandardMaterial color="#ba895e" roughness={0.68} />
          </RoundedBox>
          {[-0.2, 0.2].map((sx, i) => (
            <mesh key={i} position={[sx, 0.24, 0]}>
              <boxGeometry args={[0.055, 0.38, 0.485]} />
              <meshStandardMaterial color="#6b442b" roughness={0.85} />
            </mesh>
          ))}
          <RoundedBox
            args={[0.08, 0.09, 0.03]}
            radius={0.01}
            smoothness={2}
            position={[0, 0.34, 0.235]}
          >
            <meshStandardMaterial color="#d2aa5f" metalness={0.58} roughness={0.32} />
          </RoundedBox>
        </group>
      );

    case 'sculpture':
      return (
        <group>
          <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.26, 0.68, 20]} />
            <meshStandardMaterial color="#b48358" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.695, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.28, 0.28, 0.035, 22]} />
            <meshStandardMaterial color="#c89769" roughness={0.64} />
          </mesh>
          <mesh position={[0, 0.87, 0]} castShadow>
            <torusGeometry args={[0.14, 0.042, 14, 24, Math.PI]} />
            <meshStandardMaterial color="#f0e7d8" roughness={0.55} />
          </mesh>
          <mesh position={[-0.14, 0.79, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.046, 0.16, 14]} />
            <meshStandardMaterial color="#f0e7d8" roughness={0.55} />
          </mesh>
          <mesh position={[0.14, 0.79, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.046, 0.16, 14]} />
            <meshStandardMaterial color="#f0e7d8" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.79, 0]} castShadow>
            <sphereGeometry args={[0.055, 16, 16]} />
            <meshStandardMaterial color="#d2a858" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
      );

    case 'plant':
      return (
        <group>
          {[0, 2.09, 4.18].map((angle, i) => (
            <mesh
              key={i}
              position={[Math.cos(angle) * 0.18, 0.18, Math.sin(angle) * 0.18]}
              castShadow
            >
              <cylinderGeometry args={[0.022, 0.02, 0.36, 10]} />
              <meshStandardMaterial color="#8c6141" roughness={0.72} />
            </mesh>
          ))}
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.23, 0.17, 0.34, 18]} />
            <meshStandardMaterial color="#cd7658" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.58, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.03, 14]} />
            <meshStandardMaterial color="#4a3525" roughness={0.95} />
          </mesh>
          {[
            { pos: [0, 0.86, 0] as [number, number, number], r: [0.1, 0, 0.08] as [number, number, number], s: [0.22, 0.16, 0.22] as [number, number, number], c: '#4d8262' },
            { pos: [-0.16, 0.76, 0.12] as [number, number, number], r: [0.35, 0.5, 0.3] as [number, number, number], s: [0.2, 0.12, 0.18] as [number, number, number], c: '#5b9270' },
            { pos: [0.17, 0.78, -0.08] as [number, number, number], r: [-0.28, -0.4, -0.32] as [number, number, number], s: [0.19, 0.12, 0.18] as [number, number, number], c: '#477a5b' },
            { pos: [0.1, 0.7, 0.17] as [number, number, number], r: [0.45, -0.3, -0.2] as [number, number, number], s: [0.18, 0.11, 0.16] as [number, number, number], c: '#659c78' },
            { pos: [-0.12, 0.84, -0.14] as [number, number, number], r: [-0.35, 0.3, 0.25] as [number, number, number], s: [0.18, 0.11, 0.17] as [number, number, number], c: '#548968' },
          ].map((leaf, i) => (
            <mesh
              key={i}
              position={leaf.pos}
              rotation={leaf.r}
              scale={leaf.s}
              castShadow
            >
              <sphereGeometry args={[1, 12, 12]} />
              <meshStandardMaterial color={leaf.c} roughness={0.78} />
            </mesh>
          ))}
        </group>
      );
  }
}

interface PropObjectProps {
  objectState: RoomObjectState;
  mode: PalaceInteractionMode;
  isSelected: boolean;
  onSelect: (objectId: PalaceObjectId) => void;
}

export function PropObject({
  objectState,
  mode,
  isSelected,
  onSelect,
}: PropObjectProps) {
  return (
    <SelectableObjectWrapper
      objectState={objectState}
      mode={mode}
      isSelected={isSelected}
      onSelect={onSelect}
    >
      <PropGeometry kind={objectState.objectDef.objectId as PropObjectId} />
    </SelectableObjectWrapper>
  );
}
