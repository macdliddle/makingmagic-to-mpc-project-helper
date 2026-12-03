const CHANNEL = 'mcc-card-editor-mpc-bridge-v1'
const ROOT_ID = 'makingmagic-mpc-loading-overlay'
const completedRequests = new Set<string>()
let activeRequestId: string | undefined
let documentRootObserver: MutationObserver | undefined
let overlayHost: HTMLDivElement | undefined

function attachHost(host: HTMLDivElement) {
  if (document.documentElement) {
    document.documentElement.appendChild(host)
    documentRootObserver?.disconnect()
    documentRootObserver = undefined
    return
  }
  if (documentRootObserver) return
  documentRootObserver = new MutationObserver(() => {
    if (!document.documentElement) return
    document.documentElement.appendChild(host)
    documentRootObserver?.disconnect()
    documentRootObserver = undefined
  })
  documentRootObserver.observe(document, { childList: true, subtree: true })
}

function showLoading(requestId: string) {
  if (!requestId || completedRequests.has(requestId)) return
  activeRequestId = requestId
  let host = overlayHost ?? document.getElementById(ROOT_ID) as HTMLDivElement | null
  if (!host) {
    host = document.createElement('div')
    host.id = ROOT_ID
    attachHost(host)
  }
  overlayHost = host
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  shadow.replaceChildren()
  const stylesheet = document.createElement('link')
  stylesheet.rel = 'stylesheet'
  stylesheet.href = chrome.runtime.getURL('mpc-loading.css')
  const notice = document.createElement('div')
  notice.className = 'notice'
  notice.setAttribute('role', 'status')
  notice.setAttribute('aria-live', 'polite')
  const spinner = document.createElement('i')
  spinner.className = 'spinner'
  spinner.setAttribute('aria-hidden', 'true')
  const message = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = 'MakingMagic.ca Project'
  const detail = document.createElement('span')
  detail.textContent = 'Opening MPC and preparing your selected cards…'
  message.append(title, detail)
  notice.append(spinner, message)
  shadow.append(stylesheet, notice)
}

function hideLoading(requestId?: string) {
  if (requestId) completedRequests.add(requestId)
  if (requestId && activeRequestId && requestId !== activeRequestId) return
  documentRootObserver?.disconnect()
  documentRootObserver = undefined
  overlayHost?.remove()
  overlayHost = undefined
  activeRequestId = undefined
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.channel !== CHANNEL) return
  if (message.type === 'show-project-loading' && typeof message.requestId === 'string') {
    showLoading(message.requestId)
    sendResponse({ visible: activeRequestId === message.requestId })
    return
  }
  if ((message.type === 'open-project-settings' || message.type === 'cancel-mpc-project' || message.type === 'dismiss-project-loading')
    && typeof message.requestId === 'string') hideLoading(message.requestId)
})

void chrome.runtime.sendMessage({ channel: CHANNEL, type: 'mpc-page-loading-ready' }).then(response => {
  if (response?.active === true && typeof response.requestId === 'string') showLoading(response.requestId)
}).catch(() => undefined)
