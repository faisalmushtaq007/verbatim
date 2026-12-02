// the downloaded notes model through node-llama-cpp, as the app runs it (eval:notes only)
import type { Llm } from '../../src/main/notes/enhance'

export async function realModel(path: string): Promise<Llm> {
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp')
  const llama = await getLlama()
  const model = await llama.loadModel({ modelPath: path })
  const context = await model.createContext({ contextSize: 8192 })
  const sequence = context.getSequence()
  return {
    contextSize: context.contextSize,
    count: async (texts) => texts.map((t) => model.tokenize(t).length),
    chat: async (prompt, onToken, o) => {
      sequence.clearHistory()
      const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
      const out = await session.prompt(prompt, { maxTokens: o?.maxTokens, temperature: o?.temperature ?? 0.2, onTextChunk: onToken })
      session.dispose({ disposeSequence: false })
      return out
    },
  }
}
