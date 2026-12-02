import Button from 'react-bootstrap/esm/Button'
import ButtonGroup from 'react-bootstrap/esm/ButtonGroup'

interface ProjectLinkGroupProps {
  urls: string[]
}

const ProjectLinkGroup = ({ urls }: ProjectLinkGroupProps) => (
  <div className='mpc-success-project-links'>
    <ButtonGroup className='d-flex button-group' vertical>
        {urls.map((url, index) => <Button
          key={index}
          variant='primary'
          href={url}
          target='_blank'
        >
          {`Open Project ${index + 1}/${urls.length}`}
        </Button>)}
    </ButtonGroup>
  </div>
)

export default ProjectLinkGroup
