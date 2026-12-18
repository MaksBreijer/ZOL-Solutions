import './checkout.css'
import { clearCart, getCart, updateCartItem } from './cart.js'
import { formatMoney, supabase } from './supabase-client.js'
import { getPartnerAttributionCode, getSessionId, trackEvent } from './site-runtime.js'
import { googleAnalyticsIds } from './google-analytics.js'

const cartElement = document.querySelector('#checkout-cart')
const summaryElement = document.querySelector('#checkout-summary')
const form = document.querySelector('#checkout-form')
const checkoutFlow = document.querySelector('.checkout-flow')
const discoveryFieldset = document.querySelector('.checkout-discovery')
const discoveryDetails = [...document.querySelectorAll('[data-discovery-for]')]
const discoveryError = document.querySelector('#discovery-error')
const discountInput = form.elements.discount_code
const discountButton = document.querySelector('#apply-discount')
const discountStatus = document.querySelector('#discount-status')
const paymentMethodsElement = document.querySelector('#payment-methods')
const paymentMethodOptions = document.querySelector('#payment-method-options')
const deliveryPromise = document.querySelector('#delivery-promise')
const postalCodeInput = form.elements.postal_code
let commerce = { shipping_cents: 0, belgium_shipping_cents: 495, germany_shipping_cents: 695, free_shipping_threshold_cents: 0, tax_rate: 21, mollie_enabled: true }
const returnParams = new URLSearchParams(window.location.search)
const returnOrderId = returnParams.get('ref')
const returnToken = returnParams.get('token')
function storedWelcomeCode() {
  try {
    const code = localStorage.getItem('zol-welcome-code') || ''
    // De oude vaste code WELKOM10 bestaat niet meer: weggooien zodat hij niet standaard ingevuld wordt.
    if (code.toUpperCase() === 'WELKOM10') { localStorage.removeItem('zol-welcome-code'); return '' }
    return code
  } catch { return '' }
}
const linkedDiscountCode = String(returnParams.get('discount') || storedWelcomeCode()).trim().toUpperCase().slice(0, 40)
const linkedPartnerCode = getPartnerAttributionCode()
let currentQuote = null
let quotedCart = ''
let quotedCode = null
let quotedCountry = null
let quoteRequest = 0
let submitInFlight = false

if (linkedPartnerCode) {
  const partnerSource = linkedPartnerCode.includes('-CLUB-') ? 'club' : 'physio'
  const professionalSource = [...form.elements.discovery_source].find((option) => option.value === partnerSource)
  if (professionalSource) professionalSource.checked = true
}

function setDiscoveryError(show) {
  discoveryError.hidden = !show
  discoveryFieldset.classList.toggle('is-invalid', show)
  form.elements.discovery_source.forEach((option) => {
    if (show) option.setAttribute('aria-invalid', 'true')
    else option.removeAttribute('aria-invalid')
  })
}

// Elke keuze krijgt een eigen vervolgvraag; alleen bij "Anders" is die verplicht.
function updateDiscoveryDetails({ focus = false } = {}) {
  const source = form.elements.discovery_source.value
  discoveryDetails.forEach((details) => {
    const isActive = details.dataset.discoveryFor === source
    const input = details.querySelector('input')
    details.hidden = !isActive
    input.disabled = !isActive
    input.required = isActive && source === 'other'
    if (!isActive) input.value = ''
    if (isActive && focus) requestAnimationFrame(() => input.focus())
  })
  form.elements.discovery_source.forEach((option) => option.setAttribute('aria-expanded', String(option.checked && discoveryDetails.some((details) => details.dataset.discoveryFor === option.value))))
}

form.elements.discovery_source.forEach((option) => option.addEventListener('change', (event) => {
  setDiscoveryError(false)
  updateDiscoveryDetails({ focus: true })
}))
updateDiscoveryDetails()

