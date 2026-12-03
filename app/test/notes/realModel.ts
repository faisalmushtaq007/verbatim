// the downloaded notes model through node-llama-cpp, as the app runs it (eval:notes only): the engine's chat wrapper
// (Gemma 4 without reasoning) and no thinking budget, so a short answer is not spent on hidden reasoning
import type { Llm } from '../../src/main/notes/enhance'
import { cleanAnswer } from '../../src/engine/control'

export async function realModel(path: string): Promise<Llm> {
  const { getLlama, Gemma4ChatWrapper, LlamaChatSession } = await import('node-llama-cpp')
  const llama = await getLlama()
  const model = await llama.loadModel({ modelPath: path })
  const context = await model.createContext({ contextSize: 8192 })
  const sequence = context.getSequence()
  const chatWrapper = () => model.fileInfo.metadata.general.architecture === 'gemma4' ? new Gemma4ChatWrapper({ reasoning: false }) : 'auto' as const
  return {
    contextSize: context.contextSize,
    count: async (texts) => texts.map((t) => model.tokenize(t).length),
    chat: async (prompt, onToken, o) => {
      sequence.clearHistory()
      const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false, chatWrapper: chatWrapper() })
      const out = await session.prompt(prompt, { maxTokens: o?.maxTokens, temperature: o?.temperature ?? 0.2, onTextChunk: onToken, budgets: { thoughtTokens: 0 } })
      session.dispose({ disposeSequence: false })
      return cleanAnswer(out)
    },
  }
}
