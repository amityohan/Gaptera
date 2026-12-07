import { describe, expect, it } from 'vitest';
import type { PalaceEnvironmentId } from '../types/learning';
import type { SubjectPalaceWing } from '../types/subject';
import {
  buildSubjectPalaceLayout,
  computeIsometricCameraFraming,
  MODULE_PITCH,
} from '../utils/subjectPalaceLayout';

function makeWing(
  materialId: string,
  topicCount: number,
  options?: {
    isStructured?: boolean;
    representativeTopicId?: string | null;
    topicEnvs?: PalaceEnvironmentId[];
  },
): SubjectPalaceWing {
  const isStructured = options?.isStructured ?? true;
  const envs = options?.topicEnvs;
  return {
    materialId,
    materialTitle: `${materialId}.pdf`,
    isStructured,
    structuringStatus: isStructured ? 'ready' : 'idle',
    activeGenerationVersion: isStructured ? 1 : 0,
    totalConcepts: topicCount * 3,
    coveredCount: topicCount,
    assignedCount: topicCount,
    representativeTopicId: options?.representativeTopicId ?? null,
    representativeEnvironmentId: envs?.[0] ?? 'living_room',
    topics: Array.from({ length: topicCount }, (_, i) => ({
      topicId: `${materialId}-t${i}`,
      title: `Topic ${i + 1}`,
      summary: '',
      order: i,
      environmentId:
        envs?.[i] ??
        (i % 3 === 0 ? 'living_room' : i % 3 === 1 ? 'bedroom' : 'library'),
      hasExplicitEnvironment: Boolean(envs?.[i]),
      totalConcepts: 3,
      coveredCount: 1,
      assignedCount: 1,
      assignments: [],
    })),
  };
}

describe('subjectPalaceLayout (compact interconnected 1-room-per-PDF modular layout)', () => {
  it('renders exactly one representative room per structured PDF and separates unstructured PDFs', () => {
    const empty = buildSubjectPalaceLayout([]);
    expect(empty.rooms).toHaveLength(0);
    expect(empty.pendingMaterials).toHaveLength(0);
    expect(empty.totalRooms).toBe(0);

    // 3 structured PDFs with 3 topics each + 1 unstructured PDF -> MUST produce 3 rooms, NOT 9
    const layout = buildSubjectPalaceLayout([
      makeWing('m1', 3, { topicEnvs: ['library', 'bedroom', 'living_room'] }),
      makeWing('m2', 3, { topicEnvs: ['bedroom', 'library', 'living_room'] }),
      makeWing('m3', 3, { topicEnvs: ['living_room', 'library', 'bedroom'] }),
      makeWing('m4', 0, { isStructured: false }),
    ]);

    expect(layout.totalRooms).toBe(3);
    expect(layout.rooms).toHaveLength(3);
    expect(layout.pendingMaterials).toHaveLength(1);
    expect(layout.pendingMaterials[0].materialId).toBe('m4');
    expect(layout.rooms[0].environmentId).toBe('library');
    expect(layout.rooms[1].environmentId).toBe('bedroom');
    expect(layout.rooms[2].environmentId).toBe('living_room');
  });

  it('respects persisted representativeTopicId and falls back deterministically to explicit environment', () => {
    const layout = buildSubjectPalaceLayout([
      makeWing('m1', 3, {
        representativeTopicId: 'm1-t2',
        topicEnvs: ['living_room', 'bedroom', 'library'],
      }),
      makeWing('m2', 3, {
        representativeTopicId: null,
        topicEnvs: ['living_room', 'bedroom', 'library'],
      }),
    ]);

    expect(layout.rooms[0].representativeTopicId).toBe('m1-t2');
    expect(layout.rooms[0].environmentId).toBe('library');
    expect(layout.rooms[1].representativeTopicId).toBe('m2-t0');
    expect(layout.rooms[1].environmentId).toBe('living_room');
  });

  it('connects all rooms edge-to-edge without overlaps across 1, 2, 3, 5, and 12 rooms', () => {
    for (const count of [1, 2, 3, 5, 12]) {
      const wings = Array.from({ length: count }, (_, i) =>
        makeWing(`mat-${i}`, 2),
      );
      const layout = buildSubjectPalaceLayout(wings);
      expect(layout.rooms).toHaveLength(count);

      for (let i = 0; i < layout.rooms.length; i++) {
        const a = layout.rooms[i];
        // No overlap with any other room
        for (let j = i + 1; j < layout.rooms.length; j++) {
          const b = layout.rooms[j];
          const sameCell = a.col === b.col && a.row === b.row;
          expect(sameCell).toBe(false);
          const dist = Math.hypot(a.x - b.x, a.z - b.z);
          expect(dist).toBeGreaterThanOrEqual(MODULE_PITCH - 1e-6);
        }

        // Every room connects edge-to-edge to at least one neighbor when count >= 2
        if (count >= 2) {
          const hasAnyNeighbor =
            a.neighbors.negX ||
            a.neighbors.posX ||
            a.neighbors.negZ ||
            a.neighbors.posZ;
          expect(hasAnyNeighbor).toBe(true);
        }
      }

      // Avoid long single-row layouts for >= 3 rooms
      if (count >= 3) {
        const uniqueRows = new Set(layout.rooms.map((r) => r.row));
        const uniqueCols = new Set(layout.rooms.map((r) => r.col));
        expect(uniqueRows.size).toBeGreaterThan(1);
        expect(uniqueCols.size).toBeGreaterThan(1);
      }
    }
  });

  it('preserves existing room coordinates when additional PDFs are added', () => {
    const initial = buildSubjectPalaceLayout([
      makeWing('m1', 2),
      makeWing('m2', 3),
      makeWing('m3', 2),
    ]);
    const expanded = buildSubjectPalaceLayout([
      makeWing('m1', 2),
      makeWing('m2', 3),
      makeWing('m3', 2),
      makeWing('m4', 2),
      makeWing('m5', 2),
    ]);

    for (let i = 0; i < 3; i++) {
      expect(expanded.rooms[i].x).toBe(initial.rooms[i].x);
      expect(expanded.rooms[i].z).toBe(initial.rooms[i].z);
      expect(expanded.rooms[i].col).toBe(initial.rooms[i].col);
      expect(expanded.rooms[i].row).toBe(initial.rooms[i].row);
    }
  });

  it('zooms in substantially when focusing a single representative room vs subject overview', () => {
    const layout = buildSubjectPalaceLayout([
      makeWing('m1', 3),
      makeWing('m2', 2),
      makeWing('m3', 2),
      makeWing('m4', 2),
      makeWing('m5', 2),
    ]);
    const overviewFrame = computeIsometricCameraFraming(
      layout.bounds,
      900,
      540,
      0.84,
    );
    const roomFrame = computeIsometricCameraFraming(
      layout.rooms[0].bounds,
      900,
      540,
      0.86,
    );

    expect(overviewFrame.zoom).toBeGreaterThan(0);
    expect(roomFrame.zoom).toBeGreaterThan(overviewFrame.zoom * 1.5);
  });
});
