import { relative, resolve } from 'node:path'
import { defineConfig } from 'vite'
import { footerMarkup, navMarkup, reviewStripMarkup } from './src/zol-chrome-markup.js'

const siteOrigin = 'https://zolsolutions.nl'
const imageDimensions = new Map([
  ['/media/zol-logo-v4.png', [600, 333]],
  ['/media/story-team.jpg', [1000, 667]],
  ['/media/product-blue.jpg', [960, 1200]],
  ['/media/product-detail.jpg', [960, 1200]],
  ['/media/product-use.jpg', [960, 1200]],
  ['/media/contact-team.jpg', [1200, 799]],
  ['/media/sport-kids.jpg', [1400, 933]],
  ['/media/heel-anatomy.webp', [1200, 655]],
  ['/media/partner-bootfitter.png', [400, 163]],
  ['/media/partner-bpcollege.png', [400, 153]],
  ['/media/partner-kidscare.png', [271, 92]],
  ['/media/partner-tulp.png', [400, 116]],
  ['/media/press-ad-logo.png', [152, 152]],
  ['/media/press-hockey-logo.png', [339, 338]],
  ['/media/press-hva-logo.png', [300, 300]],
  ['/media/press-skxl-logo.png', [180, 180]],
  ['/media/press-bnr-logo.png', [196, 196]],
  ['/images/zol-familie.jpg', [933, 1400]],
])

function routeForHtml(filename) {
  const path = relative(import.meta.dirname, filename).replaceAll('\\', '/')
  return path === 'index.html' ? '/' : `/${path.replace(/index\.html$/, '')}`
}

function htmlValue(html, pattern, fallback = '') {
  return (html.match(pattern)?.[1] || fallback).replace(/\s+/g, ' ').trim()
}

function decodeHtmlText(value) {
  return value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
}

function htmlAttribute(value) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

// Zet de gedeelde navigatie en footer (homepage-ontwerp) in elke publieke pagina.
const chromeSkip = ['/ideeen/', '/ideeen/live/', '/admin/', '/zolsolutions/admin/', '/meting/', '/nieuw/']
function chromePlugin() {
  return {
    name: 'zol-chrome',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const route = routeForHtml(context.filename)
        if (chromeSkip.includes(route)) return html
        const overHero = html.includes('<!-- zol:nav hero -->')
        html = html
          .replace(/<!-- zol:nav( hero)? -->/, '')
          .replace(/<!-- zol:footer -->/, '')
          .replace(/<a class="skip-link"[^>]*>[\s\S]*?<\/a>/, '')
          .replace(/<header class="(?:site-header|checkout-header)"[\s\S]*?<\/header>/, '')
          .replace(/<footer class="(?:site-footer|checkout-footer)"[\s\S]*?<\/footer>/, '')
        html = html.replace(/<body([^>]*)>/, (tag) => `${tag}\n    ${navMarkup({ overHero })}`)
        const mainEnd = html.lastIndexOf('</main>')
        const at = mainEnd >= 0 ? mainEnd + '</main>'.length : html.lastIndexOf('</body>')
        html = `${html.slice(0, at)}\n    ${footerMarkup()}${html.slice(at)}`
        // De review komt direct onder de bovenste sectie (hero) van de pagina.
        const mainStart = html.indexOf('<main')
        const heroEnd = mainStart >= 0 ? html.indexOf('</section>', mainStart) : -1
        // Op Ons verhaal staat de review onder de foto in de kolom naast de tekst.
        if (route === '/over-ons/' && html.includes('</figcaption>')) html = html.replace('</figcaption>', `</figcaption>\n    ${reviewStripMarkup(route, 'zr--side')}`)
        else if (heroEnd >= 0) html = `${html.slice(0, heroEnd + 10)}\n    ${reviewStripMarkup(route)}${html.slice(heroEnd + 10)}`
        const scripts = `    <script type="module" src="/src/zol-chrome.js"></script>\n    <script type="module" src="/src/welcome-popup.js"></script>${route.startsWith('/kennisbank/') && route !== '/kennisbank/' ? '\n    <script type="module" src="/src/source-nudge.js"></script>' : ''}${overHero ? '' : '\n    <script type="module" src="/src/zol-design.js"></script>'}`
        return html.replace('</body>', `${scripts}\n  </body>`)
      },
    },
  }
}

