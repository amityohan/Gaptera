import { RoundedBox } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';

interface AuthStudyCharacterProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  isDarkTheme: boolean;
  reducedMotion: boolean;
}

/**
 * Stylized seated student character with natural seated proportions,
 * layered hair, glasses, collared knit sweater, and non-clipping posture
 * calibrated to sit cleanly on the swivel chair (seat y=0.56) and write at the desk (top y=0.90).
 */
export function AuthStudyCharacter({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  isDarkTheme,
  reducedMotion,
}: AuthStudyCharacterProps) {
  const upperBodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.getElapsedTime();

    if (upperBodyRef.current) {
      // Gentle breathing motion
      upperBodyRef.current.position.y = 0.72 + Math.sin(t * 1.35) * 0.01;
      upperBodyRef.current.scale.y = 1 + Math.sin(t * 1.35) * 0.014;
    }

    if (headRef.current) {
      // Natural reading/thinking head glance between monitor and notebook
      headRef.current.rotation.x = 0.24 + Math.sin(t * 0.7) * 0.055;
      headRef.current.rotation.y = Math.sin(t * 0.45) * 0.095;
      headRef.current.rotation.z = Math.cos(t * 0.55) * 0.032;
    }

    if (rightArmRef.current) {
      // Periodic gentle writing stroke on the open notebook
      const writePhase = Math.max(0, Math.sin(t * 0.72));
      rightArmRef.current.rotation.y = -0.18 + Math.sin(t * 4.6) * 0.055 * writePhase;
      rightArmRef.current.rotation.x = 0.12 + Math.cos(t * 4.6) * 0.025 * writePhase;
    }

    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = 0.08 + Math.sin(t * 1.1) * 0.015;
    }
  });

  const sweaterColor = isDarkTheme ? '#7c6ef0' : '#7363e6';
  const sweaterTrim = isDarkTheme ? '#6557d6' : '#5e4fd0';
  const shirtCollar = isDarkTheme ? '#ece9f7' : '#fcfaf6';
  const pantsColor = isDarkTheme ? '#2f3854' : '#434d6e';
  const skinColor = '#f0bfa0';
  const cheekColor = '#ea9f86';
  const hairColor = '#262033';
  const hairHighlight = '#362e47';
  const tieColor = '#55bfa6';
  const shoeMain = isDarkTheme ? '#dfd9cf' : '#f4efe7';
  const shoeSole = isDarkTheme ? '#424966' : '#807994';
  const glassesFrame = isDarkTheme ? '#e4c780' : '#3a344d';

  return (
    <group position={position} rotation={rotation} name="auth-study-character">
      {/* Seated pelvis resting cleanly on chair cushion (y = 0.56..0.72) */}
      <RoundedBox
        args={[0.46, 0.16, 0.34]}
        radius={0.07}
        smoothness={4}
        position={[0, 0.64, 0.02]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={pantsColor} roughness={0.86} />
      </RoundedBox>

      {/* Left leg (thigh + knee + calf + sneaker, well below desk y=0.78) */}
      <group position={[-0.13, 0.62, 0.18]}>
        <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.078, 0.22, 8, 14]} />
          <meshStandardMaterial color={pantsColor} roughness={0.86} />
        </mesh>
        <mesh position={[0, -0.23, 0.25]} rotation={[0.08, 0, 0]} castShadow>
          <capsuleGeometry args={[0.066, 0.28, 8, 14]} />
          <meshStandardMaterial color={pantsColor} roughness={0.86} />
        </mesh>
        {/* Sneaker */}
        <group position={[0, -0.45, 0.29]}>
          <RoundedBox args={[0.13, 0.075, 0.22]} radius={0.032} smoothness={3} position={[0, 0.02, 0.02]} castShadow>
            <meshStandardMaterial color={shoeMain} roughness={0.75} />
          </RoundedBox>
          <RoundedBox args={[0.135, 0.028, 0.23]} radius={0.01} smoothness={2} position={[0, -0.022, 0.02]}>
            <meshStandardMaterial color={shoeSole} roughness={0.85} />
          </RoundedBox>
        </group>
      </group>

      {/* Right leg */}
      <group position={[0.13, 0.62, 0.18]}>
        <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.078, 0.22, 8, 14]} />
          <meshStandardMaterial color={pantsColor} roughness={0.86} />
        </mesh>
        <mesh position={[0, -0.23, 0.25]} rotation={[0.08, 0, 0]} castShadow>
          <capsuleGeometry args={[0.066, 0.28, 8, 14]} />
          <meshStandardMaterial color={pantsColor} roughness={0.86} />
        </mesh>
        {/* Sneaker */}
        <group position={[0, -0.45, 0.29]}>
          <RoundedBox args={[0.13, 0.075, 0.22]} radius={0.032} smoothness={3} position={[0, 0.02, 0.02]} castShadow>
            <meshStandardMaterial color={shoeMain} roughness={0.75} />
          </RoundedBox>
          <RoundedBox args={[0.135, 0.028, 0.23]} radius={0.01} smoothness={2} position={[0, -0.022, 0.02]}>
            <meshStandardMaterial color={shoeSole} roughness={0.85} />
          </RoundedBox>
        </group>
      </group>

      {/* Animated Upper Body */}
      <group ref={upperBodyRef} position={[0, 0.72, 0.03]}>
        {/* Tapered knit sweater torso leaning slightly forward toward desk */}
        <group rotation={[0.14, 0, 0]}>
          <RoundedBox
            args={[0.46, 0.5, 0.28]}
            radius={0.11}
            smoothness={4}
            position={[0, 0.24, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </RoundedBox>
          {/* Ribbed hem trim */}
          <RoundedBox
            args={[0.475, 0.065, 0.29]}
            radius={0.03}
            smoothness={3}
            position={[0, 0.01, 0]}
            castShadow
          >
            <meshStandardMaterial color={sweaterTrim} roughness={0.9} />
          </RoundedBox>
          {/* Crisp shirt collar */}
          <mesh position={[0, 0.48, 0.02]} castShadow>
            <cylinderGeometry args={[0.115, 0.145, 0.065, 20]} />
            <meshStandardMaterial color={shirtCollar} roughness={0.78} />
          </mesh>
          {/* Neck */}
          <mesh position={[0, 0.55, 0.02]} castShadow>
            <cylinderGeometry args={[0.07, 0.08, 0.12, 16]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>
        </group>

        {/* Left Arm — resting gently near desk/notebook (wrist at y ~ 0.94 world) */}
        <group ref={leftArmRef} position={[-0.25, 0.42, 0.07]}>
          {/* Shoulder cap */}
          <mesh castShadow>
            <sphereGeometry args={[0.08, 14, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Upper arm angling down & forward */}
          <mesh position={[-0.02, -0.12, 0.08]} rotation={[0.52, 0, -0.14]} castShadow>
            <capsuleGeometry args={[0.062, 0.18, 8, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Forearm resting cleanly above desk top */}
          <mesh position={[0.04, -0.19, 0.26]} rotation={[1.48, 0, -0.35]} castShadow>
            <capsuleGeometry args={[0.052, 0.2, 8, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Knit cuff */}
          <mesh position={[0.1, -0.195, 0.37]} rotation={[1.48, 0, -0.35]}>
            <cylinderGeometry args={[0.055, 0.055, 0.04, 14]} />
            <meshStandardMaterial color={sweaterTrim} roughness={0.9} />
          </mesh>
          {/* Left hand */}
          <mesh position={[0.13, -0.2, 0.42]} scale={[1.1, 0.72, 1.25]} castShadow>
            <sphereGeometry args={[0.05, 14, 14]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>
        </group>

        {/* Right Arm — holding wooden pencil and writing on notebook */}
        <group ref={rightArmRef} position={[0.25, 0.42, 0.07]}>
          {/* Shoulder cap */}
          <mesh castShadow>
            <sphereGeometry args={[0.08, 14, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Upper arm */}
          <mesh position={[0.02, -0.12, 0.08]} rotation={[0.52, 0, 0.14]} castShadow>
            <capsuleGeometry args={[0.062, 0.18, 8, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Forearm */}
          <mesh position={[-0.04, -0.19, 0.26]} rotation={[1.48, 0, 0.32]} castShadow>
            <capsuleGeometry args={[0.052, 0.2, 8, 14]} />
            <meshStandardMaterial color={sweaterColor} roughness={0.88} />
          </mesh>
          {/* Knit cuff */}
          <mesh position={[-0.1, -0.195, 0.37]} rotation={[1.48, 0, 0.32]}>
            <cylinderGeometry args={[0.055, 0.055, 0.04, 14]} />
            <meshStandardMaterial color={sweaterTrim} roughness={0.9} />
          </mesh>
          {/* Right hand */}
          <mesh position={[-0.12, -0.2, 0.42]} scale={[1.1, 0.74, 1.2]} castShadow>
            <sphereGeometry args={[0.05, 14, 14]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>
          {/* Wooden pencil */}
          <group position={[-0.14, -0.19, 0.46]} rotation={[0.92, 0.18, 0.42]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.012, 0.012, 0.22, 8]} />
              <meshStandardMaterial color="#f4c75e" roughness={0.55} />
            </mesh>
            <mesh position={[0, 0.118, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.024, 8]} />
              <meshStandardMaterial color="#ff9876" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.128, 0]}>
              <coneGeometry args={[0.012, 0.036, 8]} />
              <meshStandardMaterial color="#262033" roughness={0.7} />
            </mesh>
          </group>
        </group>

        {/* Sculpted Head & Multi-layered Hair */}
        <group ref={headRef} position={[0, 0.71, 0.11]} rotation={[0.24, 0, 0]}>
          {/* Slightly oval clay head */}
          <mesh scale={[0.96, 1.05, 0.98]} castShadow receiveShadow>
            <sphereGeometry args={[0.205, 28, 24]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>

          {/* Subtle nose */}
          <mesh position={[0, -0.018, 0.198]} scale={[0.8, 0.9, 1.1]}>
            <sphereGeometry args={[0.022, 12, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>

          {/* Soft cheek blush */}
          <mesh position={[-0.11, -0.042, 0.165]} scale={[1.2, 0.7, 0.4]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={cheekColor} roughness={0.85} />
          </mesh>
          <mesh position={[0.11, -0.042, 0.165]} scale={[1.2, 0.7, 0.4]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial color={cheekColor} roughness={0.85} />
          </mesh>

          {/* Ears */}
          <mesh position={[-0.198, -0.012, -0.005]} scale={[0.7, 1.1, 0.85]}>
            <sphereGeometry args={[0.04, 12, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>
          <mesh position={[0.198, -0.012, -0.005]} scale={[0.7, 1.1, 0.85]}>
            <sphereGeometry args={[0.04, 12, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.72} />
          </mesh>

          {/* Layered hair crown */}
          <mesh position={[0, 0.042, -0.025]} scale={[1.0, 1.04, 1.02]} castShadow>
            <sphereGeometry args={[0.218, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </mesh>
          {/* Back hair volume */}
          <mesh position={[0, -0.02, -0.08]} scale={[0.98, 0.92, 0.82]} castShadow>
            <sphereGeometry args={[0.205, 22, 18]} />
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </mesh>
          {/* Sweeping sculpted side bangs */}
          <RoundedBox
            args={[0.22, 0.085, 0.1]}
            radius={0.04}
            smoothness={3}
            position={[-0.065, 0.145, 0.145]}
            rotation={[0.22, 0.25, 0.24]}
            castShadow
          >
            <meshStandardMaterial color={hairHighlight} roughness={0.82} />
          </RoundedBox>
          <RoundedBox
            args={[0.18, 0.075, 0.095]}
            radius={0.036}
            smoothness={3}
            position={[0.095, 0.14, 0.135]}
            rotation={[0.25, -0.32, -0.28]}
            castShadow
          >
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </RoundedBox>
          {/* Side locks framing ears */}
          <mesh position={[-0.18, 0.02, 0.05]} rotation={[0.12, 0, 0.12]} castShadow>
            <capsuleGeometry args={[0.038, 0.11, 6, 10]} />
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </mesh>
          <mesh position={[0.18, 0.02, 0.05]} rotation={[0.12, 0, -0.12]} castShadow>
            <capsuleGeometry args={[0.038, 0.11, 6, 10]} />
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </mesh>
          {/* Textured high bun + sage hair tie */}
          <mesh position={[0, 0.13, -0.21]} castShadow>
            <sphereGeometry args={[0.095, 18, 18]} />
            <meshStandardMaterial color={hairColor} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.11, -0.165]} rotation={[0.9, 0, 0]}>
            <torusGeometry args={[0.068, 0.015, 8, 18]} />
            <meshStandardMaterial color={tieColor} roughness={0.7} />
          </mesh>

          {/* Expressive eyes */}
          <mesh position={[-0.07, 0.01, 0.186]}>
            <sphereGeometry args={[0.019, 12, 12]} />
            <meshStandardMaterial color="#1d1829" roughness={0.25} />
          </mesh>
          <mesh position={[0.07, 0.01, 0.186]}>
            <sphereGeometry args={[0.019, 12, 12]} />
            <meshStandardMaterial color="#1d1829" roughness={0.25} />
          </mesh>

          {/* Thin round study glasses */}
          <mesh position={[-0.072, 0.01, 0.206]}>
            <torusGeometry args={[0.048, 0.0075, 10, 24]} />
            <meshStandardMaterial color={glassesFrame} roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[0.072, 0.01, 0.206]}>
            <torusGeometry args={[0.048, 0.0075, 10, 24]} />
            <meshStandardMaterial color={glassesFrame} roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.014, 0.209]}>
            <boxGeometry args={[0.048, 0.008, 0.008]} />
            <meshStandardMaterial color={glassesFrame} roughness={0.3} metalness={0.5} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
