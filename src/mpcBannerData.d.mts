export interface MpcHomepageBanner {
  id: string
  siteIndex: number
  name: string
  title: string
  subtitle: string
  description: string
  titleVisible: boolean
  subtitleVisible: boolean
  titleFontSizePx: number
  subtitleFontSizePx: number
  titleXOffsetPx: number
  titleYOffsetPx: number
  subtitleXOffsetPx: number
  subtitleYOffsetPx: number
  imageUrls: string[]
  imageUrl: string
  durationSeconds: number
  linkType: 'item' | 'url' | 'coupon' | 'none' | 'modal'
  visible: boolean
}

export interface MpcHomepageBannerSettings {
  imageMode: 'cover' | 'contain'
  showTextOverlay: boolean
  fade: boolean
  fadeDurationMs: number
  height: number
  cycleDurationSeconds: number
}

export function normalizeMpcHomepageBanners(payload: unknown): {
  banners: MpcHomepageBanner[]
  settings: MpcHomepageBannerSettings
}