const paymentMethodPresentation = {
  ideal: { label: 'iDEAL', detail: 'Betaal direct via je eigen bank', mark: 'iDEAL' },
  creditcard: { label: 'Creditcard', detail: 'Visa, Mastercard en American Express', mark: 'VISA · AMEX' },
  applepay: { label: 'Apple Pay', detail: 'Snel betalen met je Apple-apparaat', mark: ' Pay' },
  googlepay: { label: 'Google Pay', detail: 'Snel betalen met je Google-account', mark: 'G Pay' },
  paypal: { label: 'PayPal', detail: 'Betaal met je PayPal-account', mark: 'PayPal' },
  bancontact: { label: 'Bancontact', detail: 'Veilig betalen vanuit België', mark: 'Bancontact' },
  banktransfer: { label: 'Bankoverschrijving', detail: 'Handmatig via je bank', mark: 'SEPA' },
  in3: { label: 'iDEAL in3', detail: 'Betaal in drie delen', mark: 'in3' },
  klarna: { label: 'Klarna', detail: 'Betaal later of in 3 termijnen, zonder rente', mark: 'Klarna' },
}

function analyticsItems(cart = getCart()) {
  return cart.map((item) => ({
    product_id: item.product_id,
    variant_id: item.variant_id,
    item_name: item.product_name,
    item_variant: item.shoe_size || item.variant_name,
    sku: item.sku,
    price_cents: item.price_cents,
    quantity: item.quantity,
  }))
}

if (!returnOrderId) {
  const cart = getCart()
  trackEvent('begin_checkout', {
    currency: 'EUR',
    value: cart.reduce((sum, item) => sum + item.price_cents * item.quantity, 0) / 100,
    items: analyticsItems(cart),
  })
}

function discountCode() {
  return String(discountInput.value || '').trim().toUpperCase().slice(0, 40)
}

function selectedCountry() {
  const country = form.elements.country.value
  return country === 'BE' || country === 'DE' ? country : 'NL'
}

function updateCountryFields({ quote = false } = {}) {
  const country = selectedCountry()
  const belgium = country === 'BE'
  const germany = country === 'DE'
  postalCodeInput.pattern = germany ? '[0-9]{5}' : belgium ? '[1-9][0-9]{3}' : '[1-9][0-9]{3}\\s?[A-Za-z]{2}'
  postalCodeInput.placeholder = germany ? '12345' : belgium ? '1000' : '1234 AB'
  postalCodeInput.maxLength = germany ? 5 : belgium ? 4 : 7
  deliveryPromise.textContent = germany ? 'Duitsland · 3–5 werkdagen' : belgium ? 'België · 2–4 werkdagen' : 'Nederland · 1–2 werkdagen'
  currentQuote = null; quotedCart = ''; quotedCode = null; quotedCountry = null
  renderSummary(getCart())
  if (quote && getCart().length) void requestQuote({ code: discountCode(), announce: false })
}

function cartSignature(cart = getCart()) {
  return cart.map((item) => `${item.variant_id}:${item.quantity}`).sort().join('|')
}

function localTotals(cart, country = selectedCountry()) {
  const subtotalCents = cart.reduce((sum, item) => sum + item.price_cents * item.quantity, 0)
  const threshold = Number(commerce.free_shipping_threshold_cents || 0)
  const baseShippingCents = country === 'DE' ? Number(commerce.germany_shipping_cents ?? 695) : country === 'BE' ? Number(commerce.belgium_shipping_cents ?? 495) : Number(commerce.shipping_cents || 0)
  const shippingCents = threshold > 0 && subtotalCents >= threshold ? 0 : baseShippingCents
  const taxRate = Number(commerce.tax_rate || 21)
  return {
    subtotal_cents: subtotalCents,
    shipping_cents: shippingCents,
    discount_cents: 0,
    tax_cents: Math.round(subtotalCents - subtotalCents / (1 + taxRate / 100)),
    total_cents: subtotalCents + shippingCents,
  }
}

function setDiscountStatus(message = '', type = '') {
  discountStatus.textContent = message
  discountStatus.className = type ? `is-${type}` : ''
}

