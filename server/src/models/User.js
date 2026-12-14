import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    username: { type: String, required: true }, // GitHub login
    name: { type: String, default: null }, // display name
    avatar: { type: String, default: null },
    // AES-256-GCM encrypted. Excluded from queries unless explicitly selected.
    accessToken: { type: String, required: true, select: false },
  },
  { timestamps: true }
);

// Defense in depth: never serialize the token, even if it was selected.
userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.accessToken;
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
