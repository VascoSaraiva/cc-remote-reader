// The "Ler Cartão de Cidadão" button and dialog. Starts a card reading on this demo's server,
// opens the reader app with the returned link, polls until the result arrives, then fills the form.

import { mapCitizenCardReadToUserFields } from './citizenCardRead.js'

const POLL_MS = 1500

const STEPS = {
  waiting_for_app: 'À espera da app de leitura',
  waiting_for_card: 'A ligar ao cartão',
  reading_id: 'A ler a identificação',
  verifying_address_pin: 'A verificar o PIN da morada',
  reading_address: 'A obter a morada (Autenticação.gov)'
}

const ERRORS = {
  wrong_pin: 'PIN da morada incorreto.',
  app_timeout: 'A app de leitura não foi aberta a tempo.',
  timeout: 'O cartão não ficou disponível a tempo. Confirme que está inserido no leitor.'
}

const form = document.getElementById('user-form')
const dialog = document.getElementById('reader')
const openApp = document.getElementById('open-app')
const steps = document.getElementById('steps')
const loading = document.getElementById('loading')
const errorBox = document.getElementById('error')
const retry = document.getElementById('retry')
const notice = document.getElementById('notice')

let readId = null
let timer = null
let state = { link: null, status: null, error: null }

async function api (method, url) {
  const response = await fetch(url, { method, headers: { Accept: 'application/json' } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error(body.message || ''), { status: response.status })
  }
  return body
}

async function start () {
  stop()
  render({ link: null, status: null, error: null })
  try {
    const read = await api('POST', '/api/reads')
    readId = read.id
    render({ link: read.link, status: 'waiting_for_app' })
    window.location.href = read.link // a browser may block this: the "Abrir app de leitura" link is the fallback
    poll()
  } catch (e) {
    render({ error: e.message || 'Não foi possível iniciar a leitura do cartão.' })
  }
}

async function poll () {
  clearTimeout(timer)
  if (!readId) {
    return
  }
  try {
    const data = await api('GET', `/api/reads/${readId}`)
    if (data.status === 'done') {
      close()
      return fillForm(data.result)
    }
    if (data.status === 'error') {
      return fail(data.result)
    }
    render({ status: data.status === 'starting' ? 'waiting_for_card' : data.status })
  } catch (e) {
    if (e.status === 404) {
      return fail({ message: 'A leitura expirou. Tente novamente.' })
    }
    // other errors: network blip, keep polling
  }
  timer = setTimeout(poll, POLL_MS)
}

function fail (result = {}) {
  stop()
  let message = ERRORS[result.error] || result.message || 'Não foi possível ler o cartão.'
  const tries = (result.message || '').match(/Tries left: (\d+)/)
  if (result.error === 'wrong_pin' && tries) {
    message += ` Tentativas restantes: ${tries[1]}.`
  }
  render({ error: message })
}

function stop () {
  clearTimeout(timer)
  readId = null
}

function close () {
  stop()
  if (dialog.open) {
    dialog.close()
  }
}

function render (changes) {
  state = { ...state, ...changes }
  openApp.hidden = !state.link
  openApp.href = state.link || '#'
  steps.hidden = !state.link
  loading.hidden = Boolean(state.link || state.error)
  errorBox.hidden = !state.error
  errorBox.textContent = state.error || ''
  retry.hidden = !state.error

  const order = Object.keys(STEPS)
  const current = order.indexOf(state.status)
  steps.replaceChildren(...order.map((key, index) => {
    const item = document.createElement('li')
    item.textContent = STEPS[key]
    item.className = index < current ? 'done' : index === current ? (state.error ? 'stopped' : 'active') : 'pending'
    return item
  }))
}

// Asks before overwriting values that differ; marks what the card filled.
function fillForm (result) {
  const updates = mapCitizenCardReadToUserFields(result)
  const field = name => form.elements.namedItem(name)
  const changed = Object.keys(updates).filter(name => field(name).value && field(name).value !== updates[name])
  if (changed.length && !window.confirm(
    'O cartão tem valores diferentes dos preenchidos em: ' +
      changed.map(name => field(name).labels[0].textContent).join(', ') +
      '.\nSubstituir pelos dados do cartão?'
  )) {
    return
  }

  for (const element of form.elements) {
    element.classList.toggle('from-card', element.name in updates)
  }
  for (const [name, value] of Object.entries(updates)) {
    field(name).value = value
  }
  notice.textContent = `Dados do Cartão de Cidadão preenchidos (${Object.keys(updates).length} campos). Confirme antes de guardar.`
  notice.hidden = false
}

document.getElementById('read-card').addEventListener('click', () => {
  notice.hidden = true
  dialog.showModal()
  start()
})
document.getElementById('close').addEventListener('click', close)
retry.addEventListener('click', start)
dialog.addEventListener('cancel', stop) // Esc
form.addEventListener('input', event => event.target.classList.remove('from-card'))
form.addEventListener('submit', event => event.preventDefault())