function paymentMethodSupportedOnDevice(methodId) {
  if (methodId !== 'applepay') return true
  return Boolean(window.ApplePaySession && window.ApplePaySession.canMakePayments())
}

function createPaymentMethodMark(method, fallback) {
  const mark = document.createElement('span')
  mark.className = 'payment-method-mark'
  const source = String(method.image || '')
  if (source.startsWith('https://')) {
    const image = document.createElement('img')
    image.src = source
    image.alt = ''
    image.loading = 'eager'
    image.addEventListener('error', () => { mark.textContent = fallback }, { once: true })
    mark.append(image)
  } else mark.textContent = fallback
  return mark
}

function renderPaymentMethods(methods = []) {
  if (!commerce.mollie_enabled) {
    paymentMethodsElement.hidden = true
    return
  }
  paymentMethodsElement.hidden = false
  const firstSupported = methods.findIndex((method) => paymentMethodSupportedOnDevice(method.id))
  paymentMethodOptions.replaceChildren()
  if (!methods.length) {
    const fallback = document.createElement('div')
    fallback.className = 'payment-method-fallback'
    fallback.innerHTML = '<span aria-hidden="true">M</span><div><strong>Veilig betalen via Mollie</strong><small>Je kiest je betaalmethode in de volgende stap.</small></div>'
    paymentMethodOptions.append(fallback)
    return
  }
  methods.forEach((method, index) => {
    const presentation = paymentMethodPresentation[method.id] || {
      label: method.description || method.id,
      detail: 'Veilig betalen via Mollie',
      mark: '€',
    }
    const option = document.createElement('label')
    const supported = paymentMethodSupportedOnDevice(method.id)
    option.className = `payment-method-card payment-method-card--${method.id}`
    option.classList.toggle('is-unavailable', !supported)
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'payment_method'
    input.value = method.id
    input.required = true
    input.disabled = !supported
    input.checked = index === firstSupported
    option.classList.toggle('is-selected', input.checked)
    const radio = document.createElement('span')
    radio.className = 'payment-method-radio'
    radio.setAttribute('aria-hidden', 'true')
    const copy = document.createElement('span')
    copy.className = 'payment-method-copy'
    const title = document.createElement('strong')
    title.textContent = presentation.label
    const detail = document.createElement('small')
    detail.textContent = supported ? presentation.detail : 'Beschikbaar op iPhone, iPad en Mac met Safari'
    copy.append(title, detail)
    const mark = createPaymentMethodMark(method, presentation.mark)
    option.append(input, radio, mark, copy)
    paymentMethodOptions.append(option)
  })
}

paymentMethodOptions.addEventListener('change', (event) => {
  if (event.target.matches('input[name="payment_method"]')) {
    paymentMethodOptions.querySelectorAll('.payment-method-card').forEach((option) => option.classList.toggle('is-selected', option.contains(event.target)))
    trackEvent('payment_method_selected', { method: event.target.value })
  }
})

async function functionErrorMessage(error, data, fallback) {
  if (data?.error) return data.error
  try {
    const response = error?.context?.clone ? error.context.clone() : error?.context
    const payload = await response?.json()
    if (payload?.error) return payload.error
  } catch { /* Fall back to the client message below. */ }
  return error?.message || fallback
}

