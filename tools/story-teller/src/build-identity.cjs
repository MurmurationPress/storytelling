'use strict';
const { version } = require('../package.json');
let build;
try {
  build = require('../dist/build-identity.json');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  build = { sha: 'unknown', dirty: null };
}

const BUILD_IDENTITY = Object.freeze({ version, ...build });
const BUILD_LABEL = `Story Teller ${version} · Git ${build.sha}${build.dirty ? ' · local changes' : ''}`;

module.exports = { BUILD_IDENTITY, BUILD_LABEL };
