import './ideas.css'
import { supabase } from './supabase-client.js'

const SESSION = 'cruyff-college-2026-12-08'
const grid = document.querySelector('#wall-grid')
const empty = document.querySelector('#wall-empty')
const counter = document.querySelector('#wall-count')
const adminNote = document.querySelector('#wall-admin')
const seen = new Set()
let isAdmin = false
let firstLoad = true
let lastSignature = ''

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
}

function card(row) {
  const li = document.createElement('li')
  li.className = seen.has(row.id) ? 'wall-card is-known' : 'wall-card'
  li.dataset.id = row.id
  if (row.hidden) li.classList.add('is-hidden')
  if (!firstLoad && !seen.has(row.id)) li.classList.add('is-new')
  const idea = document.createElement('p')
  idea.className = 'wall-idea'
  idea.textContent = row.idea
  const meta = document.createElement('div')
  meta.className = 'wall-meta'
  const who = document.createElement('span')
  who.textContent = `${row.first_name || 'Anoniem'} · ${timeLabel(row.created_at)}`
  meta.append(who)
  if (isAdmin) {
    const hide = document.createElement('button')
    hide.type = 'button'
    hide.className = 'wall-hide'
    hide.textContent = row.hidden ? 'Toon' : 'Verberg'
    hide.addEventListener('click', async () => {
      hide.disabled = true
      await supabase.from('class_ideas').update({ hidden: !row.hidden }).eq('id', row.id)
      load()
    })
    meta.append(hide)
  }
  li.append(idea, meta)
  return li
}

async function load() {
  const { data, error } = await supabase
    .from('class_ideas')
    .select('id, idea, first_name, hidden, created_at')
    .eq('session', SESSION)
    .order('created_at', { ascending: false })
    .limit(400)
  if (error) return
  const signature = data.map((row) => `${row.id}:${row.hidden}`).join(',')
  if (signature === lastSignature) return
  lastSignature = signature
  grid.replaceChildren(...data.map(card))
  data.forEach((row) => seen.add(row.id))
  const visible = data.filter((row) => !row.hidden).length
  counter.textContent = String(visible)
  empty.hidden = data.length > 0
  firstLoad = false
}

async function start() {
  const { data } = await supabase.auth.getSession()
  if (data.session) {
    const { data: profile } = await supabase.from('admin_profiles').select('role').eq('id', data.session.user.id).maybeSingle()
    isAdmin = ['owner', 'admin'].includes(profile?.role)
    adminNote.hidden = !isAdmin
  }
  await load()
  setInterval(load, 3000)
}

start()
