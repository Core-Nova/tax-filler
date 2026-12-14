/** Sends the browser window to another address (a full navigation). Web only; the section is not shown elsewhere. */
export function goTo(url: string): void {
  window.location.assign(url);
}
