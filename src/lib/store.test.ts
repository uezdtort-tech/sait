import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from './store'

describe('useAppStore (Zustand)', () => {
  beforeEach(() => {
    // Сбрасываем состояние перед каждым тестом
    useAppStore.setState({
      chatOpen: false,
      cart: [],
      favorites: [],
    })
  })

  describe('initial state', () => {
    it('has empty cart by default', () => {
      const cart = useAppStore.getState().cart
      expect(Array.isArray(cart)).toBe(true)
    })

    it('has empty favorites by default', () => {
      const favorites = useAppStore.getState().favorites
      expect(Array.isArray(favorites)).toBe(true)
    })

    it('has products loaded', () => {
      const products = useAppStore.getState().products
      expect(Array.isArray(products)).toBe(true)
      expect(products.length).toBeGreaterThan(0)
    })

    it('has confectioners loaded', () => {
      const confectioners = useAppStore.getState().confectioners
      expect(Array.isArray(confectioners)).toBe(true)
      expect(confectioners.length).toBeGreaterThan(0)
    })

    it('has orders loaded', () => {
      const orders = useAppStore.getState().orders
      expect(Array.isArray(orders)).toBe(true)
    })

    it('has chatRooms loaded', () => {
      const rooms = useAppStore.getState().chatRooms
      expect(Array.isArray(rooms)).toBe(true)
    })
  })

  describe('chat actions', () => {
    it('setChatOpen toggles chat visibility', () => {
      expect(useAppStore.getState().chatOpen).toBe(false)
      useAppStore.getState().setChatOpen(true)
      expect(useAppStore.getState().chatOpen).toBe(true)
      useAppStore.getState().setChatOpen(false)
      expect(useAppStore.getState().chatOpen).toBe(false)
    })

    it('setActiveChatRoom sets active room id', () => {
      useAppStore.getState().setActiveChatRoom('test-room-id')
      expect(useAppStore.getState().activeChatRoom).toBe('test-room-id')
    })
  })

  describe('product actions', () => {
    it('toggleProductVisibility toggles isHidden flag', () => {
      const initialProducts = useAppStore.getState().products
      const firstProduct = initialProducts[0]
      if (!firstProduct) return // skip if no products

      const initialHidden = !!firstProduct.isHidden
      useAppStore.getState().toggleProductVisibility(firstProduct.id, 'test reason')
      const updated = useAppStore.getState().products.find((p: any) => p.id === firstProduct.id)
      expect(updated?.isHidden).toBe(!initialHidden)
      if (!initialHidden) {
        expect(updated?.hiddenReason).toBe('test reason')
        expect(updated?.hiddenAt).toBeTruthy()
      }

      // Тоггл обратно
      useAppStore.getState().toggleProductVisibility(firstProduct.id)
      const restored = useAppStore.getState().products.find((p: any) => p.id === firstProduct.id)
      expect(restored?.isHidden).toBe(initialHidden)
    })

    it('deleteProduct removes product by id', () => {
      const initialCount = useAppStore.getState().products.length
      const firstProduct = useAppStore.getState().products[0]
      if (!firstProduct) return
      useAppStore.getState().deleteProduct(firstProduct.id)
      expect(useAppStore.getState().products.length).toBe(initialCount - 1)
      expect(
        useAppStore.getState().products.find((p: any) => p.id === firstProduct.id)
      ).toBeUndefined()
    })

    it('updateProduct updates fields', () => {
      const firstProduct = useAppStore.getState().products[0]
      if (!firstProduct) return
      useAppStore.getState().updateProduct(firstProduct.id, { title: 'Test Updated Title' })
      const updated = useAppStore.getState().products.find((p: any) => p.id === firstProduct.id)
      expect(updated?.title).toBe('Test Updated Title')
    })
  })

  describe('user actions', () => {
    it('setUserCity sets city and location', () => {
      useAppStore.getState().setUserCity('Тула')
      expect(useAppStore.getState().userCity).toBe('Тула')
      expect(useAppStore.getState().userLocation?.city).toBe('Тула')
    })

    it('setUserCity with null clears city', () => {
      useAppStore.getState().setUserCity('Москва')
      useAppStore.getState().setUserCity(null)
      expect(useAppStore.getState().userCity).toBeNull()
    })
  })

  describe('favorites', () => {
    it('can be modified via setState', () => {
      useAppStore.setState({ favorites: ['p1', 'p2'] })
      expect(useAppStore.getState().favorites).toEqual(['p1', 'p2'])
    })
  })

  describe('venues', () => {
    it('has venues loaded', () => {
      const venues = useAppStore.getState().venues
      expect(Array.isArray(venues)).toBe(true)
      expect(venues.length).toBeGreaterThan(0)
    })

    it('has venueVendors loaded', () => {
      const vendors = useAppStore.getState().venueVendors
      expect(Array.isArray(vendors)).toBe(true)
      expect(vendors.length).toBeGreaterThan(0)
    })

    it('venue has fullAddress or address field', () => {
      const venue = useAppStore.getState().venues[0] as any
      expect(venue.fullAddress || venue.address).toBeTruthy()
    })

    it('venueVendors are linked to venues', () => {
      const venues = useAppStore.getState().venues
      const vendors = useAppStore.getState().venueVendors
      const venueIds = new Set(venues.map((v: any) => v.id))
      const linkedVendors = vendors.filter((vv: any) => venueIds.has(vv.venueId))
      expect(linkedVendors.length).toBeGreaterThan(0)
    })
  })

  describe('corporateEvents', () => {
    it('has events loaded', () => {
      const events = useAppStore.getState().corporateEvents
      expect(Array.isArray(events)).toBe(true)
    })
  })

  // Gate 18.3 (fix D2): SPA-навигация синхронизирует URL (history.pushState),
  // view без stub-маршрута URL не меняют, повторный navigate не дублирует запись.
  describe('navigate: URL sync (Gate 18.3)', () => {
    beforeEach(() => {
      window.history.replaceState(null, '', '/')
    })

    it('navigate("catalog") записывает /catalog в location', () => {
      useAppStore.getState().navigate('catalog')
      expect(window.location.pathname).toBe('/catalog')
    })

    it('navigate("product", {id}) пишет deep-link /product?id=…', () => {
      useAppStore.getState().navigate('product', { id: 'prod-1' })
      expect(window.location.pathname).toBe('/product')
      expect(window.location.search).toBe('?id=prod-1')
    })

    it('navigate дашборда НЕ меняет URL (view без stub-маршрута)', () => {
      window.history.replaceState(null, '', '/catalog')
      useAppStore.getState().navigate('dashboard-customer')
      expect(window.location.pathname).toBe('/catalog')
    })

    it('повторный navigate на тот же URL не пушит лишнюю запись истории', () => {
      useAppStore.getState().navigate('catalog')
      const lenAfterFirst = window.history.length
      useAppStore.getState().navigate('catalog')
      expect(window.history.length).toBe(lenAfterFirst)
    })

    it('popstate (Back) возвращает предыдущий view через синхронизацию истории', async () => {
      const React = await import('react')
      const { useHistorySync } = await import('./use-history-sync')
      const { render } = await import('@testing-library/react')
      function SyncProbe() {
        useHistorySync()
        return null
      }
      render(React.createElement(SyncProbe))

      useAppStore.getState().navigate('catalog')
      useAppStore.getState().navigate('product', { id: 'back-1' })
      expect(useAppStore.getState().nav.view).toBe('product')

      window.history.back()
      // popstate — асинхронное событие
      await new Promise((r) => setTimeout(r, 50))

      expect(window.location.pathname).toBe('/catalog')
      expect(useAppStore.getState().nav.view).toBe('catalog')
    })
  })
})