function renderSummary(cart) {
  const code = discountCode()
  const country = selectedCountry()
  const hasCurrentQuote = currentQuote && quotedCart === cartSignature(cart) && quotedCode === code && quotedCountry === country
  const totals = hasCurrentQuote ? currentQuote : localTotals(cart, country)
  const discountLabel = totals.discount_code
    ? `Korting (${totals.discount_code})`
    : totals.automatic && totals.discount_title ? `Automatische korting` : 'Korting'
  const paymentNote = commerce.mollie_enabled
    ? 'Na het plaatsen van je bestelling reken je veilig af in de betaalomgeving van Mollie.'
    : 'Je bestelling wordt veilig vastgelegd. ZOL neemt persoonlijk contact met je op over de betaling.'
  summaryElement.innerHTML = `<h2>Besteloverzicht</h2><div class="summary-line"><span>Subtotaal</span><strong>${formatMoney(totals.subtotal_cents)}</strong></div><div class="summary-line"><span>Verzending</span><strong>${totals.shipping_cents ? formatMoney(totals.shipping_cents) : 'Gratis'}</strong></div>${totals.discount_cents ? `<div class="summary-line summary-discount"><span>${discountLabel}</span><strong>− ${formatMoney(totals.discount_cents)}</strong></div>` : ''}<div class="summary-line total"><span>Totaal</span><strong>${formatMoney(totals.total_cents)}</strong></div>${totals.total_cents > 0 ? `<p class="summary-klarna"><img src="/images/payment/klarna.svg" alt="Klarna" width="32" height="24" /> Of betaal in 3 termijnen van <strong>${formatMoney(Math.ceil(totals.total_cents / 3))}</strong> met Klarna, zonder rente</p>` : ''}${hasCurrentQuote && totals.discount_title ? `<p class="summary-saving"><span>✓</span>${totals.automatic ? 'Automatisch toegepast' : 'Kortingscode toegepast'}<strong>${totals.discount_title}</strong></p>` : ''}<p class="summary-note">${paymentNote}</p>`
}

function germanySalesClosed() {
  return selectedCountry() === 'DE' && commerce.germany_enabled !== true
}

async function requestQuote({ code = discountCode(), announce = true } = {}) {
  const cart = getCart()
  if (!cart.length) return false
  // The server only quotes Germany once sales there are switched on.
  if (germanySalesClosed()) { renderPaymentMethods([]); renderSummary(cart); return false }
  const normalizedCode = String(code || '').trim().toUpperCase().slice(0, 40)
  discountInput.value = normalizedCode
  const requestId = ++quoteRequest
  discountButton.disabled = true
  discountButton.textContent = 'Controleren…'
  if (announce) setDiscountStatus(normalizedCode ? 'Kortingscode controleren…' : 'Prijs opnieuw berekenen…')
  const { data, error } = await supabase.functions.invoke('create-checkout', {
    body: { action: 'quote', country: selectedCountry(), discount_code: normalizedCode, items: cart.map((item) => ({ variant_id: item.variant_id, quantity: item.quantity })) },
  })
  if (requestId !== quoteRequest) return false
  discountButton.disabled = false
  discountButton.textContent = 'Toepassen'
  if (error || data?.error) {
    currentQuote = null; quotedCart = ''; quotedCode = null; quotedCountry = null
    renderSummary(cart)
    renderPaymentMethods([])
    setDiscountStatus(await functionErrorMessage(error, data, 'De kortingscode kon niet worden gecontroleerd.'), 'error')
    return false
  }
  currentQuote = data
  quotedCart = cartSignature(cart)
  quotedCode = normalizedCode
  quotedCountry = selectedCountry()
  renderPaymentMethods(data.payment_methods || [])
  renderSummary(cart)
  updateResearchConsent(data.discount_code || normalizedCode)
  if (data.discount_title) {
    const saving = data.discount_cents ? `${formatMoney(data.discount_cents)} korting` : 'geldig voor deze bestelling'
    setDiscountStatus(`${data.automatic ? 'Automatische korting' : `Code ${data.discount_code || normalizedCode}`} toegepast — ${saving}.`, 'success')
  } else if (normalizedCode) setDiscountStatus('De code is geldig, maar levert bij deze bestelling geen extra korting op.', 'success')
  else setDiscountStatus('')
  return true
}

const RESEARCH_CODE = 'SMCALMERE20'
const researchDialog = document.querySelector('#research-consent')
const researchNote = document.querySelector('#research-consent-note')
let researchConsent = null

