import { SIDEBAR_TABS, type SidebarTab } from './shared/Sidebar.const'
import { useState, useEffect } from 'react'
import Sidebar from './shared/Sidebar'
import Topbar from './shared/Topbar'
import Dashboard from './admin/Dashboard'
import Enrollments from './admin/Enrollments'
import Students from './admin/Students/Students'
import Professors from './admin/Professors'
import Courses from './admin/Courses'
import Levels from './admin/Levels'
import Sections from './admin/Sections'
import Classrooms from './admin/Classrooms'
import AcademicYears from './admin/AcademicYears'
import Login from './auth/Login'
import StudentDashboard from './student/StudentDashboard'
import ConnectionBanner from './shared/ConnectionBanner'
import { useConnectionMonitor } from './biz/connectionStatus'
import { authService, type LoggedUser } from './biz/services/auth.service'
import { getToken, setOnUnauthorized } from './biz/apiClient'

import { theme } from './shared/theme'

export default function App() {
  // Revisa cada 5 s si el backend y la base de datos responden (para detectar caídas y reconexiones)
  useConnectionMonitor()

  const [userData, setUserData] = useState<LoggedUser | null>(null)
  const [checkingSession, setCheckingSession] = useState<boolean>(() => Boolean(getToken()))

  const [activeTab, setActiveTab] = useState<SidebarTab>(() => {
    const saved = localStorage.getItem('activeTab') as SidebarTab
    return Object.values(SIDEBAR_TABS).includes(saved) ? saved : SIDEBAR_TABS.DASHBOARD
  })

  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  const handleLogout = () => {
    authService.logout()
    localStorage.removeItem('activeTab')
    setUserData(null)
  }

  useEffect(() => {
    // Si en cualquier pantalla vence el token (401), cerramos sesión solos
    setOnUnauthorized(() => {
      localStorage.removeItem('activeTab')
      setUserData(null)
    })

    // Al abrir o recargar la página (F5): si hay token, validamos contra el backend
    if (!getToken()) {
      setCheckingSession(false)
      return
    }

    authService.me()
      .then((user) => setUserData(user))
      .catch(() => {
        authService.logout()
        setUserData(null)
      })
      .finally(() => setCheckingSession(false))
  }, [])

  useEffect(() => {
    if (userData) {
      localStorage.setItem('activeTab', activeTab)
    }
  }, [activeTab, userData])

  if (checkingSession) {
    return (
      <div className={`min-h-screen flex items-center justify-center text-white text-sm ${theme.layout.appBackground}`}>
        Verificando sesión...
      </div>
    )
  }

  // Solo ADMIN y STUDENT tienen pantalla; cualquier otro rol vuelve al login
  const hasAccess = userData?.role === 'ADMIN' || userData?.role === 'STUDENT'

  if (!userData || !hasAccess) {
    return <Login onLogin={(_role, data) => {
      setUserData(data)
      setActiveTab(SIDEBAR_TABS.DASHBOARD)
    }} />
  }

  if (userData.role === 'STUDENT') {
    return <StudentDashboard userData={userData} onLogout={handleLogout} />
  }

  return (
    <div className={`flex h-screen text-slate-800 font-sans overflow-hidden ${theme.layout.appBackground}`}>
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} onLogout={handleLogout} isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} />

      <main className="flex-1 flex flex-col overflow-hidden">
        <Topbar activeTab={activeTab} setIsSidebarOpen={setIsSidebarOpen} />

        <div className={`flex-1 overflow-y-auto p-6 ${theme.layout.mainContainer}`}>
          <ConnectionBanner />

          {activeTab === SIDEBAR_TABS.DASHBOARD && (
            <Dashboard
              setActiveTab={setActiveTab}
            />
          )}

          {activeTab === SIDEBAR_TABS.ENROLLMENTS && (
            <Enrollments />
          )}

          {activeTab === SIDEBAR_TABS.STUDENTS && (
            <Students />
          )}

          {activeTab === SIDEBAR_TABS.PROFESSORS && (
            <Professors />
          )}

          {activeTab === SIDEBAR_TABS.COURSES && (
            <Courses />
          )}

          {activeTab === SIDEBAR_TABS.LEVELS && (
            <Levels />
          )}

          {activeTab === SIDEBAR_TABS.SECTIONS && (
            <Sections />
          )}

          {activeTab === SIDEBAR_TABS.CLASSROOMS && (
            <Classrooms />
          )}

          {activeTab === SIDEBAR_TABS.ACADEMIC_YEARS && (
            <AcademicYears />
          )}
        </div>
      </main>
    </div>
  )
}
