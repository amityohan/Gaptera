import type { PalaceEnvironmentId } from '../types/learning';
import type {
  SubjectPalaceTopicSummary,
  SubjectPalaceWing,
} from '../types/subject';

/**
 * Modular architectural dimensions derived directly from RoomShell / RoomEnvironment:
 * - Interior floor spans [-3.20, +3.20] on X and Z (6.40 × 6.40)
 * - Outer back (-Z) and left (-X) walls have thickness 0.28 extending to -3.48
 * - Placing adjacent modules on a 6.68 grid aligns each room's -X / -Z wall flush
 *   with its neighbour's +X / +Z floor edge with zero overlap and zero duplicate walls.
 */
export const ROOM_INTERIOR_SIZE = 6.4;
export const ROOM_WALL_THICKNESS = 0.28;
export const MODULE_PITCH = ROOM_INTERIOR_SIZE + ROOM_WALL_THICKNESS; // 6.68
export const ROOM_FOOTPRINT = MODULE_PITCH;
export const MODULE_CENTER_OFFSET = -ROOM_WALL_THICKNESS / 2; // -0.14
export const ROOM_WALL_HEIGHT = 3.6;
export const FOUNDATION_DEPTH = 0.44;

export interface ArchitecturalBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
  depth: number;
  centerX: number;
  centerY: number;
  centerZ: number;
}

export interface RoomNeighborFlags {
  negX: boolean;
  posX: boolean;
  negZ: boolean;
  posZ: boolean;
}

export interface PlacedSubjectRoom {
  materialId: string;
  materialTitle: string;
  roomIndex: number;
  col: number;
  row: number;
  /** Room interior origin in world coordinates (matches standalone RoomShell local origin). */
  x: number;
  z: number;
  /** Center of the full 6.68 × 6.68 architectural tile (including back & left walls). */
  tileCenterX: number;
  tileCenterZ: number;
  bounds: ArchitecturalBounds;
  neighbors: RoomNeighborFlags;
  representativeTopicId: string;
  representativeTopicTitle: string;
  environmentId: PalaceEnvironmentId;
  topics: SubjectPalaceTopicSummary[];
  topicCount: number;
  totalConcepts: number;
  coveredCount: number;
  assignedCount: number;
}

export interface SubjectPalaceLayout {
  rooms: PlacedSubjectRoom[];
  pendingMaterials: SubjectPalaceWing[];
  bounds: ArchitecturalBounds;
  totalRooms: number;
}

/**
 * Deterministic expanding concentric L-shell sequence of grid coordinates.
 * Guarantees:
 * - Slot 0: (0,0)
 * - Slot 1: (1,0) — connected duplex
 * - Slot 2: (0,1) — interlocking L-cluster (all 3 rooms unobstructed in isometric view)
 * - Slot 3: (1,1) — compact 2×2 block
 * - Slot 4: (2,0) — staggered 5-room composition
 * - Slot 5: (0,2) — balanced stepped cluster
 * - Every room >= 1 shares at least one full wall edge with an earlier room.
 * - Existing room coordinates remain completely stable as new PDFs are added.
 */
export function getModularGridSlot(index: number): { col: number; row: number } {
  if (index <= 0) return { col: 0, row: 0 };

  let cursor = 1;
  for (let shell = 1; shell < 64; shell++) {
    for (let k = 0; k < shell; k++) {
      if (cursor === index) return { col: shell, row: k };
      cursor++;
      if (cursor === index) return { col: k, row: shell };
      cursor++;
    }
    if (cursor === index) return { col: shell, row: shell };
    cursor++;
  }

  return { col: index, row: 0 };
}

/**
 * Resolves the single representative topic for a structured material in the
 * combined subject palace without modifying any persisted topic-level room
 * environments or assignments.
 */
