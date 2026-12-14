import { Schema } from 'mongoose';

export const schemaOptions = { timestamps: true, versionKey: false, strict: 'throw', bufferCommands: false } as const;
export const createdOnlyOptions = { ...schemaOptions, timestamps: { createdAt: true, updatedAt: false } } as const;
export const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name, required: true } as const);
export const optionalRef = (name: string) => ({ type: Schema.Types.ObjectId, ref: name } as const);
export const text = { type: String, required: true, trim: true } as const;
export const email = { ...text, lowercase: true } as const;
export const active = { type: Boolean, default: true, required: true } as const;
export const date = { type: Date, required: true } as const;
export const count = { type: Number, min: 0, validate: Number.isSafeInteger, required: true } as const;
export const positive = { ...count, min: 1 };
export const zero = { ...count, default: 0 };
export const currency = { ...text, match: /^[A-Z]{3}$/ };
export const code = { ...text, uppercase: true, unique: true };
