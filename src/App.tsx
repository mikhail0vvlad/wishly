import { HolidayWreath } from './HolidayWreath'
import { useEffect, useRef, useState } from 'react'
import { Cat } from './Cat'
import './cats.css'
import { Board } from './Board'
import { Dialog, FormError, GiftForm, httpUrl, ListForm } from './forms'
import { importWishlist } from './import'
import type { Gift, MyReservation, Reservation, SessionInfo, Wishlist } from './model'
import { store, uploadImage } from './store'

const home = '#/'
const booked = '#/reservations'
const pendingKey = 'wishly:reserve-after-login'
const listLink = (id: string) => '#/list/' + encodeURIComponent(id)

type Screen =
  | { kind: 'home'; lists: Wishlist[] }
  | { kind: 'booked'; bookings: MyReservation[] }
  | { kind: 'import'; token: string }
  | { kind: 'list'; list: Wishlist; gifts: Gift[]; statuses: Record<string, Reservation> }
  | { kind: 'unavailable' | 'not-found' }
type Page = Screen & { session: SessionInfo | null }
type Overlay =
  | { kind: 'list'; list?: Wishlist }
  | { kind: 'gift'; gift?: Gift }
  | { kind: 'remove-gift'; gift: Gift }
  | { kind: 'remove-list'; list: Wishlist }
  | { kind: 'reserve'; gift: Gift }
  | { kind: 'share'; url: string }

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить действие. Попробуйте ещё раз.'
}

async function load(route: string): Promise<Page> {
  const session = await store.session()
  if (route === home || route === '#/me') return { kind: 'home', session, lists: session ? await store.mine() : [] }
  if (route === booked) return { kind: 'booked', session, bookings: session ? await store.myReservations() : [] }
  const token = /^#\/import\/([a-zA-Z0-9_-]+)$/.exec(route)?.[1]
  if (token) return { kind: 'import', session, token }
  const id = /^#\/list\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(route)?.[1]
  if (!id) return { kind: 'not-found', session }
  const list = await store.getList(id)
  if (!list) return { kind: 'unavailable', session }
  const [gifts, statuses] = await Promise.all([
    store.gifts(list.id),
    list.owner_id === session?.id ? {} : store.reservations(list.id),
  ])
  return { kind: 'list', session, list, gifts, statuses }
}

// Vite serves this module from src/ in development and assets/ in a build.
const appRoot = new URL('..', new URL(import.meta.url))
function currentRoute() {
  const path = window.location.pathname
  if (path !== appRoot.pathname && path !== appRoot.pathname + 'index.html') return '#/404'
  return window.location.hash || home
}

export default function App() {
  const taps = useRef({ count: 0, last: 0 })
  const [secret, setSecret] = useState(0)
  function tapBrand() {
    const now = performance.now()
    const count = now - taps.current.last <= 1000 ? taps.current.count + 1 : 1
    taps.current = { count: count % 5, last: now }
    if (count < 5) return
    setSecret(value => value + 1)
  }
  useEffect(() => {
    if (!secret) return
    const timer = window.setTimeout(() => setSecret(0), 3500)
    return () => window.clearTimeout(timer)
  }, [secret])
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    const changed = () => setRoute(currentRoute())
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  return <>
    <ScreenView key={route} route={route} onBrandClick={tapBrand} />
    {secret > 0 && <div className="wish-toast" role="status"><Cat key={secret} mood="secret" /> <span>Мяу!<br /><a className="wish-cat-credit" href="https://t.me/addstickers/hangout_chat_by_fStikBot" target="_blank" rel="noreferrer">Стикерпак</a></span></div>}
  </>
}

