import { Fragment } from 'react';
import { Text, View } from 'react-native';

import { colors, fonts } from '@/theme';

const CITATION = /^\[\d+(?:,\s*\d+)*\]$/;

/**
 * Just enough Markdown for assistant replies: headings, bullet and numbered
 * lists, **bold**, `code`, and [n] citations highlighted in the brand colour.
 * Deliberately not a full parser: answers are short and the model is asked
 * for plain structure.
 */
export function Markdown({ text, color }: { text: string; color?: string }) {
  const base = color ?? colors.text;
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  return (
    <View style={{ gap: 6 }}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
        if (heading) {
          return (
            <Text key={i} style={{ color: colors.navy, fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, marginTop: 4 }}>
              <Inline text={heading[1]} color={colors.navy} />
            </Text>
          );
        }

        const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
        const numbered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
        if (bullet || numbered) {
          const indent = line.length - line.trimStart().length >= 2 ? 16 : 0;
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: indent }}>
              <Text
                style={{
                  color: numbered ? colors.primary : base,
                  fontFamily: fonts.bold,
                  fontSize: 15,
                  lineHeight: 22,
                  minWidth: 16,
                }}>
                {numbered ? `${numbered[1]}.` : '•'}
              </Text>
              <Text style={{ color: base, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, flex: 1 }}>
                <Inline text={numbered ? numbered[2] : bullet![1]} color={base} />
              </Text>
            </View>
          );
        }

        return (
          <Text key={i} style={{ color: base, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 }}>
            <Inline text={trimmed} color={base} />
          </Text>
        );
      })}
    </View>
  );
}

function Inline({ text, color }: { text: string; color: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+(?:,\s*\d+)*\])/g);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <Text key={i} style={{ fontFamily: fonts.bold, color }}>
              {part.slice(2, -2)}
            </Text>
          );
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <Text key={i} style={{ fontFamily: 'monospace', backgroundColor: colors.field, color }}>
              {part.slice(1, -1)}
            </Text>
          );
        }
        if (CITATION.test(part)) {
          return (
            <Text key={i} style={{ color: colors.primary, fontFamily: fonts.bold }}>
              {part}
            </Text>
          );
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}
