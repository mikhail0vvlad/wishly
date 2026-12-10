import { useEffect, useRef, useState } from 'react'
import { Board } from './Board'
import { Dialog, FormError, GiftDetails, GiftForm, httpUrl, ListForm } from './forms'
import type { Gift, GiftInput, ListInput, Reservation, SessionInfo, Wishlist } from './model'
import { demoGifts, demoList } from './seed'
import { demoStore, store, uploadImage } from './store'

const home = '#/'
const account = '#/me'
const publicDemoId = 'demo-2027'
const publicDemo = '#/list/' + publicDemoId

function listIdFor(hash: string) {
  if (!hash || hash === '#/' || hash === '#/list/' + publicDemoId) return demoList.id
  const match = /^#\/list\/([^/]+)$/.exec(hash)
  if (!match) return null
  try {
    const id = decodeURIComponent(match[1])
    return id === publicDemoId ? demoList.id : id
  } catch {
    return null
  }
}

function listHash(id: string) {
  return '#/list/' + encodeURIComponent(id)
}

function initialTheme() {
  try {
    const value = window.localStorage.getItem('wishly-theme')
    if (value === 'dark' || value === 'light') return value === 'dark'
  } catch {
    // The theme can still be changed for the current page.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Не удалось выполнить действие. Попробуйте ещё раз.'
}

type LoadedList = {
  list: Wishlist
  gifts: Gift[]
  statuses: Record<string, Reservation>
  session: SessionInfo | null
}

type ListResult = { key: string } & (
  | { kind: 'ready'; data: LoadedList }
  | { kind: 'unavailable'; session: SessionInfo | null }
  | { kind: 'error'; message: string }
)

type AccountResult =
  | { kind: 'ready'; session: SessionInfo | null; lists: Wishlist[] }
  | { kind: 'error'; message: string }

type Overlay =
  | { type: 'list'; list?: Wishlist }
  | { type: 'gift'; id: string }
  | { type: 'gift-form'; gift?: Gift }
  | { type: 'delete-gift'; gift: Gift }
  | { type: 'delete-list'; list: Wishlist }
  | { type: 'share'; url: string | null }

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash || home)
  const [background, setBackground] = useState(() => hash === account ? home : hash)
  const [dark, setDark] = useState(initialTheme)
  const [result, setResult] = useState<ListResult>()
  const [profile, setProfile] = useState<AccountResult>()
  const [demoCabinet, setDemoCabinet] = useState(store.demo)
  const [version, setVersion] = useState(0)
  const [previewId, setPreviewId] = useState<string>()
  const [overlay, setOverlay] = useState<Overlay>()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState<{ message: string }>()
  const running = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)

  const showingAccount = hash === account
  const activeHash = showingAccount ? background : hash
  const listId = listIdFor(activeHash)
  const seed = listId === demoList.id
  const demoOwner = seed && activeHash === home
  const source = listId?.startsWith('demo-') ? demoStore : store
  const accountSource = demoCabinet ? demoStore : store
  const key = activeHash
  const current = result?.key === key ? result : undefined
  const data = current?.kind === 'ready' ? current.data : undefined
  const previewing = Boolean(data && previewId === data.list.id && data.session?.id === data.list.owner_id)
  const owner = Boolean(data && !previewing && (demoOwner || (!seed && data.session?.id === data.list.owner_id)))

  useEffect(() => {
    function routeChanged() {
      const next = window.location.hash || home
      setHash(next)
      if (next === account) setProfile(undefined)
      else {
        setBackground(next)
        setPreviewId(undefined)
      }
      setOverlay(undefined)
      setActionError('')
    }
    window.addEventListener('hashchange', routeChanged)
    routeChanged()
    return () => window.removeEventListener('hashchange', routeChanged)
  }, [])

  useEffect(() => {
    if (!listId) return
    const id = listId
    let active = true
    async function load() {
      try {
        const session = await source.session()
        const list = await source.getList(id)
        if (!list && demoOwner) {
          if (active) setResult({ key, kind: 'ready', data: { list: demoList, gifts: demoGifts, statuses: {}, session } })
          return
        }
        if (!list || (!list.is_public && !demoOwner && (seed || session?.id !== list.owner_id))) {
          if (active) setResult({ key, kind: 'unavailable', session })
          return
        }
        const isOwner = session?.id === list.owner_id
        const localGuest = source.demo && (seed || !isOwner || previewId === id)
        const cloudGuest = !source.demo && session && !isOwner
        const [gifts, statuses] = await Promise.all([
          source.gifts(id),
          list.is_public && !demoOwner && (localGuest || cloudGuest) ? source.reservations(id) : {},
        ])
        if (active) setResult({ key, kind: 'ready', data: { list, gifts, statuses, session } })
      } catch (error) {
        if (active) setResult({ key, kind: 'error', message: errorMessage(error) })
      }
    }
    void load()
    return () => { active = false }
  }, [demoOwner, key, listId, previewId, seed, source, version])

  useEffect(() => {
    if (!showingAccount) return
    let active = true
    async function load() {
      try {
        const session = await accountSource.session()
        const lists = session ? await accountSource.mine() : []
        if (active) setProfile({ kind: 'ready', session, lists })
      } catch (error) {
        if (active) setProfile({ kind: 'error', message: errorMessage(error) })
      }
    }
    void load()
    return () => { active = false }
  }, [accountSource, showingAccount, version])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      window.localStorage.setItem('wishly-theme', dark ? 'dark' : 'light')
    } catch {
      // The selected theme still applies until the next reload.
    }
  }, [dark])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(undefined), 3500)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    if (!showingAccount && (!listId || current?.kind === 'error' || current?.kind === 'unavailable')) {
      heading.current?.focus()
    }
  }, [current?.kind, listId, showingAccount])

  function navigate(next: string) {
    window.location.hash = next
  }

  function show(next?: Overlay) {
    setActionError('')
    setOverlay(next)
  }

  function refresh() {
    setVersion((previous) => previous + 1)
  }

  async function act(work: () => Promise<void>, success?: string) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setActionError('')
    try {
      await work()
      if (success) setNotice({ message: success })
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  function login(adapter: typeof store) {
    void act(async () => {
      await adapter.login()
      refresh()
    }, adapter.demo ? 'Вы вошли в демо-аккаунт' : undefined)
  }

  function logout(adapter: typeof store) {
    void act(async () => {
      await adapter.logout()
      setProfile(undefined)
      setResult(undefined)
      if (data && !seed && !data.list.is_public && adapter === source) {
        setBackground(home)
        if (!showingAccount) navigate(home)
      }
      refresh()
    }, 'Вы вышли из аккаунта')
  }

  function saveList(input: ListInput, previous?: Wishlist) {
    void act(async () => {
      if (!input.title) throw new Error('Введите название списка.')
      const adapter = previous ? source : accountSource
      if (previous && demoOwner && !await demoStore.session()) await demoStore.login()
      const saved = await adapter.saveList(input, previous?.id)
      setOverlay(undefined)
      if (!previous) navigate(listHash(saved.id))
      refresh()
    }, previous ? 'Список обновлён' : 'Список создан')
  }

  function removeList(list: Wishlist) {
    void act(async () => {
      await source.deleteList(list.id)
      setOverlay(undefined)
      navigate(home)
      refresh()
    }, 'Список удалён')
  }

  function saveGift(input: GiftInput, image?: File, previous?: Gift) {
    if (!data) return
    const id = data.list.id
    void act(async () => {
      if (!input.title) throw new Error('Введите название подарка.')
      if (input.price !== null && (!Number.isFinite(input.price) || input.price < 0)) {
        throw new Error('Введите корректную цену.')
      }
      if (!image && input.image_url && !httpUrl(input.image_url) && input.image_url !== previous?.image_url) {
        throw new Error('Введите ссылку на изображение, начинающуюся с https:// или http://.')
      }
      if (demoOwner && !await demoStore.session()) await demoStore.login()
      const image_url = image ? await uploadImage(image, id) : input.image_url
      await source.saveGift(id, { ...input, image_url }, previous?.id)
      setOverlay(undefined)
      refresh()
    }, previous ? 'Подарок обновлён' : 'Подарок добавлен')
  }

  function removeGift(gift: Gift) {
    void act(async () => {
      if (demoOwner && !await demoStore.session()) await demoStore.login()
      await source.deleteGift(gift.id)
      setOverlay(undefined)
      refresh()
    }, 'Подарок удалён')
  }

  function reserve(gift: Gift, cancel: boolean) {
    void act(async () => {
      if (cancel) await source.cancel(gift.id)
      else await source.reserve(gift.id)
      const statuses = await source.reservations(gift.wishlist_id)
      setResult((previous) => previous?.key === key && previous.kind === 'ready'
        ? { ...previous, data: { ...previous.data, statuses } }
        : previous)
    }, cancel ? 'Бронь отменена' : 'Подарок забронирован')
  }

  function share() {
    if (!data) return
    const url = new URL(window.location.pathname, window.location.origin)
    url.hash = seed ? publicDemo : listHash(data.list.id)
    show({ type: 'share', url: !seed && source.demo ? null : url.href })
  }

  const closeOverlay = () => { if (!running.current) show() }
  const closeAccount = () => { if (!running.current) navigate(background) }
  const detailsGift = overlay?.type === 'gift' ? data?.gifts.find((gift) => gift.id === overlay.id) : undefined

  return (
    <div
      className="wish-app"
      data-theme={dark ? 'dark' : 'light'}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a[href="#wish-main"]')) {
          event.preventDefault()
          document.getElementById('wish-main')?.scrollIntoView()
        }
      }}
    >
      {previewing && data && (
        <div className="wish-preview-bar">
          <span>{data.list.is_public ? 'Предпросмотр для гостей' : 'Гости не могут открыть закрытый список.'}</span>
          <button type="button" className="wish-control" onClick={() => { show(); setPreviewId(undefined) }}>
            Вернуться к списку
          </button>
        </div>
      )}
      {data && (!previewing || data.list.is_public) && (
        <Board
          key={activeHash}
          list={data.list}
          gifts={data.gifts}
          statuses={data.statuses}
          owner={owner}
          demo={source.demo}
          dark={dark}
          busy={busy}
          onTheme={() => setDark(!dark)}
          onAccount={() => navigate(account)}
          onShare={share}
          onAdd={() => show({ type: 'gift-form' })}
          onEditList={() => show({ type: 'list', list: data.list })}
          onGift={(gift) => show({ type: 'gift', id: gift.id })}
          onPreview={() => demoOwner ? navigate(publicDemo) : setPreviewId(data.list.id)}
        />
      )}
      {!data && (
        <main className="wish-page-state" aria-busy={Boolean(listId && !current)}>
          <div className="wish-page-nav">
            <a href={home} className="wish-brand">Wishly</a>
            <a href={account} onClick={(event) => { event.preventDefault(); navigate(account) }}>Мои списки</a>
          </div>
          <div className="wish-page-message">
            {!listId || current?.kind === 'unavailable' ? (
              <>
                <h1 ref={heading} tabIndex={-1}>Список недоступен</h1>
                <p>Проверьте ссылку или войдите в аккаунт, которому принадлежит список.</p>
                {current?.kind === 'unavailable' && !current.session && !seed && (
                  <button className="wish-control wish-primary" disabled={busy} onClick={() => login(source)}>
                    {source.demo ? 'Войти в демо' : 'Войти через Яндекс ID'}
                  </button>
                )}
                <FormError message={actionError} />
                <p><a href={home}>Открыть демо-список</a></p>
              </>
            ) : current?.kind === 'error' ? (
              <>
                <h1 ref={heading} tabIndex={-1}>Не удалось загрузить список</h1>
                <FormError message={current.message} />
                <button className="wish-control wish-primary" onClick={refresh}>Повторить</button>
              </>
            ) : <p role="status">Загружаем список…</p>}
          </div>
          {listId && !current && (
            <div className="wish-skeleton" aria-hidden="true">
              <div className="wish-skeleton-hero" />
              <div className="wish-skeleton-row"><div /><div /><div /></div>
            </div>
          )}
        </main>
      )}
      {showingAccount && (
        <Dialog title="Мои списки" sidebar onClose={closeAccount}>
          {!store.demo && (
            <div className="wish-account-modes" role="group" aria-label="Режим кабинета">
              <button type="button" className="wish-control" aria-pressed={!demoCabinet} disabled={busy}
                onClick={() => { if (demoCabinet) { setProfile(undefined); setDemoCabinet(false) } }}>Wishly</button>
              <button type="button" className="wish-control" aria-pressed={demoCabinet} disabled={busy}
                onClick={() => { if (!demoCabinet) { setProfile(undefined); setDemoCabinet(true) } }}>Демо-кабинет</button>
            </div>
          )}
          {!profile && <p role="status">Загружаем кабинет…</p>}
          {profile?.kind === 'error' && (
            <>
              <FormError message={profile.message} />
              <button className="wish-control" onClick={() => { setProfile(undefined); refresh() }}>Повторить</button>
            </>
          )}
          {profile?.kind === 'ready' && (
            <>
              {profile.session ? (
                <>
                  <div className="wish-account-row">
                    <p>{profile.session.name}<br /><small>{accountSource.demo ? 'Локальный демо-аккаунт' : 'Аккаунт Wishly'}</small></p>
                    <button className="wish-control" disabled={busy} onClick={() => logout(accountSource)}>Выйти</button>
                  </div>
                  <button className="wish-control wish-primary" disabled={busy} onClick={() => show({ type: 'list' })}>Создать список</button>
                  {profile.lists.some((list) => list.id !== demoList.id) ? (
                    <ul className="wish-account-lists">
                      {profile.lists.filter((list) => list.id !== demoList.id).map((list) => (
                        <li key={list.id}><a href={listHash(list.id)}>{list.title}</a><small>{list.is_public ? 'По ссылке' : 'Закрытый'}</small></li>
                      ))}
                    </ul>
                  ) : <p>У вас пока нет списков.</p>}
                </>
              ) : (
                <>
                  <p>{accountSource.demo ? 'Войдите, чтобы создавать списки в этом браузере.' : 'Войдите, чтобы создавать списки и бронировать подарки.'}</p>
                  <button className="wish-control wish-primary" disabled={busy} onClick={() => login(accountSource)}>
                    {accountSource.demo ? 'Войти в демо' : 'Войти через Яндекс ID'}
                  </button>
                </>
              )}
              <section className="wish-demo-panel" aria-label="Демонстрационный режим">
                <strong>Демо-режим</strong>
                <a href={home}>Открыть демо-список</a>
                <a href={publicDemo}>Посмотреть как гость</a>
              </section>
            </>
          )}
          {!overlay && <FormError message={actionError} />}
          {busy && !overlay && <p role="status">Выполняем действие…</p>}
        </Dialog>
      )}
      {overlay?.type === 'list' && (
        <Dialog title={overlay.list ? 'Редактировать список' : 'Новый список'} onClose={closeOverlay}>
          <ListForm list={overlay.list} busy={busy} error={actionError} onCancel={closeOverlay}
            onSave={(input) => saveList(input, overlay.list)} />
          {overlay.list && !seed && (
            <button type="button" className="wish-control wish-danger wish-delete-list" disabled={busy}
              onClick={() => overlay.list && show({ type: 'delete-list', list: overlay.list })}>Удалить список</button>
          )}
        </Dialog>
      )}
      {overlay?.type === 'gift-form' && (
        <Dialog title={overlay.gift ? 'Редактировать подарок' : 'Добавить подарок'} onClose={closeOverlay}>
          <GiftForm gift={overlay.gift} busy={busy} error={actionError} onCancel={closeOverlay}
            onSave={(input, image) => saveGift(input, image, overlay.gift)} />
        </Dialog>
      )}
      {detailsGift && data && (
        <Dialog title={detailsGift.title} onClose={closeOverlay}>
          <GiftDetails
            gift={detailsGift}
            owner={owner}
            status={data.statuses[detailsGift.id] ?? 'available'}
            previewing={previewing && !source.demo}
            requiresLogin={!source.demo && !data.session}
            busy={busy}
            error={actionError}
            onEdit={() => show({ type: 'gift-form', gift: detailsGift })}
            onDelete={() => show({ type: 'delete-gift', gift: detailsGift })}
            onReserve={() => reserve(detailsGift, false)}
            onCancelReservation={() => reserve(detailsGift, true)}
            onLogin={() => login(source)}
          />
        </Dialog>
      )}
      {(overlay?.type === 'delete-gift' || overlay?.type === 'delete-list') && (
        <Dialog title={overlay.type === 'delete-gift' ? 'Удалить подарок?' : 'Удалить список?'} onClose={closeOverlay}>
          <p>«{overlay.type === 'delete-gift' ? overlay.gift.title : overlay.list.title}» будет удалён.</p>
          <FormError message={actionError} />
          <div className="wish-actions">
            <button type="button" className="wish-control" onClick={closeOverlay} disabled={busy} autoFocus>Отмена</button>
            <button type="button" className="wish-control wish-danger" disabled={busy}
              onClick={() => overlay.type === 'delete-gift' ? removeGift(overlay.gift) : removeList(overlay.list)}>
              {busy ? 'Удаляем…' : 'Удалить'}
            </button>
          </div>
        </Dialog>
      )}
      {overlay?.type === 'share' && (
        <Dialog title="Поделиться списком" onClose={closeOverlay}>
          {data && !data.list.is_public && !seed && <p>Список закрыт. Чтобы гости открыли его по ссылке, измените доступ в настройках списка.</p>}
          {source.demo && (seed
            ? <p>Изменения и брони сохраняются в этом браузере. В другом браузере по ссылке откроется исходный демо-список.</p>
            : <p>Этот демо-список доступен только в браузере, где вы его создали.</p>)}
          {overlay.url && <ShareLink url={overlay.url} busy={busy} error={actionError} onCopy={(url) => void act(async () => {
            try {
              await navigator.clipboard.writeText(url)
            } catch {
              throw new Error('Выделите ссылку и скопируйте её вручную.')
            }
            setOverlay(undefined)
          }, 'Ссылка скопирована')} />}
        </Dialog>
      )}
      <div role="status" className={notice ? 'wish-toast' : 'wish-live'}>{notice?.message}</div>
    </div>
  )
}

function ShareLink({ url, busy, error, onCopy }: {
  url: string
  busy: boolean
  error: string
  onCopy: (url: string) => void
}) {
  return (
    <>
      <div className="wish-form">
        <label>Ссылка на список<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label>
      </div>
      <FormError message={error} />
      <div className="wish-actions">
        <button type="button" className="wish-control wish-primary" disabled={busy} onClick={() => onCopy(url)}>
          Скопировать ссылку
        </button>
      </div>
    </>
  )
}