function showResearchNote() {
  if (!researchNote) return
  researchNote.hidden = researchConsent === null
  researchNote.innerHTML = researchConsent === null ? '' : `${researchConsent ? '✓ Je geeft toestemming voor het onderzoek met SMC Almere.' : 'Je doet niet mee aan het onderzoek met SMC Almere.'} <button type="button" id="research-consent-change">Wijzigen</button>`
}

function openResearchDialog() {
  if (!researchDialog || researchDialog.open) return
  if (typeof researchDialog.showModal === 'function') researchDialog.showModal()
  else researchDialog.setAttribute('open', '')
}

function updateResearchConsent(code) {
  if (String(code || '').toUpperCase() !== RESEARCH_CODE) {
    researchConsent = null
    showResearchNote()
    return
  }
  if (researchConsent === null) openResearchDialog()
}

researchDialog?.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-consent]')?.dataset.consent
  if (!choice) return
  researchConsent = choice === 'yes'
  trackEvent('research_consent', { consent: choice })
  researchDialog.close?.()
  researchDialog.removeAttribute('open')
  showResearchNote()
})
researchDialog?.addEventListener('cancel', (event) => event.preventDefault())
researchNote?.addEventListener('click', (event) => { if (event.target.id === 'research-consent-change') openResearchDialog() })

function render() {
  const cart = getCart()
  if (!cart.length) {
    cartElement.innerHTML = `<section class="cart-block"><div class="empty-cart"><span>◇</span><h2>Je winkelwagen is leeg</h2><p>Kies eerst de juiste maat ZOL'tjes.</p><a href="/product/">Bekijk het product</a></div></section>`
    summaryElement.innerHTML = `<h2>Overzicht</h2><div class="summary-line total"><span>Totaal</span><strong>${formatMoney(0)}</strong></div>`
    form.hidden = true
    return
  }
  form.hidden = false
  cartElement.innerHTML = `<section class="cart-block"><header><div><h2>Winkelwagen</h2><p>Controleer de maat en het aantal.</p></div></header>${cart.map((item) => `<article class="checkout-cart-item"><img src="${item.image || '/images/zol-familie.jpg'}" alt="${item.product_name}"><div class="checkout-cart-copy"><h3>${item.product_name}</h3><p>${item.variant_name}</p><div class="cart-item-actions"><div class="quantity-control" aria-label="Aantal aanpassen"><button type="button" data-quantity="${item.variant_id}" data-step="-1" aria-label="Aantal verlagen">−</button><span aria-label="Aantal ${item.quantity}">${item.quantity}</span><button type="button" data-quantity="${item.variant_id}" data-step="1" aria-label="Aantal verhogen">+</button></div><button type="button" class="remove-cart" data-remove="${item.variant_id}" aria-label="${item.product_name} verwijderen">Verwijder</button></div></div><div class="checkout-cart-price"><strong>${formatMoney(item.price_cents * item.quantity)}</strong><small>${formatMoney(item.price_cents)} per paar</small></div></article>`).join('')}</section>`
  renderSummary(cart)
}

