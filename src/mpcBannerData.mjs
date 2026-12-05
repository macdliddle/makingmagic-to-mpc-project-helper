const MAX_BANNERS = 6
const MAX_BANNER_IMAGES = 8
const ALLOWED_IMAGE_HOSTS = new Set([
  'api.makingmagic.ca',
  'makingmagic.ca',
  'www.makingmagic.ca',
  'res.cloudinary.com',
])

function safeImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const url = new URL(value.trim(), 'https://www.makingmagic.ca')
    if (url.protocol === 'http:' && ALLOWED_IMAGE_HOSTS.has(url.hostname)) url.protocol = 'https:'
    if (url.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(url.hostname)) return undefined
    if (url.hostname === 'res.cloudinary.com') {
      const uploadIndex = url.href.indexOf('/upload/')
      if (uploadIndex >= 0) {
        const transformStart = uploadIndex + '/upload/'.length
        const remainder = url.href.slice(transformStart)
        const nextSegment = remainder.split('/')[0] ?? ''
        const alreadyTransformed = nextSegment.includes(',') || nextSegment.includes(':') || /^[a-z]{1,3}_(?:auto|\d)/iu.test(nextSegment)
        if (!alreadyTransformed) return `${url.href.slice(0, transformStart)}f_auto,q_auto:best,h_1000/${remainder}`
      }
    }
    return url.href
  } catch {
    return undefined
  }
}

function safeLinkUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value.trim())
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

function clamp(value, minimum, maximum, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(Math.max(number, minimum), maximum) : fallback
}

export function normalizeMpcHomepageBanners(payload) {
  const slots = Array.isArray(payload?.pushedBanner) ? payload.pushedBanner : []
  const banners = slots
    .map((slot, index) => {
      const rawImages = Array.isArray(slot?.imageUrls) && slot.imageUrls.length > 0 ? slot.imageUrls : [slot?.imageUrl]
      const images = rawImages.map(safeImageUrl).filter(Boolean).slice(0, MAX_BANNER_IMAGES)
      const itemSlug = typeof slot?.itemSlug === 'string' ? slot.itemSlug.trim() : ''
      const itemId = typeof slot?.itemId === 'string' ? slot.itemId.trim() : ''
      const couponCode = typeof slot?.couponCode === 'string' ? slot.couponCode.trim().slice(0, 120) : ''
      const linkUrl = safeLinkUrl(slot?.linkUrl)
      const inferredType = (itemSlug || itemId) ? 'item' : linkUrl ? 'url' : couponCode ? 'coupon' : 'none'
      const requestedType = ['item', 'url', 'coupon', 'none', 'modal'].includes(slot?.linkType) ? slot.linkType : inferredType
      const linkType = (requestedType === 'url' && !linkUrl) || (requestedType === 'coupon' && !couponCode) || (requestedType === 'item' && !(itemSlug || itemId)) ? 'none' : requestedType
      return {
        id: (typeof slot?.id === 'string' && slot.id.trim() ? slot.id.trim() : typeof slot?.name === 'string' && slot.name.trim() ? slot.name.trim() : typeof slot?.title === 'string' && slot.title.trim() ? slot.title.trim() : `Banner ${index + 1}`).slice(0, 200),
        siteIndex: index,
        name: typeof slot?.name === 'string' ? slot.name.trim().slice(0, 200) : '',
        title: typeof slot?.title === 'string' ? slot.title.trim().slice(0, 200) : '',
        subtitle: typeof slot?.subtitle === 'string' ? slot.subtitle.trim().slice(0, 240) : '',
        description: typeof slot?.description === 'string' ? slot.description.trim().slice(0, 1000) : '',
        titleVisible: slot?.titleVisible !== false,
        subtitleVisible: slot?.subtitleVisible !== false,
        titleFontSizePx: clamp(slot?.titleFontSizePx, 8, 72, 16),
        subtitleFontSizePx: clamp(slot?.subtitleFontSizePx, 8, 48, 14),
        titleXOffsetPx: clamp(slot?.titleXOffsetPx, -2000, 2000, 0),
        titleYOffsetPx: clamp(slot?.titleYOffsetPx, -2000, 2000, 0),
        subtitleXOffsetPx: clamp(slot?.subtitleXOffsetPx, -2000, 2000, 0),
        subtitleYOffsetPx: clamp(slot?.subtitleYOffsetPx, -2000, 2000, 0),
        imageUrls: images,
        imageUrl: images[0],
        durationSeconds: clamp(slot?.durationSeconds, 3, 20, clamp(payload?.bannerCycleDuration, 3, 20, 6)),
        linkType,
        visible: Boolean(images[0]) && slot?.visible !== false,
      }
    })
    .filter(slot => payload?.extensionBannerEnabled !== false && slot.visible && slot.imageUrl)
    .slice(0, MAX_BANNERS)

  const banner = payload?.banner && typeof payload.banner === 'object' ? payload.banner : {}
  const homepage = payload?.homepage && typeof payload.homepage === 'object' ? payload.homepage : {}

  return {
    banners,
    settings: {
      imageMode: banner.bannerImageMode === 'contain' ? 'contain' : 'cover',
      showTextOverlay: banner.bannerTextOverlay !== false,
      fade: homepage.bannerFadeAnimation !== false,
      fadeDurationMs: clamp(banner.bannerAutoScrollSpeed, 100, 10000, 700),
      height: clamp(banner.bannerHeight, 160, 720, 320),
      cycleDurationSeconds: clamp(payload?.bannerCycleDuration, 3, 20, 6),
    },
  }
}

