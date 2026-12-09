import { beforeAll, describe, expect, test } from 'bun:test'

import { open } from '#core-tests/helpers/fig/archive'
import { layerNamed } from '#core-tests/helpers/fig/patch'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { parseFigBuffer } from '@open-pencil/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

beforeAll(async () => {
  await initCodec()
})

async function exportFrame(overflowScroll: SceneNode['overflowScroll']) {
  const graph = new SceneGraph()
  const frame = graph.createNode('FRAME', graph.getPages()[0].id, {
    name: 'Scroller',
    width: 100,
    height: 100,
    clipsContent: true,
    overflowScroll
  })
  graph.createNode('RECTANGLE', frame.id, { name: 'Content', width: 100, height: 300 })
  return exportFigFile(graph)
}

function exportedRecord(bytes: Uint8Array, name: string) {
  const parsed = parseFigBuffer(bytes.buffer as ArrayBuffer)
  return parsed.nodeChanges.find((record) => record.name === name)
}

function importedNode(graph: SceneGraph, name: string): SceneNode {
  return expectDefined(
    [...graph.nodes.values()].find((node) => node.name === name),
    name
  )
}

describe('overflow scroll in .fig files', () => {
  for (const direction of ['NONE', 'HORIZONTAL', 'VERTICAL', 'BOTH'] as const) {
    test(`${direction} is written to scrollDirection and read back`, async () => {
      const bytes = await exportFrame(direction)
      expect(exportedRecord(bytes, 'Scroller')?.scrollDirection).toBe(direction)

      const imported = await parseFigFile(bytes.buffer as ArrayBuffer)
      const frame = importedNode(imported, 'Scroller')
      expect(frame.overflowScroll).toBe(direction)
      // Modelled, not preserved as an opaque Figma field.
      expect(frame.source.fig.rawNodeFields.scrollDirection).toBeUndefined()
    })
  }

  test('AUTO writes no field and reads back as AUTO', async () => {
    const bytes = await exportFrame('AUTO')
    expect(exportedRecord(bytes, 'Scroller')?.scrollDirection).toBeUndefined()

    const imported = await parseFigFile(bytes.buffer as ArrayBuffer)
    expect(importedNode(imported, 'Scroller').overflowScroll).toBe('AUTO')
  })

  test('a direct child of an explicit scroll frame scrolls with it', async () => {
    const bytes = await exportFrame('VERTICAL')
    expect(exportedRecord(bytes, 'Content')?.scrollBehavior).toBe('SCROLLS')
  })

  test('AUTO and NONE leave the child scroll behavior unset', async () => {
    for (const direction of ['AUTO', 'NONE'] as const) {
      const bytes = await exportFrame(direction)
      expect(exportedRecord(bytes, 'Content')?.scrollBehavior).toBeUndefined()
    }
  })

  test('a changed direction survives a patch save of an opened file', async () => {
    const bytes = await exportFrame('AUTO')
    const graph = await open(bytes)
    graph.updateNode(layerNamed(graph, 'Scroller').id, { overflowScroll: 'VERTICAL' })

    const saved = await exportFigFile(graph)
    expect(exportedRecord(saved, 'Scroller')?.scrollDirection).toBe('VERTICAL')
    const reopened = await open(saved)
    expect(layerNamed(reopened, 'Scroller').overflowScroll).toBe('VERTICAL')
  })

  test('a group has no scroll direction of its own', async () => {
    const graph = new SceneGraph()
    const pageId = graph.getPages()[0].id
    const group = graph.createNode('GROUP', pageId, {
      name: 'Group',
      overflowScroll: 'VERTICAL'
    })
    graph.createNode('RECTANGLE', group.id, { width: 10, height: 10 })

    const bytes = await exportFigFile(graph)
    expect(exportedRecord(bytes, 'Group')?.scrollDirection).toBeUndefined()
  })
})
