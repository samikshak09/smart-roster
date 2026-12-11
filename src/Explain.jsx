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
      setText('AI explanation unavailable. See the reasons above.')
    }
  }

  return (
    <div className="suggest">
        <Explain facts={`${g.date}, ${procLabel(g.processId)}: ${g.assigned.length} of ${g.required} staff. Unavailable: ${g.reasons.map((r) => `${empName(r.employeeId)} (${r.reason})`).join(', ')}. Free to cover: ${suggestCover(data, result, g).map((e) => e.name).join(', ') || 'nobody'}`} />
      <button onClick={ask}>Explain with AI</button>
      <span>{text}</span>
    </div>
  )
}