(function () {
  var HOME_PATH_RE = /^\/(?:page\/1\/?)?$/
  var motionObserver = null
  var reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  function isHomePage() {
    return HOME_PATH_RE.test(window.location.pathname)
  }

  function mountHeroMedia(header) {
    if (header.dataset.motionMediaMounted === 'true') return

    var computed = window.getComputedStyle(header)
    var backgroundImage = computed.backgroundImage

    if (!backgroundImage || backgroundImage === 'none') return

    var media = document.createElement('div')
    media.className = 'motion-hero-media'
    media.setAttribute('aria-hidden', 'true')
    media.style.backgroundImage = backgroundImage
    media.style.backgroundPosition = computed.backgroundPosition
    media.style.backgroundRepeat = computed.backgroundRepeat
    media.style.backgroundSize = computed.backgroundSize

    header.insertBefore(media, header.firstChild)
    header.style.backgroundImage = 'none'
    header.dataset.motionMediaMounted = 'true'
  }

  function mountHeroContent(header) {
    if (header.dataset.motionContentMounted === 'true') return

    var siteInfo = header.querySelector('#site-info')
    var title = header.querySelector('#site-title')
    if (!siteInfo || !title) return

    var kicker = document.createElement('div')
    kicker.className = 'motion-hero-kicker'
    kicker.textContent = 'MCU / Linux Kernel / C Networking'
    siteInfo.insertBefore(kicker, title)

    var titleLine = document.createElement('span')
    titleLine.className = 'motion-hero-title-line'
    titleLine.textContent = title.textContent.trim()
    title.textContent = ''
    title.appendChild(titleLine)

    header.dataset.motionContentMounted = 'true'
  }

  function revealCard(card, delay) {
    if (card.classList.contains('is-visible')) return

    card.style.setProperty('--motion-delay', delay + 'ms')
    card.classList.add('is-visible')
    var settleTimer = null

    function settleCard(event) {
      if (event && event.propertyName !== 'transform') return

      window.clearTimeout(settleTimer)
      card.classList.add('is-settled')
      card.style.removeProperty('--motion-delay')
      card.removeEventListener('transitionend', settleCard)
    }

    card.addEventListener('transitionend', settleCard)
    settleTimer = window.setTimeout(settleCard, delay + 760)
  }

  function prepareCards() {
    var cards = Array.prototype.slice.call(
      document.querySelectorAll('#recent-posts .recent-post-item:not(.ads-wrap)')
    )

    cards.forEach(function (card) {
      card.classList.add('motion-card')
    })

    if (reduceMotionQuery.matches || !('IntersectionObserver' in window)) {
      cards.forEach(function (card) {
        card.classList.add('is-visible', 'is-settled')
      })
      return
    }

    motionObserver = new IntersectionObserver(
      function (entries) {
        var revealIndex = 0

        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return

          revealCard(entry.target, revealIndex * 60)
          revealIndex += 1
          motionObserver.unobserve(entry.target)
        })
      },
      {
        root: null,
        rootMargin: '0px 0px -10% 0px',
        threshold: 0.12
      }
    )

    cards.forEach(function (card) {
      motionObserver.observe(card)
    })
  }

  function enterHome() {
    var root = document.documentElement
    var header = document.querySelector('#page-header.full_page')

    if (!header) return

    mountHeroMedia(header)
    mountHeroContent(header)
    prepareCards()
    root.classList.add('home-motion-ready')

    if (reduceMotionQuery.matches) {
      root.classList.add('home-motion-entered')
      return
    }

    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        root.classList.add('home-motion-entered')
      })
    })
  }

  function initPortfolioMotion() {
    if (motionObserver) {
      motionObserver.disconnect()
      motionObserver = null
    }

    document.documentElement.classList.remove(
      'home-motion-ready',
      'home-motion-entered'
    )

    if (!isHomePage()) return
    enterHome()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPortfolioMotion)
  } else {
    initPortfolioMotion()
  }

  document.addEventListener('pjax:complete', initPortfolioMotion)
})()
