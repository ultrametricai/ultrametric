import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { refreshYcCompany, ycClassificationInputKey, type YcRawCompany } from '../yc-shared'

let root: string | undefined

afterEach(() => {
  vi.doUnmock('../paths')
  vi.doUnmock('../llm')
  vi.resetModules()
  if (root) fs.rmSync(root, { recursive: true, force: true })
  root = undefined
})

it('classifies restored pending inputs despite an old checkpoint, then resumes from the saved map', async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-classify-'))
  const writeJson = (file: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(value))
  }
  const raw: YcRawCompany = {
    name: 'Fixture', slug: 'fixture', batch: 'Winter 2025', website: 'https://fixture.example',
    url: 'https://www.ycombinator.com/companies/fixture', one_liner: 'Customer support software',
    tags: ['Support'], industries: ['B2B'], status: 'Active',
  }
  const judged = { ...refreshYcCompany(raw), pending: undefined, mappedArena: 'ai-support-agents' }
  const changed = refreshYcCompany({ ...raw, one_liner: 'Evaluate and serve AI models' }, judged)
  const restored = refreshYcCompany(raw, changed)
  expect(restored.pending).toBe(true)
  const mapPath = path.join(root, 'open-rankings/yc-map.json')
  writeJson(mapPath, [restored])
  writeJson(path.join(root, 'open-rankings/categories.json'), [
    { id: 'ai-support-agents', name: 'Support', description: 'Customer support software' },
  ])
  const progressPath = path.join(root, 'rankings-engine/cache/yc/classify-progress.json')
  writeJson(progressPath, [judged.slug, ycClassificationInputKey(judged)])
  const oldProgress = fs.readFileSync(progressPath, 'utf8')
  const llmJson = vi.fn().mockResolvedValue({ results: [
    { slug: 'fixture', mappedArena: 'ai-support-agents', proposedArena: null },
  ] })
  vi.resetModules()
  vi.doMock('../paths', () => ({ ROOT: root, writeJson }))
  vi.doMock('../llm', () => ({ llmJson }))
  const { main } = await import('../scripts/yc-classify')
  await main()
  expect(llmJson).toHaveBeenCalledTimes(1)
  const [result] = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
  expect(result.mappedArena).toBe('ai-support-agents')
  expect(result).not.toHaveProperty('pending')
  await main()
  expect(llmJson).toHaveBeenCalledTimes(1)
  // Retiring the obsolete skip cache preserves its contents for inspection.
  expect(fs.readFileSync(progressPath, 'utf8')).toBe(oldProgress)
})
