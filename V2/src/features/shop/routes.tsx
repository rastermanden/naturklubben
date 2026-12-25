import type { AppRoute } from '../../routes'
import { ProtectedRoute } from '../auth/ProtectedRoute'
import ShopOrderPage from '../../pages/ShopOrderPage'
import ShopPage from '../../pages/ShopPage'

export const shopRoutes: AppRoute[] = [
  {
    path: '/shop',
    element: (
      <ProtectedRoute>
        <ShopPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/shop/ordre',
    element: (
      <ProtectedRoute>
        <ShopOrderPage />
      </ProtectedRoute>
    ),
  },
]
