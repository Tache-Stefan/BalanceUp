const READING_WORDS_PER_MINUTE = 100;
const READING_CHARS_PER_MINUTE = 500;

export function stripMarkdownForReadingTime(content: string): string {
  return content
    .split(/\r?\n/)
    .map((rawLine) => rawLine.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .replace(/^#{1,6}\s*/, "")
        .replace(/^>\s*/, "")
        .replace(/^(?:[-*+]\s+|\d+\.\s+)/, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`~]+/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" ");
}

export function countArticleWords(content: string): number {
  const plainText = stripMarkdownForReadingTime(content);
  const matches = plainText.match(/\b[\p{L}\p{N}_]+\b/gu);
  return matches ? matches.length : 0;
}

export function calculateReadingTimeMinutes(content: string): number {
  const plainText = stripMarkdownForReadingTime(content);
  const wordCount = countArticleWords(content);
  const charCount = plainText.replace(/\s+/g, "").length;
  const estimated = Math.max(
    wordCount / READING_WORDS_PER_MINUTE,
    charCount / READING_CHARS_PER_MINUTE,
  );
  return Math.max(1, Math.ceil(estimated));
}
