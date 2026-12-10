import { useId, useLayoutEffect, useRef } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Gift, GiftInput, ListInput, Priority, Reservation, Wishlist } from './model'
import './forms.css'

const priorities: Record<Priority, string> = { high: 'Высокий', medium: 'Средний', low: 'Низкий' }

export function httpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

export function Dialog({ title, children, onClose, sidebar = false }: {
  title: string
  children: ReactNode
  onClose: () => void
  sidebar?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const focused = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className={sidebar ? 'wish-dialog wish-sidebar' : 'wish-dialog'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose()
      }}
    >
      <div className="wish-dialog-content">
        <header className="wish-dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="wish-close" aria-label="Закрыть" onClick={onClose}>×</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function FormError({ message }: { message: string }) {
  return message ? <p className="wish-error" role="alert">{message}</p> : null
}

type FormProps = { busy: boolean; error: string; onCancel: () => void }

export function ListForm({ list, busy, error, onCancel, onSave }: FormProps & {
  list?: Wishlist
  onSave: (input: ListInput) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    onSave({
      title: String(fields.get('title')).trim(),
      description: String(fields.get('description')).trim(),
      is_public: fields.has('is_public'),
    })
  }
  return (
    <form className="wish-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>Название<input name="title" defaultValue={list?.title} required autoFocus /></label>
        <label>Описание<textarea name="description" rows={3} defaultValue={list?.description} /></label>
        <label className="wish-checkbox">
          <input type="checkbox" name="is_public" defaultChecked={list?.is_public ?? true} />
          Доступен всем, у кого есть ссылка
        </label>
      </fieldset>
      <FormError message={error} />
      <div className="wish-actions">
        <button type="button" className="wish-control" disabled={busy} onClick={onCancel}>Отмена</button>
        <button type="submit" className="wish-control wish-primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </div>
    </form>
  )
}

export function GiftForm({ gift, busy, error, onCancel, onSave }: FormProps & {
  gift?: Gift
  onSave: (input: GiftInput, image?: File) => void
}) {
  const linksRef = useRef<HTMLTextAreaElement>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: keyof GiftInput) => String(fields.get(name) ?? '').trim()
    const price = value('price')
    const links = value('links').split(/\r?\n/).map((link) => link.trim()).filter(Boolean)
    if (links.some((link) => !httpUrl(link))) {
      linksRef.current?.setCustomValidity('Введите ссылки, начинающиеся с https:// или http://, по одной на строку.')
      linksRef.current?.reportValidity()
      return
    }
    const image = fields.get('image')
    onSave({
      title: value('title'),
      description: value('description'),
      price: price === '' ? null : Number(price),
      image_url: value('image_url'),
      category: value('category'),
      priority: value('priority') as Priority,
      size: value('size'),
      color: value('color'),
      comments: value('comments'),
      links,
    }, image instanceof File && image.size > 0 ? image : undefined)
  }

  return (
    <form className="wish-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>Название<input name="title" defaultValue={gift?.title} required autoFocus /></label>
        <label>Описание<textarea name="description" rows={3} defaultValue={gift?.description} /></label>
        <div className="wish-field-row">
          <label>Цена, ₽<input name="price" type="number" min="0" step="0.01" defaultValue={gift?.price ?? ''} /></label>
          <label>
            Приоритет
            <select name="priority" defaultValue={gift?.priority ?? 'medium'}>
              {Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
        <label>Категория<input name="category" defaultValue={gift?.category} /></label>
        <div className="wish-field-row">
          <label>Размер<input name="size" defaultValue={gift?.size} /></label>
          <label>Цвет<input name="color" defaultValue={gift?.color} /></label>
        </div>
        <label>Комментарий<textarea name="comments" rows={2} defaultValue={gift?.comments} /></label>
        <label>
          Ссылки на магазины (по одной на строку)
          <textarea
            ref={linksRef}
            name="links"
            rows={3}
            defaultValue={gift?.links.join('\n')}
            onChange={(event) => event.currentTarget.setCustomValidity('')}
          />
        </label>
        <label>Ссылка на изображение<input name="image_url" inputMode="url" defaultValue={gift?.image_url} /></label>
        <label>Или загрузите изображение<input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      </fieldset>
      <FormError message={error} />
      <div className="wish-actions">
        <button type="button" className="wish-control" disabled={busy} onClick={onCancel}>Отмена</button>
        <button type="submit" className="wish-control wish-primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </div>
    </form>
  )
}

export function GiftDetails({
  gift, owner, status, previewing, requiresLogin, busy, error, onEdit, onDelete, onReserve, onCancelReservation, onLogin,
}: {
  gift: Gift
  owner: boolean
  status: Reservation
  previewing: boolean
  requiresLogin: boolean
  busy: boolean
  error: string
  onEdit: () => void
  onDelete: () => void
  onReserve: () => void
  onCancelReservation: () => void
  onLogin: () => void
}) {
  const details = [
    ['Категория', gift.category],
    ['Приоритет', priorities[gift.priority]],
    ['Размер', gift.size],
    ['Цвет', gift.color],
  ].filter(([, value]) => value)
  const links = gift.links.map(httpUrl).filter((link): link is string => Boolean(link))

  return (
    <div className="wish-gift-details">
      {gift.image_url && <img className="wish-detail-image" src={gift.image_url} alt="" />}
      {gift.price !== null && <p className="wish-price">{new Intl.NumberFormat('ru-RU', {
        style: 'currency', currency: 'RUB', maximumFractionDigits: 2,
      }).format(gift.price)}</p>}
      {gift.description && <p>{gift.description}</p>}
      <dl className="wish-details">
        {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {gift.comments && <p><strong>Комментарий</strong><br />{gift.comments}</p>}
      {links.length > 0 && (
        <ul className="wish-shop-links" aria-label="Ссылки на магазины">
          {links.map((link, index) => (
            <li key={index}><a href={link} target="_blank" rel="noopener noreferrer">Купить на {new URL(link).hostname} ↗</a></li>
          ))}
        </ul>
      )}
      {!owner && !previewing && status !== 'available' && (
        <p role="status">{status === 'mine' ? 'Вы забронировали этот подарок' : 'Подарок уже забронирован'}</p>
      )}
      <FormError message={error} />
      <div className="wish-actions">
        {owner && <>
          <button type="button" className="wish-control wish-danger" disabled={busy} onClick={onDelete}>Удалить</button>
          <button type="button" className="wish-control wish-primary" disabled={busy} onClick={onEdit}>Редактировать</button>
        </>}
        {!owner && !previewing && status === 'mine' && (
          <button type="button" className="wish-control" disabled={busy} onClick={onCancelReservation}>Отменить бронь</button>
        )}
        {!owner && !previewing && status === 'available' && (
          <button type="button" className="wish-control wish-primary" disabled={busy} onClick={requiresLogin ? onLogin : onReserve}>
            {requiresLogin ? 'Войти для бронирования' : 'Забронировать'}
          </button>
        )}
      </div>
    </div>
  )
}
