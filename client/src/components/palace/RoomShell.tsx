import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';

export interface RoomShellPalette {
  wallInteriorBack: string;
  wallInteriorLeft: string;
  wallOuterShell: string;
  trimColor: string;
  plinthColor: string;
  subfloorColor: string;
  plankColors: readonly string[];
}

interface RoomShellProps {
  palette: RoomShellPalette;
  /**
   * Composable architectural mode for the combined Subject Memory Palace:
   * - Suppresses the standalone room plinth so rooms share one continuous foundation
   * - Trims outer back (-Z) and left (-X) walls to exact 6.68×6.68 modular boundaries
   *   so adjacent rooms connect edge-to-edge with zero overlap or duplicate walls
   */
  combinedMode?: boolean;
}

/**
 * Shared architectural miniature dollhouse shell:
 * - Outer model plinth (standalone mode only)
 * - 12 beveled wooden floor planks
 * - Two cutaway interior walls (Back Z = -3.2, Left X = -3.2) with wainscot & baseboards
 * Non-selectable architectural geometry reused across Bedroom and Library environments.
 */
export function RoomShell({ palette, combinedMode = false }: RoomShellProps) {
  const planks = useMemo(() => {
    const count = 12;
    const totalDepth = 6.32;
    const plankDepth = totalDepth / count;
    return Array.from({ length: count }, (_, i) => ({
      z: -3.16 + plankDepth * (i + 0.5),
      depth: plankDepth - 0.018,
      color: palette.plankColors[i % palette.plankColors.length],
    }));
  }, [palette.plankColors]);

  return (
    <group name="palace-room-shell">
      {!combinedMode && (
        <RoundedBox
          args={[6.96, 0.28, 6.96]}
          radius={0.04}
          smoothness={3}
          position={[-0.12, -0.18, -0.12]}
          receiveShadow
          castShadow
        >
          <meshStandardMaterial color={palette.plinthColor} roughness={0.85} />
        </RoundedBox>
      )}

      <mesh position={[0, -0.03, 0]} receiveShadow>
        <boxGeometry args={[6.4, 0.04, 6.4]} />
        <meshStandardMaterial color={palette.subfloorColor} roughness={0.9} />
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

      {/* Back Wall (Z = -3.2) */}
      <group position={[0, 1.78, -3.34]}>
        {combinedMode ? (
          <mesh position={[-0.14, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[6.68, 3.6, 0.28]} />
            <meshStandardMaterial color={palette.wallOuterShell} roughness={0.85} />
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
            <meshStandardMaterial color={palette.wallOuterShell} roughness={0.85} />
          </RoundedBox>
        )}
        <mesh position={[0, 0, 0.13]} receiveShadow>
          <boxGeometry args={[6.44, 3.52, 0.04]} />
          <meshStandardMaterial color={palette.wallInteriorBack} roughness={0.88} />
        </mesh>
        <mesh position={[0, -0.78, 0.16]} receiveShadow>
          <boxGeometry args={[6.42, 0.06, 0.04]} />
          <meshStandardMaterial color={palette.trimColor} roughness={0.75} />
        </mesh>
        <mesh position={[0, -1.66, 0.165]} receiveShadow>
          <boxGeometry args={[6.42, 0.2, 0.05]} />
          <meshStandardMaterial color={palette.trimColor} roughness={0.72} />
        </mesh>
      </group>

      {/* Left Wall (X = -3.2) */}
      <group position={[-3.34, 1.78, 0]}>
        {combinedMode ? (
          <mesh position={[0, 0, -0.14]} castShadow receiveShadow>
            <boxGeometry args={[0.28, 3.6, 6.68]} />
            <meshStandardMaterial color={palette.wallOuterShell} roughness={0.85} />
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
            <meshStandardMaterial color={palette.wallOuterShell} roughness={0.85} />
          </RoundedBox>
        )}
        <mesh position={[0.13, 0, 0]} receiveShadow>
          <boxGeometry args={[0.04, 3.52, 6.44]} />
          <meshStandardMaterial color={palette.wallInteriorLeft} roughness={0.88} />
        </mesh>
        <mesh position={[0.16, -0.78, 0]} receiveShadow>
          <boxGeometry args={[0.04, 0.06, 6.42]} />
          <meshStandardMaterial color={palette.trimColor} roughness={0.75} />
        </mesh>
        <mesh position={[0.165, -1.66, 0]} receiveShadow>
          <boxGeometry args={[0.05, 0.2, 6.42]} />
          <meshStandardMaterial color={palette.trimColor} roughness={0.72} />
        </mesh>
      </group>
    </group>
  );
}
