import { useState, useEffect } from 'react'
import { API_BASE } from '../constants'

export interface User {
  user_id: number
  email: string
}

export function useAuth() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'))
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(false)

  // After Google OAuth redirects back, read ?token= or ?error= from the URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('token')
    const err = params.get('error')
    if (t) {
      localStorage.setItem('token', t)
      setToken(t)
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (err) {
      console.error('Auth redirect error:', err)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  // Auto-load user profile whenever we have a token
  useEffect(() => {
    if (token && !user) {
      loadUser(token)
    }
  }, [token])

  const loadUser = async (t: string) => {
    setLoading(true)
    try {
      const res = await fetch(`${API_BASE}/me`, {
        headers: { Authorization: `Bearer ${t}` },
      })
      if (res.ok) {
        const data = await res.json()
        setUser(data)
      } else {
        // Token invalid or expired — clear it
        signOut()
      }
    } catch {
      signOut()
    } finally {
      setLoading(false)
    }
  }

  const signInWithGoogle = async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/google/url`)
      if (!res.ok) return
      const data = await res.json()
      if (data.url) window.location.href = data.url
    } catch (e) {
      console.error('Sign-in error:', e)
    }
  }

  const signOut = () => {
    localStorage.removeItem('token')
    setToken(null)
    setUser(null)
  }

  return { token, user, loading, signInWithGoogle, signOut }
}
