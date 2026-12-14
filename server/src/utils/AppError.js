// An error with an HTTP status and a stable machine-readable code.
// Anything thrown as AppError is considered safe to show to the client.
export class AppError extends Error {
  constructor(status, message, code = 'ERROR') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}
