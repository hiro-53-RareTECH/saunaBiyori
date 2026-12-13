import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
  // vi.mock したモジュール（aws-amplify/auth など）の呼び出し記録と戻り値をテストごとに消す
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
