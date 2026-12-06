import { describe, expect, it } from 'vitest';
import type {
  MaterialLearningProgressResponse,
  MaterialStructureResponse,
  PublicPalaceAssignment,
  PublicStructuredConcept,
} from '../types/learning';
import {
  buildCustomPalaceTopics,
  MAX_OBJECTS_PER_SECTION,
} from '../utils/memoryPalaceLayout';

function makeConcept(
  id: string,
  topicId: string,
  order: number,
): PublicStructuredConcept {
  return {
    id,
    materialId: 'mat-1',
    topicId,
    subtopicId: null,
    generationVersion: 1,
    slug: `concept-${id}`,
    title: `Concept ${id}`,
    explanation: `Explanation for ${id}`,
    order,
    sourcePages: [],
  };
}

describe('buildCustomPalaceTopics', () => {
  it('starts with zero automatically assigned concepts and binds only user-created assignments', () => {
    const structure: MaterialStructureResponse = {
      materialId: 'mat-1',
      structuringStatus: 'ready',
      version: 1,
      topics: [
        {
          id: 'topic-a',
          materialId: 'mat-1',
          generationVersion: 1,
          slug: 'networking',
          title: 'Computer Networks',
          summary: 'Layered architecture',
          order: 0,
          directConcepts: [
            makeConcept('c1', 'topic-a', 0),
            makeConcept('c2', 'topic-a', 1),
          ],
          subtopics: [],
        },
      ],
    };

    // New palace: zero assignments
    const emptyTopics = buildCustomPalaceTopics(structure, [], null);
    expect(emptyTopics).toHaveLength(1);
    expect(emptyTopics[0].assignedConcepts).toHaveLength(0);
    expect(emptyTopics[0].unassignedConcepts).toHaveLength(2);
    expect(emptyTopics[0].sections[0].assignedObjects).toHaveLength(0);
    expect(emptyTopics[0].sections[0].objects).toHaveLength(
      MAX_OBJECTS_PER_SECTION,
    );

    // User assigns c1 to bookshelf
    const userAssignments: PublicPalaceAssignment[] = [
      {
        id: 'assign-1',
        materialId: 'mat-1',
        generationVersion: 1,
        topicId: 'topic-a',
        roomSectionId: 'section-0',
        objectId: 'bookshelf',
        conceptId: 'c1',
        personalMemoryAssociation: 'Shelves represent OSI layers',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const progress: MaterialLearningProgressResponse = {
      materialId: 'mat-1',
      activeGenerationVersion: 1,
      summary: {
        totalConcepts: 2,
        assessedCount: 1,
        notAssessedCount: 1,
        coveredCount: 0,
        partialCount: 1,
        incorrectCount: 0,
        missingCount: 0,
        assessmentCoveragePercent: 50,
        coveredPercent: 0,
        improvedCount: 0,
        needsAttentionCount: 1,
        totalCompletedSessions: 1,
        currentGenerationCompletedSessions: 1,
        hasHistoricalSessions: false,
      },
      conceptProgress: [
        {
          id: 'p1',
          materialId: 'mat-1',
          generationVersion: 1,
          conceptId: 'c1',
          conceptSlug: 'concept-c1',
          conceptTitle: 'Concept c1',
          topicId: 'topic-a',
          topicTitle: 'Computer Networks',
          latestStatus: 'partial',
          previousStatus: null,
          trend: 'new',
          latestConfidence: 'medium',
          attemptCount: 2,
          coveredCount: 0,
          partialCount: 2,
          incorrectCount: 0,
          missingCount: 0,
          lastAssessedAt: '2026-12-01T00:00:00.000Z',
          latestSessionId: 's1',
          sourcePages: [],
        },
      ],
      unassessedConcepts: [],
      weakConcepts: [],
      recentSessions: [],
    };

    const customTopics = buildCustomPalaceTopics(
      structure,
      userAssignments,
      progress,
    );
    expect(customTopics[0].assignedConcepts).toHaveLength(1);
    expect(customTopics[0].unassignedConcepts).toHaveLength(1);
    expect(customTopics[0].sections[0].assignedObjects).toHaveLength(1);
    const shelf = customTopics[0].sections[0].assignedObjects[0];
    expect(shelf.objectDef.objectId).toBe('bookshelf');
    expect(shelf.concept?.id).toBe('c1');
    expect(shelf.status).toBe('partial');
    expect(shelf.assignment?.personalMemoryAssociation).toBe(
      'Shelves represent OSI layers',
    );
    expect(customTopics[0].sections[0].weakAssignedObjects).toHaveLength(1);
  });

  it('exposes additional room sections when a topic exceeds available room objects', () => {
    const concepts = Array.from(
      { length: MAX_OBJECTS_PER_SECTION + 2 },
      (_, idx) => makeConcept(`c-${idx}`, 'topic-big', idx),
    );
    const structure: MaterialStructureResponse = {
      materialId: 'mat-1',
      structuringStatus: 'ready',
      version: 1,
      topics: [
        {
          id: 'topic-big',
          materialId: 'mat-1',
          generationVersion: 1,
          slug: 'anatomy',
          title: 'Human Anatomy',
          summary: 'Systems overview',
          order: 0,
          directConcepts: concepts,
          subtopics: [],
        },
      ],
    };

    const topics = buildCustomPalaceTopics(structure, [], null);
    expect(topics[0].sections).toHaveLength(2);
    expect(topics[0].sections[0].roomSectionId).toBe('section-0');
    expect(topics[0].sections[1].roomSectionId).toBe('section-1');
    expect(topics[0].assignedConcepts).toHaveLength(0);
  });
});
