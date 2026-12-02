export const USERNAME_REGEX = /^[A-Za-z0-9_]{3,30}$/;

export const USERNAME_RULE_TEXT =
  "Only A-Z, a-z, 0-9, and _ (underscore) allowed (3-30 characters).";

export function processUsernameInput(raw: string): { value: string; violated: boolean } {
  const hasInvalidChars = /[^A-Za-z0-9_]/.test(raw);
  const value = raw.replace(/[^A-Za-z0-9_]/g, "").slice(0, 30);
  const violated = hasInvalidChars || (value.length > 0 && !USERNAME_REGEX.test(value));
  return { value, violated };
}
