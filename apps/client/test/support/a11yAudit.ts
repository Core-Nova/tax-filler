import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Static accessibility audit (R08). It reads screen components as syntax trees and reports
 * interactive elements without a name or role, images without a text alternative, headings
 * without a role, error text that is not announced, and fixed heights on boxes that hold text.
 * A line can be excused with `a11y-ok: <reason>` in a comment on the same or the previous line;
 * the reason is part of the review.
 */

export type Rule =
  | 'no-name'
  | 'no-role'
  | 'image-no-alt'
  | 'fixed-height'
  | 'font-scaling-off'
  | 'heading-no-role'
  | 'error-no-alert';
export type A11yFinding = { file: string; line: number; rule: Rule; tag: string };

const PRESSABLES = new Set([
  'Tap',
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'TouchableNativeFeedback',
]);
const IMAGES = new Set(['Image', 'ExpoImage', 'SvgImage']);
const NAME_ATTRS = [
  'accessibilityLabel',
  'aria-label',
  'aria-labelledby',
  'accessibilityLabelledBy',
];
const ROLE_ATTRS = ['accessibilityRole', 'role'];
const LIVE_ATTRS = ['aria-live', 'accessibilityLiveRegion'];
const ALT_ATTRS = [...NAME_ATTRS, 'alt', 'aria-hidden', 'accessibilityElementsHidden'];
const HEADING_VARIANTS = ['question', 'questionLarge', 'greeting', 'title'];
const NO_TEXT_TAGS = new Set([
  'View',
  'Image',
  'ActivityIndicator',
  'Svg',
  'Path',
  'Circle',
  'Rect',
  'G',
  'Line',
  'Defs',
  'ClipPath',
  'Ellipse',
  'Polygon',
  'Polyline',
]);
const ANNOUNCER = /accessibilityRole="alert"|role="alert"|aria-live=|accessibilityLiveRegion=/;

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
/** Where findings go: the file being read and the list being built. */
type Add = { source: ts.SourceFile; file: string; findings: A11yFinding[] };

function add(ctx: Add, node: ts.Node, rule: Rule, tag: string): void {
  if (excused(ctx.source, node)) return;
  const line = ctx.source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  ctx.findings.push({ file: ctx.file, line, rule, tag });
}

function hasAny(names: Set<string>, spread: boolean, list: string[]): boolean {
  return spread || list.some((n) => names.has(n));
}

function isOpening(n: ts.Node): n is Opening {
  return ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n);
}

/** Every node below `node`, in document order. */
function descendants(node: ts.Node, out: ts.Node[] = []): ts.Node[] {
  node.forEachChild((child) => {
    out.push(child);
    descendants(child, out);
  });
  return out;
}

function existsDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx')) out.push(full);
  }
}

/** Every `.tsx` file of the screen folders: app, components, interview, documents and each feature's components. */
export function screenFiles(root: string): string[] {
  const out: string[] = [];
  for (const dir of ['app', 'components', 'interview', 'documents', 'web']) {
    if (existsDir(join(root, 'src', dir))) walk(join(root, 'src', dir), out);
  }
  const features = join(root, 'src', 'features');
  for (const feature of readdirSync(features)) {
    const components = join(features, feature, 'components');
    if (existsDir(components)) walk(components, out);
  }
  return out;
}

function attrNames(node: Opening): { names: Set<string>; spread: boolean } {
  const names = new Set<string>();
  let spread = false;
  for (const attr of node.attributes.properties) {
    if (ts.isJsxSpreadAttribute(attr)) spread = true;
    else names.add(attr.name.getText());
  }
  return { names, spread };
}

function isText(n: ts.Node): boolean {
  if (ts.isJsxText(n)) return n.getText().trim() !== '';
  if (ts.isJsxExpression(n)) return !ts.isJsxAttribute(n.parent) && Boolean(n.expression);
  return isOpening(n) && ['Text', 'RNText'].includes(n.tagName.getText());
}

/** Text, an expression child (assumed to be text) or a Text element below the node. */
function hasText(node: ts.Node): boolean {
  return descendants(node).some(isText);
}

/** True when the box can hold text: text itself, or any component that is not a plain shape. */
function holdsText(element: ts.JsxElement): boolean {
  const inside = element.children.flatMap((c) => [c, ...descendants(c)]);
  return inside.some((n) => isText(n) || (isOpening(n) && !NO_TEXT_TAGS.has(n.tagName.getText())));
}

