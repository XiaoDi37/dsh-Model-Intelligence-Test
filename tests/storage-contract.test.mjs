import test from 'node:test'
import assert from 'node:assert/strict'
import {apply as sourceApply} from '../host.js'
import {apply as compiledApply} from '../lib/index.js'

test('source and distribution domain names match DSH storage UNIT_NAME_RE',async()=>{
 for(const apply of [sourceApply,compiledApply]){
  let captured
  const sentinel=new Error('read-only spec capture')
  await assert.rejects(apply({storageDomain:{open:async spec=>{captured=spec;throw sentinel}}}),error=>error===sentinel)
  assert.match(captured.name,/^[a-z][a-z0-9_]*$/)
  assert.ok(captured.tables.visual_reviews)
  for(const name of Object.keys(captured.tables))assert.match(name,/^[a-z][a-z0-9_]*$/)
 }
})