async function renderPaymentReturn() {
  checkoutFlow.innerHTML = `<section class="cart-block"><div class="checkout-success"><span>…</span><h2>Betaling controleren</h2><p>Een ogenblik, we controleren de actuele betaalstatus.</p></div></section>`
  summaryElement.innerHTML = `<h2>Controleren</h2><p class="summary-note">Sluit deze pagina nog niet.</p>`
  const { data, error } = await supabase.functions.invoke('create-checkout', {
    body: { action: 'status', order_id: returnOrderId, token: returnToken },
  })
  if (error || data?.error) {
    checkoutFlow.innerHTML = `<section class="cart-block"><div class="checkout-success checkout-success--error"><span>!</span><h2>Status niet beschikbaar</h2><p>We konden de betaling niet automatisch controleren. Neem contact op met ZOL en vermeld je bestelnummer.</p><a href="/contact/">Neem contact op</a></div></section>`
    summaryElement.innerHTML = `<h2>Hulp nodig?</h2><p class="summary-note">We zoeken je bestelling graag persoonlijk voor je op.</p>`
    return
  }

  const status = data.payment_status
  const successful = ['paid', 'authorized'].includes(status)
  const processing = ['open', 'pending'].includes(status)
  const retryable = ['failed', 'cancelled', 'expired'].includes(status)
  const purchasedCart = getCart()
  // The server reports the purchase itself when the Mollie webhook arrives first.
  if (successful && data.track_purchase !== false) trackEvent('partner_order_paid', {
    partner_code: getPartnerAttributionCode(),
    order_number: data.order_number,
    total_cents: Number(data.total_cents) || 0,
    shipping_cents: Number(data.shipping_cents) || 0,
    tax_cents: Number(data.tax_cents) || 0,
    discount_code: data.discount_code || '',
    currency: 'EUR',
    items: analyticsItems(purchasedCart),
  })
  if (successful || processing) clearCart()

  const title = successful ? 'Betaling gelukt' : processing ? 'Betaling wordt verwerkt' : retryable ? 'Betaling niet afgerond' : 'Bestelling ontvangen'
  const message = successful
    ? 'Bedankt! Je bestelling is betaald en staat klaar voor verwerking.'
    : processing
      ? 'De betaalstatus is nog niet definitief. ZOL verwerkt je bestelling zodra Mollie de betaling bevestigt.'
      : 'Je bestelling bestaat nog, maar de betaling is niet gelukt of afgebroken. Je kunt de betaling veilig opnieuw starten.'
  const action = retryable ? '<button class="checkout-retry" type="button">Opnieuw betalen →</button>' : '<a href="/">Terug naar ZOL Solutions</a>'
  checkoutFlow.innerHTML = `<section class="cart-block"><div class="checkout-success"><span>${successful ? '✓' : processing ? '…' : '!'}</span><h2>${title}</h2><p>${message}</p>${action}</div></section>`
  summaryElement.innerHTML = `<h2>Bestelling #${data.order_number}</h2>${data.subtotal_cents != null ? `<div class="summary-line"><span>Subtotaal</span><strong>${formatMoney(data.subtotal_cents)}</strong></div><div class="summary-line"><span>Verzending</span><strong>${data.shipping_cents ? formatMoney(data.shipping_cents) : 'Gratis'}</strong></div>${data.discount_cents ? `<div class="summary-line summary-discount"><span>Korting${data.discount_code ? ` (${data.discount_code})` : ''}</span><strong>− ${formatMoney(data.discount_cents)}</strong></div>` : ''}` : ''}<div class="summary-line total"><span>Totaal</span><strong>${formatMoney(data.total_cents)}</strong></div><p class="summary-note">Bewaar dit bestelnummer voor vragen over je bestelling.</p>`

  checkoutFlow.querySelector('.checkout-retry')?.addEventListener('click', async (event) => {
    const button = event.currentTarget
    button.disabled = true
    button.textContent = 'Betaallink openen…'
    const { data: retry, error: retryError } = await supabase.functions.invoke('create-checkout', {
      body: { action: 'retry', order_id: returnOrderId, token: returnToken },
    })
    if (!retryError && retry?.checkout_url) window.location.href = retry.checkout_url
    else {
      button.disabled = false
      button.textContent = 'Opnieuw betalen →'
      checkoutFlow.querySelector('.checkout-success p').textContent = retry?.error || 'Opnieuw betalen is niet gelukt. Neem contact op met ZOL.'
    }
  })
}

cartElement.addEventListener('click', (event) => {
  const quantity = event.target.closest('[data-quantity]')
  const remove = event.target.closest('[data-remove]')
  if (quantity) {
    const item = getCart().find((entry) => entry.variant_id === quantity.dataset.quantity)
    if (item) updateCartItem(item.variant_id, item.quantity + Number(quantity.dataset.step))
  }
  if (remove) updateCartItem(remove.dataset.remove, 0)
})

