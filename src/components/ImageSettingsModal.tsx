import { CardSettings, Settings } from 'mpc_api'
import React, { useEffect, useState } from 'react'
import Alert from 'react-bootstrap/esm/Alert'
import Button from 'react-bootstrap/esm/Button'
import Form from 'react-bootstrap/esm/Form'
import Modal from 'react-bootstrap/esm/Modal'
import { Card } from '../types/card'
import { CardStock, Finish, Packaging, PrintType, Site, Unit } from '../types/mpc'
import ottoLogo from '../assets/MakingMagic-Otto.svg'
import { DEFAULT_MPC_CARD_STOCK_CODE, resolveDefaultCardStock } from '../defaultCardStock.mjs'


interface ImageSettingsModalProps {
  site: Site
  unit?: Unit
  cards: Card[]
  onCardUpload: (name: string, settings: CardSettings, cards: Card[]) => void
  onProjectUpload: (settings: Settings, cards: Card[], retryConfirmed?: boolean) => void
  onClose: () => void
  initialUploadProject?: boolean
  initialProjectName?: string
  initialSettings?: Settings
  resumeUncertain?: boolean
  projectOnly?: boolean
}

const ImageSettingsModal = ({ site, unit: initialUnit, cards, onCardUpload, onProjectUpload, onClose, initialUploadProject = false, initialProjectName = '', initialSettings, resumeUncertain = false, projectOnly = false }: ImageSettingsModalProps) => {
  const restoredUnit = initialSettings?.unit ? site.unitList.find(it => it.code === initialSettings.unit) : undefined
  const recommendedUnit = site.unitList.find(it => it.code === 'C380050185D1C1AF') ?? site.unitList[0]
  const initialUnitValue = restoredUnit ?? (projectOnly ? recommendedUnit : initialUnit ?? recommendedUnit)
  const restoredStock = initialSettings?.cardStock
    ? site.cardStockListByUnit(initialUnitValue).find(it => it.code === initialSettings.cardStock)
    : undefined
  const initialStock = restoredStock ?? resolveDefaultCardStock(site.cardStockListByUnit(initialUnitValue))
  const initialPrintTypes = initialUnitValue && initialStock ? site.printTypeListByCardStock(initialUnitValue, initialStock) : []
  const initialFinishes = initialUnitValue && initialStock ? site.finishListByCardStock(initialUnitValue, initialStock) : []
  const initialPackaging = initialUnitValue && initialStock ? site.packagingListByCardStock(initialUnitValue, initialStock) : []
  const [unit, setUnit] = useState<Unit | undefined>(() => initialUnitValue)
  const [name, setName] = useState<string>(() => initialSettings?.name ?? initialProjectName)

  const [uploadProject, setUploadProject] = useState(initialUploadProject)
  const [cardStock, setCardStock] = useState<CardStock | undefined>(() => initialStock)
  const [printType, setPrintType] = useState<PrintType | undefined>(() => initialPrintTypes.find(it => it.code === initialSettings?.printType) ?? initialPrintTypes.find(it => /full color print/i.test(it.name)) ?? initialPrintTypes[0])
  const [finish, setFinish] = useState<Finish | undefined>(() => initialFinishes.find(it => it.code === initialSettings?.finish) ?? initialFinishes.find(it => /mpc game card finish/i.test(it.name)) ?? initialFinishes[0])
  const [packaging, setPackaging] = useState<Packaging | undefined>(() => initialPackaging.find(it => it.code === initialSettings?.packaging) ?? initialPackaging.find(it => /shrink-wrapped/i.test(it.name)) ?? initialPackaging[0])
  const [retryAcknowledged, setRetryAcknowledged] = useState(false)
  const [cardSettings, setCardSettings] = useState<CardSettings | undefined>()
  const [projectSettings, setProjectSettings] = useState<Settings | undefined>()

  const onUnitChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    setUnit(site.unitList.find(it => it.code === value))
  }

  const onUploadProjectChange = (event: React.FormEvent<HTMLInputElement>) => {
    const checked = event.currentTarget.checked
    setUploadProject(checked)
  }

  const onNameChange = (event: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.currentTarget.value.substring(0, 32)
    setName(value)
  }

  const onCardStockChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    setCardStock(site.cardStockList.find(it => it.code == value))
  }

  const onPrintTypeChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    setPrintType(unit && cardStock
      ? site.printTypeListByCardStock(unit, cardStock).find(e => e.code == value)
      : undefined)
  }

  const onFinishChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    setFinish(unit && cardStock
      ? site.finishListByCardStock(unit, cardStock).find(e => e.code == value)
      : undefined)
  }

  const onPackagingChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    setPackaging(unit && cardStock
      ? site.packagingListByCardStock(unit, cardStock).find(e => e.code == value)
      : undefined)
  }

  useEffect(() => {
    setCardStock(current => {
      if (!unit) return undefined
      const available = site.cardStockListByUnit(unit)
      return current && available.some(it => it.code === current.code)
        ? current
        : resolveDefaultCardStock(available)
    })
  }, [unit])

  useEffect(() => {
    const printTypeList = unit && cardStock && site.printTypeListByCardStock(unit, cardStock)
    setPrintType(printTypeList?.find(it => it.code == printType?.code) ?? printTypeList?.find(it => /full color print/i.test(it.name)) ?? printTypeList?.[0])

    const finishList = unit && cardStock && site.finishListByCardStock(unit, cardStock)
    setFinish(finishList?.find(it => it.code == finish?.code) ?? finishList?.find(it => /mpc game card finish/i.test(it.name)) ?? finishList?.[0])

    const packagingList = unit && cardStock && site.packagingListByCardStock(unit, cardStock)
    setPackaging(packagingList?.find(it => it.code == packaging?.code) ?? packagingList?.find(it => /shrink-wrapped/i.test(it.name)) ?? packagingList?.[0])
  }, [cardStock])

  useEffect(() => {
    if (!unit) return

    setCardSettings({
      url: window.location.origin,
      unit: unit.code,
      product: unit.productCode,
      frontDesign: unit.frontDesignCode,
      backDesign: unit.backDesignCode,
      width: unit.width,
      height: unit.height,
      dpi: unit.dpi,
      filter: unit.filter,
      auto: unit.auto,
      scale: unit.scale,
      sortNo: unit.sortNo,
      applyMask: unit.applyMask,
    })
  }, [unit])

  useEffect(() => {
    if (unit === undefined || cardStock === undefined || printType === undefined || finish === undefined || packaging === undefined) {
      return
    }

    setProjectSettings({
      url: window.location.origin,
      unit: unit.code,
      product: unit.productCode,
      frontDesign: unit.frontDesignCode,
      backDesign: unit.backDesignCode,
      name: name,
      cardStock: cardStock.code,
      printType: printType?.code,
      finish: finish?.code,
      packaging: packaging?.code,
      width: unit.width,
      height: unit.height,
      dpi: unit.dpi,
      filter: unit.filter,
      auto: unit.auto,
      scale: unit.scale,
      sortNo: unit.sortNo,
      applyMask: unit.applyMask,
      maxCards: unit.maxCards,
    })
  }, [
    unit,
    cardStock,
    printType,
    finish,
    packaging,
    name,
  ])

  const count = cards.reduce((value, it) => value + it.count, 0)
  const tooManyCards = unit ? count > unit.maxCards : false

  return (
    <Modal show centered onHide={onClose} className='mpc-project-settings-dialog'>
      <Modal.Header closeButton>
        <div>
          <Modal.Title className='makingmagic-project-title'><img src={ottoLogo} alt='' />{projectOnly ? 'Submit MPC Project' : 'Image upload'}</Modal.Title>
        </div>
      </Modal.Header>
      <Modal.Body>
        <p className='mpc-settings-intro'>Choose the product and print options. Your artwork is sent to MPC only after you confirm below.</p>
        {resumeUncertain && <Alert variant='warning' className='mpc-resume-warning'>
          The MPC page refreshed while the previous submission was in progress. This helper has not retried it. Check MPC Saved Projects before continuing; a retry could create a duplicate project.
          <Form.Check
            className='mt-3'
            label='I checked MPC Saved Projects and want to retry this submission.'
            checked={retryAcknowledged}
            onChange={event => setRetryAcknowledged(event.currentTarget.checked)}
          />
        </Alert>}
        <div className='mpc-settings-grid'>
          <Form.Group controlId='mpc-product' className={`mpc-settings-field mpc-settings-field--wide${unit?.code === recommendedUnit?.code ? ' mpc-settings-field--recommended' : ''}`}>
            <Form.Label>Product</Form.Label>
            <Form.Select aria-label='Product' value={unit?.code} onChange={onUnitChange}>
              <optgroup label='Recommended'>
                {site.unitList.filter(it => it.curated !== null).map(it => (
                  <option key={it.code} value={it.code}>{it.name}{it.code === recommendedUnit?.code ? ' (recommended)' : ''}</option>
                ))}
              </optgroup>
              <optgroup label='Other'>
                {site.unitList.filter(it => it.curated === null).map(it => (
                  <option key={it.code} value={it.code}>{it.name}{it.code === recommendedUnit?.code ? ' (recommended)' : ''}</option>
                ))}
              </optgroup>
            </Form.Select>
          </Form.Group>
          <Form.Group controlId='mpc-project-name' className='mpc-settings-field mpc-settings-field--wide'>
            <Form.Label>Project name</Form.Label>
            <Form.Control className={name.trim().length > 3 ? 'mpc-settings-control--valid' : ''} aria-label='ProjectName' value={name} onChange={onNameChange} />
          </Form.Group>

          {!projectOnly && <Form.Check
            className='mpc-project-checkbox mpc-settings-field--wide'
            type='checkbox'
            name='upload'
            label='Also upload project?'
            checked={uploadProject}
            onChange={onUploadProjectChange}
          />}
          {uploadProject && (
            <>
              {unit && tooManyCards && (
                <Alert variant='warning' className='m-0'>
                  As your project has more than {unit.maxCards} cards, it will automatically be split into multiple projects.
                </Alert>
              )}
              <Form.Group controlId='mpc-card-stock' className={`mpc-settings-field${cardStock?.code === DEFAULT_MPC_CARD_STOCK_CODE ? ' mpc-settings-field--recommended' : ''}`}>
                <Form.Label>Card stock</Form.Label>
                <Form.Select aria-label='Card Stock' value={cardStock?.code} onChange={onCardStockChange}>
                  {unit && site.cardStockListByUnit(unit)
                    .map(it => <option key={it.code} value={it.code}>{it.name}{it.code === DEFAULT_MPC_CARD_STOCK_CODE ? ' (recommended)' : ''}</option>)
                  }
                </Form.Select>
              </Form.Group>
              <Form.Group controlId='mpc-print-type' className={`mpc-settings-field${/full color print/i.test(printType?.name ?? '') ? ' mpc-settings-field--recommended' : ''}`}>
                <Form.Label>Print type</Form.Label>
                <Form.Select aria-label='Print Type' value={printType?.code} onChange={onPrintTypeChange}>
                  {unit && cardStock && site.printTypeListByCardStock(unit, cardStock)
                    .map(it => <option key={it.code} value={it.code}>{it.name}{/full color print/i.test(it.name) ? ' (recommended)' : ''}</option>)
                  }
                </Form.Select>
              </Form.Group>
              <Form.Group controlId='mpc-finish' className={`mpc-settings-field${/mpc game card finish/i.test(finish?.name ?? '') ? ' mpc-settings-field--recommended' : ''}`}>
                <Form.Label>Finish</Form.Label>
                <Form.Select aria-label='Finish' value={finish?.code} onChange={onFinishChange}>
                  {unit && cardStock && site.finishListByCardStock(unit, cardStock)
                    .map(it => <option key={it.code} value={it.code}>{it.name}{/mpc game card finish/i.test(it.name) ? ' (recommended)' : ''}</option>)
                  }
                </Form.Select>
              </Form.Group>
              <Form.Group controlId='mpc-packaging' className={`mpc-settings-field${/shrink-wrapped/i.test(packaging?.name ?? '') ? ' mpc-settings-field--recommended' : ''}`}>
                <Form.Label>Packaging</Form.Label>
                <Form.Select aria-label='Packaging' value={packaging?.code} onChange={onPackagingChange}>
                  {unit && cardStock && site.packagingListByCardStock(unit, cardStock)
                    .map(it => <option key={it.code} value={it.code}>{it.name}{/shrink-wrapped/i.test(it.name) ? ' (recommended)' : ''}</option>)
                  }
                </Form.Select>
              </Form.Group>
            </>
          )}
        </div>
        <div className='mpc-settings-summary'>
          <span>Selected cards</span><strong>{cards.length}</strong><span aria-hidden='true'>/</span><span>Physical cards</span><strong>{count}</strong>
          {!uploadProject && !projectOnly && <Button variant='success' onClick={() => onCardUpload(name, cardSettings!, cards)} disabled={!cardSettings}>Upload</Button>}
          {uploadProject && <Button variant='success' onClick={() => onProjectUpload(projectSettings!, cards, retryAcknowledged)} disabled={!projectSettings || (resumeUncertain && !retryAcknowledged)}>{resumeUncertain ? 'Retry MPC submission' : projectOnly ? 'Upload to MPC and create project' : 'Upload'}</Button>}
        </div>
      </Modal.Body>
    </Modal>
  )
}

export default ImageSettingsModal
