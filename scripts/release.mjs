import release from 'release-it'

// GitHub Actions builds and publishes the tagged release.
await release({ 'dry-run': process.argv.includes('--dry-run') }).catch(error => {
  process.exitCode = error.name === 'ExitPromptError' ? 130 : 1
})
