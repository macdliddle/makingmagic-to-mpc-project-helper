export interface MpcHomepageBanner {
  id: string
  siteIndex: number
  name: string
  title: string
  subtitle: string
  description: string
  imageUrls: string[]
  imageUrl: string
  durationSeconds: number
  linkType: 'item' | 'url' | 'coupon' | 'none'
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

