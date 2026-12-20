/** What a sign-up form can be wrong about before it is sent; `field` says where the message belongs. */
export type SignUpProblem = {
  field: 'email' | 'password' | 'form';
  /** An `error.<code>` message key. */
  code: 'invalid_email' | 'password_too_short' | 'terms_not_accepted';
};

export const MIN_PASSWORD_LENGTH = 10;

/** One "@" with something before it, and a dot inside the part after it; no spaces. The server checks the rest. */
function looksLikeEmail(value: string): boolean {
  const parts = value.split('@');
  const domain = parts[1] ?? '';
  const dot = domain.indexOf('.');
  return (
    parts.length === 2 && !!parts[0] && !/\s/.test(value) && dot > 0 && dot < domain.length - 1
  );
}

/** The first thing to correct, or undefined when the form can go to the server (which has the last word). */
export function signUpProblem(
  email: string,
  password: string,
  accepted: boolean,
): SignUpProblem | undefined {
  if (!looksLikeEmail(email.trim())) return { field: 'email', code: 'invalid_email' };
  if (password.length < MIN_PASSWORD_LENGTH)
    return { field: 'password', code: 'password_too_short' };
  if (!accepted) return { field: 'form', code: 'terms_not_accepted' };
  return undefined;
}
