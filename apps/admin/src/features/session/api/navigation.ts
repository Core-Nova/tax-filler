/** Leaves the app for another URL (the BFF's sign-in). Its own module so tests can replace it. */
export function goTo(url: string): void {
  window.location.assign(url);
}
