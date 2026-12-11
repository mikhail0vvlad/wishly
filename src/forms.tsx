import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ClipboardEvent, FormEvent, ReactNode } from 'react'
import type { Gift, GiftInput, ListInput, Wishlist } from './model'
import { Cat } from './Cat'
import { lookupProduct } from './metadata'
import './forms.css'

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
  return message ? <p className="wish-error" role="alert"><Cat mood="confused" /> {message}</p> : null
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
  const titleRef = useRef<HTMLInputElement>(null)
  const priceRef = useRef<HTMLInputElement>(null)
  const imageUrlRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState(gift?.image_url ?? '')
  const [failedPreview, setFailedPreview] = useState('')
  const [hasFile, setHasFile] = useState(false)
  const lookupRequest = useRef(0)
  const [lookupStatus, setLookupStatus] = useState<{ text: string; mood?: 'typing' | 'confused' }>()

  async function fillFromLink(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = event.clipboardData.getData('text').trim()
    if (/[\r\n]/.test(pasted)) return
    const url = httpUrl(pasted)
    if (!url) return
    const linksField = event.currentTarget
    const { selectionStart, selectionEnd, value } = linksField
    const before = value.slice(0, selectionStart)
    const after = value.slice(selectionEnd)
    const beforeLine = before.split('\n').at(-1)?.trim()
    const afterLine = after.split('\n')[0].trim()
    event.preventDefault()
    linksField.setRangeText(
      [beforeLine ? '\n' : '', pasted, afterLine ? '\n' : ''].join(''),
      selectionStart,
      selectionEnd,
      'end',
    )
    linksField.setCustomValidity('')
    const request = ++lookupRequest.current
    setLookupStatus({ text: 'Ищем данные по ссылке…', mood: 'typing' })

    try {
      const product = await lookupProduct(url)
      if (request !== lookupRequest.current || !linksField.isConnected) return
      if (!linksField.value.split(/\r?\n/).some((link) => httpUrl(link.trim()) === url)) {
        setLookupStatus(undefined)
        return
      }

      const title = titleRef.current
      const price = priceRef.current
      const imageUrl = imageUrlRef.current
      const foundImage = product.image_url && httpUrl(product.image_url)
      let filled = false
      if (title && !title.value.trim() && product.title?.trim()) {
        title.value = product.title.trim()
        filled = true
      }
      if (price && !price.value && !price.validity.badInput &&
          product.price !== undefined && Number.isFinite(product.price) && product.price >= 0) {
        price.value = product.price.toFixed(2)
        filled = true
      }
      if (imageUrl && !imageUrl.value.trim() && foundImage) {
        imageUrl.value = foundImage
        setPreview(foundImage)
        filled = true
      }
      setLookupStatus({ text: filled ? 'Проверьте заполненные данные.' : 'Можно заполнить данные вручную.' })
    } catch {
      if (request === lookupRequest.current && linksField.isConnected) {
        setLookupStatus({ text: 'Не удалось получить данные. Заполните их вручную.', mood: 'confused' })
      }
    }
  }

  async function findPhoto() {
    const field = linksRef.current
    const image = imageUrlRef.current
    if (!field || !image) return
    const request = ++lookupRequest.current
    setLookupStatus({ text: 'Ищем фото товара…', mood: 'typing' })
    for (const link of new Set(field.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean))) {
      const product = await lookupProduct(link)
      if (!field.isConnected || request !== lookupRequest.current) return
      const photo = product.image_url && httpUrl(product.image_url)
      if (photo && !image.value.trim()) {
        image.value = photo
        setPreview(photo)
        setFailedPreview('')
        setLookupStatus({ text: 'Фото найдено. Проверьте его перед сохранением.' })
        return
      }
    }
    setLookupStatus({ text: 'Фото по этим ссылкам не найдено. Можно загрузить своё.' })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: keyof GiftInput) => String(fields.get(name) ?? '').trim()
    const price = value('price')
    const links = value('links').split(/\r?\n/).map((link) => link.trim()).filter(Boolean)
    if (links.some((link) => !httpUrl(link))) {
      linksRef.current?.setCustomValidity('Введите ссылки с https:// или http://, по одной на строку.')
      linksRef.current?.reportValidity()
      return
    }
    const image = fields.get('image')
    onSave({
      title: value('title'),
      price: price === '' ? null : Number(price),
      image_url: value('image_url'),
      comments: value('comments'),
      links,
    }, image instanceof File && image.size > 0 ? image : undefined)
  }

  return (
    <form className="wish-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          Ссылки на магазины
          <textarea
            ref={linksRef}
            name="links"
            rows={2}
            inputMode="url"
            defaultValue={gift?.links.join('\n')}
            onChange={(event) => {
              event.currentTarget.setCustomValidity('')
              ++lookupRequest.current
              setLookupStatus(undefined)
            }}
            onPaste={(event) => void fillFromLink(event)}
          />
        </label>
        <p className="wish-form-hint" role="status">
          {lookupStatus?.mood && <Cat mood={lookupStatus.mood} />} {lookupStatus?.text || 'Вставьте ссылку на товар для автозаполнения. Несколько ссылок можно указать по одной на строку.'}
        </p>
        <label>Название<input ref={titleRef} name="title" defaultValue={gift?.title} required /></label>
        <label>Цена, ₽<input ref={priceRef} name="price" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={gift?.price ?? ''} /></label>
        <label>Комментарий <textarea name="comments" rows={2} defaultValue={gift?.comments} /></label>
        <label>Фото<input name="image" type="file" onChange={event => setHasFile(Boolean(event.target.files?.length))} accept="image/jpeg,image/png,image/webp" /></label>
        <label>Или ссылка на фото<input ref={imageUrlRef} name="image_url" inputMode="url" defaultValue={gift?.image_url} onChange={event => {
          ++lookupRequest.current
          setLookupStatus(undefined)
          setPreview(event.target.value.trim())
        }} /></label>
        {!hasFile && !preview && (
          <button type="button" className="wish-control" disabled={lookupStatus?.mood === 'typing'} onClick={() => void findPhoto()}>
            Найти фото по ссылкам
          </button>
        )}
        {!hasFile && preview && httpUrl(preview) && (
          preview === failedPreview ? <p className="wish-form-hint">Не удалось показать фото.</p> :
          <img className="wish-photo-preview" src={preview} alt="Предпросмотр фото товара"
            referrerPolicy="no-referrer" onError={() => setFailedPreview(preview)} />
        )}
      </fieldset>
      <FormError message={error} />
      <div className="wish-actions">
        <button type="button" className="wish-control" disabled={busy} onClick={onCancel}>Отмена</button>
        <button type="submit" className="wish-control wish-primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </div>
    </form>
  )
}
