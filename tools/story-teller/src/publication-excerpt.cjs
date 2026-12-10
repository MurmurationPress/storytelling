'use strict';
const MarkdownIt = require('markdown-it');

const parser = new MarkdownIt({ html: true });
const normalize = (value) => value.replace(/\s+\{[^}]*\}\s*$/, "").replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim().normalize("NFC").toLowerCase();
const blockMarker = /(?:^|\s)\^([A-Za-z0-9-]+)[ \t]*$/;

function publicationExcerpt(markdown, value) {
  if (typeof value !== "string" || !value.trim() || /[\r\n\u0000-\u001f]/.test(value) ||
      (value.trim().startsWith("^") && !/^\^[A-Za-z0-9-]+$/.test(value.trim())) || value.trim().startsWith("#")) {
    throw new Error("Set epub_reference_section to one heading title without # or a ^block-id.");
  }

  // Preserve line numbers while making Obsidian comments unavailable to selection.
  const source = markdown.replace(/\r\n?/g, "\n");
  const originalLines = source.split("\n");
  const literalLines = new Set();
  const htmlComments = new Set();
  for (const token of parser.parse(source, {})) {
    if (token.map && ["fence", "code_block", "html_block"].includes(token.type)) {
      for (let line = token.map[0]; line < token.map[1]; line++) {
        literalLines.add(line);
        if (token.type === "html_block" && token.content.trimStart().startsWith("<!--")) htmlComments.add(line);
      }
    }
  }
  let inComment = false;
  const lines = originalLines.map((line, index) => {
    if (htmlComments.has(index)) return " ".repeat(line.length);
    if (!inComment && literalLines.has(index)) return line;
    const pieces = line.split("%%");
    return pieces.map((piece, position) => {
      if (position) inComment = !inComment;
      return inComment ? " ".repeat(piece.length) : piece;
    }).join("  ");
  });
  const tokens = parser.parse(lines.join("\n"), {});
  const containerLines = new Set();
  const divs = [];
  lines.forEach((line, index) => {
    if (!literalLines.has(index)) {
      const marker = /^ {0,3}(:{3,})(?:[ \t]*([^\s].*?))?[ \t]*$/.exec(line);
      if (marker?.[2]) divs.push(marker[1].length);
      else if (marker && marker[1].length >= (divs.at(-1) ?? Infinity)) divs.pop();
    }
    if (divs.length) containerLines.add(index);
  });
  const selector = value.trim();
  const matches = [];
  if (selector.startsWith("^")) {
    tokens.forEach((token, index) => {
      if (token.type !== "inline" || !token.map) return;
      const marker = blockMarker.exec(token.content);
      if (marker?.[1] === selector.slice(1)) {
        matches.push({ start: token.level === 1 && tokens[index - 1]?.type === "paragraph_open" && !containerLines.has(token.map[0]) ? token.map[0] : -1,
          end: token.map[1], marker: marker[0] });
      }
    });
  } else {
    const headings = tokens.flatMap((token, index) => token.type === "heading_open" && token.level === 0 && token.map && !containerLines.has(token.map[0])
      ? [{ line: token.map[0], rank: Number(token.tag[1]), title: tokens[index + 1].content }] : []);
    headings.forEach((heading, index) => {
      if (normalize(heading.title) === normalize(selector)) {
        const end = headings.slice(index + 1).find(next => next.rank <= heading.rank)?.line ?? lines.length;
        matches.push({ start: heading.line, end });
      }
    });
  }

  if (matches.length !== 1) throw new Error(matches.length
    ? "epub_reference_section is ambiguous. Give the reader heading or block ID a unique name."
    : "epub_reference_section was not found. Choose a unique top-level reader heading or mark the end of a top-level paragraph with ^block-id.");
  const { start, end, marker } = matches[0];
  if (start < 0) throw new Error("Move the epub_reference_section block ID to the end of a top-level paragraph.");
  let result = lines.slice(start, end).join("\n").trimEnd();
  if (marker) result = result.replace(blockMarker, "").trimEnd();
  if (!result.trim()) throw new Error("epub_reference_section is empty. Add reader-facing text to the selected block.");
  return { markdown: result, lineOffset: start };
}

/** Hide actual authoring-query fences, leaving ordinary code examples literal. */
function omitPublicationQueries(markdown) {
  if (!/(?:`{3,}|~{3,})[ \t]*(?:dataview(?:js)?|tasks|query)\b/i.test(markdown)) return { markdown, omitted: false };
  const source = markdown.replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  let omitted = false;
  for (const token of parser.parse(source, {})) {
    if (token.type === "fence" && token.map && /^(?:dataview(?:js)?|tasks|query)\b/i.test(token.info.trim())) {
      lines.fill("", token.map[0], token.map[1]);
      omitted = true;
    }
  }
  return { markdown: omitted ? lines.join("\n") : markdown, omitted };
}

module.exports = { publicationExcerpt, omitPublicationQueries };
