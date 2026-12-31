/**
 * Saves the prepared copy from its address, without leaving the page. Null on a phone (preparedCopy.native.ts): the
 * session cookie that authorizes the address does not exist there.
 */
export const downloadPreparedCopy: ((url: string) => void) | null = (url) => {
  window.location.assign(url);
};
