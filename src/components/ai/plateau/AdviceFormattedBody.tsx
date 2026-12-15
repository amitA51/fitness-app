// ============================================================================
// AdviceFormattedBody — Structured renderer for streaming plateau AI advice
// ============================================================================

import { memo, useMemo } from 'react';
import { stripMarkdownLine } from '../debriefShared';

const PLAN_HEADING_SET = new Set<string>([
  'ניתוח גורם סביר',
  'למה מומלץ דלואד עכשיו',
  'תוכנית פעולה לשבועיים הקרובים',
]);

function isPlanHeading(line: string): boolean {
  const clean = stripMarkdownLine(line).replace(/[:：]+$/, '');
  return PLAN_HEADING_SET.has(clean);
}

interface AdviceFormattedBodyProps {
  text: string;
  streaming?: boolean;
}

export const AdviceFormattedBody = memo(function AdviceFormattedBody({
  text,
  streaming = false,
}: AdviceFormattedBodyProps) {
  const sections = useMemo(() => {
    const groups: Array<{ heading?: string; lines: string[] }> = [];
    let current: { heading?: string; lines: string[] } = { lines: [] };
    for (const raw of text.split(/\r?\n/)) {
      const cleaned = stripMarkdownLine(raw);
      if (!cleaned) continue;
      if (isPlanHeading(cleaned)) {
        if (current.heading || current.lines.length > 0) groups.push(current);
        current = { heading: cleaned.replace(/[:：]+$/, ''), lines: [] };
      } else {
        current.lines.push(cleaned.replace(/^[-•*]\s+/, ''));
      }
    }
    if (current.heading || current.lines.length > 0) groups.push(current);
    return groups;
  }, [text]);

  const seenSections = new Map<string, number>();

  return (
    <div dir="auto" className="space-y-2.5 text-start">
      {sections.map((section, sIdx) => {
        const isLastSection = sIdx === sections.length - 1;
        const secBase = section.heading || section.lines[0]?.slice(0, 28) || 'body';
        const secOcc = (seenSections.get(secBase) ?? 0) + 1;
        seenSections.set(secBase, secOcc);
        const secKey = `${secBase}#${secOcc}`;
        const seenLines = new Map<string, number>();
        const lineKey = (line: string) => {
          const base = line.slice(0, 32);
          const occ = (seenLines.get(base) ?? 0) + 1;
          seenLines.set(base, occ);
          return `${base}#${occ}`;
        };

        if (section.heading) {
          return (
            <div key={secKey} className="ai-takeaway-card space-y-1">
              <h4 className="ai-takeaway-card__title">
                {section.heading}
                {streaming && isLastSection && section.lines.length === 0 && (
                  <span
                    aria-hidden="true"
                    className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                  />
                )}
              </h4>
              {section.lines.map((line, lIdx) => (
                <p key={lineKey(line)} className="ai-body-text">
                  {line}
                  {streaming && isLastSection && lIdx === section.lines.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                    />
                  )}
                </p>
              ))}
            </div>
          );
        }

        return (
          <div key={secKey} className="space-y-1.5">
            {section.lines.map((line, lIdx) => (
              <p key={lineKey(line)} className="ai-body-text">
                {line}
                {streaming && isLastSection && lIdx === section.lines.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                  />
                )}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
});
