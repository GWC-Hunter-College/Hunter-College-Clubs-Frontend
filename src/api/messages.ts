import { ApiError, toApiError } from "./client";

/** For `.catch` on a call: treats one status as fine and passes on anything else. */
export const ignoreStatus = (status: number) => (error: unknown) => {
  if (!(error instanceof ApiError) || error.status !== status) throw error;
};

/** What to tell someone when an action failed, as in "We couldn't {action} right now". */
export function actionError(error: unknown, action: string): string {
  const { status, message } = toApiError(error);
  if (status === 401) return "Your session has ended. Please sign in again.";
  // These messages are written for people, such as "You're the club's last owner, so you can't leave".
  if (status === 403 || status === 404 || status === 409) return `${message}.`;
  if (status === 0) return `We couldn’t ${action}. Check your connection, then try again.`;
  return `We couldn’t ${action} right now. Please try again.`;
}
