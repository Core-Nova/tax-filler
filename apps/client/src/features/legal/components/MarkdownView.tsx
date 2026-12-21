import { Linking, Text as RNText, View } from 'react-native';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space, type } from '../../../theme/tokens';
import { linkTarget } from '../model/documents';
import { type Block, type Inline, parseMarkdown } from '../model/markdown';

/** Pieces of one line; a link leads only where `linkTarget` allows, else it is plain text. */
function Pieces({ inline, onRoute }: { inline: Inline[]; onRoute: (path: string) => void }) {
  const colors = useColors();
  return (
    <>
      {inline.map((piece, i) => {
        if (piece.kind === 'strong') {
          return (
            <RNText key={i} style={{ fontFamily: 'Inter_700Bold' }}>
              {piece.text}
            </RNText>
          );
        }
        if (piece.kind === 'em') {
          return (
            <RNText key={i} style={{ fontStyle: 'italic' }}>
              {piece.text}
            </RNText>
          );
        }
        if (piece.kind === 'code') {
          return (
            <RNText key={i} style={{ fontFamily: 'monospace', backgroundColor: colors.surface }}>
              {piece.text}
            </RNText>
          );
        }
        if (piece.kind === 'link') return <LinkPiece key={i} piece={piece} onRoute={onRoute} />;
        return piece.text;
      })}
    </>
  );
}

function LinkPiece({
  piece,
  onRoute,
}: {
  piece: Extract<Inline, { kind: 'link' }>;
  onRoute: (path: string) => void;
}) {
  const colors = useColors();
  const target = linkTarget(piece.href);
  if (target.kind === 'none') return <>{piece.text}</>;
  return (
    <RNText
      accessibilityRole="link"
      style={{ color: colors.brand, textDecorationLine: 'underline' }}
      onPress={() =>
        target.kind === 'route' ? onRoute(target.path) : void Linking.openURL(target.url)
      }
    >
      {piece.text}
    </RNText>
  );
}

const HEADING_VARIANT = { 1: 'title', 2: 'answer', 3: 'label' } as const;

function Heading({
  block,
  onRoute,
}: {
  block: Extract<Block, { kind: 'heading' }>;
  onRoute: (p: string) => void;
}) {
  const variant = HEADING_VARIANT[Math.min(block.level, 3) as 1 | 2 | 3];
  return (
    <Text variant={variant} accessibilityRole="header" aria-level={block.level}>
      <Pieces inline={block.inline} onRoute={onRoute} />
    </Text>
  );
}

function ListBlock({
  block,
  onRoute,
}: {
  block: Extract<Block, { kind: 'list' }>;
  onRoute: (p: string) => void;
}) {
  return (
    <View style={{ gap: space.xs }}>
      {block.items.map((item, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
          <Text>{block.ordered ? `${i + 1}.` : '•'}</Text>
          <View style={{ flex: 1 }}>
            <Text>
              <Pieces inline={item} onRoute={onRoute} />
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** A table as one small card per row, "Heading: value" lines: it reads on a phone without sideways scrolling. */
function TableBlock({ block }: { block: Extract<Block, { kind: 'table' }> }) {
  const colors = useColors();
  return (
    <View style={{ gap: space.md }}>
      {block.rows.map((row, r) => (
        <View
          key={r}
          style={{
            gap: space.xs,
            padding: space.md,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 8,
          }}
        >
          {row.map((cell, c) => (
            <Text key={c} variant="label">
              <RNText
                style={{ fontFamily: type.answer.fontFamily }}
              >{`${block.header[c] ?? ''}: `}</RNText>
              {cell}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function BlockView({ block, onRoute }: { block: Block; onRoute: (path: string) => void }) {
  const colors = useColors();
  switch (block.kind) {
    case 'heading':
      return <Heading block={block} onRoute={onRoute} />;
    case 'list':
      return <ListBlock block={block} onRoute={onRoute} />;
    case 'table':
      return <TableBlock block={block} />;
    case 'rule':
      return <View style={{ height: 1, backgroundColor: colors.border }} />;
    case 'quote':
      return (
        <View style={{ borderLeftWidth: 3, borderLeftColor: colors.brand, paddingLeft: space.md }}>
          <Text color={colors.textSecondary}>
            <Pieces inline={block.inline} onRoute={onRoute} />
          </Text>
        </View>
      );
    default:
      return (
        <Text>
          <Pieces inline={block.inline} onRoute={onRoute} />
        </Text>
      );
  }
}

/** A legal text as native elements. Nothing is injected as markup: HTML in the text shows as text. */
export function MarkdownView({ markdown }: { markdown: string }) {
  const router = useRouter();
  const blocks = parseMarkdown(markdown);
  return (
    <View style={{ gap: space.md }} testID="markdown">
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} onRoute={(path) => router.push(toHref(path))} />
      ))}
    </View>
  );
}
