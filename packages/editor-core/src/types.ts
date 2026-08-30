export type Brand<T, B extends string> = T & { readonly __brand: B };
export type ProjectId = Brand<string, "ProjectId">;
export type AssetId = Brand<string, "AssetId">;
export type SequenceId = Brand<string, "SequenceId">;
export type TrackId = Brand<string, "TrackId">;
export type ItemId = Brand<string, "ItemId">;
export type EffectId = Brand<string, "EffectId">;
export type MarkerId = Brand<string, "MarkerId">;
export type JobId = Brand<string, "JobId">;
export type StorageId = Brand<string, "StorageId">;

export const createId = <T extends string>(prefix: T): Brand<string, T> =>
  `${prefix}_${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}` as Brand<string, T>;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type Result<T, E = EditorError> = { ok: true; value: T } | { ok: false; error: E };

export type EditorErrorCode =
  | "INVALID_ARGUMENT" | "NOT_FOUND" | "CONFLICT" | "LOCKED" | "UNSUPPORTED"
  | "STORAGE_UNAVAILABLE" | "STORAGE_QUOTA" | "PERMISSION_DENIED" | "CORRUPT_DATA"
  | "MISSING_MEDIA" | "PLUGIN_INVALID" | "ENGINE_UNAVAILABLE" | "CANCELLED" | "INTERNAL";

export interface EditorError {
  code: EditorErrorCode;
  message: string;
  details?: Record<string, JsonValue>;
  recoverable: boolean;
}

export const editorError = (code: EditorErrorCode, message: string, recoverable = true): EditorError =>
  ({ code, message, recoverable });
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T = never>(error: EditorError): Result<T> => ({ ok: false, error });

export interface Rational { numerator: number; denominator: number }
export interface MediaTime { ticks: number; timebase: number }
export const mediaTime = (ticks: number, timebase = 1_000_000): MediaTime => {
  if (!Number.isSafeInteger(ticks) || !Number.isSafeInteger(timebase) || timebase <= 0) throw new Error("Invalid MediaTime");
  return { ticks, timebase };
};
export const timeToSeconds = (time: MediaTime): number => time.ticks / time.timebase;
export const secondsToTime = (seconds: number, timebase = 1_000_000): MediaTime => mediaTime(Math.round(seconds * timebase), timebase);
export const convertTimebase = (time: MediaTime, timebase: number): MediaTime => mediaTime(Math.round(time.ticks * timebase / time.timebase), timebase);
export const frameToTime = (frame: number, rate: Rational, timebase = 1_000_000): MediaTime =>
  secondsToTime(frame * rate.denominator / rate.numerator, timebase);
export const timeToFrame = (time: MediaTime, rate: Rational): number =>
  Math.round(timeToSeconds(time) * rate.numerator / rate.denominator);

export interface TimeRange { start: MediaTime; duration: MediaTime }
export const timeEnd = (range: TimeRange): number =>
  timeToSeconds(range.start) + timeToSeconds(range.duration);
