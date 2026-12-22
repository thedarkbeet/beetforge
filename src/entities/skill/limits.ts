/**
 * Input limits shared by the forms and the API (BF-16, SEC-04). Lengths count
 * UTF-16 code units after trimming, the unit the HTML `maxLength` attribute
 * uses, so a value the form accepts is never rejected by the server.
 */
export const SKILL_NAME_MAX = 20;
export const GOAL_NAME_MAX = 40;
export const DESCRIPTION_MAX = 500;
/** Initial goals in one skill draft. */
export const DRAFT_GOALS_MAX = 20;
/**
 * Largest accepted request body, checked by the proxy from `Content-Length`.
 * The largest valid draft stays well below it even with escaped characters.
 */
export const REQUEST_BODY_MAX_BYTES = 16 * 1024;

export function tooLong(label: string, max: number): string {
  return `${label} must be at most ${max} characters`;
}
