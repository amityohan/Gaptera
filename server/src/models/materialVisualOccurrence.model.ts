import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';
import {
  normalizedBboxSchema,
  type INormalizedVisualBbox,
  type VisualAssetType,
  type VisualExtractionMethod,
} from './materialVisualAsset.model.js';

export const VISUAL_EXTRACTION_METHOD_PRIORITY: Record<
  VisualExtractionMethod,
  number
> = {
  unpdf_extract_images: 1,
  pdf_vector_cluster_crop: 2,
  pdf_page_region_render: 3,
  pdf_full_page_render: 4,
};

export const OCCURRENCE_BBOX_DECIMALS = 3;
export const OCCURRENCE_BBOX_EQUIVALENCE_TOLERANCE = 0.005;
export const OCCURRENCE_BBOX_MIN_EQUIVALENT_IOU = 0.95;

export interface IMaterialVisualOccurrence {
  materialVisualAssetId: Types.ObjectId;
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  pageNumber: number;
  materialPageId: Types.ObjectId | null;
  assetType: VisualAssetType;
  bbox: INormalizedVisualBbox | null;
  bboxKey: string;
  extractionMethod: VisualExtractionMethod;
  extractionMethods: VisualExtractionMethod[];
  nearbyCaption: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMaterialVisualOccurrence {
  id: string;
  materialVisualAssetId: string;
  materialId: string;
  pageNumber: number;
  materialPageId: string | null;
  assetType: VisualAssetType;
  bbox: INormalizedVisualBbox | null;
  extractionMethod: VisualExtractionMethod;
  extractionMethods: VisualExtractionMethod[];
  nearbyCaption: string | null;
  createdAt: string;
}

/**
 * Returns unique extraction methods ordered deterministically by provenance
 * priority (tie-breaking lexicographically).
 */
export function sortExtractionMethods(
  methods: Iterable<VisualExtractionMethod>,
): VisualExtractionMethod[] {
  const unique = new Set<VisualExtractionMethod>();
  for (const method of methods) {
    if (method in VISUAL_EXTRACTION_METHOD_PRIORITY) {
      unique.add(method);
    }
  }
  return [...unique].sort((a, b) => {
    const diff =
      VISUAL_EXTRACTION_METHOD_PRIORITY[a] -
      VISUAL_EXTRACTION_METHOD_PRIORITY[b];
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

/**
 * Selects the highest-priority extraction method deterministically from a set
 * of observed detection methods.
 */
export function pickPreferredExtractionMethod(
  methods: Iterable<VisualExtractionMethod>,
): VisualExtractionMethod {
  const sorted = sortExtractionMethods(methods);
  return sorted[0] ?? 'unpdf_extract_images';
}

function clampAndQuantizeBboxCoord(value: number): number {
  const safe = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const factor = 10 ** OCCURRENCE_BBOX_DECIMALS;
  return Math.round(safe * factor) / factor;
}

/**
 * Produces a deterministic, floating-point-stable canonical string for an
 * optional normalized bbox at 0.001 resolution (~0.6pt on US Letter) so
 * identical detections stay idempotent across reruns and minor rounding jitter.
 */
export function buildOccurrenceBboxKey(
  bbox: INormalizedVisualBbox | null,
): string {
  if (!bbox) {
    return 'full';
  }

  return [bbox.x, bbox.y, bbox.width, bbox.height]
    .map((value) =>
      clampAndQuantizeBboxCoord(value).toFixed(OCCURRENCE_BBOX_DECIMALS),
    )
    .join(',');
}

function computeLocalBboxIoU(
  a: INormalizedVisualBbox,
  b: INormalizedVisualBbox,
): number {
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.width, b.x + b.width);
  const iy2 = Math.min(a.y + a.height, b.y + b.height);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const intersection = iw * ih;
  if (intersection <= 0) {
    return 0;
  }
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Returns true when two normalized bounding boxes represent the same visual
 * region after accounting for floating-point/crop-rounding jitter, while
 * keeping genuinely distinct regions on the same page separate.
 */
export function areOccurrenceBboxesEquivalent(
  a: INormalizedVisualBbox | null,
  b: INormalizedVisualBbox | null,
): boolean {
  if (!a && !b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  if (buildOccurrenceBboxKey(a) === buildOccurrenceBboxKey(b)) {
    return true;
  }

  const maxDelta = Math.max(
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    Math.abs(a.width - b.width),
    Math.abs(a.height - b.height),
  );
  if (maxDelta > OCCURRENCE_BBOX_EQUIVALENCE_TOLERANCE) {
    return false;
  }

  return computeLocalBboxIoU(a, b) >= OCCURRENCE_BBOX_MIN_EQUIVALENT_IOU;
}

const EXTRACTION_METHOD_ENUM: VisualExtractionMethod[] = [
  'unpdf_extract_images',
  'pdf_vector_cluster_crop',
  'pdf_page_region_render',
  'pdf_full_page_render',
];

const materialVisualOccurrenceSchema = new Schema<IMaterialVisualOccurrence>(
  {
    materialVisualAssetId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialVisualAsset',
      required: true,
    },
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    materialPageId: {
      type: Schema.Types.ObjectId,
      ref: 'MaterialPage',
      default: null,
    },
    assetType: {
      type: String,
      enum: [
        'embedded_image',
        'vector_region',
        'rendered_region',
        'full_page_fallback',
      ],
      required: true,
    },
    bbox: {
      type: normalizedBboxSchema,
      default: null,
    },
    bboxKey: {
      type: String,
      required: true,
      trim: true,
    },
    extractionMethod: {
      type: String,
      enum: EXTRACTION_METHOD_ENUM,
      required: true,
    },
    extractionMethods: {
      type: [
        {
          type: String,
          enum: EXTRACTION_METHOD_ENUM,
        },
      ],
      required: true,
      default: function (this: { extractionMethod?: VisualExtractionMethod }) {
        return this.extractionMethod ? [this.extractionMethod] : [];
      },
    },
    nearbyCaption: {
      type: String,
      default: null,
      trim: true,
      maxlength: 500,
    },
  },
  {
    collection: 'material_visual_occurrences',
    timestamps: true,
  },
);

materialVisualOccurrenceSchema.index(
  {
    materialId: 1,
    materialVisualAssetId: 1,
    pageNumber: 1,
    bboxKey: 1,
  },
  { unique: true },
);
materialVisualOccurrenceSchema.index({ userId: 1, materialId: 1, pageNumber: 1 });
materialVisualOccurrenceSchema.index({ materialVisualAssetId: 1 });

export const MaterialVisualOccurrence: Model<IMaterialVisualOccurrence> =
  (mongoose.models.MaterialVisualOccurrence as
    | Model<IMaterialVisualOccurrence>
    | undefined) ??
  mongoose.model<IMaterialVisualOccurrence>(
    'MaterialVisualOccurrence',
    materialVisualOccurrenceSchema,
  );

export function toPublicMaterialVisualOccurrence(
  occurrence: HydratedDocument<IMaterialVisualOccurrence>,
): PublicMaterialVisualOccurrence {
  const extractionMethods = sortExtractionMethods(
    occurrence.extractionMethods && occurrence.extractionMethods.length > 0
      ? occurrence.extractionMethods
      : [occurrence.extractionMethod],
  );

  return {
    id: String(occurrence._id),
    materialVisualAssetId: String(occurrence.materialVisualAssetId),
    materialId: String(occurrence.materialId),
    pageNumber: occurrence.pageNumber,
    materialPageId: occurrence.materialPageId
      ? String(occurrence.materialPageId)
      : null,
    assetType: occurrence.assetType,
    bbox: occurrence.bbox
      ? {
          x: occurrence.bbox.x,
          y: occurrence.bbox.y,
          width: occurrence.bbox.width,
          height: occurrence.bbox.height,
        }
      : null,
    extractionMethod: occurrence.extractionMethod,
    extractionMethods,
    nearbyCaption: occurrence.nearbyCaption ?? null,
    createdAt: occurrence.createdAt.toISOString(),
  };
}
