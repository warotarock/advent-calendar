import React from 'react'
import { Routes, Route, Navigate, NavLink } from 'react-router-dom'
import { StrokeInputPipelinePage } from './pages/StrokeInputPipelinePage'
import { GpuStrokeInputPage } from './pages/GpuStrokeInputPage'
import { SingleStrokePage } from './pages/SingleStrokePage'
import { SharpCornerStrokePage } from './pages/SharpCornerStrokePage'
import { PipelineSettingsProvider } from './shared'

interface PlaygroundRoute {
  path: string
  label: string
  element: React.ReactElement
}

const ROUTES: PlaygroundRoute[] = [
  {
    path: '/gpu-stroke-input',
    label: '統合ストローク入力',
    element: <GpuStrokeInputPage />,
  },
  {
    path: '/stroke-input-pipeline',
    label: 'ストローク入力パイプライン',
    element: <StrokeInputPipelinePage />,
  },
  {
    path: '/sharp-corner-stroke',
    label: 'ポリゴン破綻抑制',
    element: <SharpCornerStrokePage />,
  },
  {
    path: '/single-stroke-4pt',
    label: '単一ストローク',
    element: <SingleStrokePage />,
  },
]

export const App: React.FC = () => {
  return (
    <div className="app-shell">
      <header className="top-tab-bar">
        <div className="brand-title">flex-stroke-io Playground</div>
        <nav className="tab-nav" aria-label="テストページ切り替え">
          {ROUTES.map((route) => (
            <NavLink
              key={route.path}
              to={route.path}
              className={({ isActive }) =>
                `top-tab-button ${isActive ? 'active' : ''}`
              }
            >
              {route.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="main-content">
        <PipelineSettingsProvider>
          <Routes>
            <Route path="/" element={<Navigate to={ROUTES[0].path} replace />} />
            {ROUTES.map((route) => (
              <Route key={route.path} path={route.path} element={route.element} />
            ))}
            <Route path="*" element={<Navigate to={ROUTES[0].path} replace />} />
          </Routes>
        </PipelineSettingsProvider>
      </main>
    </div>
  )
}

