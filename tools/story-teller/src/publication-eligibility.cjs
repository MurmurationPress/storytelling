'use strict';
const YAML = require('yaml');
const isPublicationId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value);

function frontmatter(structure) {
  const {frontmatter, lines, source} = structure;
  if (!frontmatter) return {};
  if (!frontmatter.closed) throw Error('Unclosed YAML frontmatter');
  try {
    const doc = YAML.parseDocument(source.slice(lines[1].start, lines[frontmatter.end - 1].start), {version:'1.2', schema:'core'});
    if (doc.errors.length || doc.warnings.length || (doc.contents !== null && !YAML.isMap(doc.contents))) throw Error();
    return doc.toJS({maxAliasCount:0}) ?? {};
  } catch {
    throw Error('Malformed YAML frontmatter');
  }
}

function publicationDecision(structure, publicationId) {
  let metadata;
  try { metadata = frontmatter(structure); }
  catch (error) { return {status:'invalid', reason:error.message}; }
  if (metadata.publish === false || metadata.exclude === true || metadata.epub_reference === false) {
    return {status:'excluded', reason:'Explicit source exclusion'};
  }
  if (Object.hasOwn(metadata,'publishable') && typeof metadata.publishable !== 'boolean') {
    return {status:'invalid', reason:'publishable must be a YAML Boolean'};
  }
  if (Object.hasOwn(metadata,'publication_scope')) {
    const scope = metadata.publication_scope;
    if (!Array.isArray(scope) || !scope.length || !scope.every(isPublicationId) || new Set(scope).size !== scope.length) {
      return {status:'invalid', reason:'publication_scope must be a nonempty list of distinct publication IDs'};
    }
    if (metadata.publishable === true) {
      if (!isPublicationId(publicationId)) return {status:'invalid', reason:'Scoped note requires a valid project publicationId'};
      if (!scope.includes(publicationId)) return {status:'out-of-scope', reason:'Current publication is outside publication_scope'};
    }
  }
  return metadata.publishable === true ? {status:'eligible', metadata} : {status:'private', reason:'Private at source'};
}
module.exports = {isPublicationId, publicationDecision, frontmatter};
