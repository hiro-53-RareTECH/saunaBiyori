import type { RouteObject } from 'react-router'
import DesignPreview from './pages/DesignPreview'
import NotFound from './pages/NotFound'

/**
 * 画面のURL（docs/screens.md）。API の URL（/api/...）とは別物。
 * 0章では共通デザインの確認画面だけ。1章で Start・Login などを追加する。
 */
export const routes: RouteObject[] = [
  { path: '/', element: <DesignPreview /> },
  { path: '*', element: <NotFound /> },
]
