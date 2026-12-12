import { ApiError } from "@/api/types";
import { AUTH_ERROR_MESSAGES } from "./constants";

/** Maps any thrown value to a user-facing message, preferring our own copy per code. */
export function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return AUTH_ERROR_MESSAGES[error.code] ?? error.message;
  }
  return "Something went wrong. Please try again.";
}
