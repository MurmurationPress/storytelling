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

## Reader-facing excerpts

Set `epub_reference_section: Reader` on a supporting note to retain only the section under the unique top-level heading named Reader. It includes subsections up to the next heading of equal or higher rank. Use `epub_reference_section: "^reader"` with a unique `^reader` at the end of a top-level Markdown paragraph to retain just that paragraph. An absent property permits the whole eligible note. An invalid value, duplicate target or missing target excludes the note and reports the source path in export warnings. Correct the reader heading or block ID, or write a separate reader note.

Despite its historical name, this source property is shared with Murmuration Press. Saved EPUB selections live in that tool's per-book settings and can narrow its export further. Story Teller reads the source restriction and honours it before discovering nested notes and images. Fragment-qualified wikilinks remain display text and produce author diagnostics. Use a whole-note wikilink to reach the approved source excerpt. Supporting-note transclusions and Obsidian Bases are never evaluated, and Dataview and other authoring-query fences are omitted from publication with a warning. Write reader-facing prose or use an explicit link to show an approved excerpt.

**Preview Scene** in the editor is an authoring preview and may show private notes. For publication preview, use **Export Web Reader** and serve the resulting local folder as documented in the [Web Reader guide](WEB-READER.md). This exercises the same snapshot that a reader would receive.

Review note previews, bodies, images and onward links against the earliest access point. Keep separate early and late notes with explicit wikilink targets and aliases. A later version must be unreachable from earlier supporting content. Keep internal character records private and create dedicated reader-facing notes where needed. Approval is an individual editorial decision.

Existing public snapshots are immutable. Review and approve individual source notes before rebuilding a publication that relies on them.

## Check the installed exporter

Run **Story Teller: Show Build Info** in the editor profile used for export. Compare the version and Git SHA with the intended VSIX. Follow the [installation instructions](README.md#install-and-open-an-adaptation) when replacing an older build. Use a build that includes the source permission checks introduced in 0.21.0 and export to a new folder for validation.

Before exposing the output folder, the exporter rereads the current project and supporting-note files. It verifies the staged supporting graph, rendered excerpts, links and assets, and stops if a staged note differs from its authorised source. Use the exported reader for your final spoiler review. The chapter text can still contain authored names and aliases after private notes have been omitted.

Source folders and reader-facing titles could also serve as the inputs to a future web reference index. The index should enumerate only the supporting notes reached and verified for the current publication.
