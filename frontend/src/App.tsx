import { FormEvent, useEffect, useState } from 'react'
import { Heart, LockKeyhole, LogOut, LoaderCircle } from 'lucide-react'

const API_URL = 'https://familytask.bothost.tech'
const TOKEN_KEY = 'family_tasks_access_token'

type User = {
  id: number
  username: string
  display_name: string
}

type LoginResponse = {
  access_token: string
  token_type: string
  user: User
}

export default function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) {
      setLoading(false)
      return
    }

    fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Сессия завершилась. Войдите снова.')
        return response.json()
      })
      .then((currentUser: User) => setUser(currentUser))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY)
      })
      .finally(() => setLoading(false))
  }, [])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.detail || 'Не удалось войти. Проверьте логин и пароль.')
      }

      const result = data as LoginResponse
      localStorage.setItem(TOKEN_KEY, result.access_token)
      setUser(result.user)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка соединения с сервером.')
    } finally {
      setSubmitting(false)
    }
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null)
    setUsername('')
    setPassword('')
    setError('')
  }

  if (loading) {
    return (
      <main className="page-shell centered-state">
        <LoaderCircle className="spinner" size={25} />
        <p>Проверяем вход…</p>
      </main>
    )
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Наши дела">
          <span className="brand-mark"><Heart size={17} /></span>
          <span>наши дела</span>
        </a>
        <span className="private-label"><LockKeyhole size={13} /> только для двоих</span>
      </header>

      {!user ? (
        <>
          <section className="welcome">
            <div className="eyebrow">ВАШЕ ОБЩЕЕ ПРОСТРАНСТВО</div>
            <h1>Маленькие дела.<br /><em>Общая жизнь.</em></h1>
            <p>Домашние задачи, договорённости и приятное чувство, когда всё сделано.</p>
          </section>

          <section className="login-card">
            <div className="login-heading">
              <div className="heading-icon"><LockKeyhole size={19} /></div>
              <div>
                <h2>Войти в наше пространство</h2>
                <span>Используйте свой личный логин и пароль</span>
              </div>
            </div>

            <form onSubmit={handleLogin}>
              <label htmlFor="username">Логин</label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Введите логин"
                required
              />

              <label htmlFor="password">Пароль</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Введите пароль"
                required
              />

              {error && <div className="error-message" role="alert">{error}</div>}

              <button className="login-button" type="submit" disabled={submitting}>
                {submitting ? <><LoaderCircle className="spinner" size={17} /> Проверяем…</> : 'Войти'}
              </button>
            </form>
            <p className="privacy-note"><LockKeyhole size={13} /> Доступ только у двух участников семьи.</p>
          </section>
        </>
      ) : (
        <>
          <section className="welcome welcome-logged">
            <div className="eyebrow">РАДЫ ВАС ВИДЕТЬ</div>
            <h1>Привет,<br /><em>{user.display_name}!</em></h1>
            <p>Вы вошли в наше общее пространство. Следующим шагом подключим список домашних дел.</p>
          </section>
          <section className="login-card signed-in-card">
            <div className="signed-in-mark"><Heart size={24} /></div>
            <h2>Вы успешно вошли</h2>
            <p className="signed-in-caption">Авторизация работает. Данные аккаунта получены с сервера.</p>
            <button className="logout-button" onClick={handleLogout} type="button">
              <LogOut size={16} /> Выйти из аккаунта
            </button>
          </section>
        </>
      )}

      <footer>Сделано для вас двоих <span>♥</span></footer>
    </main>
  )
}
