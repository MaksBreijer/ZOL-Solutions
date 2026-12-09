import './motion.css'

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches

function init() {
  if (reduce) return

  // Uitklappen: groei vanaf huidige hoogte, onderbreekbaar halverwege.
  document.querySelectorAll('details').forEach((d) => {
    const summary = d.querySelector('summary')
    if (!summary) return
    summary.addEventListener('click', (e) => {
      e.preventDefault()
      const from = d.getBoundingClientRect().height
      const opening = !d.open || d.dataset.closing === '1'
      d.dataset.closing = opening ? '' : '1'
      d.open = true
      d.classList.remove('motion-anim')
      d.style.height = ''
      const full = d.getBoundingClientRect().height
      const to = opening ? full : summary.getBoundingClientRect().height
      d.style.height = `${from}px`
      d.offsetHeight
      d.classList.add('motion-anim')
      d.style.height = `${to}px`
      const done = (ev) => {
        if (ev && ev.target !== d) return
        d.removeEventListener('transitionend', done)
        if (d.dataset.closing === '1') d.open = false
        d.dataset.closing = ''
        d.classList.remove('motion-anim')
        d.style.height = ''
      }
      d.addEventListener('transitionend', done)
    })
  })

  // Teller: score telt op zodra hij in beeld komt.
  const io = new IntersectionObserver((entries) => {
    entries.forEach(({ isIntersecting, target: t }) => {
      if (!isIntersecting) return
      let target = t
      io.unobserve(t)
      if (target.classList.contains('rating')) target = [...target.childNodes].find((n) => n.nodeType === 3 && /\d,\d/.test(n.textContent))
      if (!target) return
      // Doel is een element of een tekstnode met "4,9" erin (Google-score).
      const node = target
      const full = node.textContent
      const m = full.match(/(\d+)(?:,(\d))?/)
      if (!m) return
      const text = m[0]
      const set = (v) => { node.textContent = full.replace(text, v) }
      const end = parseFloat(text.replace(',', '.'))
      const decimals = m[2] ? 1 : 0
      const t0 = performance.now()
      const step = (now) => {
        const p = Math.min(1, (now - t0) / 900)
        const v = end * (1 - Math.pow(1 - p, 3))
        set(v.toFixed(decimals).replace('.', ','))
        if (p < 1) requestAnimationFrame(step)
        else node.textContent = full
      }
      requestAnimationFrame(step)
    })
  }, { threshold: 0.6 })
  document.querySelectorAll('.rating, [data-count]').forEach((el) => io.observe(el))

  if (!finePointer) return

  // Magnetische hoofdknoppen.
  document.querySelectorAll('.hero-cta, .btn-brand, .btn-accent').forEach((el) => {
    el.classList.add('motion-magnetic')
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width - 0.5) * 8}px`)
      el.style.setProperty('--my', `${((e.clientY - r.top) / r.height - 0.5) * 6}px`)
    })
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--mx', '0px')
      el.style.setProperty('--my', '0px')
    })
  })

  // Spotlight onder de muis op kaarten.
  document.querySelectorAll('.plan, .card, .herken-item, .spot, [class*="-card"]').forEach((el) => {
    el.classList.add('motion-spot')
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--sx', `${e.clientX - r.left}px`)
      el.style.setProperty('--sy', `${e.clientY - r.top}px`)
    })
  })
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
else init()
