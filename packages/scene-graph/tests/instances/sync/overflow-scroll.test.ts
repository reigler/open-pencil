import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { setInstanceOverride } from '@open-pencil/scene-graph/instances/overrides'

function instanceOf(graph: SceneGraph, componentId: string) {
  const instance = graph.createInstance(componentId, graph.getPages()[0].id)
  if (!instance) throw new Error('Missing instance')
  return instance
}

describe('overflow scroll on instances', () => {
  test('a component frame gives its copies the axes it scrolls on', () => {
    const graph = new SceneGraph()
    const component = graph.createNode('COMPONENT', graph.getPages()[0].id, {
      name: 'Scroller',
      width: 100,
      height: 100,
      clipsContent: true,
      overflowScroll: 'VERTICAL'
    })
    const instance = instanceOf(graph, component.id)
    expect(graph.getNode(instance.id)?.overflowScroll).toBe('VERTICAL')

    graph.updateNode(component.id, { overflowScroll: 'BOTH' })
    graph.syncInstancesTogether([component.id])
    expect(graph.getNode(instance.id)?.overflowScroll).toBe('BOTH')
  })

  test('a copy keeps the direction it overrides', () => {
    const graph = new SceneGraph()
    const component = graph.createNode('COMPONENT', graph.getPages()[0].id, {
      name: 'Scroller',
      width: 100,
      height: 100,
      clipsContent: true,
      overflowScroll: 'VERTICAL'
    })
    const instance = instanceOf(graph, component.id)
    setInstanceOverride(instance.instanceOverrides, instance.id, instance.id, 'overflowScroll')
    graph.updateNode(instance.id, { overflowScroll: 'HORIZONTAL' })

    graph.updateNode(component.id, { overflowScroll: 'BOTH' })
    graph.syncInstancesTogether([component.id])
    expect(graph.getNode(instance.id)?.overflowScroll).toBe('HORIZONTAL')
  })
})
