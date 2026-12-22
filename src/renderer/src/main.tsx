import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

const params = new URLSearchParams(window.location.search)
if (params.get('overlay') === '1') {
  document.documentElement.classList.add('overlay-mode')
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element is missing.')

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
