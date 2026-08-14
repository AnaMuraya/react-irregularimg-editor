import React, { createRef, useState } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { IrregularImageEditor } from '../src/IrregularImageEditor'
import { FreehandEditor } from '../src/editors/FreehandEditor'
import { PolygonEditor } from '../src/editors/PolygonEditor'
import { PresetEditor } from '../src/editors/PresetEditor'
import { IrregularImageEditorHandle, EditorState } from '../src/types'

const SRC = 'data:image/png;base64,iVBORw0KGgo='

const TRIANGLE: Array<[number, number]> = [
  [10, 10],
  [90, 10],
  [50, 90],
]

describe('FreehandEditor', () => {
  it('renders freehand-only controls, no mode switcher or shape select', () => {
    const { container } = render(<FreehandEditor src={SRC} />)
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Polygon' })).toBeNull()
    expect(container.querySelector('select')).toBeNull()
  })

  it('shows the freeform hint', () => {
    render(<FreehandEditor src={SRC} />)
    expect(screen.getByText(/draw a freeform outline/i)).toBeInTheDocument()
  })

  it('exposes mode via the imperative handle', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    render(<FreehandEditor ref={ref} src={SRC} />)
    expect(ref.current!.getState().mode).toBe('freehand')
  })

  it('hides the toolbar when showToolbar is false', () => {
    render(<FreehandEditor src={SRC} showToolbar={false} />)
    expect(screen.queryByRole('button', { name: 'Download PNG' })).toBeNull()
  })
})

describe('PolygonEditor', () => {
  it('adds a vertex handle for each click on the overlay', () => {
    const { container } = render(<PolygonEditor src={SRC} />)
    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    expect(overlay).toBeTruthy()
    for (const [x, y] of [[10, 10], [90, 10], [50, 90]]) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }
    expect(container.querySelectorAll('circle')).toHaveLength(3)
    expect(container.querySelector('path.irr-outline')).toBeTruthy()
  })

  it('reports polygon mode', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    render(<PolygonEditor ref={ref} src={SRC} />)
    expect(ref.current!.getState().mode).toBe('polygon')
  })

  it('makes vertices keyboard-operable (move + delete)', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    const { container } = render(<PolygonEditor ref={ref} src={SRC} />)
    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    for (const [x, y] of [[10, 10], [90, 10], [90, 90], [10, 90]]) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }
    const handles = () => container.querySelectorAll('circle')
    expect(handles()).toHaveLength(4)

    // Handles are focusable buttons with an accessible name.
    const first = handles()[0]
    expect(first.getAttribute('tabindex')).toBe('0')
    expect(first.getAttribute('role')).toBe('button')
    expect(first.getAttribute('aria-label')).toMatch(/Mask point 1/)

    // Arrow key nudges the point (shift = larger step).
    const before = ref.current!.getState().points[0].x
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true })
    expect(ref.current!.getState().points[0].x).toBe(before + 10)

    // Delete removes a vertex (while more than 3 remain).
    fireEvent.keyDown(handles()[0], { key: 'Delete' })
    expect(handles()).toHaveLength(3)
  })
})

describe('PresetEditor', () => {
  it('renders only the requested shapes', () => {
    const { container } = render(
      <PresetEditor src={SRC} shapes={['circle', 'heart']} />
    )
    const select = container.querySelector('select') as HTMLSelectElement
    const values = Array.from(select.options).map((o) => o.value)
    expect(values).toEqual(['circle', 'heart'])
  })

  it('defaults to the first shape in the list', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    render(<PresetEditor ref={ref} src={SRC} shapes={['hexagon', 'star']} />)
    expect(ref.current!.getState().shape).toBe('hexagon')
  })

  it('switches shape on select change', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    const { container } = render(<PresetEditor ref={ref} src={SRC} />)
    const select = container.querySelector('select') as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'star' } })
    expect(ref.current!.getState().shape).toBe('star')
  })

  it('regenerates the preset mask when the frame is resized', () => {
    // Regression: preset points were only computed on mount, so a responsive
    // width left the mask sized for the old frame.
    const ref = createRef<IrregularImageEditorHandle>()
    const { rerender } = render(
      <PresetEditor ref={ref} src={SRC} width={400} height={400} />
    )
    const before = ref.current!.getState().points
    rerender(<PresetEditor ref={ref} src={SRC} width={800} height={400} />)
    const after = ref.current!.getState().points

    expect(after).toHaveLength(before.length)
    // A circle inscribed in a 800x400 box spans twice the horizontal range.
    const spanX = (pts: typeof before) =>
      Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))
    expect(spanX(after)).toBeCloseTo(spanX(before) * 2, 5)
    expect(Math.max(...after.map((p) => p.x))).toBeLessThanOrEqual(800)
  })
})

describe('resizing a hand-drawn mask', () => {
  it('scales polygon points with the frame', () => {
    const ref = createRef<IrregularImageEditorHandle>()
    const { container, rerender } = render(
      <PolygonEditor ref={ref} src={SRC} width={100} height={100} />
    )
    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    for (const [x, y] of TRIANGLE) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }
    const before = ref.current!.getState().points
    rerender(<PolygonEditor ref={ref} src={SRC} width={200} height={50} />)
    const after = ref.current!.getState().points

    expect(after.map((p) => p.x)).toEqual(before.map((p) => p.x * 2))
    expect(after.map((p) => p.y)).toEqual(before.map((p) => p.y / 2))
  })
})

