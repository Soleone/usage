import { dialog } from 'electron'
import { providerNames } from '../shared/usage.mjs'
import { findLocalLogins, sourceNames, sources } from './providers.mjs'

const title = 'Usage Tray setup'
const close = 'Not now'

async function ask(message, detail, buttons) {
  const { response } = await dialog.showMessageBox({
    title, message, detail, buttons, cancelId: buttons.length - 1, noLink: buttons.length <= 3,
  })
  return response
}

async function checkWithProgress(message, check) {
  const controller = new AbortController()
  const cancel = dialog.showMessageBox({
    title, message, detail: 'Waiting for the usage endpoint to respond.',
    buttons: ['Cancel'], signal: controller.signal,
  }).then(() => null)
  try {
    return await Promise.race([check(), cancel])
  } finally {
    controller.abort()
  }
}

async function checkWindowsLogins(readings) {
  while (true) {
    const results = await checkWithProgress('Checking Windows logins…', () => findLocalLogins(readings))
    if (!results) return null
    const working = {}
    const lines = results.map(({ provider, attempts }) => {
      const last = attempts.at(-1)
      if (!last.reading.message) {
        working[provider] = { source: last.source }
        const { fiveHour, sevenDay } = last.reading.usage
        return `${providerNames[provider]} via ${sourceNames[last.source]}: ${Math.round(fiveHour.left)}% left (5h), ${Math.round(sevenDay.left)}% left (7d).`
      }
      return [providerNames[provider], ...attempts.map(({ source, reading }) => `  ${sourceNames[source]}: ${reading.message}`)].join('\n')
    })
    const detail = lines.join('\n\n')
    if (Object.keys(working).length) {
      const choice = await ask('Use the working Windows logins?',
        `${detail}\n\nOnly the working logins above will be saved. Other settings stay as they are.`,
        ['Use working logins', close])
      return choice === 0 ? working : null
    }
    const choice = await ask('No working Windows logins found', detail, ['Check again', 'Choose file…', close])
    if (choice === 1) return checkCredentialFile(readings)
    if (choice !== 0) return null
  }
}

async function checkCredentialFile(readings) {
  const options = Object.entries(sources).flatMap(([provider, clients]) => clients.map(source => ({ provider, source })))
  const choice = await ask('Which login is in the file?',
    'Choose the client and provider first. In the file picker, you can paste the full path to a WSL credentials file or a custom path on Windows.',
    [...options.map(({ provider, source }) => `${providerNames[provider]} via ${sourceNames[source]}`), close])
  const selected = options[choice]
  if (!selected) return null
  const { provider, source } = selected
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: `Select ${sourceNames[source]} credentials`, properties: ['openFile', 'showHiddenFiles'],
    filters: [{ name: 'JSON credentials', extensions: ['json'] }],
  })
  if (canceled) return null
  const entry = { source, authFile: filePaths[0] }
  const reading = await checkWithProgress(`Checking ${providerNames[provider]} via ${sourceNames[source]}…`,
    () => readings.read(provider, entry, { retry: true }))
  if (!reading) return null
  if (reading.message) {
    const choice = await ask('This file did not return usage', reading.message, ['Choose another file…', close])
    return choice === 0 ? checkCredentialFile(readings) : null
  }
  const choiceToSave = await ask(`Use ${providerNames[provider]} via ${sourceNames[source]}?`,
    'The file returned live usage. Usage Tray will keep reading this file without modifying it.', ['Use this login', close])
  return choiceToSave === 0 ? { [provider]: entry } : null
}

export async function chooseLogins(readings) {
  const choice = await ask('Set up Usage Tray',
    'See your OpenAI or Anthropic subscription usage in the tray. Check for existing Windows logins, or choose a credentials file from WSL or a custom location. Usage Tray will not sign you in or change the files.',
    ['Check Windows logins', 'Choose file…', close])
  if (choice === 0) return checkWindowsLogins(readings)
  if (choice === 1) return checkCredentialFile(readings)
  return null
}