export function pickRepresentativeTopic(
  wing: SubjectPalaceWing,
): SubjectPalaceTopicSummary | null {
  if (wing.topics.length === 0) return null;
  const sorted = [...wing.topics].sort((a, b) => a.order - b.order);

  if (wing.representativeTopicId) {
    const persisted = sorted.find(
      (t) => t.topicId === wing.representativeTopicId,
    );
    if (persisted) return persisted;
  }

  const explicit = sorted.filter((t) => t.hasExplicitEnvironment);
  if (explicit.length > 0) {
    return explicit.find((t) => t.assignedCount > 0) ?? explicit[0];
  }

  return sorted.find((t) => t.assignedCount > 0) ?? sorted[0];
}

function makeRoomBounds(x: number, z: number): ArchitecturalBounds {
  const minX = x - ROOM_INTERIOR_SIZE / 2 - ROOM_WALL_THICKNESS;
  const maxX = x + ROOM_INTERIOR_SIZE / 2;
  const minZ = z - ROOM_INTERIOR_SIZE / 2 - ROOM_WALL_THICKNESS;
  const maxZ = z + ROOM_INTERIOR_SIZE / 2;
  const minY = -FOUNDATION_DEPTH;
  const maxY = ROOM_WALL_HEIGHT;
  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    width: maxX - minX,
    height: maxY - minY,
    depth: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}

/**
 * Builds the compact, interconnected single-level modular Subject Palace layout.
 * Produces exactly ONE representative room per eligible structured PDF.
 */
export function buildSubjectPalaceLayout(
  rawWings: readonly SubjectPalaceWing[],
): SubjectPalaceLayout {
  const structuredWings = rawWings.filter(
    (w) => w.isStructured && w.topics.length > 0,
  );
  const pendingMaterials = rawWings.filter(
    (w) => !w.isStructured || w.topics.length === 0,
  );

  if (structuredWings.length === 0) {
    const fallbackBounds = makeRoomBounds(0, 0);
    return {
      rooms: [],
      pendingMaterials,
      bounds: fallbackBounds,
      totalRooms: 0,
    };
  }

  // Assign deterministic grid coordinates to each structured PDF
  const slots = structuredWings.map((_, idx) => getModularGridSlot(idx));
  const occupied = new Set(slots.map((s) => `${s.col},${s.row}`));

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let globalMinZ = Infinity;
  let globalMaxZ = -Infinity;

  const rooms: PlacedSubjectRoom[] = structuredWings.map((wing, idx) => {
    const { col, row } = slots[idx];
    const x = col * MODULE_PITCH;
    const z = row * MODULE_PITCH;
    const roomBounds = makeRoomBounds(x, z);

    if (roomBounds.minX < globalMinX) globalMinX = roomBounds.minX;
    if (roomBounds.maxX > globalMaxX) globalMaxX = roomBounds.maxX;
    if (roomBounds.minZ < globalMinZ) globalMinZ = roomBounds.minZ;
    if (roomBounds.maxZ > globalMaxZ) globalMaxZ = roomBounds.maxZ;

    const sortedTopics = [...wing.topics].sort((a, b) => a.order - b.order);
    const repTopic = pickRepresentativeTopic(wing) ?? sortedTopics[0];
    const environmentId: PalaceEnvironmentId =
      repTopic?.environmentId ?? wing.representativeEnvironmentId ?? 'living_room';

    return {
      materialId: wing.materialId,
      materialTitle: wing.materialTitle,
      roomIndex: idx,
      col,
      row,
      x,
      z,
      tileCenterX: x + MODULE_CENTER_OFFSET,
      tileCenterZ: z + MODULE_CENTER_OFFSET,
      bounds: roomBounds,
      neighbors: {
        negX: occupied.has(`${col - 1},${row}`),
        posX: occupied.has(`${col + 1},${row}`),
        negZ: occupied.has(`${col},${row - 1}`),
        posZ: occupied.has(`${col},${row + 1}`),
      },
      representativeTopicId: repTopic.topicId,
      representativeTopicTitle: repTopic.title,
      environmentId,
      topics: sortedTopics,
      topicCount: sortedTopics.length,
      totalConcepts: wing.totalConcepts,
      coveredCount: wing.coveredCount,
      assignedCount: wing.assignedCount,
    };
  });

  const minY = -FOUNDATION_DEPTH;
  const maxY = ROOM_WALL_HEIGHT;
  const bounds: ArchitecturalBounds = {
    minX: globalMinX,
    maxX: globalMaxX,
    minY,
    maxY,
    minZ: globalMinZ,
    maxZ: globalMaxZ,
    width: globalMaxX - globalMinX,
    height: maxY - minY,
    depth: globalMaxZ - globalMinZ,
    centerX: (globalMinX + globalMaxX) / 2,
    centerY: (minY + maxY) / 2,
    centerZ: (globalMinZ + globalMaxZ) / 2,
  };

  return {
    rooms,
    pendingMaterials,
    bounds,
    totalRooms: rooms.length,
  };
}

