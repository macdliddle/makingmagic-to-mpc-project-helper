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

  useEffect(() => {
    if (!item.front?.file) {
      setPreviewUrl('')
      return
    }
    const url = URL.createObjectURL(item.front.file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [item.front?.file])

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
          <div className='mpc-image-item__preview' aria-label={`Preview for card ${index + 1}`}>
            {previewUrl ? <img src={previewUrl} alt={`Front preview: ${item.front?.file.name ?? `card ${index + 1}`}`} /> : <span>No front image</span>}
          </div>
          <div className='mpc-card-row__content'>
            <div className='mpc-card-row__heading'>
              <span>Card {index + 1}</span>
              <strong title={item.front?.file.name ?? 'No front image'}>{item.front?.file.name ?? 'Choose front artwork'}</strong>
            </div>
            <div className='mpc-card-row__fields'>
              <Form.Group controlId={`mpc-front-${item.id}`} className='mpc-card-field'>
                <Form.Label>Front artwork</Form.Label>
                <div className='mpc-card-field__control'>
                  <Form.Select aria-label={`Front artwork for card ${index + 1}`} value={item.front?.id ?? ''} onChange={onFrontChange}>
                    <option value=''>Empty</option>
                    {files.map(cardSide => <option key={cardSide.id} value={cardSide.id}>{cardSide.file.name}</option>)}
                  </Form.Select>
                  <ImageDetails cardSide={item.front} unit={unit} size={19} goodColor='#8fd19c' badColor='#f0a66b' />
                </div>
              </Form.Group>
              <Form.Group controlId={`mpc-back-${item.id}`} className='mpc-card-field'>
                <Form.Label>Back artwork</Form.Label>
                <div className='mpc-card-field__control'>
                  <Form.Select aria-label={`Back artwork for card ${index + 1}`} value={item.back?.id ?? ''} onChange={onBackChange}>
                    <option value=''>No back</option>
                    {files.map(cardSide => <option key={cardSide.id} value={cardSide.id}>{cardSide.file.name}</option>)}
                  </Form.Select>
                  <ImageDetails cardSide={item.back} unit={unit} size={19} goodColor='#8fd19c' badColor='#f0a66b' />
                </div>
              </Form.Group>
              <Form.Group controlId={`mpc-count-${item.id}`} className='mpc-card-field mpc-card-field--quantity'>
                <Form.Label>Copies</Form.Label>
                <Form.Control required type='number' min='1' value={item.count} onChange={onCountChange} />
              </Form.Group>
            </div>
          </div>
          <Button className='mpc-card-row__remove' variant='outline-primary' aria-label={`Remove card ${index + 1}`} onClick={() => onDelete(index)}>
            <Trash />
          </Button>
        </ListGroup.Item>
      )}
    </Draggable>
  )
}

export default ImageItem