discountButton.addEventListener('click', () => { void requestQuote() })
discountInput.addEventListener('input', () => {
  const upper = discountInput.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40)
  if (discountInput.value !== upper) discountInput.value = upper
  if (quotedCode !== discountCode()) {
    currentQuote = null; quotedCart = ''; quotedCode = null; quotedCountry = null
    renderSummary(getCart())
    setDiscountStatus(discountCode() ? 'Klik op toepassen om je code te controleren.' : '')
  }
})
form.elements.country.addEventListener('change', () => updateCountryFields({ quote: true }))
postalCodeInput.addEventListener('input', () => {
  const normalized = selectedCountry() !== 'NL'
    ? postalCodeInput.value.replace(/\D/g, '').slice(0, selectedCountry() === 'DE' ? 5 : 4)
    : postalCodeInput.value.toUpperCase().replace(/[^0-9A-Z ]/g, '').slice(0, 7)
  if (postalCodeInput.value !== normalized) postalCodeInput.value = normalized
})
discountInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); void requestQuote() }
})

function checkoutValidationMessage(invalid) {
  if (invalid?.name === 'discovery_source') return 'Geef aan hoe je bij ZOL Solutions bent terechtgekomen.'
  if (invalid?.name === 'discovery_details') return 'Vertel hoe je ons hebt gevonden om verder te gaan.'
  if (invalid?.name === 'terms_accepted') return 'Vink eerst aan dat je akkoord gaat met de voorwaarden en het privacybeleid.'
  if (invalid?.type === 'email') return 'Vul een geldig e-mailadres in.'
  if (invalid?.name === 'postal_code') return selectedCountry() === 'DE' ? 'Vul een geldige Duitse postcode van vijf cijfers in.' : selectedCountry() === 'BE' ? 'Vul een geldige Belgische postcode van vier cijfers in.' : 'Vul een geldige Nederlandse postcode in, bijvoorbeeld 1234 AB.'
  return 'Controleer de gemarkeerde velden en vul alle verplichte gegevens in.'
}

function validateCheckoutForm(status) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((field) => field.removeAttribute('aria-invalid'))
  setDiscoveryError(false)
  const invalid = [...form.elements].find((field) => field.willValidate && !field.validity.valid)
  if (!invalid) return true
  invalid.setAttribute('aria-invalid', 'true')
  const isDiscovery = invalid.name === 'discovery_source'
  if (isDiscovery) setDiscoveryError(true)
  status.textContent = checkoutValidationMessage(invalid)
  status.classList.add('is-error')
  invalid.focus()
  ;(isDiscovery ? discoveryFieldset : invalid).scrollIntoView({ block: 'center', behavior: 'smooth' })
  trackEvent('checkout_validation_error', { field: invalid.name || invalid.type })
  return false
}