export interface CameraFraming {
  target: [number, number, number];
  position: [number, number, number];
  zoom: number;
}

/**
 * Computes exact orthographic isometric camera framing by projecting the 8 corners
 * of the structure's real 3D bounding box onto the camera's right & up basis vectors.
 * Centers the visual mass tightly inside the canvas with balanced margins and zero
 * excessive empty vertical space.
 */
export function computeIsometricCameraFraming(
  bounds: ArchitecturalBounds,
  viewportWidth: number,
  viewportHeight: number,
  fillRatio = 0.84,
): CameraFraming {
  const safeW = Math.max(320, viewportWidth);
  const safeH = Math.max(280, viewportHeight);

  // Classic architectural miniature dollhouse isometric angle (~38° elevation)
  const elevRatio = 1.04;
  const dirLen = Math.hypot(1, elevRatio, 1);
  const dirX = 1 / dirLen;
  const dirY = elevRatio / dirLen;
  const dirZ = 1 / dirLen;

  // Camera right vector = normalize(cross(worldUp(0,1,0), dir)) -> (1, 0, -1) / sqrt(2)
  const rightX = Math.SQRT1_2;
  const rightY = 0;
  const rightZ = -Math.SQRT1_2;

  // Camera up vector = cross(dir, right)
  const upX = dirY * rightZ - dirZ * rightY;
  const upY = dirZ * rightX - dirX * rightZ;
  const upZ = dirX * rightY - dirY * rightX;

  const xs = [bounds.minX, bounds.maxX];
  const ys = [bounds.minY, bounds.maxY];
  const zs = [bounds.minZ, bounds.maxZ];

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const u = x * rightX + y * rightY + z * rightZ;
        const v = x * upX + y * upY + z * upZ;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
  }

  const projW = Math.max(1, maxU - minU);
  const projH = Math.max(1, maxV - minV);

  const zoomX = (safeW * fillRatio) / projW;
  const zoomY = (safeH * fillRatio) / projH;
  const zoom = Math.max(12, Math.min(78, Math.min(zoomX, zoomY)));

  // Center the projected bounding box in screen space by shifting target along right & up
  const midU = (minU + maxU) / 2;
  const midV = (minV + maxV) / 2;
  const curU =
    bounds.centerX * rightX + bounds.centerY * rightY + bounds.centerZ * rightZ;
  const curV =
    bounds.centerX * upX + bounds.centerY * upY + bounds.centerZ * upZ;

  const dU = midU - curU;
  const dV = midV - curV;

  const targetX = bounds.centerX + dU * rightX + dV * upX;
  const targetY = bounds.centerY + dU * rightY + dV * upY;
  const targetZ = bounds.centerZ + dU * rightZ + dV * upZ;

  const distance = Math.max(24, Math.max(bounds.width, bounds.depth) * 1.45);
  return {
    target: [targetX, targetY, targetZ],
    position: [
      targetX + dirX * distance,
      targetY + dirY * distance,
      targetZ + dirZ * distance,
    ],
    zoom,
  };
}
