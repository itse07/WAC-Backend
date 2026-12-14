export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code: string) {
    super(message);
  }
}

export function requireThat(condition: unknown, status: number, message: string, code: string): asserts condition {
  if (!condition) throw new ApiError(status, message, code);
}

export function duplicateKey(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 11000;
}
