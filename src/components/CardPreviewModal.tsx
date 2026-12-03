import React, { useState } from 'react'
import Form from 'react-bootstrap/esm/Form'
import Modal from 'react-bootstrap/esm/Modal'
import Button from 'react-bootstrap/esm/Button'
import { ArrowLeft } from 'react-bootstrap-icons'
import { Card } from '../types/card'
import { Site, Unit } from '../types/mpc'
import CardPreview from './CardPreview'
import ottoLogo from '../assets/MakingMagic-Otto.svg'


interface CardPreviewModalProps {
  site: Site
  unit?: Unit
  cards: Card[]
  onClose: () => void
}

const CardPreviewModal = ({ site, unit: initialUnit, cards, onClose }: CardPreviewModalProps) => {
  const [unit, setUnit] = useState<Unit | undefined>(initialUnit ?? site.unitList[0])

  const onUnitChange = (event: React.FormEvent<HTMLSelectElement>) => {
    const unitCode = event.currentTarget.value
    setUnit(site.unitList.find(it => it.code === unitCode))
  }

  return (
    <Modal show fullscreen centered onHide={onClose} className='makingmagic-to-mpc-project-helper-dialog'>
      <Modal.Header className='mpc-project-preview-header'>
        <Button type='button' variant='outline-primary' aria-label='Back to project' onClick={onClose}><ArrowLeft /></Button>
        <Modal.Title className="makingmagic-project-title"><img src={ottoLogo} alt="" />MakingMagic.ca Project Preview</Modal.Title>
        <Form.Group controlId='mpc-preview-product' className='mpc-preview-product mpc-preview-product--header'>
          <Form.Label>Product</Form.Label>
          <Form.Select aria-label='Product' value={unit?.code} onChange={onUnitChange}>
            <optgroup label='Recommended'>
              {site.unitList.filter(it => it.curated !== null).map(it => (
                <option key={it.code} value={it.code}>{it.name}</option>
              ))}
            </optgroup>
            <optgroup label='Other'>
              {site.unitList.filter(it => it.curated === null).map(it => (
                <option key={it.code} value={it.code}>{it.name}</option>
              ))}
            </optgroup>
          </Form.Select>
        </Form.Group>
      </Modal.Header>
      <Modal.Body className='d-flex flex-column gap-2 justify-content-between overflow-hidden'>
        {unit && <div className='mpc-preview-cards'>
          {cards.flatMap(e => Array<Card>(e.count).fill(e)).map((it, index) => <CardPreview
            key={index}
            height={unit.height}
            width={unit.width}
            card={it}
          />)}
        </div>}
      </Modal.Body>
    </Modal>
  )
}

export default CardPreviewModal
