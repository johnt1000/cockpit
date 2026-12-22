// Prints the notes of a version, from CHANGELOG.md, for its release: node .github/release-notes.mjs v0.14.2
// Fails when the tag, plugin.json and the changelog do not agree, so that no release goes out with the wrong text.
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const fail = why => {
  console.error(why)
  process.exit(1)
}

const version = /^v(\d+\.\d+\.\d+)$/.exec(process.argv[2] ?? '')?.[1] ?? fail('Usage: node .github/release-notes.mjs v1.2.3')
const packed = JSON.parse(read('cockpit/.claude-plugin/plugin.json')).version
if (packed !== version) fail(`The tag says ${version} and plugin.json says ${packed}.`)

const section = read('CHANGELOG.md').split(/^## /m).find(one => one.startsWith(`${version} (`))
const notes = section?.slice(section.indexOf('\n')).trim() || fail(`CHANGELOG.md has nothing under ${version}.`)
console.log(`${notes}\n\nEarlier versions are in the [changelog](https://github.com/johnt1000/cockpit/blob/main/CHANGELOG.md).`)
