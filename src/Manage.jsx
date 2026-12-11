import { useState } from 'react'

export default function Explain({ facts }) {
  const [text, setText] = useState('')

  async function ask() {
    setText('Thinking...')
    try {
      const r = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facts }),
      })
      if (!r.ok) throw new Error()
      setText((await r.json()).text)
    } catch {
      setText('The AI explanation is unavailable right now. The reasons above still apply.')
    }
  }

  return (
    <div className="ai">
      <button className="btn ghost small" title="Asks an AI assistant to explain this problem in plain words" onClick={ask}>
        ✨ Explain with AI
      </button>
      {text && <p>{text}</p>}
    </div>
  )
}