form.addEventListener('input', (event) => {
  if (event.target.matches('[aria-invalid="true"]') && event.target.validity.valid) event.target.removeAttribute('aria-invalid')
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (submitInFlight) return
  const cart = getCart()
  if (!cart.length) return
  const button = form.querySelector('[type="submit"]')
  const status = document.querySelector('#checkout-status')
  status.textContent = ''; status.classList.remove('is-error')
  if (!validateCheckoutForm(status)) return
  if (germanySalesClosed()) { status.textContent = 'Bestellingen naar Duitsland zijn nog niet geopend.'; status.classList.add('is-error'); return }
  submitInFlight = true
  button.disabled = true; button.innerHTML = 'Bestelling verwerken…'
  try {
    const customer = Object.fromEntries(new FormData(form))
    const discovery = {
      source: String(customer.discovery_source || '') || (linkedPartnerCode ? 'professional' : ''),
      details: [String(customer.discovery_details || '').trim(), linkedPartnerCode ? `Partnercode ${linkedPartnerCode}` : ''].filter(Boolean).join(' · '),
    }
    delete customer.discovery_source
    delete customer.discovery_details
    const discountCode = String(customer.discount_code || '').trim().toUpperCase()
    delete customer.discount_code
    delete customer.terms_accepted
    customer.pain_evaluation_opt_in = customer.pain_evaluation_opt_in === 'on'
    const quoteIsCurrent = currentQuote && quotedCart === cartSignature(cart) && quotedCode === discountCode && quotedCountry === selectedCountry()
    if (!quoteIsCurrent && !await requestQuote({ code: discountCode, announce: false })) throw new Error(discountCode ? 'Controleer eerst de kortingscode hierboven.' : 'De actuele prijs kon niet worden gecontroleerd. Probeer het opnieuw.')
    if (discountCode === RESEARCH_CODE) {
      if (researchConsent === null) { openResearchDialog(); throw new Error('Maak eerst een keuze over het onderzoek met SMC Almere.') }
      customer.research_consent = researchConsent
    }
    const sessionId = getSessionId()
    const paymentMethod = String(customer.payment_method || '')
    delete customer.payment_method
    trackEvent('checkout_submit', { payment_method: paymentMethod, country: customer.country })
    const { data, error } = await supabase.functions.invoke('create-checkout', { body: { customer, discovery, payment_method: paymentMethod, discount_code: discountCode, session_id: sessionId, analytics: googleAnalyticsIds(), items: cart.map((item) => ({ variant_id: item.variant_id, quantity: item.quantity })) } })
    if (error || data?.error) throw new Error(await functionErrorMessage(error, data, 'Afrekenen is niet gelukt.'))
    if (data.checkout_url) { window.location.assign(data.checkout_url); return }
    trackEvent('partner_order_created', { partner_code: getPartnerAttributionCode(), order_number: data.order_number, total_cents: Number(data.total_cents) || 0 })
    clearCart()
    document.querySelector('.checkout-flow').innerHTML = `<section class="cart-block"><div class="checkout-success"><span>✓</span><h2>Bestelling #${data.order_number} is ontvangen</h2><p>Je bestelling staat veilig in ZOL Admin. Online betalen wordt geactiveerd zodra Mollie is gekoppeld; ZOL neemt tot die tijd persoonlijk contact met je op over de betaling.</p><a href="/">Terug naar ZOL Solutions</a></div></section>`
    summaryElement.innerHTML = `<h2>Ontvangen</h2>${data.discount_cents ? `<div class="summary-line"><span>Korting ${data.discount_code ? `(${data.discount_code})` : ''}</span><strong>− ${formatMoney(data.discount_cents)}</strong></div>` : ''}<div class="summary-line total"><span>Totaal</span><strong>${formatMoney(data.total_cents)}</strong></div><p class="summary-note">Bewaar bestelnummer #${data.order_number} voor vragen over je bestelling.</p>`
  } catch (checkoutError) {
    trackEvent('checkout_error', { stage: 'create_checkout', message: checkoutError instanceof Error ? checkoutError.message.slice(0, 160) : 'Onbekende fout' })
    status.textContent = checkoutError instanceof Error ? checkoutError.message : 'Afrekenen is niet gelukt. Probeer het opnieuw.'
    status.classList.add('is-error')
    button.disabled = false
    button.innerHTML = `${document.documentElement.lang === 'de' ? 'Zahlungspflichtig bestellen' : 'Veilig betalen'} <span>→</span>`
    submitInFlight = false
  }
})

window.addEventListener('zol:cart', () => { render(); if (getCart().length) void requestQuote({ code: discountCode(), announce: false }) })

async function initializeCheckout() {
  try {
    const { data: commerceSetting } = await supabase.from('settings').select('value').eq('key', 'commerce').eq('is_public', true).maybeSingle()
    commerce = commerceSetting?.value || commerce
  } catch { /* De server controleert prijzen opnieuw; standaardwaarden houden de checkout bruikbaar. */ }
  if (returnOrderId && returnToken) await renderPaymentReturn()
  else {
    if (linkedDiscountCode) discountInput.value = linkedDiscountCode
    updateCountryFields()
    render()
    if (getCart().length) await requestQuote({ code: linkedDiscountCode, announce: Boolean(linkedDiscountCode) })
  }
}

void initializeCheckout()
