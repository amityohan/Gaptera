import mongoose, { Schema, type Model } from 'mongoose';

export interface IAiDailyQuotaWindow {
  scopeKey: string;
  dayKey: string;
  requestsUsed: number;
  tokensUsed: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const aiDailyQuotaWindowSchema = new Schema<IAiDailyQuotaWindow>(
  {
    scopeKey: {
      type: String,
      required: true,
      trim: true,
    },
    dayKey: {
      type: String,
      required: true,
      trim: true,
    },
    requestsUsed: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    tokensUsed: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'ai_daily_quota_windows',
    timestamps: true,
  },
);

aiDailyQuotaWindowSchema.index({ scopeKey: 1, dayKey: 1 }, { unique: true });
aiDailyQuotaWindowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiDailyQuotaWindow: Model<IAiDailyQuotaWindow> =
  (mongoose.models.AiDailyQuotaWindow as
    | Model<IAiDailyQuotaWindow>
    | undefined) ??
  mongoose.model<IAiDailyQuotaWindow>(
    'AiDailyQuotaWindow',
    aiDailyQuotaWindowSchema,
  );
