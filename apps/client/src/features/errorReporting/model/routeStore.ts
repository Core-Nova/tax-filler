let current: string | undefined;

/** The route template of the screen in front (`/documents/[id]`), kept so that a report can name the screen. */
export const setRouteTemplate = (template: string | undefined): void => {
  current = template;
};
export const getRouteTemplate = (): string | undefined => current;

/** The template of the segments expo-router gives (`['(tabs)','documents','[id]']`): groups are left out. */
export function templateOf(segments: readonly string[]): string {
  const parts = segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')));
  return `/${parts.join('/')}`;
}
