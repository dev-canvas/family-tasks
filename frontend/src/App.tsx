
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Heart, LockKeyhole, LogOut, LoaderCircle, RefreshCw, MessageCircle,
  CalendarDays, ClipboardList, Plus, X, Pencil, ArrowLeft, ExternalLink,
  Camera, Clock3, CheckCircle2, Circle, Send, UserRound, Trash2, Image as ImageIcon, Sun, Moon, Home,
} from 'lucide-react'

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

type Comment = {
  id: number
  body: string
  created_at: string
  user_id: number
  display_name: string
}

type HistoryItem = {
  id: number
  action?: string
  event_type?: string
  description?: string
  details?: string
  created_at: string
  user?: User
  actor?: User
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
  comments?: Comment[]
}

type AssigneeFilter = 'all' | 'mine' | 'others'
type StatusFilter = 'all' | 'new' | 'in_progress' | 'completed'

type TaskForm = {
  title: string
  description: string
  url: string
  due_date: string
  assignee_id: string
}

const statusLabels: Record<string, string> = {
  new: 'Новое',
  in_progress: 'В процессе',
  completed: 'Выполнено',
}

const emptyForm: TaskForm = {
  title: '',
  description: '',
  url: '',
  due_date: '',
  assignee_id: '',
}

function formatDate(value?: string | null) {
  if (!value) return ''

  const date = new Date(
    value.length === 10 ? `${value}T00:00:00` : value
  )

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(date)
}

function getErrorMessage(data: any, fallback: string) {
  if (typeof data?.detail === 'string') return data.detail

  if (Array.isArray(data?.detail)) {
    return data.detail.map((x: any) => x.msg).join(', ')
  }

  return fallback
}

