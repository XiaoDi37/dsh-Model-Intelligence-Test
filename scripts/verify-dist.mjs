import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = new URL('../', import.meta.url), local = p=>new URL(p,root);
const manifest=JSON.parse(await readFile(local('package.json'),'utf8'));
assert.equal(manifest.version,'1.3.0');
assert.equal(manifest.name,'@dsh-local/view-659b965b-3848-4591-a162-46eadb8286da');
for(const language of ['en','zh']){const meta=JSON.parse(await readFile(local('locale/'+language+'.json'),'utf8')).meta;assert.equal(meta.title,'dsh-Model Intelligence Test');assert.ok(meta.description.length>30)}
const clientSource=await readFile(local('client.jsx'),'utf8');
assert.ok(clientSource.includes('<h1>模型能力监测中心</h1>'),'Preserve the Chinese client page title');
assert.ok(clientSource.includes("zh:{title:'模型能力监测中心'},en:{title:'Model Monitor'}"),'Keep client navigation labels separate from plugin-list metadata');
for(const file of ['lib/index.js','lib/client.js','lib/svg-render-worker.js','lib/resvg.wasm','lib/visual-font.otf','README.md','THIRD_PARTY_NOTICES.md','licenses/MPL-2.0.txt','licenses/OFL-1.1.txt','licenses/xmldom-LICENSE.txt','icon.svg','cordis.patch.yml'])assert.ok((await stat(local(file))).size>0,file);
assert.deepEqual([...(await readFile(local('lib/resvg.wasm'))).subarray(0,4)],[0,97,115,109]);
assert.equal((await readFile(local('lib/visual-font.otf'))).toString('ascii',0,4),'OTTO');
for(const file of ['lib/index.js','lib/client.js','lib/svg-render-worker.js']){const result=spawnSync(process.execPath,['--check',file],{cwd:fileURLToPath(root),stdio:'inherit'});assert.equal(result.status,0,file)}
const host=await import(local('lib/index.js'));assert.equal(typeof host.apply,'function');
console.log('PASS: distribution metadata, resources, WASM, syntax and host export.');