function excused(source: ts.SourceFile, node: ts.Node): boolean {
  const line = source.getLineAndCharacterOfPosition(node.getStart()).line;
  const lines = source.getFullText().split('\n');
  return [lines[line], lines[line - 1]].some((l) => l?.includes('a11y-ok:'));
}

function insideAnnouncer(node: ts.Node): boolean {
  for (let p: ts.Node | undefined = node.parent?.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && ANNOUNCER.test(p.openingElement.attributes.getText())) return true;
  }
  return false;
}

function checkPressable(opening: Opening, element: ts.Node, ctx: Add): void {
  const tag = opening.tagName.getText();
  const { names, spread } = attrNames(opening);
  if (names.has('aria-hidden') || names.has('accessibilityElementsHidden')) return;
  if (!hasAny(names, spread, NAME_ATTRS) && !hasText(element)) add(ctx, opening, 'no-name', tag);
  if (!hasAny(names, spread, ROLE_ATTRS)) add(ctx, opening, 'no-role', tag);
}

function checkText(opening: Opening, ctx: Add): void {
  const { names, spread } = attrNames(opening);
  const attrs = opening.attributes.getText();
  const announced = spread || [...ROLE_ATTRS, ...LIVE_ATTRS].some((n) => names.has(n));
  const heading = HEADING_VARIANTS.some((v) => attrs.includes(`variant="${v}"`));
  if (heading && !announced) add(ctx, opening, 'heading-no-role', 'Text');
  const isError = /color=\{[^}]*colors\.error\b/.test(attrs);
  if (isError && !announced && !insideAnnouncer(opening))
    add(ctx, opening, 'error-no-alert', 'Text');
}

function checkOpening(opening: Opening, element: ts.Node, ctx: Add): void {
  const tag = opening.tagName.getText();
  const { names, spread } = attrNames(opening);
  const attrs = opening.attributes.getText();
  if (PRESSABLES.has(tag)) checkPressable(opening, element, ctx);
  else if (tag === 'TextInput' && !hasAny(names, spread, NAME_ATTRS))
    add(ctx, opening, 'no-name', tag);
  else if (tag === 'AnswerTile' && !hasAny(names, spread, ['label', ...NAME_ATTRS]))
    add(ctx, opening, 'no-name', tag);
  else if (tag === 'Text') checkText(opening, ctx);
  else if (
    IMAGES.has(tag) &&
    !hasAny(names, spread, ALT_ATTRS) &&
    !/accessible=\{false\}|importantForAccessibility="no/.test(attrs)
  )
    add(ctx, opening, 'image-no-alt', tag);
  if (names.has('allowFontScaling') && /false/.test(attrs))
    add(ctx, opening, 'font-scaling-off', tag);
}

function fixedHeightOf(element: ts.JsxElement): ts.PropertyAssignment | undefined {
  const style = element.openingElement.attributes.properties.find(
    (a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === 'style',
  );
  if (!style) return undefined;
  return descendants(style).find(
    (m): m is ts.PropertyAssignment =>
      ts.isPropertyAssignment(m) &&
      m.name.getText() === 'height' &&
      !ts.isStringLiteral(m.initializer),
  );
}

function checkHeight(element: ts.JsxElement, ctx: Add): void {
  const fixed = fixedHeightOf(element);
  if (fixed && holdsText(element))
    add(ctx, fixed, 'fixed-height', element.openingElement.tagName.getText());
}

/** Reports every unexcused finding of one file. */
export function auditSource(file: string, code: string): A11yFinding[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings: A11yFinding[] = [];
  const ctx: Add = { source, file, findings };
  for (const n of descendants(source)) {
    if (ts.isJsxElement(n)) {
      checkOpening(n.openingElement, n, ctx);
      checkHeight(n, ctx);
    } else if (ts.isJsxSelfClosingElement(n)) checkOpening(n, n, ctx);
  }
  return findings;
}

export function auditClient(root: string): A11yFinding[] {
  return screenFiles(root).flatMap((file) =>
    auditSource(relative(root, file).split(sep).join('/'), readFileSync(file, 'utf8')),
  );
}
