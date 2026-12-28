import { Fragment } from "react";

/**
 * Just enough Markdown for assistant answers: headings, bullet and numbered
 * lists, **bold** and `code`. Answers are short and plainly structured, so a
 * full parser (and its dependency) isn't worth it. Same rules as the mobile app.
 */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-6">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return null;

        const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
        if (heading) {
          return (
            <p key={i} className="pt-1 font-semibold">
              <Inline text={heading[1]} />
            </p>
          );
        }

        const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
        const numbered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
        if (bullet || numbered) {
          const nested = line.length - line.trimStart().length >= 2;
          return (
            <div key={i} className={nested ? "flex gap-2 pl-5" : "flex gap-2"}>
              <span
                className={
                  numbered ? "min-w-5 font-semibold text-primary" : "min-w-5 text-muted-foreground"
                }
              >
                {numbered ? `${numbered[1]}.` : "•"}
              </span>
              <span className="min-w-0 flex-1">
                <Inline text={numbered ? numbered[2] : bullet![1]} />
              </span>
            </div>
          );
        }

        return (
          <p key={i}>
            <Inline text={trimmed} />
          </p>
        );
      })}
    </div>
  );
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
              {part.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}
