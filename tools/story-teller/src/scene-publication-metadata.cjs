'use strict';
const { inspectStructure } = require('./structure.cjs');
const { frontmatter } = require('./publication-eligibility.cjs');
const state = /^ {0,3}>[ \t]*\[!state\][^\r\n]*(?:\r?\n(?! {0,3}>[ \t]*\[!) {0,3}>[^\r\n]*)*(?:\r?\n)*/i;
const field = /^\*\*(?:Date|Location|Domain|System Status|Current Constraints|Narrative State|POV Development|Accessibility State):?\*\*:?[ \t]+[^\r\n]+(?:\r?\n)*/i;
const opening = /^(?:[ \t]*\r?\n)*(?:<!-- beat: [^\r\n]+ -->\r?\n(?:[ \t]*\r?\n)*)?(?:#[ \t]+[^\r\n]+\r?\n(?:[ \t]*\r?\n)*)?/;
const literal = value => value.replace(/[\\`*_{}\[\]<>#!|~&]/g, '\\$&');
const wiki = value => value.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_all, target, alias) => alias ?? target);

function formatDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw Error('Use YYYY-MM-DD for story_date');
  const date = new Date(raw + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw Error('Invalid story_date calendar date');
  const dayMonth = new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'long',timeZone:'UTC'}).format(date);
  return `${dayMonth} ${raw.slice(0,4)}`;
}

function applySceneMetadata(source, profile) {
  if (profile === 'authored') return source;
  if (profile !== undefined && profile !== 'minimal') throw Error('sceneMetadataProfile must be authored or minimal');
  const structure = inspectStructure(source);
  const start = structure.lines[structure.start]?.start ?? source.length;
  const eol = structure.lines.find(line => line.eol)?.eol || '\n';
  const body = source.slice(start);
  const prefix = opening.exec(body)[0];
  let remaining = body.slice(prefix.length);
  const hasState = state.test(remaining);
  const firstRow = field.exec(remaining);
  const hasRows = Boolean(firstRow && field.test(remaining.slice(firstRow[0].length)));
  if (profile === undefined && !hasState && !hasRows) return source;
  const metadata = frontmatter(structure);
  if (hasState) remaining = remaining.replace(state, '');
  else if (hasRows) {
    while (field.test(remaining)) remaining = remaining.replace(field, '');
  }
  const date = metadata.story_date ? formatDate(metadata.story_date) : '';
  const place = [metadata.location, metadata.domain].find(value => typeof value === 'string' && value.trim() && !/[\r\n]/.test(value));
  const line = [date, place && literal(wiki(place.trim()))].filter(Boolean).join(' — ');
  return source.slice(0,start) + prefix + (line ? line + eol + eol : '') + remaining;
}
module.exports = {applySceneMetadata};
