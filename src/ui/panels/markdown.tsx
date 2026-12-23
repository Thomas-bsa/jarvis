"use client";

import "katex/dist/katex.min.css";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { formulas } from "@/core/formulas";

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="tableau">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, errorColor: "var(--color-braise)" }]]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          // A picture's address could carry away what Delta knows: none are loaded.
          img: ({ alt }) => (alt ? <em>{alt}</em> : null),
          table: ({ children }) => (
            <div className="defile">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {formulas(text)}
      </ReactMarkdown>
    </div>
  );
}
