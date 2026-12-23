// Models write formulas in several ways, and the reader of the board only knows dollar signs.

const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;
const BLOCK = /\\\[([\s\S]+?)\\\]/g;
const INLINE = /\\\((.+?)\\\)/g;

/** Turns \[…\] and \(…\) into $$…$$ and $…$, except inside code. */
export function formulas(markdown: string): string {
  return markdown
    .split(CODE)
    .map((part, i) => {
      if (i % 2) return part;
      return part.replace(BLOCK, (_, f: string) => `\n$$\n${f.trim()}\n$$\n`).replace(INLINE, (_, f: string) => `$${f.trim()}$`);
    })
    .join("");
}
