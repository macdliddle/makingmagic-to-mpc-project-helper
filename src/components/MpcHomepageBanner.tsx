import { useEffect, useRef, useState } from 'react'
import { MPC_BRIDGE_MESSAGE } from '../bridgeProtocol.mjs'
import type { MpcHomepageBanner as Banner, MpcHomepageBannerSettings as BannerSettings } from '../mpcBannerData.mjs'

interface BannerResponse {
  banners?: Banner[]
  settings?: BannerSettings | null
}

const defaultSettings: BannerSettings = {
  imageMode: 'cover',
  showTextOverlay: true,
  fade: true,
  fadeDurationMs: 700,
  height: 320,
  cycleDurationSeconds: 6,
}
const REFRESH_MS = 15_000

const MpcHomepageBanner = () => {
  const [response, setResponse] = useState<BannerResponse>()
  const [activeIndex, setActiveIndex] = useState(0)
  const activeBannerId = useRef<string | undefined>(undefined)
  const banners = response?.banners ?? []
  const settings = response?.settings ?? defaultSettings
  const activeBanner = banners[activeIndex]

  useEffect(() => { activeBannerId.current = banners[activeIndex]?.id }, [activeIndex, banners])

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const result = await chrome.runtime.sendMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'mpc-homepage-banners' }) as BannerResponse
        if (active && result) {
          const nextIndex = activeBannerId.current ? result.banners?.findIndex(banner => banner.id === activeBannerId.current) ?? -1 : -1
          if (nextIndex >= 0) setActiveIndex(nextIndex)
          else setActiveIndex(index => Math.min(index, Math.max(0, (result.banners?.length ?? 1) - 1)))
          setResponse(result)
        }
      } catch {
        // Keep the last successful response while the public settings endpoint is unavailable.
        if (active) setResponse(previous => previous ?? { banners: [] })
      }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, REFRESH_MS)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const durationSeconds = Math.min(Math.max(activeBanner?.durationSeconds ?? settings.cycleDurationSeconds, 3), 20)

  useEffect(() => {
    if (banners.length <= 1) return
    const timer = window.setTimeout(() => setActiveIndex(index => (index + 1) % banners.length), durationSeconds * 1000)
    return () => window.clearTimeout(timer)
  }, [activeIndex, banners.length, durationSeconds])

  const step = (delta: number) => setActiveIndex(index => (index + delta + banners.length) % banners.length)
  const select = (index: number) => setActiveIndex((index % banners.length + banners.length) % banners.length)
  const openSiteBanner = (banner: Banner) => {
    if (banner.linkType === 'none') return
    void chrome.runtime.sendMessage({
      channel: MPC_BRIDGE_MESSAGE,
      type: 'mpc-open-makingmagic-banner',
      bannerKey: banner.id,
      bannerIndex: banner.siteIndex,
    })
  }

  if (!response) return <div className='mpc-home-banner mpc-home-banner--loading' role='status'>Loading MakingMagic banner…</div>
  if (!activeBanner) return null

  return <section
    className='mpc-home-banner'
    aria-label='MakingMagic homepage banner carousel'
    style={{ height: `clamp(100px, 18vh, ${Math.min(settings.height, 190)}px)` }}
  >
    <div className='mpc-home-banner__slides'>
      {banners.map((banner, index) => {
        const title = banner.titleVisible ? banner.title : ''
        const subtitle = banner.subtitleVisible ? banner.subtitle || (banner.linkType === 'coupon'
          ? 'Tap to reveal the coupon'
          : banner.linkType === 'url'
            ? 'Tap to learn more'
            : banner.linkType === 'item' ? 'Tap to open details' : '') : ''
        return <div
          key={`${banner.id}-${banner.siteIndex}`}
          className={`mpc-home-banner__slide${index === activeIndex ? ' mpc-home-banner__slide--active' : settings.fade ? ' mpc-home-banner__slide--inactive' : ' mpc-home-banner__slide--hidden'}`}
          style={settings.fade ? { transitionDuration: `${settings.fadeDurationMs}ms` } : undefined}
          aria-hidden={index !== activeIndex}
        >
          {banner.linkType !== 'none'
            ? <button type='button' className='mpc-home-banner__click-target' aria-label={`Open ${title || 'MakingMagic banner'} on MakingMagic.ca`} onClick={() => openSiteBanner(banner)} />
            : null}
          <img
            className={`mpc-home-banner__image${settings.imageMode === 'contain' ? ' mpc-home-banner__image--contain' : ''}`}
            src={banner.imageUrl}
            alt=''
          />
          {settings.showTextOverlay && (title || subtitle) && <div className='mpc-home-banner__overlay'>
            {title && <p className='mpc-home-banner__title' style={{ fontSize: `${banner.titleFontSizePx}px`, transform: `translate(${banner.titleXOffsetPx}px, ${banner.titleYOffsetPx}px)` }}>{title}</p>}
            {subtitle && <p className='mpc-home-banner__subtitle' style={{ fontSize: `${banner.subtitleFontSizePx}px`, transform: `translate(${banner.subtitleXOffsetPx}px, ${banner.subtitleYOffsetPx}px)` }}>{subtitle}</p>}
          </div>}
        </div>
      })}
    </div>
    {banners.length > 1 && <>
      <button type='button' className='mpc-home-banner__navigation mpc-home-banner__navigation--previous' aria-label='Previous banner' onClick={() => step(-1)}>‹</button>
      <button type='button' className='mpc-home-banner__navigation mpc-home-banner__navigation--next' aria-label='Next banner' onClick={() => step(1)}>›</button>
      <div className='mpc-home-banner__dots' aria-label={`Banner ${activeIndex + 1} of ${banners.length}`}>
        {banners.map((banner, index) => <button
          key={`${banner.id}-${banner.siteIndex}`}
          type='button'
          className='mpc-home-banner__dot'
          aria-label={`Show banner ${index + 1}`}
          aria-current={index === activeIndex}
          onClick={() => select(index)}
        />)}
      </div>
    </>}
  </section>
}

export default MpcHomepageBanner
