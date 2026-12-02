import { useEffect, useRef, useState } from 'react'
import Stack from 'react-bootstrap/esm/Stack'
import { Card, CardSide } from '../types/card'
import { Site, Unit } from '../types/mpc'
import type { Settings } from 'mpc_api'
import CardCount from './CardCount'
import ImageList from './ImageList'
import ImageTabToolbar from './ImageTabToolbar'
import { ModalContext, useModal } from './util'
import { decodePngDataUrl, MPC_BRIDGE_MESSAGE, type ExternalMpcProjectOutcome, type ExternalMpcPrintRequest } from '../bridgeProtocol.mjs'

type ExternalCards = { requestId: string; name: string; cards: Card[]; resumePhase?: 'review' | 'uploading' | 'uncertain'; resumeSettings?: Settings }

async function imageSide(dataUrl: string, filename: string): Promise<CardSide> {
  const bytes = decodePngDataUrl(dataUrl)
  const imageBuffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(imageBuffer).set(bytes)
  const file = new File([imageBuffer], filename, { type: 'image/png' })
  const bitmap = await createImageBitmap(file)
  try {
    if (!bitmap.width || !bitmap.height) throw new Error('The supplied card image has invalid dimensions.')
    return { id: crypto.randomUUID(), file, info: { width: bitmap.width, height: bitmap.height } }
  } finally { bitmap.close() }
}

interface ImageTabProps {
  site: Site
  externalRequest?: Omit<ExternalMpcPrintRequest, 'type'> & {
    type: 'open-project-settings'
    resumePhase?: 'review' | 'uploading' | 'uncertain'
    resumeSettings?: Record<string, unknown>
  }
  onExternalResult: (requestId: string, result: ExternalMpcProjectOutcome) => void
}

const ImageTab = ({ site, externalRequest, onExternalResult }: ImageTabProps) => {
  const [unit, setUnit] = useState<Unit>()
  const [files, setFiles] = useState<CardSide[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [modal, setModal, clearModal] = useModal()
  const [externalCards, setExternalCards] = useState<ExternalCards>()
  const handledRequestId = useRef<string>()
  const cardCount = cards.reduce((value, card) => value + card.count, 0)

  useEffect(() => {
    if (!externalRequest || handledRequestId.current === externalRequest.requestId) return
    handledRequestId.current = externalRequest.requestId
    void (async () => {
      try {
        const sourceCards = externalRequest.cards ?? [{ name: externalRequest.name, count: externalRequest.count, frontDataUrl: externalRequest.frontDataUrl!, backDataUrl: externalRequest.backDataUrl }]
        const sideCache = new Map<string, CardSide>()
        const nextCards: Card[] = []
        const nextFiles: CardSide[] = []
        const loadAssetSide = async (assetId: string, filename: string) => {
          const cached = sideCache.get(assetId)
          if (cached) return cached
          const response = await chrome.runtime.sendMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'mpc-get-print-asset', requestId: externalRequest.requestId, assetId })
          if (typeof response?.asset !== 'string') throw new Error('The locally stored artwork is unavailable. Reopen the print request from Card Editor.')
          const side = await imageSide(response.asset, filename)
          sideCache.set(assetId, side)
          return side
        }
        for (const [index, source] of sourceCards.entries()) {
          const slug = source.name.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48) || `card-${index + 1}`
          const isAssetReference = 'frontAssetId' in source
          const front = isAssetReference
            ? await loadAssetSide(source.frontAssetId, `${slug}-front.png`)
            : await imageSide(source.frontDataUrl, `${slug}-front.png`)
          const back = isAssetReference
            ? await loadAssetSide(source.backAssetId, `${slug}-back.png`)
            : source.backDataUrl ? await imageSide(source.backDataUrl, `${slug}-back.png`) : undefined
          nextCards.push({ id: `${externalRequest.requestId}-${index}`, front, back, count: source.count })
          nextFiles.push(front, ...(back ? [back] : []))
        }
        setFiles([...new Map(nextFiles.map(file => [file.id, file])).values()])
        setCards(nextCards)
        setExternalCards({
          requestId: externalRequest.requestId,
          name: externalRequest.name,
          cards: nextCards,
          resumePhase: externalRequest.resumePhase,
          resumeSettings: externalRequest.resumeSettings as Settings | undefined,
        })
      } catch {
        onExternalResult(externalRequest.requestId, { type: 'failed', error: 'The Card Editor image could not be decoded. No upload was started.' })
      }
    })()
  }, [externalRequest, onExternalResult, setCards, setFiles])

  return (
    <ModalContext.Provider value={[modal, setModal, clearModal]}>
      <Stack className='d-flex h-100' gap={2}>
        <ImageTabToolbar
          site={site}
          files={files}
          setFiles={setFiles}
          cards={cards}
          setCards={setCards}
          unit={unit}
          setUnit={setUnit}
          externalCards={externalCards}
          onExternalResult={onExternalResult}
          onExternalUploadStarted={async (requestId, settings, retryConfirmed) => {
            const response = await chrome.runtime.sendMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'mpc-upload-started', requestId, settings, retryConfirmed })
            return response?.accepted === true
          }}
        />
        <ImageList
          unit={unit}
          files={files}
          cards={cards}
          setCards={setCards}
        />
        <CardCount count={cardCount} />
        {modal}
      </Stack>
    </ModalContext.Provider>
  )
}

export default ImageTab
