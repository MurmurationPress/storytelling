'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publicationExcerpt } = require('../src/publication-excerpt.cjs');
const fixture = require('./publication-excerpt.json');

for (const [index, [body, selector, expected]] of fixture.selectorCases.entries()) {
  test(`shared structural excerpt selector, case ${index + 1}`, () => {
    if (expected === null) assert.throws(() => publicationExcerpt(body, selector), /epub_reference_section/);
    else assert.equal(publicationExcerpt(body, selector).markdown, expected);
  });
}
