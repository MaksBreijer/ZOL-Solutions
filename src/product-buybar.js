import './product-clean.css'

// Bestelbalk onderin. Stuurt de bestaande knop aan, zodat maat en aantal op één plek gekozen worden.
const add = document.querySelector('#add-to-cart')
const actions = document.querySelector('.pp-actions')

if (add && actions && 'IntersectionObserver' in window) {
  const bar = document.createElement('div')
  bar.className = 'pc-bar'
  bar.hidden = true
  bar.innerHTML = '<p><strong>De ZOL\'tjes</strong><small></small></p><button type="button"></button>'
  document.body.append(bar)
  const info = bar.querySelector('small')
  const button = bar.querySelector('button')

  const sync = () => {
    const size = document.querySelector('.size-selector input:checked + span')
    const bundle = document.querySelector('.bundle-selector input:checked')?.value
    const price = document.querySelector(`[data-bundle-price="${bundle}"]`)?.textContent || ''
    const small = size?.querySelector('small')?.textContent
    const sizeLabel = small ? `${size.firstChild.textContent} ${small}` : size?.textContent || ''
    info.textContent = [price, sizeLabel].filter(Boolean).join(' · ')
    button.textContent = add.textContent.trim()
    button.disabled = add.disabled
  }
  button.addEventListener('click', () => add.click())
  const buy = document.querySelector('#bestellen')
  buy.addEventListener('change', sync)
  new MutationObserver(sync).observe(buy, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled'] })

  // Alleen tonen als de knoppen boven uit beeld zijn gescrold.
  const update = () => {
    bar.hidden = actions.getBoundingClientRect().bottom > 0
    document.body.classList.toggle('has-pc-bar', !bar.hidden)
  }
  addEventListener('scroll', update, { passive: true })
  sync()
  update()
}
