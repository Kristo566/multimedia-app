import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './auth.jsx'
import { VolunteerProvider } from './volunteerSession.jsx'
import { DialogProvider } from './components/Dialog.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider>
      <VolunteerProvider>
        <DialogProvider>
          <App />
        </DialogProvider>
      </VolunteerProvider>
    </AuthProvider>
  </BrowserRouter>
)
