import { readProject, nextVersion } from './version-utils.mjs'
const { pkg } = readProject()
console.log(
  process.argv[2] === '--next' ? nextVersion(pkg.version) : pkg.version,
)
