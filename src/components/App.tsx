import 'bootstrap/dist/css/bootstrap.min.css'
import mpcData from 'mpc_api/data'
import { useEffect, useState } from 'react'
import Modal from 'react-bootstrap/esm/Modal'
import Tab from 'react-bootstrap/esm/Tab'
import Tabs from 'react-bootstrap/esm/Tabs'
import { Site } from '../types/mpc'
import './App.css'
import ImageTab from './ImageTab'
import ProjectTab from './ProjectTab'
import { TabContext, useTab } from './util'
import { MPC_BRIDGE_MESSAGE, type ExternalMpcPrintRequest, type ExternalMpcProjectOutcome } from '../bridgeProtocol.mjs'

type OpenProjectRequest = Omit<ExternalMpcPrintRequest, 'type'> & { type: 'open-project-settings'; returnToTabId: number }

const App = () => {
  const [show, setShow] = useState(false)
  const [externalRequest, setExternalRequest] = useState<OpenProjectRequest>()
  const [tab, setTab] = useTab()
  const onShow = (request: any) => {
    if (request?.message === 'show') { setShow(true); return }
    if (request?.channel !== MPC_BRIDGE_MESSAGE || request?.type !== 'open-project-settings') return
    setExternalRequest(request as OpenProjectRequest)
    setTab({ id: 'image' })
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

  const onTabChange = () => setTab(undefined)

  const data = mpcData.sites.find(site => site.urls.includes(location.host))
  const site = data ? new Site(data) : null

  return (
    <TabContext.Provider value={[tab, setTab]}>
      <Modal show={show} fullscreen centered onHide={onHide} className='mpc-project-helper-dialog overscroll-hidden'>
        <Modal.Header closeButton>
          <Modal.Title>MPC Project Helper</Modal.Title>
        </Modal.Header>
        <Modal.Body className='d-flex flex-column overflow-hidden'>
          {site ? <Tabs
            id='tabs'
            activeKey={tab?.id}
            defaultActiveKey='project'
            className='mb-3'
            onSelect={onTabChange}
          >
            <Tab eventKey='project' title='Project'>
              <ProjectTab
                site={site}
                projects={tab?.id == 'project' ? tab.projects : undefined}
              />
            </Tab>
            <Tab eventKey='image' title='Image'>
              <ImageTab
                site={site}
                externalRequest={tab?.id === 'image' ? externalRequest : undefined}
                onExternalResult={onExternalResult}
              />
            </Tab>
          </Tabs> : <div>
            MPC Project Helper is not compatible with {location.host}
          </div>}
        </Modal.Body>
      </Modal>
    </TabContext.Provider>
  )
}

export default App
