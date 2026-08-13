import { describe, it, expect, vi, afterEach } from 'vitest'
import { buildSvg, drawScene, exportScene, SceneOptions } from '../src/scene'
import { Point } from '../src/types'

const triangle: Point[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 50, y: 100 },
]

const fakeImg = { naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement

function mockCtx() {
  return {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D
}

function opts(over: Partial<SceneOptions> = {}): SceneOptions {
  return {
    img: fakeImg,
    points: triangle,
    transform: { rotation: 0, scale: 1, offsetX: 0, offsetY: 0 },
    vw: 200,
    vh: 200,
    ...over,
  }
}

describe('drawScene', () => {
  it('clears but does not clip when there are fewer than 3 points', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts({ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }), 1)
    expect(ctx.clearRect).toHaveBeenCalled()
    expect(ctx.clip).not.toHaveBeenCalled()
  })

  it('clips and draws the image for a valid mask', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts(), 2)
    expect(ctx.clip).toHaveBeenCalledOnce()
    expect(ctx.drawImage).toHaveBeenCalledOnce()
  })

  it('paints the background color when provided', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts({ backgroundColor: '#f00' }), 1)
    expect(ctx.fillRect).toHaveBeenCalled()
  })

  it('skips drawing the image when none is loaded', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts({ img: null }), 1)
    expect(ctx.drawImage).not.toHaveBeenCalled()
  })

  it('draws a dimmed backdrop in preview mode before the mask is complete', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts({ points: [{ x: 0, y: 0 }] }), 1, true)
    // backdrop image is drawn even though there is no valid mask yet
    expect(ctx.drawImage).toHaveBeenCalledOnce()
    expect(ctx.clip).not.toHaveBeenCalled()
  })

  it('does NOT draw a backdrop in export mode (preview=false)', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts({ points: [{ x: 0, y: 0 }] }), 1)
    expect(ctx.drawImage).not.toHaveBeenCalled()
  })

  it('draws backdrop + clipped image when preview mode has a full mask', () => {
    const ctx = mockCtx()
    drawScene(ctx, opts(), 1, true)
    expect(ctx.drawImage).toHaveBeenCalledTimes(2)
    expect(ctx.clip).toHaveBeenCalledOnce()
  })
})

describe('buildSvg', () => {
  it('emits a clipped svg with an embedded image', () => {
    const svg = buildSvg(opts(), 'data:image/png;base64,AAA', 1)
    expect(svg).toMatch(/^<svg/)
    expect(svg).toContain('clipPath')
    expect(svg).toContain('<path d="M0 0 L100 0 L50 100 Z"')
    expect(svg).toContain('<image href="data:image/png;base64,AAA"')
    expect(svg).toContain('width="200" height="200"')
  })

  it('omits the image element when there is no image', () => {
    const svg = buildSvg(opts({ img: null }), '', 1)
    expect(svg).not.toContain('<image')
  })

  it('includes a background rect when a color is set', () => {
    const svg = buildSvg(opts({ backgroundColor: '#00ff00' }), 'x', 1)
    expect(svg).toContain('<rect')
    expect(svg).toContain('#00ff00')
  })

  it('scales the viewport dimensions', () => {
    const svg = buildSvg(opts(), 'x', 2)
    expect(svg).toContain('width="400" height="400"')
  })

  it('escapes a background color so it cannot inject markup', () => {
    const svg = buildSvg(
      opts({ backgroundColor: 'red"/><script>alert(1)</script><rect fill="' }),
      '',
      1
    )
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&lt;script&gt;')
  })

  it('gives every svg its own clip-path id', () => {
    const a = buildSvg(opts(), 'x', 1)
    const b = buildSvg(opts(), 'x', 1)
    const idOf = (svg: string) => svg.match(/clipPath id="([^"]+)"/)![1]
    expect(idOf(a)).not.toBe(idOf(b))
    // ...and each <g> references its own clip path, not a shared one.
    expect(a).toContain(`clip-path="url(#${idOf(a)})"`)
    expect(b).toContain(`clip-path="url(#${idOf(b)})"`)
  })
})

/**
 * The library's core promise is that the exported PNG and the exported SVG show
 * the same crop. Both are derived from the same `SceneOptions`, but through two
 * independent code paths, so this pins the two transforms to each other.
 */
describe('canvas / svg transform parity', () => {
  it('places the image identically in both outputs', () => {
    const scene = opts({
      transform: { rotation: 30, scale: 1.5, offsetX: 20, offsetY: -12 },
    })
    const scale = 2

    const ctx = mockCtx()
    drawScene(ctx, scene, scale)
    const [tx, ty] = (ctx.translate as unknown as { mock: { calls: number[][] } })
      .mock.calls[0]
    const [radians] = (ctx.rotate as unknown as { mock: { calls: number[][] } })
      .mock.calls[0]
    const [sx] = (ctx.scale as unknown as { mock: { calls: number[][] } }).mock
      .calls[0]
    const [, dx, dy, dw, dh] = (
      ctx.drawImage as unknown as { mock: { calls: number[][] } }
    ).mock.calls[0]

    const svg = buildSvg(scene, 'data:image/png;base64,AAA', scale)
    const t = svg.match(
      /transform="translate\((-?[\d.]+) (-?[\d.]+)\) rotate\((-?[\d.]+)\) scale\((-?[\d.]+)\) translate\((-?[\d.]+) (-?[\d.]+)\)"/
    )!
    const size = svg.match(/<image[^>]*width="(-?[\d.]+)" height="(-?[\d.]+)"/)!

    expect(Number(t[1])).toBeCloseTo(tx, 2) // centre x
    expect(Number(t[2])).toBeCloseTo(ty, 2) // centre y
    expect((Number(t[3]) * Math.PI) / 180).toBeCloseTo(radians, 6) // rotation
    expect(Number(t[4])).toBeCloseTo(sx, 6) // zoom
    expect(Number(t[5])).toBeCloseTo(dx, 2) // top-left offset x
    expect(Number(t[6])).toBeCloseTo(dy, 2) // top-left offset y
    expect(Number(size[1])).toBeCloseTo(dw, 2) // drawn width
    expect(Number(size[2])).toBeCloseTo(dh, 2) // drawn height
  })
})

describe('exportScene', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders to an offscreen canvas and returns png + svg', async () => {
    const blob = new Blob(['png'], { type: 'image/png' })
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx(),
      toDataURL: () => 'data:image/png;base64,ZZZ',
      toBlob: (cb: (b: Blob | null) => void) => cb(blob),
    }
    vi.spyOn(document, 'createElement').mockImplementation(
      () => canvas as unknown as HTMLElement
    )

    const result = await exportScene(opts(), 2)
    expect(result.width).toBe(400)
    expect(result.height).toBe(400)
    expect(result.blob).toBe(blob)
    expect(result.dataUrl).toBe('data:image/png;base64,ZZZ')
    expect(result.svg).toContain('<svg')
  })

  it('rejects when the canvas produces no blob', async () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx(),
      toDataURL: () => 'data:,',
      toBlob: (cb: (b: Blob | null) => void) => cb(null),
    }
    vi.spyOn(document, 'createElement').mockImplementation(
      () => canvas as unknown as HTMLElement
    )
    await expect(exportScene(opts(), 1)).rejects.toThrow()
  })

  it('rejects instead of exporting a blank image for an unclosed mask', async () => {
    await expect(
      exportScene(opts({ points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }), 1)
    ).rejects.toThrow(/at least 3 points/)
  })
})
