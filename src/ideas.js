import './ideas.css'
import { supabase } from './supabase-client.js'

const SESSION = 'cruyff-college-2026-12-08'
const form = document.querySelector('#idea-form')
const text = document.querySelector('#idea-text')
const nameInput = document.querySelector('#idea-name')
const count = document.querySelector('#idea-count')
const button = document.querySelector('#idea-submit')
const status = document.querySelector('#idea-status')
let lastSent = 0

function setStatus(message, kind) {
  status.textContent = message
  status.classList.toggle('is-error', kind === 'error')
  status.classList.toggle('is-ok', kind === 'ok')
}

text.addEventListener('input', () => {
  count.textContent = `${text.value.length} / 200`
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  const idea = text.value.trim()
  if (idea.length < 3) return setStatus('Schrijf je idee in minimaal een paar woorden.', 'error')
  if (Date.now() - lastSent < 8000) return setStatus('Even wachten, dan kun je nog een idee sturen.', 'error')
  button.disabled = true
  setStatus('Versturen…')
  const { error } = await supabase.from('class_ideas').insert({ session: SESSION, idea, first_name: nameInput.value.trim() })
  button.disabled = false
  if (error) {
    const known = ['Dit idee staat er al.', 'Deze ideeënmuur is vol.', 'Even te druk, probeer het zo nog eens.']
    return setStatus(known.find((m) => error.message?.includes(m)) || 'Versturen lukte niet. Probeer het nog een keer.', 'error')
  }
  lastSent = Date.now()
  text.value = ''
  count.textContent = '0 / 200'
  setStatus('Gelukt! Kijk op het scherm. Nog een idee? Stuur het gerust.', 'ok')
})
