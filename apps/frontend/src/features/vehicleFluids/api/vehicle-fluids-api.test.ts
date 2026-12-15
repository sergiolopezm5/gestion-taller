import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getFluidProductImageRequest } from '@/features/vehicleFluids/api/vehicle-fluids-api'

const http = vi.hoisted(() => ({ httpRequest: vi.fn(), httpBlobRequest: vi.fn() }))
vi.mock('@/shared/api/http-client', () => http)

beforeEach(() => {
  http.httpBlobRequest.mockReset()
})

describe('getFluidProductImageRequest', () => {
  it('pide la imagen al endpoint autenticado con fuente, id y matrícula codificados', async () => {
    const blob = new Blob(['webp'])
    http.httpBlobRequest.mockResolvedValue(blob)
    await expect(
      getFluidProductImageRequest({ plate: '1234 BCD', source: 'IADA', productId: 'techplus/0w30 fully?x=1' }),
    ).resolves.toBe(blob)
    expect(http.httpBlobRequest).toHaveBeenCalledWith(
      '/vehicle-fluids/images/IADA/techplus%2F0w30%20fully%3Fx%3D1?plate=1234%20BCD',
    )
  })
})
