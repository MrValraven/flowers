import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import App from './App.tsx'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('index.html has no element with id "root" for the app to mount into')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
