import Button from 'react-bootstrap/esm/Button'
import Modal from 'react-bootstrap/esm/Modal'
import ProgressBar from 'react-bootstrap/esm/ProgressBar'
import MpcHomepageBanner from './MpcHomepageBanner'

interface ProgressModalProps {
  title: string
  value: number
  maxValue: number
  currentFileName?: string
  onClose: () => void
}

const ProgressModal = ({ title, value, maxValue, currentFileName, onClose }: ProgressModalProps) => (
  <Modal show centered className='mpc-generic-dialog'>
    <Modal.Header>{title}</Modal.Header>
    <Modal.Body>
      <div className='mpc-upload-progress'>
        <MpcHomepageBanner />
        <ProgressBar now={value} max={maxValue} />
      </div>
      <div className='mpc-upload-progress__count'>
        {value} / {maxValue}
      </div>
    </Modal.Body>
    <Modal.Footer>
      <span className='mpc-upload-progress__filename' title={currentFileName}>{currentFileName ? `Uploading: ${currentFileName}` : 'Preparing project…'}</span>
      <Button variant='danger' onClick={onClose}>Cancel</Button>
    </Modal.Footer>
  </Modal>
)

export default ProgressModal