describe('export actions', () => {
  afterEach(() => vi.restoreAllMocks())

  it('disables Export and Download until the mask is closed', () => {
    const { container } = render(<PolygonEditor src={SRC} />)
    const exportBtn = screen.getByRole('button', { name: 'Export' })
    const downloadBtn = screen.getByRole('button', { name: 'Download PNG' })
    expect(exportBtn).toBeDisabled()
    expect(downloadBtn).toBeDisabled()

    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    for (const [x, y] of TRIANGLE) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }
    expect(exportBtn).toBeEnabled()
    expect(downloadBtn).toBeEnabled()
  })

  it('rejects an imperative export of an incomplete mask', async () => {
    const ref = createRef<IrregularImageEditorHandle>()
    render(<PolygonEditor ref={ref} src={SRC} />)
    await expect(ref.current!.export()).rejects.toThrow(/at least 3 points/)
  })

  it('downloads through an object URL and revokes it', async () => {
    // Regression: the anchor used to carry the whole PNG as a data URL, which
    // is slow and can exceed browser URL length limits on large exports.
    const blob = new Blob(['png'], { type: 'image/png' })
    const createObjectURL = vi.fn(() => 'blob:fake-url')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })

    const ref = createRef<IrregularImageEditorHandle>()
    const { container } = render(<PolygonEditor ref={ref} src={SRC} />)
    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    for (const [x, y] of TRIANGLE) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }

    // Stub the offscreen export canvas only once the tree is mounted, so React
    // still builds the editor's own <canvas> for real. The download anchor is a
    // real element with a neutered click(), so jsdom does not try to navigate.
    const realCreateElement = document.createElement.bind(document)
    const click = vi.fn()
    let anchor: HTMLAnchorElement | null = null
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'a') {
        anchor = realCreateElement('a') as HTMLAnchorElement
        anchor.click = click
        return anchor
      }
      return tag === 'canvas'
        ? ({
            width: 0,
            height: 0,
            getContext: () => ({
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
            }),
            toDataURL: () => 'data:image/png;base64,ZZZ',
            toBlob: (cb: (b: Blob | null) => void) => cb(blob),
          } as unknown as HTMLElement)
        : realCreateElement(tag)
    })

    await ref.current!.download('crop.png')
    expect(createObjectURL).toHaveBeenCalledWith(blob)
    expect(click).toHaveBeenCalledOnce()
    expect(anchor!.getAttribute('href')).toBe('blob:fake-url')
    expect(anchor!.download).toBe('crop.png')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake-url')
    // The anchor is cleaned up after the click.
    expect(document.body.contains(anchor)).toBe(false)
    vi.unstubAllGlobals()
  })

  it('routes toolbar export failures to onError instead of the console', async () => {
    const onError = vi.fn()
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    const { container } = render(<PolygonEditor src={SRC} onError={onError} />)
    const overlay = container.querySelector('svg.irr-overlay') as SVGSVGElement
    for (const [x, y] of TRIANGLE) {
      fireEvent.pointerDown(overlay, { clientX: x, clientY: y, pointerId: 1 })
    }
    // jsdom has no 2D backend (setup.ts stubs getContext to null), so the
    // offscreen export canvas fails — exactly the shape of a real failure.
    fireEvent.click(screen.getByRole('button', { name: 'Export' }))
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error)
    expect(consoleError).not.toHaveBeenCalled()
  })
})

describe('IrregularImageEditor (full)', () => {
  it('shows the mode switcher', () => {
    render(<IrregularImageEditor src={SRC} />)
    expect(screen.getByRole('button', { name: 'Shape' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Polygon' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Freehand' })).toBeInTheDocument()
  })

  it('shows the shape select only in preset mode', () => {
    const { container } = render(<IrregularImageEditor src={SRC} />)
    expect(container.querySelector('select')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Polygon' }))
    expect(container.querySelector('select')).toBeNull()
    expect(screen.getByText(/Click to place points/i)).toBeInTheDocument()
  })

  it('honours a restricted mode list', () => {
    render(<IrregularImageEditor src={SRC} modes={['freehand']} />)
    expect(screen.getByRole('button', { name: 'Freehand' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Polygon' })).toBeNull()
  })

  it('does not re-render forever when onChange is an inline callback', () => {
    // Regression: onChange used to sit in the notify effect's dependency array,
    // so an inline arrow (the idiomatic way to write it) re-fired the effect on
    // every render and looped until the tab froze.
    let calls = 0
    function Consumer() {
      const [, setState] = useState<EditorState | null>(null)
      return (
        <IrregularImageEditor
          src={SRC}
          onChange={(s) => {
            calls++
            if (calls > 50) throw new Error(`onChange loop (${calls} calls)`)
            setState(s)
          }}
        />
      )
    }
    expect(() => render(<Consumer />)).not.toThrow()
    expect(calls).toBe(1)
  })

  it('applies theme and custom class names', () => {
    const { container } = render(
      <IrregularImageEditor
        src={SRC}
        theme="dark"
        classNames={{ root: 'my-root' }}
      />
    )
    const root = container.querySelector('.irr') as HTMLElement
    expect(root).toHaveClass('my-root')
    expect(root.getAttribute('data-irr-theme')).toBe('dark')
  })
})
