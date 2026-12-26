import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile('package.json', 'utf8'))
const title = JSON.stringify(manifest.name)
await build({
  entryPoints: ['ui/index.jsx'], outfile: 'lib/client.js', bundle: true,
  platform: 'browser', format: 'cjs', target: 'es2022', charset: 'utf8',
  external: ['react'], loader: { '.css': 'text' },
  banner: { js: `// Generated from ui/ by npm run build.\nwindow.__ModuleLoader__.load({id:${title},factory(require){\nconst module={exports:{}};` },
  footer: { js: 'return module.exports;\n}});' },
})
const license = await readFile('node_modules/diff/LICENSE', 'utf8')
await writeFile('NOTICE.md', `# jsdiff ${manifest.devDependencies.diff}\n\nBundled in the browser module.\n\n${license}`)
