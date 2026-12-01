import { useEffect, useRef, useState } from 'react'
import Stack from 'react-bootstrap/esm/Stack'
import { Card, CardSide } from '../types/card'
import { Site, Unit } from '../types/mpc'
import CardCount from './CardCount'
import ImageList from './ImageList'
import ImageTabToolbar from './ImageTabToolbar'
import { ModalContext, useModal } from './util'
import { decodePngDataUrl, type ExternalMpcProjectOutcome, type ExternalMpcPrintRequest } from '../bridgeProtocol.mjs'

type ExternalCards = { requestId: string; name: string; cards: Card[] }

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
  externalRequest?: Omit<ExternalMpcPrintRequest, 'type'> & { type: 'open-project-settings' }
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
        const sourceCards = externalRequest.cards ?? [{ name: externalRequest.name, count: externalRequest.count, frontDataUrl: externalRequest.frontDataUrl, backDataUrl: externalRequest.backDataUrl }]
        const nextCards: Card[] = []
        const nextFiles: CardSide[] = []
        for (const [index, source] of sourceCards.entries()) {
          const slug = source.name.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48) || `card-${index + 1}`
          const front = await imageSide(source.frontDataUrl, `${slug}-front.png`)
          const back = source.backDataUrl ? await imageSide(source.backDataUrl, `${slug}-back.png`) : undefined
          nextCards.push({ id: `${externalRequest.requestId}-${index}`, front, back, count: source.count })
          nextFiles.push(front, ...(back ? [back] : []))
        }
        setFiles(nextFiles)
        setCards(nextCards)
        setExternalCards({ requestId: externalRequest.requestId, name: externalRequest.name, cards: nextCards })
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
