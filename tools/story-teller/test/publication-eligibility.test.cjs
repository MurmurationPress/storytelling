'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inspectStructure}=require('../src/structure.cjs');
const {publicationDecision}=require('../src/publication-eligibility.cjs');
const cases=require('./publication-eligibility.json');

for(const [yaml,id,expected] of cases) {
  test(`shared publication eligibility for ${yaml}`,()=>{
    assert.equal(publicationDecision(inspectStructure(`---\n${yaml}\n---\nBody`),id).status,expected);
  });
}
