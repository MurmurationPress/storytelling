# Supporting notes and publication eligibility

A wikilink identifies a relationship. A reader-facing supporting note needs an explicit YAML Boolean `publishable: true`. Omitting the property or writing `publishable: false` keeps the note private. Quoted Booleans, aliases, duplicate keys and malformed YAML fail closed. `world_scope` remains story-world metadata.

```yaml
publishable: true
publication_scope:
  - EMERGENCE
  - MULTIPLICITY
  - CONSTRAINT
```

Use the exact `publicationId` from `story-teller.project.json`. Manuscript import reads `publication_id` from the authoritative book note when present. Existing project IDs remain stable on reimport. IDs are case-sensitive, contain 1–100 ASCII letters, digits, underscores or hyphens, and start with a letter or digit. A scope is a nonempty YAML list of distinct IDs. An unscoped eligible note can be considered for any publication. A scoped note requires a valid, exact match. Titles and `world_scope` never participate in the decision. The legacy exclusions `publish: false`, `exclude: true` and `epub_reference: false` take precedence.

Keep notes in the project's configured Supporting Content directory. Story Teller resolves explicit paths and unique exact-case basenames there. Web export follows ordinary wikilinks from scenes and front or back matter, then follows eligible links recursively. It packages the reached notes and images referenced by that material. Links to unavailable notes render their authored labels in the web reader. Supporting notes cannot supply primary manuscript or matter files. Story Teller does not expand note transclusions.

**Preview Scene** in the editor is an authoring preview and may show private notes. For publication preview, use **Export Web Reader** and serve the resulting local folder as documented in the [Web Reader guide](WEB-READER.md). This exercises the same snapshot that a reader would receive.

Review note previews, bodies, images and onward links against the earliest access point. Keep separate early and late notes with explicit wikilink targets and aliases. A later version must be unreachable from earlier supporting content. Keep internal character records private and create dedicated reader-facing notes where needed. Approval is an individual editorial decision.

Existing public snapshots are immutable. Review and approve individual source notes before rebuilding a publication that relies on them.