function ScreenView({ route, onBrandClick }: { route: string; onBrandClick: () => void }) {
  const [page, setPage] = useState<Page>()
  const [failure, setFailure] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ text: string; mood?: 'dance' | 'copied' }>()
  const [dismissing, setDismissing] = useState<string[]>([])
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>()
  const running = useRef(false)
  const refresh = () => setVersion(v => v + 1)

  useEffect(() => {
    let active = true
    load(route).then(next => {
      if (!active) return
      setFailure('')
      setPage(next)
      if (next.kind !== 'list' || !next.session) return
      const pending = sessionStorage.getItem(pendingKey)
      if (!pending) return
      sessionStorage.removeItem(pendingKey)
      const gift = next.gifts.find(g => next.list.id + '/' + g.id === pending)
      if (!gift || next.list.owner_id === next.session.id) return
      if (next.statuses[gift.id] === 'available') setOverlay({ kind: 'reserve', gift })
      else if (next.statuses[gift.id] === 'taken') setNotice({ text: 'Этот подарок уже забронирован.' })
    }).catch(e => { if (active) setFailure(message(e)) })
    return () => { active = false }
  }, [route, version])

  const publicId = page?.kind === 'list' && page.session?.id !== page.list.owner_id ? page.list.id : undefined
  useEffect(() => {
    if (!publicId) return
    const update = () => { if (!document.hidden && !running.current) refresh() }
    const timer = window.setInterval(update, 30000)
    window.addEventListener('focus', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [publicId])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(undefined), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  function show(next?: Overlay) { setError(''); setOverlay(next) }
  async function act(work: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try { await work() }
    catch (e) { setError(message(e)) }
    finally { running.current = false; setBusy(false) }
  }
  const login = () => void act(store.login)
  const close = () => { if (!running.current) show() }
  function changeBooking(id: string, cancel: boolean) {
    void act(async () => {
      try {
        if (cancel) await store.cancel(id)
        else await store.reserve(id)
        setNotice(cancel ? { text: 'Бронирование отменено' } : { text: 'Подарок забронирован', mood: 'dance' })
      } finally { setOverlay(undefined); refresh() }
    })
  }
  function share(list: Wishlist) {
    if (!list.is_public) { show({ kind: 'list', list }); setError('Откройте доступ по ссылке, чтобы поделиться списком.'); return }
    const url = new URL(window.location.pathname, window.location.origin)
    url.hash = listLink(list.id)
    void act(async () => {
      try { await navigator.clipboard.writeText(url.href); setNotice({ text: 'Ссылка скопирована', mood: 'copied' }) }
      catch { show({ kind: 'share', url: url.href }) }
    })
  }
  const loginButton = <button className="wish-control wish-primary" disabled={busy} onClick={login}>Войти через Яндекс ID</button>
  const currentList = page?.kind === 'list' ? page.list : undefined
  const owner = Boolean(currentList && page?.session?.id === currentList.owner_id)

  return <div className="wish-app">
    {page?.kind === 'list' && !failure ? <Board list={page.list} gifts={page.gifts} statuses={page.statuses}
      owner={owner} busy={busy} onBrandClick={onBrandClick}
      dismissing={dismissing} onDismissed={id => {
        setPage(current => current?.kind === 'list' ? { ...current, gifts: current.gifts.filter(g => g.id !== id) } : current)
        setDismissing(ids => ids.filter(value => value !== id))
        refresh()
      }} onAccount={() => { window.location.hash = home }}
      onShare={() => share(page.list)} onAdd={() => show({ kind: 'gift' })}
      onEditList={() => show({ kind: 'list', list: page.list })}
      onEdit={gift => show({ kind: 'gift', gift })} onDelete={gift => show({ kind: 'remove-gift', gift })}
      onReserve={gift => page.session ? changeBooking(gift.id, false) : show({ kind: 'reserve', gift })}
      onCancelReservation={gift => changeBooking(gift.id, true)} />
      : <main className="wish-page-state">
        <nav className="wish-page-nav" aria-label="Навигация">
          <a className="wish-brand" href={new URL(home, appRoot).href} onClick={onBrandClick}><HolidayWreath />Wishly</a>
          <div className="wish-nav-links">
            {page?.kind !== 'home' && <a href={new URL(home, appRoot).href}>Мои списки</a>}
            {page?.session && page.kind !== 'booked' && <a href={new URL(booked, appRoot).href}>Мои бронирования</a>}
            {page?.session && <button className="wish-control" disabled={busy} onClick={() => void act(async () => {
              await store.logout(); setPage(undefined); window.location.hash = home; refresh()
            })}>Выйти</button>}
          </div>
        </nav>
        <section className="wish-page-message">
          {failure ? <><h1>Не удалось открыть страницу</h1><FormError message={failure} />
            <button className="wish-control" onClick={refresh}>Повторить</button>{!page?.session && loginButton}</>
          : !page ? <p role="status">Загружаем…</p>
          : page.kind === 'home' ? <>
            <h1>Мои списки</h1>
            {!page.lists.length && <p>{page.session ? 'Здесь появится ваш первый вишлист.' : 'Соберите подарки в вишлист и поделитесь им с друзьями.'}</p>}
            {page.session ? <button className="wish-control wish-primary" disabled={busy} onClick={() => show({ kind: 'list' })}>Создать список</button> : loginButton}
            {page.lists.length > 0 && <ul className="wish-account-lists">{page.lists.map(list =>
              <li key={list.id}><a href={listLink(list.id)}>{list.title}</a></li>)}</ul>}
          </> : page.kind === 'booked' ? <>
            <h1>Мои бронирования</h1>
            {!page.session ? loginButton : page.bookings.length ? <ul className="wish-account-lists">{page.bookings.map(b =>
              <li key={b.gift_id}><div><strong>{b.gift_title}</strong><br/>{b.wishlist_id ? <a href={listLink(b.wishlist_id)}>{b.wishlist_title}</a> : <small>{b.wishlist_title}</small>}</div>
                <button className="wish-control" disabled={busy} onClick={() => changeBooking(b.gift_id, true)}>Отменить бронирование</button></li>)}</ul>
              : <p>Пока нет забронированных подарков.</p>}
          </> : page.kind === 'import' ? <>
            <h1>🎄 Мой вишлист на Новый год 2027</h1>
            <p>Список будет доступен по ссылке.</p>
            <p>{page.session ? 'Добавить шесть подарков в аккаунт «' + page.session.name + '»?' : 'Войдите в свой аккаунт, чтобы добавить шесть подарков.'}</p>
            {page.session ? <button className="wish-control wish-primary" disabled={busy} onClick={() => void act(async () => {
              const id = await importWishlist(page.token)
              window.location.replace(listLink(id))
            })}>Добавить в мои списки</button> : loginButton}
          </> : page.kind === 'not-found' ? <><Cat mood="confused" /><h1>404 — Страница не найдена</h1><a href={new URL(home, appRoot).href}>На главную</a></>
          : <><Cat mood="confused" /><h1>Список недоступен</h1><p>Проверьте ссылку или войдите в аккаунт владельца.</p>{!page.session && loginButton}</>}
        </section>
      </main>}
    {!overlay && <FormError message={error} />}
    {overlay?.kind === 'reserve' && <Dialog title={overlay.gift.title} onClose={close}>
      <p>{page?.session ? 'Забронировать этот подарок?' : 'Войдите, чтобы забронировать подарок.'}</p>
      <FormError message={error} />
      <button className="wish-control wish-primary" disabled={busy} onClick={() => {
        if (page?.session) { changeBooking(overlay.gift.id, false); return }
        void act(async () => {
          sessionStorage.setItem(pendingKey, overlay.gift.wishlist_id + '/' + overlay.gift.id)
          try { await store.login() }
          catch (e) { sessionStorage.removeItem(pendingKey); throw e }
        })
      }}>{page?.session ? 'Забронировать' : 'Войти через Яндекс ID'}</button>
    </Dialog>}
    {overlay?.kind === 'list' && <Dialog title={overlay.list ? 'Редактировать список' : 'Новый список'} onClose={close}>
      <ListForm list={overlay.list} busy={busy} error={error} onCancel={close} onSave={input => void act(async () => {
        if (!input.title.trim()) throw new Error('Введите название списка.')
        const saved = await store.saveList(input, overlay.list?.id)
        show(); window.location.hash = listLink(saved.id); refresh()
      })} />
      {overlay.list && <button className="wish-control wish-danger" disabled={busy} onClick={() => show({ kind: 'remove-list', list: overlay.list! })}>Удалить список</button>}
    </Dialog>}
    {overlay?.kind === 'gift' && currentList && owner && <Dialog title={overlay.gift ? 'Редактировать подарок' : 'Добавить подарок'} onClose={close}>
      <GiftForm gift={overlay.gift} busy={busy} error={error} onCancel={close} onSave={(input, image) => void act(async () => {
        if (!input.title.trim()) throw new Error('Введите название подарка.')
        if (input.price !== null && (!Number.isFinite(input.price) || input.price < 0)) throw new Error('Введите корректную цену.')
        if (!image && input.image_url && !httpUrl(input.image_url) && input.image_url !== overlay.gift?.image_url) {
          throw new Error('Введите ссылку на фото или выберите файл.')
        }
        const image_url = image ? await uploadImage(image, currentList.id) : input.image_url
        await store.saveGift(currentList.id, { ...input, image_url }, overlay.gift?.id)
        show(); refresh()
      })} />
    </Dialog>}
    {(overlay?.kind === 'remove-gift' || overlay?.kind === 'remove-list') && <Dialog title={overlay.kind === 'remove-gift' ? 'Удалить подарок?' : 'Удалить список?'} onClose={close}>
      <p>{overlay.kind === 'remove-gift' ? overlay.gift.title : overlay.list.title}</p>
      <FormError message={error} />
      <div className="wish-actions"><button className="wish-control" disabled={busy} onClick={close}>Отмена</button>
        <button className="wish-control wish-danger" disabled={busy} onClick={() => void act(async () => {
          if (overlay.kind === 'remove-gift') {
            await store.deleteGift(overlay.gift.id)
            setDismissing(ids => [...ids, overlay.gift.id])
            show()
            return
          }
          await store.deleteList(overlay.list.id)
          window.location.hash = home
          show(); refresh()
        })}>Удалить</button></div>
    </Dialog>}
    {overlay?.kind === 'share' && <Dialog title="Ссылка на список" onClose={close}>
      <label>Скопируйте ссылку<input readOnly value={overlay.url} autoFocus onFocus={e => e.currentTarget.select()} /></label>
    </Dialog>}
    <div role="status" className={notice ? 'wish-toast' : 'wish-live'}>{notice?.mood && <Cat key={notice.mood} mood={notice.mood} />} {notice?.text}</div>
  </div>
}
