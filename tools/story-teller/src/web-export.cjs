'use strict';
const fs = require('node:fs/promises');
const { BUILD_IDENTITY } = require('./build-identity.cjs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { matterDocuments } = require('./book-matter.cjs');
const { applySceneMetadata } = require('./scene-publication-metadata.cjs');
const { hasSceneHeading } = require('./scene-heading.cjs');
const { matterScene } = require('./matter-presentation.cjs');
const { orderedScenes, orderedRoots } = require('./manuscript-import.cjs');
const { resolveSettings } = require('./pacing-settings.cjs');
const { parseScene } = require('./parser.cjs');
const { inspectStructure } = require('./structure.cjs');
const { inside, inspectImage } = require('./media.cjs');
const { indexSupporting, loadSupporting, describeLinks, noteFile, resolveTarget, supportingBody } = require('./supporting-content.cjs');
const { publicationDecision } = require('./publication-eligibility.cjs');
const { omitPublicationQueries, publicationExcerpt } = require('./publication-excerpt.cjs');
const { literalLine, isLiteralAt } = require('./source-literals.cjs');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
async function localFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').includes('..')) throw Error('Invalid publication file path');
  const file = await fs.realpath(path.resolve(root, relative));
  if (!inside(root, file) || !(await fs.stat(file)).isFile()) throw Error('Publication file escapes the project or is not a file');
  return file;
}
function publicationBody(source) {
  const structure = inspectStructure(source);
  if (structure.frontmatter && !structure.frontmatter.closed) throw Error('Close scene frontmatter before export');
  return source.slice(structure.lines[structure.start]?.start ?? source.length);
}
function stripUnavailableLinks(source, links) {
  const structure = inspectStructure(source);
  return structure.lines.map((line, index) => {
    const chat = structure.spans.find(span => span.type === 'fence' && span.level === 0 && span.info === 'chat' && index > span.start && index < span.end);
    if (chat ? /^@/.test(line.text.trimStart()) : literalLine(structure, index)) return line.text + line.eol;
    return line.text.replace(/(!?)\[\[([^\]\n]+)\]\]/g, (full, embed, value, offset) => {
      if (isLiteralAt(line.text, offset)) return full;
      const separator = value.indexOf('|');
      const target = (separator < 0 ? value : value.slice(0, separator)).trim();
      if (!embed && Object.hasOwn(links, target)) return full;
      const label = separator < 0 ? value : value.slice(separator + 1);
      return chat ? label : label.replace(/[\\`*_{}\[\]<>#!|~&]/g, '\\$&');
    }) + line.eol;
  }).join('');
}
function analyticsConfig(value, scenes) {
  if (value == null) return undefined;
  const safeId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id);
  if (!/^G-[A-Z0-9]+$/.test(value.measurementId || '') || !safeId(value.publicationId) || !Array.isArray(value.stories) || !value.stories.length) throw Error('Invalid web analytics configuration');
  const ids = new Set(), documents = new Set();
  const stories = value.stories.map(item => {
    if (!safeId(item.id) || !scenes.some(scene => scene.id === item.sceneId && scene.kind === 'scene') || ids.has(item.id) || documents.has(item.sceneId)) throw Error('Analytics stories need unique stable IDs and existing story scenes');
    ids.add(item.id); documents.add(item.sceneId); return { id: item.id, sceneId: item.sceneId };
  });
  return { measurementId: value.measurementId, publicationId: value.publicationId, stories,
    revision: digest(stories.map(item => scenes.find(scene => scene.id === item.sceneId).data.source).join('\n')) };
}
async function publicationNote(index, target, publicationId, read) {
  const note = await noteFile(index, target);
  const structure = inspectStructure(await read(note.file));
  const decision = publicationDecision(structure, publicationId);
  let excerpt;
  if (decision.status === 'eligible' && Object.hasOwn(decision.metadata, 'epub_reference_section')) {
    try {
      excerpt = publicationExcerpt(supportingBody(structure), decision.metadata.epub_reference_section);
    } catch (error) {
      return { ...note, decision: { status: 'invalid', reason: error.message } };
    }
  }
  return { ...note, structure, decision, excerpt };
}

function requireEligible(note) {
  if (note.decision.status !== 'eligible') {
    throw Object.assign(Error(note.decision.reason), { code: 'ESTORYPRIVATE' });
  }
  return note;
}

function publicationMediaAdapter(root) {
  return { Uri:{file:fsPath=>({fsPath,scheme:'file'})}, FileType:{File:1}, workspace:{getWorkspaceFolder:()=>({uri:{fsPath:root}}),fs:{stat:async uri=>({type:(await fs.stat(uri.fsPath)).isFile()?1:0}),readFile:uri=>fs.readFile(uri.fsPath)}} };
}
const inspectPublicationImage = (adapter, file, source) =>
  inspectImage(adapter, { uri: { scheme: 'file', fsPath: file } }, source);
const imageAssetName = (file, hash) => `assets/${hash}${path.extname(file).toLowerCase()}`;

async function verifyWebPublication(root, staged, expectedScenes, manifest) {
  const fail = message => { throw Error(`Publication safety check failed: ${message}`); };
  const readJson = async file => JSON.parse(await fs.readFile(path.join(staged, file), 'utf8'));
  const book = await readJson('publication.json');
  const index = await indexSupporting(root, manifest);
  const files = new Map();
  const resolve = async target => {
    const id = resolveTarget(index, target);
    if (!files.has(id)) {
      files.set(id, publicationNote(index, target, manifest.publicationId, file => fs.readFile(file, 'utf8')));
    }
    return requireEligible(await files.get(id));
  };
  const adapter = publicationMediaAdapter(root);
  const assets = new Set(), reached = new Set(), pending = [], expectedTargets = Object.create(null);
  const enqueueLinks = links => {
    Object.assign(expectedTargets, links);
    pending.push(...Object.values(links).map(entry => entry.id));
  };
  for (const [file, expected] of expectedScenes) {
    const scene = await readJson(file);
    if (JSON.stringify(scene) !== expected) fail(`scene payload changed: ${file}`);
    enqueueLinks(scene.supporting.links);
    for (const { url } of Object.values(scene.media)) if (url) assets.add(url);
  }
  for (const id of pending) {
    if (reached.has(id)) continue;
    reached.add(id);
    const entry = book.notes[id];
    const note = await loadSupporting(index, `./${id}`, { resolve, publication: true });
    if (!entry || entry.id !== id || entry.title !== note.title || entry.html !== note.html ||
        !isDeepStrictEqual(entry.links, note.links) || entry.diagnostics?.length) fail(`note differs from the approved source excerpt: ${id}`);
    const media = {};
    for (const source of note.images) {
      try {
        const uri = await inspectPublicationImage(adapter, note.file, source);
        const name = imageAssetName(uri.fsPath, digest(await fs.readFile(uri.fsPath)));
        media[source] = { url: name };
        assets.add(name);
      } catch (error) {
        if (/outside|permitted resource root/.test(error.message)) throw error;
        media[source] = { error: error.message };
      }
    }
    const expected = { id, title: note.title, html: note.html, links: note.links, diagnostics: [], media };
    if (!isDeepStrictEqual(entry, expected)) fail(`note media or metadata differs from the approved excerpt: ${id}`);
    enqueueLinks(note.links);
  }
  if (Object.keys(book.notes).length !== reached.size ||
      !isDeepStrictEqual(book.targets, { ...expectedTargets })) fail('unexpected notes or link targets');
  const paths = (await fs.readdir(path.join(staged, 'assets'))).map(name => `assets/${name}`);
  if (paths.length !== assets.size || paths.some(name => !assets.has(name))) fail('unexpected or missing assets');
  for (const name of paths) {
    const hash = digest(await fs.readFile(path.join(staged, name)));
    if (name !== `assets/${hash}${path.extname(name)}`) fail(`asset contents changed: ${name}`);
  }
}

async function prepareWeb(projectRoot, options = {}) {
  const root = await fs.realpath(projectRoot);
  const manifestFile=await localFile(root,'story-teller.project.json'),manifestBytes=await fs.readFile(manifestFile);
  const manifest = JSON.parse(manifestBytes);
  const sequence = orderedScenes(manifest);
  const matter = matterDocuments(manifest);
  const documents = [...matter.filter(item=>item.kind==='front'), ...sequence, ...matter.filter(item=>item.kind==='back')];
  for (const list of [manifest.parts, sequence]) if (new Set(list.map(item=>item.id)).size!==list.length || list.some(item=>typeof item.id!=='string'||!item.id)) throw Error('Project needs unique stable identities');
  const assets = new Map(), snapshots = new Map([[manifestFile,digest(manifestBytes)]]), warnings = [];
  const recordSnapshot=(file,bytes)=>{
    const hash=digest(bytes);
    if(snapshots.has(file)&&snapshots.get(file)!==hash){const error=Error('Publication source changed during export; try again');error.code='ESTORYSTALE';throw error;}
    snapshots.set(file,hash);return hash;
  };
  const read = async file=>{const bytes=await fs.readFile(file);recordSnapshot(file,bytes);return bytes.toString('utf8');};
  const index = await indexSupporting(root, manifest);
  const canonicalSupporting = index.canonical || index.root;
  const decisions = new Map(), invalid = new Set(), resolvedFiles = new Map();
  const resolve = async target => {
    const id = resolveTarget(index, target);
    if (!decisions.has(id)) decisions.set(id, (async () => {
      const note = await publicationNote(index, target, manifest.publicationId, read);
      resolvedFiles.set(path.join(index.root, note.id), note.file);
      return note;
    })());
    const note = await decisions.get(id);
    if (note.decision.status === 'invalid') invalid.add(`${id}: ${note.decision.reason}`);
    return requireEligible(note);
  };
  const adapter = publicationMediaAdapter(root);
  async function mediaFor(file, images, imageLines = {}) {
    const result=Object.create(null);
    for(const src of images) {
      try {
        const uri=await inspectPublicationImage(adapter,file,src);
        const bytes=await fs.readFile(uri.fsPath), hash=recordSnapshot(uri.fsPath,bytes), name=imageAssetName(uri.fsPath,hash);
        assets.set(name,bytes);result[src]={url:name};
      } catch(error) {
        // Missing/unsupported resources remain readable placeholders. Escapes are fatal.
        if(error.code==='ESTORYSTALE')throw error;
        if (/outside|permitted resource root/.test(error.message)) throw Error('An image escapes the permitted project resource root');
        result[src]={error:error.message};warnings.push(`${path.relative(root,file)}:${imageLines[src] || '?'}: Image unavailable: ${src}: ${error.message}`);
      }
    }
    return result;
  }
  const scenes=[];
  for(const item of documents) {
    const isMatter = ['front','back'].includes(item.kind);
    if(!isMatter && !item.file.startsWith('scenes/'))throw Error('Scene files must be inside scenes/');
    const file=await localFile(root,item.file);
    resolvedFiles.set(path.join(root,item.file),file);
    if (inside(canonicalSupporting,file)) throw Error('Supporting Content cannot supply manuscript or matter files');
    const original=await read(file), pacing=resolveSettings(original,manifest);
    if(!isMatter && pacing.warning)throw Error(pacing.warning);
    const profiled = isMatter || item.kind === 'part-content' ? original : applySceneMetadata(original, manifest.settings?.sceneMetadataProfile);
    const body=publicationBody(profiled);
    const queries=omitPublicationQueries(body);
    const source=queries.markdown;
    if (queries.omitted) warnings.push(`${item.file}: Authoring query omitted. Write reader-facing prose or link to an approved supporting note.`);
    if (isMatter && !source.replace(/<!--[\s\S]*?-->/g, '').trim()) continue;
    const readerSource=profiled.slice(0,profiled.length-body.length)+source;
    const parsed=isMatter ? matterScene(readerSource) : parseScene(readerSource,{prosePacing:pacing.enabled});
    const reviewed=await describeLinks(index,parsed.wikiReferences,resolve,true);
    const links=Object.fromEntries(Object.entries(reviewed.links).filter(([,entry])=>entry.id));
    const media=await mediaFor(file,parsed.images,parsed.imageLines);
    const data={source:stripUnavailableLinks(source,links),matter:isMatter,sceneTitleInBody:!isMatter && item.kind!=='part-content' && hasSceneHeading(original, String(item.title)),media,supporting:{links,diagnostics:[]},prosePacing:pacing.enabled,pacingSource:pacing.source};
    warnings.push(...parsed.diagnostics,...reviewed.diagnostics);
    scenes.push({id:item.id,kind:isMatter?item.kind:'scene',partId:item.partId,label:String(item.label || ''),title:String(item.title),file:`content/${digest(item.id)}.json`,data});
  }
  const notes=Object.create(null), targets=Object.create(null);
  for (const scene of scenes) Object.assign(targets,scene.data.supporting.links);
  const queue = Object.values(targets).map(entry => entry.id);
  for (const id of queue) {
    if (Object.hasOwn(notes,id)) continue;
    const note = await loadSupporting(index,`./${id}`,{resolve,publication:true});
    const media = await mediaFor(note.file,note.images,note.imageLines);
    notes[id] = {id,title:note.title,html:note.html,links:note.links,diagnostics:[],media};
    Object.assign(targets,note.links);
    queue.push(...Object.values(note.links).map(entry => entry.id));
    warnings.push(...note.diagnostics.map(message => `${id}: ${message}`));
  }
  warnings.push(...invalid);
  const book={version:1,id:manifest.publicationId || digest(documents.map(s=>s.id).join('\n')),title:String(manifest.title||'Story Teller'),sequence:orderedRoots(manifest).map(entry=>({kind:entry.kind,id:entry.item.id})),parts:manifest.parts.map(p=>({id:p.id,title:String(p.title),scenes:p.scenes})),scenes:scenes.filter(item=>item.kind==='scene').map(({data,...scene})=>scene),readingOrder:scenes.map(({data,...scene})=>scene),notes,targets};
  const analytics = analyticsConfig(options.analytics ?? manifest.webAnalytics, scenes);
  if (analytics) book.analytics = analytics;
  return {root,book,scenes,assets,snapshots,resolvedFiles,warnings:[...new Set(warnings)]};
}
async function exportWeb(projectRoot,destination,{beforeWrite=()=>{},analytics}={}) {
  const prepared=await prepareWeb(projectRoot,{analytics});
  const parent=await fs.realpath(path.dirname(destination));destination=path.join(parent,path.basename(destination));
  if(inside(prepared.root,destination))throw Error('Choose an export destination outside the source project');
  try{await fs.lstat(destination);throw Error('Export destination already exists; choose a new folder');}catch(error){if(error.code!=='ENOENT')throw error;}
  const expectedScenes = new Map(prepared.scenes.map(scene => [scene.file, JSON.stringify(scene.data)]));
  const manifest = JSON.parse(await fs.readFile(path.join(prepared.root, 'story-teller.project.json'), 'utf8'));
  await beforeWrite(prepared);
  const temp=await fs.mkdtemp(path.join(parent,'.story-teller-web-'));
  let reserved=false;
  try {
    await fs.mkdir(path.join(temp,'assets'));await fs.mkdir(path.join(temp,'content'));
    for(const [name,bytes] of prepared.assets)await fs.writeFile(path.join(temp,name),bytes);
    for(const scene of prepared.scenes)await fs.writeFile(path.join(temp,scene.file),JSON.stringify(scene.data));
    await fs.writeFile(path.join(temp,'publication.json'),JSON.stringify(prepared.book));
    const base=path.join(__dirname,'..');
    for(const [source,target] of [['dist/web-reader.js','reader.js'],['media/reader.css','reader.css'],['media/web.css','web.css'],['media/web.html','index.html'],['dist/THIRD-PARTY.txt','licences-mermaid.txt']])await fs.copyFile(path.join(base,source),path.join(temp,target));
    if (prepared.book.analytics) {
      for (const name of ['analytics.html', 'analytics.js']) await fs.copyFile(path.join(base, 'media', name), path.join(temp, name));
      const html = await fs.readFile(path.join(temp, 'index.html'), 'utf8');
      await fs.writeFile(path.join(temp, 'index.html'), html.replace("script-src 'self';", "script-src 'self'; frame-src 'self';"));
    }
    // Only licences for code actually bundled; no extension licence is invented.
    await fs.mkdir(path.join(temp,'licences'));
    for(const module of ['markdown-it','argparse','entities','linkify-it','mdurl','punycode.js','uc.micro']) {
      const dir=path.join(base,'node_modules',module);const names=await fs.readdir(dir);const licence=names.find(name=>/^licen[cs]e(?:[-.]|$)/i.test(name));
      if(!licence)throw Error(`Missing bundled dependency licence: ${module}`);
      await fs.copyFile(path.join(dir,licence),path.join(temp,'licences',`${module}.txt`));
    }
    await beforeWrite(prepared);
    for (const [file,canonical] of prepared.resolvedFiles) {
      if (await fs.realpath(file) !== canonical) throw Error('Publication source changed during export; try again');
    }
    for(const [file,hash] of prepared.snapshots) {if(!inside(prepared.root,await fs.realpath(file))||digest(await fs.readFile(file))!==hash)throw Error('Publication source changed during export; try again');}
    await verifyWebPublication(prepared.root, temp, expectedScenes, manifest);
    await fs.mkdir(destination);reserved=true;
    await fs.rename(temp,destination);reserved=false;
    return {destination,build:BUILD_IDENTITY,publicationSafety:{status:'passed'},warnings:prepared.warnings,scenes:prepared.book.scenes.length,pages:prepared.scenes.length,assets:prepared.assets.size};
  } catch(error) {if(reserved)await fs.rmdir(destination);throw error;}
  finally {await fs.rm(temp,{recursive:true,force:true});}
}
module.exports={analyticsConfig,prepareWeb,exportWeb,publicationBody,localFile,stripUnavailableLinks};
if(require.main===module) {
  const [root,destination]=process.argv.slice(2);
  if(!root||!destination){console.error('Usage: node src/web-export.cjs PROJECT NEW_DESTINATION');process.exitCode=1;}
  else exportWeb(path.resolve(root),path.resolve(destination)).then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error(error.message);process.exitCode=1;});
}
