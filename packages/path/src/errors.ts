export type PathErrorCode = 'unknown_procedure' | 'cycle' | 'malformed_state' | 'unsupported_state_version';

export class PathError extends Error {
  readonly code: PathErrorCode;

  constructor(code: PathErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'PathError';
  }
}
