import Button from 'react-bootstrap/esm/Button'
import Modal from 'react-bootstrap/esm/Modal'
import { ParsedProject } from '../types/project'
import ProjectLinkGroup from './ProjectLinkGroup'
import SaveProjectButton from './SaveProjectButton'
import ottoLogo from '../assets/MakingMagic-Otto.svg'

interface SuccessModalProps {
  projects: ParsedProject[]
  message?: string
  urls?: string[]
  onLoadProject?: (projects: ParsedProject[]) => void
  onClose: () => void
}

const SuccessModal = ({ projects, message, urls, onClose, onLoadProject }: SuccessModalProps) => (
  <Modal show centered scrollable className={urls ? 'mpc-success-dialog' : 'mpc-generic-dialog'}>
    {urls ? <>
      <Modal.Header>
        <Modal.Title className="makingmagic-project-title"><img src={ottoLogo} alt="" />Making Magic Project Complete</Modal.Title>
        <button type='button' className='mpc-success-close' aria-label='Close' onClick={onClose}>×</button>
      </Modal.Header>
      <Modal.Body>
        <div className='mpc-success-content'>
          <h2>Success! You created a project with {projects.reduce((total, project) => total + project.cards.reduce((cardTotal, card) => cardTotal + card.count, 0), 0)} Cards.</h2>
          <ProjectLinkGroup urls={urls} />
          <p className='mpc-success-legal'><em>MakingMagic is not affiliated with MakePlayingCards.</em></p>
          <p className='mpc-success-contact'>If you noticed any issues with this process, please <a href='https://www.makingmagic.ca/contact' target='_blank' rel='noreferrer'>contact us</a>.</p>
        </div>
      </Modal.Body>
      <Modal.Footer><Button variant='secondary' onClick={onClose}>Close</Button></Modal.Footer>
    </> : <>
      <Modal.Header>Success</Modal.Header>
      <Modal.Body><div className='d-flex flex-column align-items-center overflow-scroll row-gap-2'>{message}<SaveProjectButton projects={projects} /></div></Modal.Body>
      <Modal.Footer>
        {onLoadProject && <Button variant='secondary' onClick={() => { onLoadProject(projects); onClose() }}>Load Project</Button>}
        <Button variant='danger' onClick={onClose}>Close</Button>
      </Modal.Footer>
    </>}
  </Modal>
)

export default SuccessModal
