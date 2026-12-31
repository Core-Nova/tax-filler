const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The purchase the e-mail's link names (`?confirmation=`); anything but a purchase id is ignored. */
export function confirmationOf(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && UUID.test(v) ? v : undefined;
}
