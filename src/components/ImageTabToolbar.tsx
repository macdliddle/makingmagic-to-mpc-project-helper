import { CardSettings, CompressedImageData, Settings, UploadedImage, analysisImage, compressImageData, createAutoSplitProject, uploadImage } from 'mpc_api'
import { useContext, useEffect, useState } from 'react'
import { CardImage } from 'react-bootstrap-icons'
import Button from 'react-bootstrap/esm/Button'
import Stack from 'react-bootstrap/esm/Stack'
import { v4 as uuid } from 'uuid'
import { Card, CardFaces } from '../types/card'
import { Site, Unit } from '../types/mpc'
import CardPreviewModal from './CardPreviewModal'
import ErrorModal from './ErrorModal'
import ImageSettingsModal from './ImageSettingsModal'
import ProgressModal from './ProgressModal'
import SuccessModal from './SuccessModal'
import { ModalContext } from './util'
import type { ExternalMpcProjectOutcome } from '../bridgeProtocol.mjs'
import type { Card as MpcCard } from '../types/card'

interface ExternalCards {
  requestId: string
  name: string
  cards: MpcCard[]
  resumePhase?: 'review' | 'uploading' | 'uncertain'
  resumeSettings?: Settings
}

interface SubmissionControllerProps {
  site: Site
  externalCards?: ExternalCards
  showConfiguration: boolean
  onConfigurationClosed: () => void
  onExternalResult: (requestId: string, result: ExternalMpcProjectOutcome) => void
  onExternalUploadStarted: (requestId: string, settings: Settings, retryConfirmed: boolean) => Promise<boolean>
}

const ExternalProjectSubmissionController = ({ site, externalCards, showConfiguration, onConfigurationClosed, onExternalResult, onExternalUploadStarted }: SubmissionControllerProps) => {
  const [_, setModal, clearModal] = useContext(ModalContext)

  const uploadCards = async (settings: CardSettings, selectedCards: Card[]) => {
    const maxValue = selectedCards.reduce<Set<File>>((set, card) => {
      if (card.front) set.add(card.front.file)
      if (card.back) set.add(card.back.file)
      return set
    }, new Set()).size
    const key = uuid()
    setModal(<ProgressModal key={key} title='Uploading...' value={0} maxValue={maxValue} onClose={clearModal} />)

    const files = new Map<string, CompressedImageData>()
    const data: UploadedImage[] = []
    for (const card of selectedCards) {
      const cardData: UploadedImage = { count: card.count }
      for (const side of CardFaces) {
        const cardSide = card[side]
        if (!cardSide) continue
        const id = `${cardSide.id}-${side}`
        if (files.has(id)) {
          cardData[side] = files.get(id)
        } else {
          setModal(previous => previous?.key === key
            ? <ProgressModal key={key} title='Uploading...' value={files.size} maxValue={maxValue} currentFileName={cardSide.file.name} onClose={clearModal} />
            : previous)
          const uploadedImage = await uploadImage(settings, side, cardSide.file)
          const analysedImage = await analysisImage(settings, side, 0, uploadedImage)
          const compressedImageData = { Name: cardSide.file.name, ...compressImageData(analysedImage, uploadedImage) }
          cardData[side] = compressedImageData
          files.set(id, compressedImageData)
          setModal(previous => previous?.key === key
            ? <ProgressModal key={key} title='Uploading...' value={files.size} maxValue={maxValue} currentFileName={cardSide.file.name} onClose={clearModal} />
            : previous)
        }
      }
      data.push(cardData)
    }
    return data
  }

  const onProjectUpload = async (settings: Settings, selectedCards: Card[], retryConfirmed = false) => {
    try {
      const request = externalCards
      if (!request) throw new Error('The Card Editor project request is no longer available.')
      if (!await onExternalUploadStarted(request.requestId, settings, retryConfirmed)) {
        throw new Error('The project request could not be safely saved before upload. No MPC upload was started.')
      }
      const data = await uploadCards(settings, selectedCards)
      const projects = [{
        id: uuid(), name: settings.name ?? '', code: settings.unit,
        unit: site.unitList.find(entry => entry.code === settings.unit)!,
        cards: data.map(card => ({ id: uuid(), ...card })),
      }]
      const urls = await createAutoSplitProject({ ...settings, name: undefined }, data)
      onExternalResult(request.requestId, { type: 'complete', urls })
      setModal(<SuccessModal message='Your images were successfully uploaded' projects={projects} urls={urls} onClose={clearModal} />)
    } catch (error) {
      console.log(error)
      if (externalCards) onExternalResult(externalCards.requestId, { type: 'failed', error: 'MPC could not finish creating the project. Review the helper error and retry.' })
      setModal(<ErrorModal error={error} onClose={clearModal} />)
    }
  }

  useEffect(() => {
    if (!externalCards || !showConfiguration) return
    setModal(<ImageSettingsModal
      site={site}
      cards={externalCards.cards}
      initialUploadProject
      initialProjectName={externalCards.name}
      initialSettings={externalCards.resumeSettings}
      resumeUncertain={externalCards.resumePhase === 'uploading' || externalCards.resumePhase === 'uncertain'}
      projectOnly
      onCardUpload={() => undefined}
      onProjectUpload={onProjectUpload}
      onClose={() => { onConfigurationClosed(); onExternalResult(externalCards.requestId, { type: 'cancelled' }); clearModal() }}
    />)
  }, [externalCards, showConfiguration])

  return null
}

interface ImageTabToolbarProps {
  site: Site
  cards: Card[]
  unit?: Unit
  cardCount: number
  externalCards?: ExternalCards
  onExternalResult: (requestId: string, result: ExternalMpcProjectOutcome) => void
  onExternalUploadStarted: (requestId: string, settings: Settings, retryConfirmed: boolean) => Promise<boolean>
}

const ImageTabToolbar = ({ site, cards, unit, cardCount, externalCards, onExternalResult, onExternalUploadStarted }: ImageTabToolbarProps) => {
  const [_, setModal, clearModal] = useContext(ModalContext)
  const [configurationRequestId, setConfigurationRequestId] = useState<string>()
  useEffect(() => { setConfigurationRequestId(undefined) }, [externalCards?.requestId])
  const onPreview = () => setModal(<CardPreviewModal unit={unit} site={site} cards={cards} onClose={clearModal} />)

  return <>
    <Stack direction='horizontal' gap={2} className='makingmagic-to-mpc-project-helper-header-actions'>
      <output className='form-control makingmagic-to-mpc-project-helper-card-count' aria-label='Card count'>{cardCount} cards</output>
      <Button className='makingmagic-to-mpc-project-helper-submit' variant='primary' onClick={() => externalCards && setConfigurationRequestId(externalCards.requestId)} disabled={!externalCards || cards.length === 0}>Submit Project</Button>
      <Button variant='outline-primary' onClick={onPreview} disabled={cards.length === 0}><CardImage /> Preview</Button>
    </Stack>
    <ExternalProjectSubmissionController site={site} externalCards={externalCards} showConfiguration={Boolean(externalCards && configurationRequestId === externalCards.requestId)} onConfigurationClosed={() => setConfigurationRequestId(undefined)} onExternalResult={onExternalResult} onExternalUploadStarted={onExternalUploadStarted} />
  </>
}

export default ImageTabToolbar
