import 'bootstrap/dist/css/bootstrap.min.css'
import mpcData from 'mpc_api/data'
import { useEffect, useState } from 'react'
import Modal from 'react-bootstrap/esm/Modal'
import { Site } from '../types/mpc'
import './App.css'
import ottoLogo from '../assets/MakingMagic-Otto.svg'
import ImageTab from './ImageTab'
import { MPC_BRIDGE_MESSAGE, type ExternalMpcPrintRequest, type ExternalMpcProjectOutcome } from '../bridgeProtocol.mjs'

type OpenProjectRequest = Omit<ExternalMpcPrintRequest, 'type'> & { type: 'open-project-settings'; returnToTabId: number }

const App = () => {
  const [show, setShow] = useState(false)
  const [externalRequest, setExternalRequest] = useState<OpenProjectRequest>()
  const onShow = (request: any) => {
    if (request?.message === 'show') { setShow(true); return }
    if (request?.channel === MPC_BRIDGE_MESSAGE && request?.type === 'cancel-mpc-project') {
      setExternalRequest(undefined)
      setShow(false)
      return
    }
    if (request?.channel !== MPC_BRIDGE_MESSAGE || request?.type !== 'open-project-settings') return
    setExternalRequest(request as OpenProjectRequest)
    setShow(true)
  }
  const onHide = () => setShow(false)
  const onExternalResult = (requestId: string, result: ExternalMpcProjectOutcome) => {
    const message = { channel: MPC_BRIDGE_MESSAGE, type: 'mpc-project-result', requestId, result: { channel: MPC_BRIDGE_MESSAGE, requestId, ...result } }
    void chrome.runtime.sendMessage(message)
    setExternalRequest(undefined)
  }
  useEffect(() => {
    chrome.runtime.onMessage.addListener(onShow)
    void chrome.runtime.sendMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'mpc-helper-ready' }).catch(() => undefined)
    return () => chrome.runtime.onMessage.removeListener(onShow)
  }, [])

  const data = mpcData.sites.find(site => site.urls.includes(location.host))
  const site = data ? new Site(data) : null

  return (
    <Modal show={show} fullscreen centered onHide={onHide} className='makingmagic-to-mpc-project-helper-dialog overscroll-hidden'>
      {site ? <ImageTab
        site={site}
        externalRequest={externalRequest}
        onExternalResult={onExternalResult}
      /> : <>
        <Modal.Header closeButton><Modal.Title className="makingmagic-project-title"><img src={ottoLogo} alt="" />MakingMagic.ca Project</Modal.Title></Modal.Header>
        <Modal.Body>MakingMagic to MPC Project Helper 2.200 is not compatible with {location.host}</Modal.Body>
      </>}
    </Modal>
  )
}

export default App
