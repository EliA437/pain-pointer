import { useState } from 'react'
import './App.css'

function App() {
  const [status, setStatus] = useState("Not tested")

  const testDatabase = async () => {
    setStatus("Testing...")
    try {
      // Replace with your local Worker URL (usually http://localhost:8787)
      const response = await fetch('http://localhost:8787', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body_part: "Shoulder",
          intensity: 5,
          notes: "Testing from React"
        })
      })
      const data = await response.json()
      setStatus(`Success: ${JSON.stringify(data)}`)
    } catch (error) {
      setStatus(`Error: ${error}`)
    }
  }

  return (
    <>
      <h1>PainPointer DB Test</h1>
      <div className="card">
        <button onClick={testDatabase}>
          Click to Test DB Connection
        </button>
        <p>Status: {status}</p>
      </div>
    </>
  )
}

export default App