function seoPlugin() {
  return {
    name: 'zol-seo',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        const route = routeForHtml(context.filename)
        const canonical = htmlValue(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || `${siteOrigin}${route}`
        const title = decodeHtmlText(htmlValue(html, /<title>([\s\S]*?)<\/title>/i, 'ZOL Solutions'))
        const description = htmlValue(html, /<meta[^>]+name=["']description["'][^>]+content="([^"]*)"/i) || htmlValue(html, /<meta[^>]+name=["']description["'][^>]+content='([^']*)'/i, 'Dempende en stabiele 3/4 inlegzolen voor sportende kinderen.')
        const safeTitle = htmlAttribute(title)
        const safeDescription = htmlAttribute(description)
        const noIndex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html)
        const isKnowledgeIndex = route === '/kennisbank/'
        const isArticle = route.startsWith('/kennisbank/') && !isKnowledgeIndex
        const image = route === '/product/' ? `${siteOrigin}/images/zol-familie.jpg` : `${siteOrigin}/og-zol.jpg?v=2`
        const additions = [
          '<link rel="icon" href="/favicon.ico?v=5" sizes="any">',
          '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=5">',
          '<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png?v=5">',
          '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=5">',
          '<link rel="manifest" href="/site.webmanifest">',
        ]
        if (!noIndex) {
          if (!/<link[^>]+rel=["']canonical["']/i.test(html)) additions.push(`<link rel="canonical" href="${canonical}">`)
          additions.push(`<link rel="alternate" hreflang="nl-NL" href="${canonical}">`, `<link rel="alternate" hreflang="x-default" href="${canonical}">`)
          additions.push('<link rel="preload" href="/fonts/barlow-semi-condensed-400.woff2" as="font" type="font/woff2" crossorigin>', '<link rel="preload" href="/fonts/barlow-condensed-700.woff2" as="font" type="font/woff2" crossorigin>')
          if (!/name=["']robots["']/i.test(html)) additions.push('<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">')
          if (!/name=["']googlebot["']/i.test(html)) additions.push('<meta name="googlebot" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">')
          if (!/property=["']og:title["']/i.test(html)) additions.push(`<meta property="og:title" content="${safeTitle}">`)
          if (!/property=["']og:description["']/i.test(html)) additions.push(`<meta property="og:description" content="${safeDescription}">`)
          if (!/property=["']og:type["']/i.test(html)) additions.push(`<meta property="og:type" content="${isArticle ? 'article' : 'website'}">`)
          additions.push(`<meta property="og:url" content="${canonical}">`, '<meta property="og:site_name" content="ZOL Solutions">', '<meta property="og:locale" content="nl_NL">')
          if (image && !/property=["']og:image["']/i.test(html)) additions.push(`<meta property="og:image" content="${image}">`)
          if (image && !/property=["']og:image:alt["']/i.test(html)) additions.push(`<meta property="og:image:alt" content="${safeTitle}">`)
          if (!/name=["']twitter:card["']/i.test(html)) additions.push(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`)
          additions.push(`<meta name="twitter:title" content="${safeTitle}">`, `<meta name="twitter:description" content="${safeDescription}">`)
          if (image) additions.push(`<meta name="twitter:image" content="${image}">`)

          const shortTitle = title.replace(/\s+[—|-]\s+ZOL Solutions$/, '')
          const organization = { '@type': 'Organization', '@id': `${siteOrigin}/#organization`, name: 'ZOL Solutions', url: `${siteOrigin}/`, logo: { '@type': 'ImageObject', url: `${siteOrigin}/favicon-512.png`, width: 512, height: 512 }, email: 'info@zolsolutions.nl', contactPoint: { '@type': 'ContactPoint', email: 'info@zolsolutions.nl', contactType: 'customer service', availableLanguage: ['Dutch', 'English'] }, foundingDate: '2026', foundingLocation: { '@type': 'Place', name: 'Amsterdam, Nederland' }, founder: [{ '@type': 'Person', name: 'Maks Breijer' }, { '@type': 'Person', name: 'Thijn Koelemij' }], address: { '@type': 'PostalAddress', addressLocality: 'Amsterdam', addressCountry: 'NL' }, areaServed: { '@type': 'Country', name: 'Nederland' }, sameAs: ['https://www.instagram.com/zolsolutions/', 'https://www.linkedin.com/company/zolsolutions/', 'https://maps.google.com/?cid=654808623137506283'] }
          const website = { '@type': 'WebSite', '@id': `${siteOrigin}/#website`, url: `${siteOrigin}/`, name: 'ZOL Solutions', inLanguage: 'nl-NL', publisher: { '@id': `${siteOrigin}/#organization` } }
          const graph = [organization, website]
          if (route === '/') {
            graph.push({ '@type': 'VideoObject', '@id': `${canonical}#story-video`, name: 'Maak kennis met ZOL Solutions', description: 'Thijn Koelemij en Maks Breijer vertellen hoe ZOL is ontstaan: dempende 3/4 inlegzolen voor sportende kinderen met hielpijn of de ziekte van Sever.', thumbnailUrl: `${siteOrigin}/media/story-video-poster.jpg`, contentUrl: `${siteOrigin}/media/story-video-540.mp4`, uploadDate: '2026-10-12T12:00:00+02:00', duration: 'PT42S', inLanguage: 'nl-NL', publisher: { '@id': `${siteOrigin}/#organization` } })
            graph.push({ '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: title, description, inLanguage: 'nl-NL', isPartOf: { '@id': `${siteOrigin}/#website` }, about: { '@id': `${siteOrigin}/#organization` } })
            graph.push({
              '@type': 'FAQPage',
              '@id': `${canonical}#faq`,
              mainEntity: [
                ['Wat te doen bij hielpijn van mijn kind?', 'Bij hielpijn bij een kind, vaak overbelasting of klachten die kunnen passen bij de Ziekte van Sever, kan het helpen om de belasting tijdelijk te verminderen en de hiel te ontlasten. Demping en ondersteuning in de schoen kunnen helpen de impact tijdens lopen, rennen en springen te beperken.'],
                ['Wat is de ziekte van Sever?', 'De Ziekte van Sever, ook morbus Sever of calcaneale apofysitis genoemd, is irritatie rond de groeizone van de hiel. De klacht komt vooral voor bij actieve kinderen in de groei en kan worden versterkt door herhaald rennen, springen en sporten op harde ondergronden.'],
                ['Heeft mijn kind hielspoor?', 'Waarschijnlijk niet. Hielspoor komt vooral voor bij volwassenen. Bij kinderen van ongeveer 8 tot 14 jaar met pijn aan de hiel na het sporten gaat het meestal om de ziekte van Sever.'],
                ['Kan mijn kind blijven sporten met hielpijn?', 'Dat hangt af van de ernst en oorzaak van de klacht. Pas de sportbelasting aan wanneer pijn tijdens of na het sporten toeneemt. Bij aanhoudende, hevige, nachtelijke of onverklaarbare pijn is beoordeling door een zorgprofessional verstandig.'],
                ['Hoe helpen ZOL-inlegzolen bij hielpijn?', 'ZOL-inlegzolen combineren gerichte demping, een stevige hielkuip en ondersteuning van hiel en achtervoet. Ze zijn ontworpen als ondersteunend comfortproduct voor sportende kinderen en passen door het 3/4-ontwerp in veel sportschoenen.'],
                ['Welke inlegzolen helpen bij hielpijn bij kinderen?', 'Bij hielpijn bij kinderen werken inlegzolen met demping onder de hiel en een stevige hielkuip het prettigst. Een 3/4 sportzool past bovendien in voetbal-, hockey- en andere sportschoenen. ZOL-inlegzolen zijn speciaal voor deze sportende kinderen ontwikkeld, in maat 34/35 tot en met 42/43.'],
                ['Waarom kiezen voor ZOL in plaats van een podotherapeut?', 'ZOL is speciaal ontwikkeld voor sportende kinderen met hielpijn en is direct thuis te bestellen. Je hoeft geen intake, aanmeting of meerdere afspraken te plannen en je betaalt geen maatwerktraject dat kan oplopen tot ongeveer €300 of meer. Door het 3/4-ontwerp past ZOL in veel sportschoenen en hoeft de zool niet automatisch ieder groeijaar vervangen te worden. Bij hevige, aanhoudende of onduidelijke klachten blijft een bezoek aan een huisarts of podotherapeut verstandig.'],
                ['Waarom kosten ZOL-inlegzolen €99,95?', 'ZOL is een podologische inlegzool, gebaseerd op het ontwerp van registerpodoloog Marco-Paul Breijer. Zo krijg je die podologische kennis zonder dat je eerst op consult hoeft. We gebruiken duurzame materialen van hoge kwaliteit, zodat de zolen intensief sporten aankunnen en lang meegaan. Vergeleken met een individueel maatwerktraject ben je daarmee een stuk voordeliger uit.'],
              ].map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
            })
          }
          else if (route === '/product/') {
            const returnPolicy = { '@type': 'MerchantReturnPolicy', applicableCountry: 'NL', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility' }
            const variants = [
              ['ZOL-XS-3435', '34/35', '34-35', 'InStock'],
              ['ZOL-S-3637', '36/37', '36-37', 'InStock'],
              ['ZOL-M-3839', '38/39', '38-39', 'InStock'],
              ['ZOL-L-4041', '40/41', '40-41', 'InStock'],
              ['ZOL-XL-4243', '42/43', '42-43', 'InStock'],
              ['ZOL-XXL-4445', '44/45', '44-45', 'InStock'],
            ]
            graph.push({
              '@type': 'ProductGroup',
              '@id': `${canonical}#product`,
              name: 'ZOL 3/4 inlegzolen',
              description: 'ZOL 3/4 inlegzolen met gerichte demping, hielondersteuning en een stevige hielkuip voor sportende kinderen met hielpijn en klachten die kunnen passen bij de ziekte van Sever.',
              url: canonical,
              image: [`${siteOrigin}/images/zol-familie.jpg`, `${siteOrigin}/media/product-blue.jpg`, `${siteOrigin}/media/product-detail.jpg`],
              mainEntityOfPage: { '@id': `${canonical}#webpage` },
              brand: { '@type': 'Brand', name: 'ZOL Solutions' },
              color: 'Blauw',
              audience: { '@type': 'PeopleAudience', suggestedMinAge: 5, suggestedMaxAge: 16, audienceType: 'Sportende kinderen met hielpijn of klachten die kunnen passen bij de ziekte van Sever' },
              category: { '@type': 'CategoryCode', inCodeSet: 'https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt', codeValue: '2801' },
              productGroupID: 'ZOL-3-4',
              variesBy: ['https://schema.org/size'],
              hasVariant: variants.map(([sku, size, querySize, availability]) => ({
                '@type': 'Product',
                name: `ZOL 3/4 inlegzolen – maat ${size}`,
                description: 'ZOL 3/4 inlegzolen voor sportende kinderen met hielpijn en klachten die kunnen passen bij de ziekte van Sever.',
                sku,
                size,
                image: `${siteOrigin}/images/zol-familie.jpg`,
                offers: { '@type': 'Offer', url: `${canonical}?maat=${querySize}`, priceCurrency: 'EUR', price: '99.95', availability: `https://schema.org/${availability}`, itemCondition: 'https://schema.org/NewCondition', seller: { '@id': `${siteOrigin}/#organization` }, hasMerchantReturnPolicy: returnPolicy },
              })),
            })
          }
          else if (isArticle) {
            const footTypes = route === '/kennisbank/voettypes-en-enkelstanden/'
            const expandedArticles = ['/kennisbank/hielpijn-tijdens-sporten/', '/kennisbank/kind-pijn-aan-hiel-na-sporten/', '/kennisbank/groeipijn-in-de-hiel/', '/kennisbank/oefeningen-bij-ziekte-van-sever/', '/kennisbank/sporten-met-ziekte-van-sever/', '/kennisbank/sportschoenen-bij-ziekte-van-sever/', '/kennisbank/ziekte-van-sever-voetbal/', '/kennisbank/ziekte-van-sever-hockey/']
            const newArticles = ['/kennisbank/hielspoor-bij-kinderen/', '/kennisbank/ziekte-van-sever-behandeling/', '/kennisbank/ziekte-van-sever-herkennen/', '/kennisbank/hielkussen-voor-kinderen/', '/kennisbank/steunzolen-voor-kinderen/', '/kennisbank/ziekte-van-sever-tapen/', '/kennisbank/achillespees-pijn-bij-kinderen/', '/kennisbank/hielpijn-kind-per-leeftijd/', '/kennisbank/groeipijn-in-de-voet/', '/kennisbank/ziekte-van-sever-turnen/']
            const dateModified = newArticles.includes(route) ? '2026-10-12' : ['/kennisbank/ziekte-van-sever/', '/kennisbank/inlegzolen-bij-ziekte-van-sever/'].includes(route) ? '2026-10-11' : route === '/kennisbank/inlegzolen-voor-kinderen/' ? '2026-10-03' : expandedArticles.includes(route) ? '2026-10-02' : route === '/kennisbank/hielpijn-bij-kinderen/' ? '2026-09-02' : '2026-09-01'
            graph.push({ '@type': 'Article', '@id': `${canonical}#article`, headline: shortTitle, description, url: canonical, mainEntityOfPage: { '@id': `${canonical}#webpage` }, inLanguage: 'nl-NL', image: `${siteOrigin}/media/heel-anatomy.webp`, dateModified, author: { '@id': `${siteOrigin}/#organization` }, publisher: { '@id': `${siteOrigin}/#organization` }, about: footTypes ? ['Voettypes bij kinderen', 'Enkelstanden', 'Pronatie'] : ['Hielpijn bij kinderen', 'Ziekte van Sever'], citation: footTypes ? ['https://www.nhs.uk/conditions/flat-feet/', 'https://www.guysandstthomas.nhs.uk/health-information/flat-feet-children', 'https://www.nhs.uk/baby/health/leg-and-foot-problems-in-children/'] : ['https://www.cuh.nhs.uk/patient-information/severs-diseasesevers-disease/', 'https://www.clinicalguidelines.scot.nhs.uk/rhc-for-health-professionals/guidelines/primary-care-referral-guidelines/orthopaedic-pre-referral-guidance/heel-pain-in-children-advice-for-referrers/'] })
          }
          else graph.push({ '@type': isKnowledgeIndex ? 'CollectionPage' : route === '/contact/' ? 'ContactPage' : route === '/over-ons/' ? 'AboutPage' : 'WebPage', '@id': `${canonical}#webpage`, name: title, description, url: canonical, inLanguage: 'nl-NL', isPartOf: { '@id': `${siteOrigin}/#website` }, about: route === '/over-ons/' ? { '@id': `${siteOrigin}/#organization` } : undefined })

          if (route === '/hielpijn-kind/') {
            graph.push({
              '@type': 'FAQPage',
              '@id': `${canonical}#faq`,
              mainEntity: [
                ['Wat te doen bij hielpijn van mijn kind?', 'Bij hielpijn bij een kind, vaak overbelasting of klachten die kunnen passen bij de Ziekte van Sever, kan het helpen om de belasting tijdelijk te verminderen en de hiel te ontlasten. Demping en ondersteuning in de schoen kunnen helpen de impact tijdens lopen, rennen en springen te beperken.'],
                ['Wat is de ziekte van Sever?', 'De Ziekte van Sever, ook morbus Sever of calcaneale apofysitis genoemd, is irritatie rond de groeizone van de hiel. De klacht komt vooral voor bij actieve kinderen in de groei en kan worden versterkt door herhaald rennen, springen en sporten op harde ondergronden.'],
                ['Kan mijn kind blijven sporten met hielpijn?', 'Dat hangt af van de ernst en oorzaak van de klacht. Pas de sportbelasting aan wanneer pijn tijdens of na het sporten toeneemt. Bij aanhoudende, hevige, nachtelijke of onverklaarbare pijn is beoordeling door een zorgprofessional verstandig.'],
                ['Hoe helpen ZOL-inlegzolen bij hielpijn?', 'ZOL-inlegzolen combineren gerichte demping, een stevige hielkuip en ondersteuning van hiel en achtervoet. Ze zijn ontworpen als ondersteunend comfortproduct voor sportende kinderen en passen door het 3/4-ontwerp in veel sportschoenen.'],
                ['Welke inlegzolen helpen bij hielpijn bij kinderen?', 'Bij hielpijn bij kinderen werken inlegzolen met demping onder de hiel en een stevige hielkuip het prettigst. Een 3/4 sportzool past bovendien in voetbal-, hockey- en andere sportschoenen. ZOL-inlegzolen zijn speciaal voor deze sportende kinderen ontwikkeld, in maat 34/35 tot en met 42/43.'],
                ['Waarom kiezen voor ZOL in plaats van een podotherapeut?', 'ZOL is speciaal ontwikkeld voor sportende kinderen met hielpijn en is direct thuis te bestellen. Je hoeft geen intake, aanmeting of meerdere afspraken te plannen en je betaalt geen maatwerktraject dat kan oplopen tot ongeveer €300 of meer. Door het 3/4-ontwerp past ZOL in veel sportschoenen en hoeft de zool niet automatisch ieder groeijaar vervangen te worden. Bij hevige, aanhoudende of onduidelijke klachten blijft een bezoek aan een huisarts of podotherapeut verstandig.'],
                ['Waarom kosten ZOL-inlegzolen €99,95?', 'ZOL is een podologische inlegzool, gebaseerd op het ontwerp van registerpodoloog Marco-Paul Breijer. Zo krijg je die podologische kennis zonder dat je eerst op consult hoeft. We gebruiken duurzame materialen van hoge kwaliteit, zodat de zolen intensief sporten aankunnen en lang meegaan. Vergeleken met een individueel maatwerktraject ben je daarmee een stuk voordeliger uit.'],
              ].map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
            })
          }

          if (route !== '/') {
            const items = [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` }]
            if (route.startsWith('/kennisbank/')) items.push({ '@type': 'ListItem', position: 2, name: 'Kennisbank', item: `${siteOrigin}/kennisbank/` })
            if (!isKnowledgeIndex) items.push({ '@type': 'ListItem', position: items.length + 1, name: shortTitle, item: canonical })
            graph.push({ '@type': 'BreadcrumbList', '@id': `${canonical}#breadcrumb`, itemListElement: items })
          }
          const structuredData = { '@context': 'https://schema.org', '@graph': graph }
          additions.push(`<script type="application/ld+json">${JSON.stringify(structuredData).replaceAll('<', '\\u003c')}</script>`)
        }
        let optimizedHtml = html.replace(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi, (tag, source) => {
          const dimensions = imageDimensions.get(source)
          if (!dimensions) return tag
          let result = tag
          if (!/\bwidth=["']/i.test(result)) result = result.replace(/\s*\/?>$/, ` width="${dimensions[0]}"$&`)
          if (!/\bheight=["']/i.test(result)) result = result.replace(/\s*\/?>$/, ` height="${dimensions[1]}"$&`)
          if (!/\bdecoding=["']/i.test(result)) result = result.replace(/\s*\/?>$/, ' decoding="async"$&')
          return result
        })
        if (!noIndex) optimizedHtml = optimizedHtml
          .replace(/\s*<link\b[^>]*href=["']https:\/\/fonts\.googleapis\.com[^>]*>\s*/gi, '\n')
          .replace(/\s*<link\b[^>]*href=["']https:\/\/fonts\.gstatic\.com[^>]*>\s*/gi, '\n')
        // Cloudflare Email Obfuscation rewrites mailto links to /cdn-cgi/l/email-protection, which crawlers report as a broken 404.
        optimizedHtml = optimizedHtml.replace(/(<body\b[^>]*>)/i, '$1<!--email_off-->').replace(/<\/body>/i, '<!--/email_off--></body>')
        return optimizedHtml.replace(/<\/head>/i, `  ${additions.join('\n    ')}\n  </head>`)
      },
    },
  }
}

export default defineConfig({
  plugins: [chromePlugin(), seoPlugin()],
  build: {
    target: 'safari13',
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        product: resolve(import.meta.dirname, 'product/index.html'),
        contact: resolve(import.meta.dirname, 'contact/index.html'),
        kennismaking: resolve(import.meta.dirname, 'kennismaking/index.html'),
        about: resolve(import.meta.dirname, 'over-ons/index.html'),
        partnerMap: resolve(import.meta.dirname, 'onze-partners/index.html'),
        founderStory: resolve(import.meta.dirname, 'founder-story/index.html'),
        knowledge: resolve(import.meta.dirname, 'kennisbank/index.html'),
        sever: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever/index.html'),
        heelPainChildren: resolve(import.meta.dirname, 'kennisbank/hielpijn-bij-kinderen/index.html'),
        heelPainSports: resolve(import.meta.dirname, 'kennisbank/hielpijn-tijdens-sporten/index.html'),
        severHockey: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-hockey/index.html'),
        severFootball: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-voetbal/index.html'),
        growingHeelPain: resolve(import.meta.dirname, 'kennisbank/groeipijn-in-de-hiel/index.html'),
        heelPainAfterSports: resolve(import.meta.dirname, 'kennisbank/kind-pijn-aan-hiel-na-sporten/index.html'),
        severSportsShoes: resolve(import.meta.dirname, 'kennisbank/sportschoenen-bij-ziekte-van-sever/index.html'),
        sportsWithSever: resolve(import.meta.dirname, 'kennisbank/sporten-met-ziekte-van-sever/index.html'),
        severExercises: resolve(import.meta.dirname, 'kennisbank/oefeningen-bij-ziekte-van-sever/index.html'),
        childInsoles: resolve(import.meta.dirname, 'kennisbank/inlegzolen-voor-kinderen/index.html'),
        severInsoles: resolve(import.meta.dirname, 'kennisbank/inlegzolen-bij-ziekte-van-sever/index.html'),
        footTypes: resolve(import.meta.dirname, 'kennisbank/voettypes-en-enkelstanden/index.html'),
        heelSpurChildren: resolve(import.meta.dirname, 'kennisbank/hielspoor-bij-kinderen/index.html'),
        severTreatment: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-behandeling/index.html'),
        severRecognise: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-herkennen/index.html'),
        heelCushionChildren: resolve(import.meta.dirname, 'kennisbank/hielkussen-voor-kinderen/index.html'),
        archSupportsChildren: resolve(import.meta.dirname, 'kennisbank/steunzolen-voor-kinderen/index.html'),
        severTaping: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-tapen/index.html'),
        achillesChildren: resolve(import.meta.dirname, 'kennisbank/achillespees-pijn-bij-kinderen/index.html'),
        heelPainByAge: resolve(import.meta.dirname, 'kennisbank/hielpijn-kind-per-leeftijd/index.html'),
        growingFootPain: resolve(import.meta.dirname, 'kennisbank/groeipijn-in-de-voet/index.html'),
        severGymnastics: resolve(import.meta.dirname, 'kennisbank/ziekte-van-sever-turnen/index.html'),
        checkout: resolve(import.meta.dirname, 'checkout/index.html'),
        privacy: resolve(import.meta.dirname, 'privacy/index.html'),
        terms: resolve(import.meta.dirname, 'algemene-voorwaarden/index.html'),
        unsubscribe: resolve(import.meta.dirname, 'uitschrijven/index.html'),
        measurement: resolve(import.meta.dirname, 'meting/index.html'),
        campaignHeelPain: resolve(import.meta.dirname, 'hielpijn-kind-sport/index.html'),
        heelPainChild: resolve(import.meta.dirname, 'hielpijn-kind/index.html'),
        ideas: resolve(import.meta.dirname, 'ideeen/index.html'),
        ideasLive: resolve(import.meta.dirname, 'ideeen/live/index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
        adminAlias: resolve(import.meta.dirname, 'zolsolutions/admin/index.html'),
      },
    },
  },
})
