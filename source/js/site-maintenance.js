(function () {
  var ABOUT_PATH_RE = /^\/about\/?$/

  function isAboutPage () {
    return ABOUT_PATH_RE.test(window.location.pathname)
  }

  function createTextElement (tag, className, text) {
    var element = document.createElement(tag)
    if (className) element.className = className
    element.textContent = text || ''
    return element
  }

  function renderMaintenanceCard (info) {
    var container = document.querySelector('#page')
    if (!container || document.querySelector('.x-maintenance-card')) return

    var card = document.createElement('section')
    card.className = 'x-maintenance-card'
    card.setAttribute('aria-label', '网站维护信息')

    var main = document.createElement('div')
    main.className = 'x-maintenance-card__main'

    main.appendChild(createTextElement('span', 'x-maintenance-card__label', 'Site Maintenance'))
    main.appendChild(createTextElement('strong', '', '最近维护日期'))

    var time = createTextElement('time', '', info.displayDate || info.isoDate || '未知')
    if (info.isoDate) time.setAttribute('datetime', info.isoDate)
    main.appendChild(time)

    var meta = document.createElement('div')
    meta.className = 'x-maintenance-card__meta'
    meta.appendChild(createTextElement('span', '', '来源：' + (info.ref || 'HEAD')))
    meta.appendChild(createTextElement('span', '', '提交：' + (info.hash || '未知')))
    meta.appendChild(createTextElement('span', '', info.subject || '暂无提交说明'))

    card.appendChild(main)
    card.appendChild(meta)
    container.appendChild(card)
  }

  function initMaintenanceCard () {
    if (!isAboutPage()) return

    fetch('/site-maintenance.json', { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status)
        return response.json()
      })
      .then(renderMaintenanceCard)
      .catch(function (error) {
        console.warn('[site-maintenance] failed to load maintenance info', error)
      })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMaintenanceCard)
  } else {
    initMaintenanceCard()
  }
})()
