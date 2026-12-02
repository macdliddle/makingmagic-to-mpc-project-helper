import { Draggable } from '@hello-pangea/dnd'
import React, { useEffect, useState } from 'react'
import { CheckLg, ExclamationTriangle, GripVertical, Trash } from 'react-bootstrap-icons'
import Button from 'react-bootstrap/esm/Button'
import Form from 'react-bootstrap/esm/Form'
import ListGroup from 'react-bootstrap/esm/ListGroup'
import OverlayTrigger from 'react-bootstrap/esm/OverlayTrigger'
import Tooltip from 'react-bootstrap/esm/Tooltip'
import { Card, CardSide } from '../types/card'
import { Unit } from '../types/mpc'

interface ImageDetailsProps {
  cardSide?: CardSide
  unit?: Unit
  size: number
  goodColor: string
  badColor: string
}

const ImageDetails = ({ cardSide, unit, size, goodColor, badColor }: ImageDetailsProps) => {
  if (!cardSide || !unit) return null

  const { info } = cardSide
  const width = info.width >= (unit.width * unit.dpi / 100)
  const height = info.height >= (unit.height * unit.dpi / 100)
  const orientation = (unit.width > unit.height) == (info.width > info.height)

  return <OverlayTrigger
    placement='bottom'
    overlay={
      <Tooltip>
        Width: <span style={{ color: !width ? badColor : undefined }}>{info.width}</span> (min: {(unit.width * unit.dpi / 100)})<br />
        Height: <span style={{ color: !height ? badColor : undefined }}>{info.height}</span> (min: {(unit.height * unit.dpi / 100)})<br />
        Orientation: <span style={{ color: !orientation ? badColor : undefined }}>{info.width > info.height ? 'Landscape' : 'Portrait'}</span> ({unit.width > unit.height ? 'Landscape' : 'Portrait'})
      </Tooltip>
    }
  >
    {width && height && orientation ? (
      <CheckLg size={size} color={goodColor} className='align-self-center' />
    ) : (
      <ExclamationTriangle size={size} color={badColor} className='align-self-center' />
    )}
  </OverlayTrigger>
}

const getItemStyle = (isDragging: boolean, draggableStyle: any): React.CSSProperties => ({
  userSelect: 'none',
  opacity: isDragging ? 0.5 : 1,
  ...draggableStyle,
})

interface ImageItemProps {
  index: number
  item: Card
  files: CardSide[]
  unit?: Unit
  onChange: (index: number, item: Card) => void
  onDelete: (index: number) => void
}

const ImageItem = ({ index, item, files, unit, onChange, onDelete, }: ImageItemProps) => {
  const [previewUrl, setPreviewUrl] = useState('')
  const [backPreviewUrl, setBackPreviewUrl] = useState('')

  useEffect(() => {
    const frontUrl = item.front?.file ? URL.createObjectURL(item.front.file) : ''
    const backUrl = item.back?.file ? URL.createObjectURL(item.back.file) : ''
    setPreviewUrl(frontUrl)
    setBackPreviewUrl(backUrl)
    return () => { if (frontUrl) URL.revokeObjectURL(frontUrl); if (backUrl) URL.revokeObjectURL(backUrl) }
  }, [item.front?.file, item.back?.file])

  const displayName = (filename?: string) => (filename ?? 'Drag here')
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .replace(/[-_](front|back)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()

  const onFrontChange = (event: React.FormEvent<HTMLSelectElement>) => {
    onChange(index, {
      ...item,
      front: files.find(file => file.id === event.currentTarget.value),
    })
  }

  const onBackChange = (event: React.FormEvent<HTMLSelectElement>) => {
    onChange(index, {
      ...item,
      back: files.find(file => file.id === event.currentTarget.value),
    })
  }

  const onCountChange = (event: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = parseInt(event.currentTarget.value)
    if (isNaN(value)) return

    onChange(index, {
      ...item,
      count: value,
    })
  }

  return (
    <Draggable key={item.id} draggableId={`${item.id}`} index={index}>
      {(provided, snapshot) => (
        <ListGroup.Item
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className='mpc-card-row'
          style={getItemStyle(
            snapshot.isDragging,
            provided.draggableProps.style,
          )}
        >
          <GripVertical className='mpc-card-row__grip' aria-label='Drag to reorder card' />
          <div className='mpc-image-item__preview' aria-label={`Front and back previews for card ${index + 1}`}>
            {backPreviewUrl ? <img className='mpc-image-item__back-preview' src={backPreviewUrl} alt={`Back preview: ${item.back?.file.name ?? `card ${index + 1}`}`} /> : <span className='mpc-image-item__empty-back'>No back</span>}
            {previewUrl ? <img className='mpc-image-item__front-preview' src={previewUrl} alt={`Front preview: ${item.front?.file.name ?? `card ${index + 1}`}`} /> : <span className='mpc-image-item__empty-front'>No front</span>}
          </div>
          <div className='mpc-card-row__content'>
            <div className='mpc-card-row__heading'>
              <span>{index + 1}.</span>
              <strong title={item.front?.file.name ?? 'No front image'}>{displayName(item.front?.file.name)}</strong>
            </div>
            <div className='mpc-card-row__fields'>
              <Form.Group controlId={`mpc-front-${item.id}`} className='mpc-card-field mpc-card-field--front'>
                <div className='mpc-card-field__control'>
                  <Form.Select aria-label={`Front artwork for card ${index + 1}`} value={item.front?.id ?? ''} onChange={onFrontChange}>
                    <option value=''>Nothing</option>
                    {files.map(cardSide => <option key={cardSide.id} value={cardSide.id}>{cardSide.file.name}</option>)}
                  </Form.Select>
                  <ImageDetails cardSide={item.front} unit={unit} size={19} goodColor='#8fd19c' badColor='#f0a66b' />
                </div>
              </Form.Group>
              <Form.Group controlId={`mpc-back-${item.id}`} className='mpc-card-field mpc-card-field--back'>
                <div className='mpc-card-field__control'>
                  <Form.Select aria-label={`Back artwork for card ${index + 1}`} value={item.back?.id ?? ''} onChange={onBackChange}>
                    <option value=''>Nothing</option>
                    {files.map(cardSide => <option key={cardSide.id} value={cardSide.id}>{cardSide.file.name}</option>)}
                  </Form.Select>
                  <ImageDetails cardSide={item.back} unit={unit} size={19} goodColor='#8fd19c' badColor='#f0a66b' />
                </div>
              </Form.Group>
            </div>
          </div>
          <Form.Group controlId={`mpc-count-${item.id}`} className='mpc-card-field mpc-card-field--quantity' aria-label={`Copies for card ${index + 1}`}>
            <span className='mpc-card-row__quantity-control'>
            <Form.Control required aria-label={`Copies for card ${index + 1}`} type='number' min='1' value={item.count} onChange={onCountChange} />
            <span className='mpc-card-row__quantity-suffix'>x</span>
            </span>
          </Form.Group>
          <Button className='mpc-card-row__remove' variant='outline-primary' aria-label={`Remove card ${index + 1}`} onClick={() => onDelete(index)}>
            <Trash />
          </Button>
        </ListGroup.Item>
      )}
    </Draggable>
  )
}

export default ImageItem
