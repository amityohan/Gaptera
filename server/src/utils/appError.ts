export class AppError extends Error {
  readonly statusCode: number;
  readonly fieldErrors?: Record<string, string>;
  readonly code?: string;

  constructor(
    statusCode: number,
    message: string,
    fieldErrors?: Record<string, string>,
    code?: string,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}
