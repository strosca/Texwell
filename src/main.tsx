import '@fontsource-variable/figtree'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/600.css'
import '@fontsource/jetbrains-mono/400-italic.css'
import 'dockview-react/dist/styles/dockview.css'
import '@xterm/xterm/css/xterm.css'
import './theme/theme.css'
import './app/app.css'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { imFenster } from './module/pdf/fenster'
import { PdfFenster } from './module/pdf/PdfFenster'

createRoot(document.getElementById('app')!).render(imFenster ? <PdfFenster /> : <App />)