export default function App() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [familyPhotoLoaded, setFamilyPhotoLoaded] = useState(false)
  const [pushStatus, setPushStatus] = useState<'unsupported' | 'off' | 'on' | 'busy' | 'error'>('off')
  const [pushMessage, setPushMessage] = useState('')

  const [tasks, setTasks] = useState<Task[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [tasksError, setTasksError] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>('mine')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('family_tasks_theme')
    return saved === 'dark' ? 'dark' : 'light'
  })
  const [updatingTaskIds, setUpdatingTaskIds] = useState<number[]>([])

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [form, setForm] = useState<TaskForm>(emptyForm)
  const [taskFiles, setTaskFiles] = useState<File[]>([])
  const [completionFiles, setCompletionFiles] = useState<File[]>([])
  const [savingTask, setSavingTask] = useState(false)

  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [commentText, setCommentText] = useState('')
  const [sendingComment, setSendingComment] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [changingStatus, setChangingStatus] = useState(false)
  const [deletingTask, setDeletingTask] = useState(false)
  const [deletingPhotoIds, setDeletingPhotoIds] = useState<number[]>([])

  // Адреса временно загруженных изображений.
  const [photoUrls, setPhotoUrls] = useState<Record<number, string>>({})
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null)
  const [showExitHint, setShowExitHint] = useState(false)
  const backPressTime = useRef(0)
  const backUiRef = useRef({
    editorOpen: false,
    selectedTask: false,
    lightboxOpen: false,
  })


  // Системная кнопка «Назад» на Android:
  // сначала закрываем верхний экран/окно, а на главном экране
  // просим подтвердить выход повторным нажатием.
  useEffect(() => {
    backUiRef.current = {
      editorOpen,
      selectedTask: Boolean(selectedTask),
      lightboxOpen: Boolean(lightboxPhoto),
    }
  }, [editorOpen, selectedTask, lightboxPhoto])

  useEffect(() => {
    window.history.pushState({ appBackTrap: true }, '', window.location.href)

    const handlePopState = () => {
      const current = backUiRef.current

      if (current.lightboxOpen) {
        setLightboxPhoto(null)
        window.history.pushState({ appBackTrap: true }, '', window.location.href)
        return
      }

      if (current.editorOpen) {
        setEditorOpen(false)
        window.history.pushState({ appBackTrap: true }, '', window.location.href)
        return
      }

      if (current.selectedTask) {
        setSelectedTask(null)
        setDetailError('')
        setLightboxPhoto(null)
        window.history.pushState({ appBackTrap: true }, '', window.location.href)
        return
      }

      const now = Date.now()

      if (now - backPressTime.current < 2000) {
        setShowExitHint(false)
        backPressTime.current = 0
        // На главном экране разрешаем Android вернуться/закрыть PWA.
        window.history.back()
        return
      }

      backPressTime.current = now
      setShowExitHint(true)
      window.history.pushState({ appBackTrap: true }, '', window.location.href)

      window.setTimeout(() => {
        if (Date.now() - backPressTime.current >= 2000) {
          backPressTime.current = 0
          setShowExitHint(false)
        }
      }, 2100)
    }

    window.addEventListener('popstate', handlePopState)

    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [])

  useEffect(() => {
    localStorage.setItem('family_tasks_theme', theme)
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleTheme = () => setTheme((current) => current === 'light' ? 'dark' : 'light')

  const getToken = () => localStorage.getItem(TOKEN_KEY)

  const request = useCallback(async (
    path: string,
    options: RequestInit = {}
  ) => {
    const token = localStorage.getItem(TOKEN_KEY)
    const headers = new Headers(options.headers || {})

    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }

    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json')
    }

    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    })

    if (response.status === 401) {
      localStorage.removeItem(TOKEN_KEY)
      setUser(null)
      throw new Error('Сессия завершилась. Войдите снова.')
    }

    if (!response.ok) {
      const data = await response.json().catch(() => null)

      throw new Error(
        getErrorMessage(data, `Ошибка сервера (${response.status}).`)
      )
    }

    if (response.status === 204) return null

    return response.json()
  }, [])

  const loadTasks = useCallback(async () => {
    if (!getToken()) return

    setTasksLoading(true)
    setTasksError('')

    try {
      const data = await request('/api/tasks')

      if (!Array.isArray(data)) {
        throw new Error('Сервер вернул неожиданный формат списка заданий.')
      }

      setTasks(data)
    } catch (err) {
      setTasksError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить задания.'
      )
    } finally {
      setTasksLoading(false)
    }
  }, [request])

  const loadUsers = useCallback(async () => {
    try {
      const data = await request('/api/users')

      if (Array.isArray(data)) {
        setUsers(data)
      }
    } catch (err) {
      setTasksError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить участников.'
      )
    }
  }, [request])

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
        if (!response.ok) throw new Error('Сессия завершилась.')
        return response.json()
      })
      .then((currentUser: User) => setUser(currentUser))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (user) {
      void loadTasks()
      void loadUsers()
    }
  }, [user, loadTasks, loadUsers])

  // Загружаем фотографии с токеном авторизации.
  // В браузере сохраняются только временные адреса Blob.
  useEffect(() => {
    const photos = selectedTask?.photos || []
    let cancelled = false
    const createdUrls: string[] = []

    setPhotoUrls({})

    if (!photos.length) {
      return
    }

    async function loadPhotos() {
      const token = localStorage.getItem(TOKEN_KEY)
      if (!token) return

      const results = await Promise.all(
        photos.map(async (photo) => {
          try {
            const response = await fetch(
              `${API_URL}/api/photos/${photo.id}`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              }
            )

            if (!response.ok) return null

            const blob = await response.blob()
            const url = URL.createObjectURL(blob)
            createdUrls.push(url)

            return [photo.id, url] as const
          } catch {
            return null
          }
        })
      )

      if (cancelled) {
        createdUrls.forEach((url) => URL.revokeObjectURL(url))
        return
      }

      const urls: Record<number, string> = {}

      results.forEach((item) => {
        if (item) urls[item[0]] = item[1]
      })

      setPhotoUrls(urls)
    }

    void loadPhotos()

    return () => {
      cancelled = true
      createdUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [selectedTask?.id, selectedTask?.photos])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, 'Не удалось войти. Проверьте логин и пароль.')
        )
      }

      localStorage.setItem(TOKEN_KEY, data.access_token)
      setUser(data.user)
      setPassword('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ошибка соединения с сервером.'
      )
    } finally {
      setSubmitting(false)
    }
  }


  function urlBase64ToUint8Array(value: string) {
    const padding = '='.repeat((4 - value.length % 4) % 4)
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = window.atob(base64)
    return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)))
  }

  async function enablePushNotifications() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setPushStatus('unsupported')
      setPushMessage('Этот браузер не поддерживает push-уведомления.')
      return
    }

    setPushStatus('busy')
    setPushMessage('')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setPushStatus('off')
        setPushMessage('Разрешение на уведомления не выдано.')
        return
      }

      const keyResponse = await fetch(`${API_URL}/api/push/public-key`)
      if (!keyResponse.ok) throw new Error('Сервер пока не готов к push-уведомлениям.')
      const { public_key } = await keyResponse.json()

      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(public_key),
        })
      }

      await request('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription.toJSON()),
      })

      setPushStatus('on')
      setPushMessage('Уведомления включены на этом устройстве.')
    } catch (err) {
      setPushStatus('error')
      setPushMessage(err instanceof Error ? err.message : 'Не удалось включить уведомления.')
    }
  }

  async function disablePushNotifications() {
    setPushStatus('busy')
    setPushMessage('')
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await request('/api/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        })
        await subscription.unsubscribe()
      }
      setPushStatus('off')
      setPushMessage('Уведомления выключены на этом устройстве.')
    } catch (err) {
      setPushStatus('error')
      setPushMessage(err instanceof Error ? err.message : 'Не удалось выключить уведомления.')
    }
  }

  useEffect(() => {
    if (!user) return
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('unsupported')
      return
    }
    navigator.serviceWorker.ready
      .then(async (registration) => {
        const subscription = await registration.pushManager.getSubscription()
        setPushStatus(subscription ? 'on' : 'off')
      })
      .catch(() => setPushStatus('off'))
  }, [user])

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null)
    setTasks([])
    setUsers([])
    setUsername('')
    setPassword('')
    setError('')
    setTasksError('')
    setSelectedTask(null)
    setLightboxPhoto(null)
  }

  function openCreate() {
    setEditingTask(null)
    setForm({
      ...emptyForm,
      assignee_id: user ? String(user.id) : '',
    })
    setTaskFiles([])
    setCompletionFiles([])
    setEditorOpen(true)
  }

  function openEdit(task: Task) {
    setEditingTask(task)

    setForm({
      title: task.title || '',
      description: task.description || '',
      url: task.url || '',
      due_date: task.due_date || '',
      assignee_id: task.assignee_id ? String(task.assignee_id) : '',
    })

    setTaskFiles([])
    setCompletionFiles([])
    setEditorOpen(true)
  }

  async function uploadFiles(
    taskId: number,
    files: File[],
    kind: 'task' | 'completion'
  ) {
    for (const file of files) {
      const body = new FormData()
      body.append('photo', file)

      await request(
        `/api/tasks/${taskId}/photos?kind=${kind}`,
        { method: 'POST', body }
      )
    }
  }

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingTask(true)
    setTasksError('')

    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        url: form.url.trim(),
        due_date: form.due_date || null,
        assignee_id: form.assignee_id
          ? Number(form.assignee_id)
          : null,
      }

      let saved: Task

      if (editingTask) {
        saved = await request(`/api/tasks/${editingTask.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      } else {
        saved = await request('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }

      if (taskFiles.length) {
        await uploadFiles(saved.id, taskFiles, 'task')
      }

      if (completionFiles.length) {
        await uploadFiles(saved.id, completionFiles, 'completion')
      }

      setEditorOpen(false)
      setTaskFiles([])
      setCompletionFiles([])

      await loadTasks()

      if (selectedTask?.id === saved.id) {
        await openDetails(saved.id)
      }
    } catch (err) {
      setTasksError(
        err instanceof Error
          ? err.message
          : 'Не удалось сохранить задание.'
      )
    } finally {
      setSavingTask(false)
    }
  }

  async function openDetails(id: number) {
    setDetailLoading(true)
    setDetailError('')
    setSelectedTask(null)
    setHistory([])
    setCommentText('')
    setLightboxPhoto(null)

    try {
      const [task, events, comments] = await Promise.all([
        request(`/api/tasks/${id}`),
        request(`/api/tasks/${id}/history`).catch(() => []),
        request(`/api/tasks/${id}/comments`),
      ])

      setSelectedTask({
        ...task,
        comments: Array.isArray(comments) ? comments : [],
      })

      setHistory(Array.isArray(events) ? events : [])
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Не удалось открыть задание.'
      )
    } finally {
      setDetailLoading(false)
    }
  }

  async function changeListTaskStatus(taskId: number, status: string) {
    if (updatingTaskIds.includes(taskId)) return

    setUpdatingTaskIds((current) => [...current, taskId])
    setTasksError('')

    try {
      await request(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })

      setTasks((current) =>
        current.map((task) =>
          task.id === taskId ? { ...task, status: status as Task['status'] } : task
        )
      )

      setSelectedTask((current) =>
        current?.id === taskId
          ? { ...current, status: status as Task['status'] }
          : current
      )
    } catch (err) {
      setTasksError(
        err instanceof Error
          ? err.message
          : 'Не удалось изменить статус задания.'
      )
      await loadTasks()
    } finally {
      setUpdatingTaskIds((current) => current.filter((id) => id !== taskId))
    }
  }

  async function changeStatus(status: string) {
    if (!selectedTask) return

    setChangingStatus(true)
    setDetailError('')

    try {
      await request(`/api/tasks/${selectedTask.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })

      await loadTasks()
      await openDetails(selectedTask.id)
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Не удалось изменить статус.'
      )
    } finally {
      setChangingStatus(false)
    }
  }

  async function deletePhoto(photo: Photo) {
    if (!selectedTask || deletingPhotoIds.includes(photo.id)) return

    const confirmed = window.confirm(
      `Удалить фотографию «${photo.original_name}»?\n\nВосстановить её будет нельзя.`
    )
    if (!confirmed) return

    setDeletingPhotoIds((current) => [...current, photo.id])
    setDetailError('')

    try {
      await request(`/api/photos/${photo.id}`, { method: 'DELETE' })

      const taskId = selectedTask.id
      setSelectedTask((current) => current && current.id === taskId
        ? { ...current, photos: current.photos.filter((item) => item.id !== photo.id) }
        : current
      )
      setTasks((current) => current.map((task) => task.id === taskId
        ? { ...task, photos: task.photos.filter((item) => item.id !== photo.id) }
        : task
      ))

      const imageUrl = photoUrls[photo.id]
      if (imageUrl) URL.revokeObjectURL(imageUrl)
      setPhotoUrls((current) => {
        const next = { ...current }
        delete next[photo.id]
        return next
      })
      if (lightboxPhoto?.id === photo.id) setLightboxPhoto(null)
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Не удалось удалить фотографию.'
      )
    } finally {
      setDeletingPhotoIds((current) => current.filter((id) => id !== photo.id))
    }
  }

  async function deleteSelectedTask() {
    if (!selectedTask || deletingTask) return

    const confirmed = window.confirm(
      `Удалить задание «${selectedTask.title}»?\\n\\nКомментарии и фотографии этого задания тоже будут удалены. Восстановить его будет нельзя.`
    )

    if (!confirmed) return

    const taskId = selectedTask.id
    setDeletingTask(true)
    setDetailError('')

    try {
      await request(`/api/tasks/${taskId}`, { method: 'DELETE' })

      setTasks((current) => current.filter((task) => task.id !== taskId))
      setSelectedTask(null)
      setHistory([])
      setCommentText('')
      setLightboxPhoto(null)
      setPhotoUrls({})
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Не удалось удалить задание.'
      )
    } finally {
      setDeletingTask(false)
    }
  }

  async function sendComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!selectedTask || !commentText.trim()) return

    setSendingComment(true)
    setDetailError('')

    try {
      await request(`/api/tasks/${selectedTask.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentText.trim() }),
      })

      setCommentText('')
      await openDetails(selectedTask.id)
      await loadTasks()
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Не удалось отправить комментарий.'
      )
    } finally {
      setSendingComment(false)
    }
  }

  // Два независимых уровня фильтрации:
  // 1. Исполнитель — все, мои или не мои задания.
  // 2. Статус — все, новые, в процессе или выполненные.
  const visibleTasks = useMemo(() => {
    const filtered = tasks.filter((task) => {
      const matchesAssignee =
        assigneeFilter === 'all' ||
        (assigneeFilter === 'mine' && task.assignee_id === user?.id) ||
        (assigneeFilter === 'others' && task.assignee_id !== user?.id)

      const matchesStatus =
        statusFilter === 'all' || task.status === statusFilter

      return matchesAssignee && matchesStatus
    })

    // При просмотре всех статусов выполненные задания перемещаем вниз.
    if (statusFilter === 'all') {
      filtered.sort((a, b) => {
        if (a.status === 'completed' && b.status !== 'completed') return 1
        if (a.status !== 'completed' && b.status === 'completed') return -1
        return 0
      })
    }

    return filtered
  }, [tasks, assigneeFilter, statusFilter, user])

  const closeDetails = () => {
    setSelectedTask(null)
    setDetailError('')
    setLightboxPhoto(null)
  }

  const taskPhotos = (selectedTask?.photos || []).filter(
    (photo) => photo.kind !== 'completion'
  )

  const completionPhotos = (selectedTask?.photos || []).filter(
    (photo) => photo.kind === 'completion'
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
    <main className="page-shell" data-theme={theme}>
      <div className="snowfall" aria-hidden="true">
        {Array.from({ length: 34 }, (_, index) => (
          <span
            className="snowflake"
            key={index}
            style={{
              left: `${(index * 37) % 100}%`,
              animationDelay: `-${(index * 0.73) % 12}s`,
              animationDuration: `${9 + (index % 7) * 1.4}s`,
              opacity: 0.35 + (index % 5) * 0.12,
              fontSize: `${7 + (index % 4) * 3}px`,
            }}
          >
            ❄
          </span>
        ))}
      </div>
      <header className="topbar">
        <a className="brand" href="#" aria-label="Наши дела">
          <span className="brand-mark"><Home size={18} /></span>
          <span>наши дела</span>
        </a>

        <div className="topbar-right">
          <button
            className="theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}
            title={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'}
          >
            {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          {user ? (
            <button
              className="theme-toggle"
              type="button"
              onClick={pushStatus === 'on' ? disablePushNotifications : enablePushNotifications}
              disabled={pushStatus === 'busy' || pushStatus === 'unsupported'}
              title={pushStatus === 'on' ? 'Выключить уведомления' : 'Включить уведомления'}
              aria-label={pushStatus === 'on' ? 'Выключить уведомления' : 'Включить уведомления'}
            >
              {pushStatus === 'on' ? '🔔' : '🔕'}
            </button>
          ) : null}
          {user ? (
            <div className="topbar-user">
              <span className="user-greeting">{user.display_name}</span>
              <button
                className="icon-button"
                onClick={handleLogout}
                type="button"
                aria-label="Выйти"
                title="Выйти"
              >
                <LogOut size={17} />
              </button>
            </div>
          ) : (
            <span className="private-label">
              <LockKeyhole size={13} /> только для двоих
            </span>
          )}
        </div>
      </header>

      {user && pushMessage ? <p className="push-message" role="status">{pushMessage}</p> : null}

      {!user ? (
        <>
          <section className="welcome">
            <div className="eyebrow">ВАШЕ ОБЩЕЕ ПРОСТРАНСТВО</div>
            <h1>Маленькие дела.<br /><em>Общая жизнь.</em></h1>
            <p>
              Домашние задачи, договорённости и приятное чувство,
              когда всё сделано.
            </p>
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
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Введите логин"
                required
              />

              <label htmlFor="password">Пароль</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Введите пароль"
                required
              />

              {error && (
                <div className="error-message" role="alert">{error}</div>
              )}

              <button
                className="login-button"
                type="submit"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="spinner" size={17} />
                    Проверяем…
                  </>
                ) : 'Войти'}
              </button>
            </form>

            <p className="privacy-note">
              <LockKeyhole size={13} />
              Доступ только у двух участников семьи.
            </p>
          </section>
        </>
      ) : selectedTask ? (
        <section className="detail-section">
          <button
            className="back-button"
            onClick={closeDetails}
            type="button"
          >
            <ArrowLeft size={16} /> К списку дел
          </button>

          {detailLoading ? (
            <div className="empty-state">
              <LoaderCircle className="spinner" size={24} />
              <p>Загружаем задание…</p>
            </div>
          ) : (
            <>
              <div className="detail-header">
                <div>
                  <span className={`status-pill status-${selectedTask.status}`}>
                    {statusLabels[selectedTask.status] || selectedTask.status}
                  </span>
                  <span className="task-number"> № {selectedTask.id}</span>
                  <h1 className="detail-title">{selectedTask.title}</h1>
                </div>

                <div className="detail-header-actions">
                  <button
                    className="secondary-button"
                    onClick={() => openEdit(selectedTask)}
                    type="button"
                    disabled={deletingTask}
                  >
                    <Pencil size={15} /> Изменить
                  </button>
                  <button
                    className="danger-button"
                    onClick={() => void deleteSelectedTask()}
                    type="button"
                    disabled={deletingTask}
                  >
                    {deletingTask ? (
                      <LoaderCircle className="spinner" size={15} />
                    ) : (
                      <Trash2 size={15} />
                    )}
                    {deletingTask ? 'Удаляем…' : 'Удалить'}
                  </button>
                </div>
              </div>

              {selectedTask.description && (
                <p className="detail-description">
                  {selectedTask.description}
                </p>
              )}

              <div className="detail-facts">
                <div>
                  <UserRound size={16} />
                  <span>Исполнитель</span>
                  <strong>
                    {selectedTask.assignee?.display_name || 'Не назначено'}
                  </strong>
                </div>

                <div>
                  <CalendarDays size={16} />
                  <span>Срок</span>
                  <strong>
                    {selectedTask.due_date
                      ? formatDate(selectedTask.due_date)
                      : 'Не указан'}
                  </strong>
                </div>

                <div>
                  <Clock3 size={16} />
                  <span>Создано</span>
                  <strong>{formatDate(selectedTask.created_at)}</strong>
                </div>
              </div>

              {selectedTask.url && (
                <a
                  className="task-link"
                  href={selectedTask.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  Открыть прикреплённую ссылку
                </a>
              )}

              <div className="status-actions">
                <span>Изменить статус:</span>

                {(['new', 'in_progress', 'completed'] as const).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={
                        changingStatus || selectedTask.status === status
                      }
                      className={`status-choice ${
                        selectedTask.status === status ? 'chosen' : ''
                      }`}
                      onClick={() => void changeStatus(status)}
                    >
                      {status === 'completed'
                        ? <CheckCircle2 size={14} />
                        : <Circle size={14} />}
                      {statusLabels[status]}
                    </button>
                  )
                )}
              </div>

              <div className="detail-columns">
                <div className="detail-main-column">
                  <section className="detail-block">
                    <h2><Camera size={17} /> Фотографии</h2>

                    {selectedTask.photos?.length ? (
                      <div className="photo-groups">
                        {taskPhotos.length > 0 && (
                          <div className="photo-group">
                            <h3>К заданию</h3>
                            <div className="photo-gallery">
                              {taskPhotos.map((photo) => (
                                <div className="photo-thumbnail-wrap" key={photo.id}>
                                  <button
                                    className="photo-thumbnail"
                                    type="button"
                                    onClick={() => setLightboxPhoto(photo)}
                                    aria-label={`Открыть фотографию ${photo.original_name}`}
                                  >
                                    {photoUrls[photo.id] ? (
                                      <img src={photoUrls[photo.id]} alt={photo.original_name} />
                                    ) : (
                                      <span className="photo-loading">
                                        <LoaderCircle className="spinner" size={20} />
                                      </span>
                                    )}
                                  </button>
                                  <button
                                    className="photo-delete-button"
                                    type="button"
                                    disabled={deletingPhotoIds.includes(photo.id)}
                                    onClick={() => void deletePhoto(photo)}
                                    aria-label={`Удалить фотографию ${photo.original_name}`}
                                    title="Удалить фотографию"
                                  >
                                    {deletingPhotoIds.includes(photo.id)
                                      ? <LoaderCircle className="spinner" size={15} />
                                      : <Trash2 size={15} />}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {completionPhotos.length > 0 && (
                          <div className="photo-group">
                            <h3>Фотоотчёт о выполнении</h3>
                            <div className="photo-gallery">
                              {completionPhotos.map((photo) => (
                                <div className="photo-thumbnail-wrap" key={photo.id}>
                                  <button
                                    className="photo-thumbnail"
                                    type="button"
                                    onClick={() => setLightboxPhoto(photo)}
                                    aria-label={`Открыть фотографию ${photo.original_name}`}
                                  >
                                    {photoUrls[photo.id] ? (
                                      <img src={photoUrls[photo.id]} alt={photo.original_name} />
                                    ) : (
                                      <span className="photo-loading">
                                        <LoaderCircle className="spinner" size={20} />
                                      </span>
                                    )}
                                  </button>
                                  <button
                                    className="photo-delete-button"
                                    type="button"
                                    disabled={deletingPhotoIds.includes(photo.id)}
                                    onClick={() => void deletePhoto(photo)}
                                    aria-label={`Удалить фотографию ${photo.original_name}`}
                                    title="Удалить фотографию"
                                  >
                                    {deletingPhotoIds.includes(photo.id)
                                      ? <LoaderCircle className="spinner" size={15} />
                                      : <Trash2 size={15} />}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="muted-text">Фотографий пока нет.</p>
                    )}
                  </section>

                  <section className="detail-block">
                    <h2>
                      <MessageCircle size={17} />
                      Комментарии
                      <span className="count-bubble">
                        {selectedTask.comments?.length ?? selectedTask.comments_count ?? 0}
                      </span>
                    </h2>

                    {selectedTask.comments?.length ? (
                      <div className="comment-list">
                        {selectedTask.comments.map((comment) => (
                          <article className="comment" key={comment.id}>
                            <div className="comment-author">
                              {comment.display_name || 'Участник'}
                              <time>{formatDate(comment.created_at)}</time>
                            </div>
                            <p>{comment.body}</p>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="muted-text">
                        Пока нет комментариев. Можно оставить первое сообщение.
                      </p>
                    )}

                    <form className="comment-form" onSubmit={sendComment}>
                      <textarea
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Написать комментарий…"
                        rows={3}
                      />

                      <button
                        className="primary-button"
                        disabled={sendingComment || !commentText.trim()}
                        type="submit"
                      >
                        {sendingComment ? (
                          <LoaderCircle className="spinner" size={16} />
                        ) : (
                          <Send size={15} />
                        )}
                        Отправить
                      </button>
                    </form>
                  </section>
                </div>

                <aside className="detail-side-column">
                  <section className="detail-block">
                    <h2><Clock3 size={17} /> История</h2>

                    {history.length ? (
                      <div className="history-list">
                        {history.map((item) => (
                          <div className="history-item" key={item.id}>
                            <span className="history-dot" />
                            <div>
                              <p>
                                {item.description ||
                                  item.details ||
                                  item.action ||
                                  item.event_type ||
                                  'Изменение задания'}
                              </p>
                              <small>
                                {formatDate(item.created_at)}
                                {(item.user?.display_name ||
                                  item.actor?.display_name)
                                  ? ` · ${item.user?.display_name || item.actor?.display_name}`
                                  : ''}
                              </small>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="muted-text">История пока пуста.</p>
                    )}
                  </section>
                </aside>
              </div>

              {detailError && (
                <div className="error-message" role="alert">
                  {detailError}
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <>
          <section className="family-banner">
            <div className="family-banner-photo" aria-hidden="true">
              <img
                src={`${import.meta.env.BASE_URL}family_photo.png`}
                alt=""
                onLoad={() => setFamilyPhotoLoaded(true)}
                onError={() => setFamilyPhotoLoaded(false)}
              />
              {!familyPhotoLoaded && (
                <div className="family-photo-placeholder">
                  <Home size={30} />
                  <span>Наше семейное фото</span>
                </div>
              )}
            </div>
            <div className="family-banner-copy">
              <span className="eyebrow">ВАШЕ ОБЩЕЕ ПРОСТРАНСТВО</span>
              <h1>Маленькие дела.<br />Общая жизнь.</h1>
              <p>Всё важное для дома — в одном месте.</p>
            </div>
            <div className="task-count">
              <ClipboardList size={19} />
              <strong>{tasks.length}</strong>
              <span>
                {tasks.length === 1
                  ? 'дело'
                  : tasks.length > 1 && tasks.length < 5
                    ? 'дела'
                    : 'дел'}
              </span>
            </div>
          </section>
          <section className="tasks-section">
            <div className="section-title-row">
              <div>
                <h2>Общие задания</h2>
                <p>Ваш список домашних дел</p>
              </div>

              <div className="section-actions">
                <button
                  className="refresh-button"
                  onClick={() => void loadTasks()}
                  disabled={tasksLoading}
                  type="button"
                >
                  <RefreshCw
                    size={15}
                    className={tasksLoading ? 'spinner' : ''}
                  />
                  Обновить
                </button>

                <button
                  className="primary-button new-task-button"
                  onClick={openCreate}
                  type="button"
                >
                  <Plus size={16} /> Новое дело
                </button>
              </div>
            </div>

            <div className="filter-groups">
              <div className="filter-group">
                <span className="filter-group-label">Исполнитель</span>
                <nav className="filters" aria-label="Фильтр по исполнителю">
                  {([
                    ['all', 'Все'],
                    ['mine', 'Мои'],
                    ['others', 'Не мои'],
                  ] as [AssigneeFilter, string][]).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`filter-chip ${assigneeFilter === value ? 'active' : ''}`}
                      onClick={() => setAssigneeFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              </div>

              <div className="filter-group">
                <span className="filter-group-label">Статус</span>
                <nav className="filters" aria-label="Фильтр по статусу">
                  {([
                    ['all', 'Все статусы'],
                    ['new', 'Новые'],
                    ['in_progress', 'В процессе'],
                    ['completed', 'Выполнены'],
                  ] as [StatusFilter, string][]).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`filter-chip ${statusFilter === value ? 'active' : ''}`}
                      onClick={() => setStatusFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              </div>
            </div>

            {tasksError && (
              <div className="error-message task-error" role="alert">
                {tasksError}
              </div>
            )}

            {tasksLoading && tasks.length === 0 ? (
              <div className="empty-state">
                <LoaderCircle className="spinner" size={24} />
                <p>Загружаем задания…</p>
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <ClipboardList size={25} />
                </div>
                <h3>
                  {tasks.length === 0
                    ? 'Пока всё спокойно'
                    : 'Здесь пока пусто'}
                </h3>
                <p>
                  {tasks.length === 0
                    ? 'Создайте первое общее дело — и оно появится здесь.'
                    : 'Для выбранного фильтра заданий нет.'}
                </p>
                {tasks.length === 0 && (
                  <button
                    className="primary-button"
                    onClick={openCreate}
                    type="button"
                  >
                    <Plus size={16} /> Создать первое дело
                  </button>
                )}
              </div>
            ) : (
              <div className="task-list">
                {visibleTasks.map((task) => (
                  <article
                    className={`task-card task-card-${task.status}`}
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => void openDetails(task.id)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        void openDetails(task.id)
                      }
                    }}
                  >
                    <div className="task-card-top">
                      <span className={`status-pill status-${task.status}`}>
                        {statusLabels[task.status] || 'Новое'}
                      </span>
                      <span className="task-number">№ {task.id}</span>
                    </div>

                    <h3>{task.title}</h3>

                    {task.description && (
                      <p className="task-description">{task.description}</p>
                    )}

                    <div className="task-meta">
                      <span className="assignee">
                        <span className="avatar">
                          {(task.assignee?.display_name || '?').slice(0, 1)}
                        </span>
                        {task.assignee?.display_name || 'Не назначено'}
                      </span>

                      {task.due_date && (
                        <span className="meta-item">
                          <CalendarDays size={14} />
                          {formatDate(task.due_date)}
                        </span>
                      )}

                      <span className="meta-item">
                        <MessageCircle size={14} />
                        {task.comments_count || 0}
                      </span>
                    </div>

                    {task.photos?.length > 0 && (
                      <div className="photo-note">
                        <Camera size={13} />
                        {task.photos.length}{' '}
                        {task.photos.length === 1
                          ? 'фотография'
                          : 'фотографии'}
                      </div>
                    )}
                    <div className="task-status-actions" aria-label={`Изменить статус задания «${task.title}»`}>
                      <button
                        type="button"
                        className={`task-status-button task-status-new${task.status === 'new' ? ' active' : ''}`}
                        title="Новое"
                        aria-label="Установить статус: новое"
                        aria-pressed={task.status === 'new'}
                        disabled={updatingTaskIds.includes(task.id)}
                        onClick={(event) => {
                          event.stopPropagation()
                          void changeListTaskStatus(task.id, 'new')
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <span className="status-new-label">NEW</span>
                      </button>
                      <button
                        type="button"
                        className={`task-status-button task-status-progress${task.status === 'in_progress' ? ' active' : ''}`}
                        title="В процессе"
                        aria-label="Установить статус: в процессе"
                        aria-pressed={task.status === 'in_progress'}
                        disabled={updatingTaskIds.includes(task.id)}
                        onClick={(event) => {
                          event.stopPropagation()
                          void changeListTaskStatus(task.id, 'in_progress')
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        ⏳
                      </button>
                      <button
                        type="button"
                        className={`task-status-button task-status-completed${task.status === 'completed' ? ' active' : ''}`}
                        title="Выполнено"
                        aria-label="Установить статус: выполнено"
                        aria-pressed={task.status === 'completed'}
                        disabled={updatingTaskIds.includes(task.id)}
                        onClick={(event) => {
                          event.stopPropagation()
                          void changeListTaskStatus(task.id, 'completed')
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <span className="status-completed-label" aria-hidden="true">✓</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {lightboxPhoto && (
        <div
          className="lightbox-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightboxPhoto(null)
          }}
        >
          <button
            className="lightbox-close"
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Закрыть фотографию"
          >
            <X size={22} />
          </button>

          <div className="lightbox-content">
            {photoUrls[lightboxPhoto.id] ? (
              <img
                src={photoUrls[lightboxPhoto.id]}
                alt={lightboxPhoto.original_name}
              />
            ) : (
              <div className="lightbox-loading">
                <LoaderCircle className="spinner" size={28} />
                <span>Загружаем фотографию…</span>
              </div>
            )}
            <div className="lightbox-photo-actions">
              <p>{lightboxPhoto.original_name}</p>
              <button
                className="danger-button lightbox-delete-button"
                type="button"
                disabled={deletingPhotoIds.includes(lightboxPhoto.id)}
                onClick={() => void deletePhoto(lightboxPhoto)}
              >
                {deletingPhotoIds.includes(lightboxPhoto.id)
                  ? <LoaderCircle className="spinner" size={16} />
                  : <Trash2 size={16} />}
                Удалить фото
              </button>
            </div>
          </div>
        </div>
      )}

      {editorOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingTask) {
              setEditorOpen(false)
            }
          }}
        >
          <section
            className="editor-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-title"
          >
            <div className="modal-heading">
              <div>
                <div className="eyebrow">ОБЩИЕ ДЕЛА</div>
                <h2 id="editor-title">
                  {editingTask ? 'Редактировать дело' : 'Новое дело'}
                </h2>
              </div>

              <button
                className="icon-button"
                type="button"
                onClick={() => setEditorOpen(false)}
                disabled={savingTask}
                aria-label="Закрыть"
              >
                <X size={18} />
              </button>
            </div>

            <form className="task-form" onSubmit={saveTask}>
              <label htmlFor="task-title">Название дела *</label>
              <input
                id="task-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Например, купить продукты"
                required
                maxLength={200}
              />

              <label htmlFor="task-description">Описание и комментарий</label>
              <textarea
                id="task-description"
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Что нужно сделать?"
              />

              <label htmlFor="task-url">Ссылка</label>
              <input
                id="task-url"
                type="url"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://…"
              />

              <div className="form-two-columns">
                <div>
                  <label htmlFor="task-due">Срок выполнения</label>
                  <input
                    id="task-due"
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  />
                </div>

                <div>
                  <label htmlFor="task-assignee">Кому поручить</label>
                  <select
                    id="task-assignee"
                    value={form.assignee_id}
                    onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}
                  >
                    <option value="">Не назначено</option>
                    {users.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.display_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label htmlFor="task-photos">Фотографии к заданию</label>
              <input
                id="task-photos"
                className="file-input"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => setTaskFiles(Array.from(e.target.files || []))}
              />
              <small className="field-hint">
                {taskFiles.length
                  ? `Выбрано файлов: ${taskFiles.length}`
                  : 'Можно выбрать несколько фотографий.'}
              </small>

              <label htmlFor="completion-photos">Фотоотчёт о выполнении</label>
              <input
                id="completion-photos"
                className="file-input"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => setCompletionFiles(Array.from(e.target.files || []))}
              />
              <small className="field-hint">
                Фото будут прикреплены к заданию как отчёт о выполнении.
              </small>

              <div className="modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  disabled={savingTask}
                >
                  Отмена
                </button>

                <button
                  className="primary-button"
                  type="submit"
                  disabled={savingTask || !form.title.trim()}
                >
                  {savingTask ? (
                    <>
                      <LoaderCircle className="spinner" size={16} />
                      Сохраняем…
                    </>
                  ) : 'Сохранить дело'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showExitHint && (
        <div
          role="status"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'calc(24px + env(safe-area-inset-bottom))',
            transform: 'translateX(-50%)',
            zIndex: 10000,
            padding: '12px 18px',
            borderRadius: '999px',
            background: '#29352e',
            color: '#ffffff',
            fontSize: '14px',
            lineHeight: 1.4,
            textAlign: 'center',
            boxShadow: '0 4px 18px rgba(0, 0, 0, 0.18)',
            whiteSpace: 'nowrap',
            maxWidth: 'calc(100vw - 32px)',
          }}
        >
          Нажмите ещё раз, чтобы выйти
        </div>
      )}

      <footer>
        Сделано для вас двоих <span>♥</span>
      </footer>
    </main>
  )
}
