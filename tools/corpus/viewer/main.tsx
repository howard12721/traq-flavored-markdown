import '@fontsource/inter/400.css'
import '@fontsource/inter/700.css'
import React from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import { bootstrapReport } from './data/bootstrap.ts'
import { PreviewStyles } from './preview/context.ts'
import './preview/m-plus.css'
import { createPreviewStyles } from './preview/styles.ts'
import './viewer.css'

const bootstrap = bootstrapReport(document)

const root = document.getElementById('root')
if (!root) throw new Error('Missing report root')

createRoot(root).render(
  <React.StrictMode>
    <PreviewStyles value={createPreviewStyles()}>
      <App bootstrap={bootstrap} />
    </PreviewStyles>
  </React.StrictMode>
)
