import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { installFetchInterceptor, logSystemEvent } from './utils/devLogger'

installFetchInterceptor()
logSystemEvent('BOOT', 'NexOS client starting')

document.addEventListener('contextmenu', (event) => event.preventDefault())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="NexOS">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
