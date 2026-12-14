import { AppError } from '../utils/AppError.js';

/**
 * Validates req.params / req.query / req.body against zod schemas.
 * Parsed (typed, defaulted) values are placed on req.validated — Express 5
 * makes req.query read-only, so we never overwrite the originals.
 */
export const validate = (schemas) => (req, res, next) => {
  req.validated = {};
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (!result.success) {
      const message = result.error.issues
        .map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
        .join('; ');
      return next(new AppError(400, message, 'VALIDATION_ERROR'));
    }
    req.validated[part] = result.data;
  }
  next();
};
