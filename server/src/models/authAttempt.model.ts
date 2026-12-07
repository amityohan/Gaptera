import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export type AuthAttemptPurpose = 'login' | 'link';

export interface IAuthAttempt {
  attemptId: string;
  nonce: string;
  purpose: AuthAttemptPurpose;
  userId?: Types.ObjectId | null;
  consumedAt?: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

const authAttemptSchema = new Schema<IAuthAttempt>(
  {
    attemptId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    nonce: {
      type: String,
      required: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ['login', 'link'],
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

// Automatically purge expired auth attempts via MongoDB TTL index
authAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthAttempt: Model<IAuthAttempt> =
  (mongoose.models.AuthAttempt as Model<IAuthAttempt> | undefined) ??
  mongoose.model<IAuthAttempt>('AuthAttempt', authAttemptSchema);

export type AuthAttemptDocument = HydratedDocument<IAuthAttempt>;
