// Only the one function the component tests use; avoids adding @types/react-dom.
declare module 'react-dom/server' {
  export function renderToStaticMarkup(element: import('react').ReactElement): string;
}
