import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

/**
 * An error we expect and want to show to the user,
 * e.g. "This pass has no sessions left".
 */
export class AppError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what: string) => new AppError(404, "NOT_FOUND", `${what} not found.`);

export const notFoundRoute: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "This API route does not exist." } });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      fields[issue.path.join(".") || "form"] = issue.message;
    }
    res.status(400).json({ error: { code: "VALIDATION", message: "Please check the highlighted fields.", fields } });
    return;
  }
  // Prisma unique constraint violation
  if (err?.code === "P2002") {
    res.status(409).json({ error: { code: "DUPLICATE", message: "A record with these details already exists." } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong on the server." } });
};
