import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Heart, LockKeyhole, LogOut, LoaderCircle, RefreshCw, MessageCircle, CalendarDays, ClipboardList } from 'lucide-react'

const API_URL = 'https://family.bothost.tech'
const TOKEN_KEY = 'family_tasks_access_token'

type User = {
  id: number
  username: string
  display_name: string
}

type Photo = {
  id: number
  original_name: string
  kind: string
  created_at: string
}

type Task = {
  id: number
  title: string
  description: string
  url: string
  due_date: string | null
  status: 'new' | 'in_progress' | 'completed' | string
  assignee_id: number | null
  created_by: number
  created_at: string
  updated_at: string
  completed_at: string | null
  assignee: User | null
  creator: User | null
  photos: Photo[]
  comments_count: number
}

const statusLabels: Record<string, string> = {
  new: 'Новое',
  in_progress: 'В процессе',
  completed: 'Выполнено',
}

type Filter = 'all' | 'new' | 'in_progress' | 'completed'

export default function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<Task[]>([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [tasksError, setTasksError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const getToken = () => localStorage.getItem(TOKEN_KEY)

  const loadTasks = useCallback(async () => {
    const token = getToken()
    if (!token) return
    setTasksLoading(true)
    setTasksError('')
    try {
      const response = await fetch(`${API_URL}/api/tasks`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.status === 401) {
        localStorage.removeItem(TOKEN_KEY)
        setUser(null)
        throw new Error('Сессия завершилась. Войдите снова.')
      }
      if (!response.ok) throw new Error(`Не удалось загрузить задания (ошибка ${response.status}).`)
      const data = await response.json()
      if (!Array.isArray(data)) throw new Error('Сервер вернул неожиданный формат списка заданий.')
      setTasks(data)
    } catch (err) {
      setTasksError(err instanceof Error ? err.message : 'Ошибка соединения с сервером.')
    } finally {
      setTasksLoading(false)
    }
  }, [])

  useEffect(() => {
    const token = getToken()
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
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (user) void loadTasks()
  }, [user, loadTasks])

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
      if (!response.ok) throw new Error(data?.detail || 'Не удалось войти. Проверьте логин и пароль.')
      localStorage.setItem(TOKEN_KEY, data.access_token)
      setUser(data.user)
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
    setTasks([])
    setUsername('')
    setPassword('')
    setError('')
    setTasksError('')
  }

  const visibleTasks = useMemo(
    () => filter === 'all' ? tasks : tasks.filter((task) => task.status === filter),
    [tasks, filter],
  )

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
        {user ? (
          <div className="topbar-user">
            <span className="user-greeting">{user.display_name}</span>
            <button className="icon-button" onClick={handleLogout} type="button" aria-label="Выйти" title="Выйти">
              <LogOut size={17} />
            </button>
          </div>
        ) : <span className="private-label"><LockKeyhole size={13} /> только для двоих</span>}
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
              <div><h2>Войти в наше пространство</h2><span>Используйте свой личный логин и пароль</span></div>
            </div>
            <form onSubmit={handleLogin}>
              <label htmlFor="username">Логин</label>
              <input id="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Введите логин" required />
              <label htmlFor="password">Пароль</label>
              <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Введите пароль" required />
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
          <section className="dashboard-heading">
            <div>
              <div className="eyebrow">ВАШЕ ОБЩЕЕ ПРОСТРАНСТВО</div>
              <h1>Маленькие дела.<br /><em>Общая жизнь.</em></h1>
              <p>Всё важное для дома — в одном месте.</p>
            </div>
            <div className="task-count"><ClipboardList size={19} /><strong>{tasks.length}</strong><span>{tasks.length === 1 ? 'дело' : tasks.length > 1 && tasks.length < 5 ? 'дела' : 'дел'}</span></div>
          </section>

          <section className="tasks-section">
            <div className="section-title-row">
              <div><h2>Общие задания</h2><p>Ваш список домашних дел</p></div>
              <button className="refresh-button" onClick={() => void loadTasks()} disabled={tasksLoading} type="button">
                <RefreshCw size={15} className={tasksLoading ? 'spinner' : ''} /> Обновить
              </button>
            </div>

            <nav className="filters" aria-label="Фильтр заданий">
              {([
                ['all', 'Все'],
                ['new', 'Новые'],
                ['in_progress', 'В процессе'],
                ['completed', 'Выполнены'],
              ] as [Filter, string][]).map(([value, label]) => (
                <button key={value} type="button" className={`filter-chip ${filter === value ? 'active' : ''}`} onClick={() => setFilter(value)}>{label}</button>
              ))}
            </nav>

            {tasksError && <div className="error-message task-error" role="alert">{tasksError}</div>}
            {tasksLoading && tasks.length === 0 ? (
              <div className="empty-state"><LoaderCircle className="spinner" size={24} /><p>Загружаем задания…</p></div>
            ) : visibleTasks.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><ClipboardList size={25} /></div>
                <h3>{tasks.length === 0 ? 'Пока всё спокойно' : 'Здесь пока пусто'}</h3>
                <p>{tasks.length === 0 ? 'Когда появятся общие дела, они будут отображаться здесь.' : 'Для выбранного фильтра заданий нет.'}</p>
              </div>
            ) : (
              <div className="task-list">
                {visibleTasks.map((task) => (
                  <article className="task-card" key={task.id}>
                    <div className="task-card-top">
                      <span className={`status-pill status-${task.status}`}>{statusLabels[task.status] || task.status}</span>
                      <span className="task-number">№ {task.id}</span>
                    </div>
                    <h3>{task.title}</h3>
                    {task.description && <p className="task-description">{task.description}</p>}
                    <div className="task-meta">
                      <span className="assignee"><span className="avatar">{(task.assignee?.display_name || '?').slice(0, 1)}</span>{task.assignee?.display_name || 'Не назначено'}</span>
                      {task.due_date && <span className="meta-item"><CalendarDays size={14} />{task.due_date}</span>}
                      <span className="meta-item"><MessageCircle size={14} />{task.comments_count || 0}</span>
                    </div>
                    {task.photos?.length > 0 && <div className="photo-note">{task.photos.length} {task.photos.length === 1 ? 'фотография' : 'фотографии'}</div>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <footer>Сделано для вас двоих <span>♥</span></footer>
    </main>
  )
}
