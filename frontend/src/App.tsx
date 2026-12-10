import { Check, ClipboardList, Heart, LockKeyhole } from 'lucide-react'

export default function App() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Наши дела">
          <span className="brand-mark"><Heart size={17} /></span>
          <span>наши дела</span>
        </a>
        <span className="private-label"><LockKeyhole size={13} /> только для двоих</span>
      </header>

      <section className="welcome">
        <div className="eyebrow">ВАШЕ ОБЩЕЕ ПРОСТРАНСТВО</div>
        <h1>Маленькие дела.<br /><em>Общая жизнь.</em></h1>
        <p>Домашние задачи, договорённости и приятное чувство, когда всё сделано.</p>
      </section>

      <section className="preview-card" aria-label="Предварительный вид приложения">
        <div className="card-heading">
          <div className="heading-icon"><ClipboardList size={19} /></div>
          <div>
            <h2>Общие задания</h2>
            <span>Здесь появятся ваши дела</span>
          </div>
          <span className="count-pill">0</span>
        </div>
        <div className="empty-state">
          <div className="check-art"><Check size={25} /></div>
          <h3>Пока всё спокойно</h3>
          <p>Когда добавите первое задание, оно появится здесь.</p>
        </div>
      </section>

      <footer>Сделано для вас двоих <span>♥</span></footer>
    </main>
  )
}
