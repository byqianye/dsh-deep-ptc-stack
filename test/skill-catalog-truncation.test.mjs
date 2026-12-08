import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogDigest, catalogSource, catalogText, readCatalogSource } from '../lib/skill-catalog.mjs'
import { catalogSelection } from '../lib/skill-catalog-cap.mjs'

/** Synthetic skills with names that sort predictably. */
const many = count => Array.from({ length: count }, (_, index) => ({
  name: 'skill-' + String(index).padStart(3, '0'),
  description: 'description ' + index,
}))

test('499, 500 and 501 skills behave at the entry cap', () => {
  const under = catalogSelection(many(499))
  assert.equal(under.entries.length, 499)
  assert.equal(under.total, 499)
  assert.equal(under.truncated, false, 'a catalog under the cap is not truncated')

  const exact = catalogSelection(many(500))
  assert.equal(exact.entries.length, 500)
  assert.equal(exact.total, 500)
  assert.equal(exact.truncated, false, 'exactly at the cap loses nothing')

  const over = catalogSelection(many(501))
  assert.equal(over.entries.length, 500)
  assert.equal(over.total, 501)
  assert.equal(over.truncated, true, 'one past the cap is truncated and says so')
})

test('a truncated catalog states the cap instead of calling itself complete', () => {
  const selection = catalogSelection(many(501))
  const text = catalogText(selection.entries, { truncated: selection.truncated, total: selection.total, update: true })
  assert.match(text, /Only the first 500 of 501/u)
  assert.match(text, /capped/u)
  assert.doesNotMatch(text, /This complete catalog/u, 'a capped list must not claim completeness')
})

test('a catalog exactly at the cap still calls itself complete', () => {
  const selection = catalogSelection(many(500))
  const text = catalogText(selection.entries, { truncated: selection.truncated, total: selection.total, update: true })
  assert.match(text, /This complete catalog/u)
  assert.doesNotMatch(text, /capped/u)
})

test('the first catalog message states the cap too', () => {
  const selection = catalogSelection(many(501))
  const text = catalogText(selection.entries, { truncated: selection.truncated, total: selection.total })
  assert.match(text, /Only the first 500 of 501/u, 'the first publication must state the cap as well')
})

test('the truncation flag survives the source record and changes the digest', () => {
  const selection = catalogSelection(many(501))
  const read = readCatalogSource(catalogSource(selection.entries, { truncated: true }))
  assert.equal(read.truncated, true)
  assert.equal(read.incomplete, false)
  assert.notEqual(
    catalogDigest(read.entries, false, true),
    catalogDigest(read.entries, false, false),
    'a capped catalog is a different catalog from an uncapped one',
  )
})

test('discovery failure and the catalog cap stay separate facts', () => {
  const selection = catalogSelection(many(501))
  const read = readCatalogSource(catalogSource(selection.entries, { incomplete: true, truncated: true }))
  assert.equal(read.incomplete, true)
  assert.equal(read.truncated, true)
})

test('hidden names are removed before the cap is applied', () => {
  const skills = many(501)
  const selection = catalogSelection(skills, [skills[0].name])
  assert.equal(selection.total, 500, 'a hidden skill never occupies a catalog slot')
  assert.equal(selection.truncated, false)
  assert.equal(selection.entries.some(entry => entry.name === skills[0].name), false)
})

test('the selection is stable for the same input', () => {
  const first = catalogSelection(many(501))
  const second = catalogSelection(many(501))
  assert.deepEqual(first.entries, second.entries)
  assert.equal(catalogDigest(first.entries, false, first.truncated), catalogDigest(second.entries, false, second.truncated))
})