import { layout } from '../../../shared/layout.mjs'

self.onmessage = ({ data: { paths, links } }) => {
  const frames = []
  const nodes = layout(paths, links, {}, frames)
  self.postMessage({ nodes, frames })
}
