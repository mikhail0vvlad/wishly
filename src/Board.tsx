import { HolidayWreath } from './HolidayWreath'
import { useId, useState } from 'react'
import { ArrowUpRight, ChevronDown, Plus, Share2 } from 'lucide-react'
import { Cat } from './Cat'
import { httpUrl } from './forms'
import type { Gift, Reservation, Wishlist } from './model'
import './board.css'

interface BoardProps {
  list: Wishlist
  gifts: Gift[]
  statuses: Record<string, Reservation>
  owner: boolean
  busy: boolean
  dismissing: string[]
  onDismissed: (id: string) => void
  onBrandClick: () => void
  onAccount: () => void
  onShare: () => void
  onAdd: () => void
  onEditList: () => void
  onEdit: (gift: Gift) => void
  onDelete: (gift: Gift) => void
  onReserve: (gift: Gift) => void
  onCancelReservation: (gift: Gift) => void
}

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

const sortOptions = [
  { value: 'added', label: 'По порядку добавления' },
  { value: 'price-asc', label: 'Сначала дешевле', compare: (a: Gift, b: Gift) =>
    (a.price ?? Infinity) - (b.price ?? Infinity) },
  { value: 'price-desc', label: 'Сначала дороже', compare: (a: Gift, b: Gift) =>
    (b.price ?? -Infinity) - (a.price ?? -Infinity) },
]

function GiftCard({ gift, status, owner, busy, onEdit, onDelete, onReserve, onCancelReservation }: {
  gift: Gift
  status: Reservation
  owner: boolean
  busy: boolean
} & Pick<BoardProps, 'onEdit' | 'onDelete' | 'onReserve' | 'onCancelReservation'>) {
  const titleId = useId()
  const [failedImage, setFailedImage] = useState('')
  const image = gift.image_url.trim()
  const shops = new Set(gift.links.map(httpUrl).filter((link) => link !== null))

  return (
    <article className="wish-card" aria-labelledby={titleId}>
      {image && image !== failedImage && (
        <div className="wish-card__image">
          <img src={image} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" onError={() => setFailedImage(image)} />
        </div>
      )}
      <div className="wish-card__body">
        <h2 id={titleId}>{gift.title}</h2>
        {gift.price !== null && <p className="wish-card__price">{rubles.format(gift.price)}</p>}
        {gift.comments && <p className="wish-card__comment">{gift.comments}</p>}
        {shops.size > 0 && (
          <ul className="wish-card__shops" role="list" aria-label="Магазины">
            {[...shops].map((link) => {
              const domain = new URL(link).hostname.replace(/^www\./, '')
              return (
                <li key={link}>
                  <a href={link} target="_blank" rel="noopener noreferrer" aria-label={'Перейти в магазин · ' + domain}>
                    <span>Перейти в магазин{shops.size > 1 && (' · ' + domain)}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </li>
              )
            })}
          </ul>
        )}
        <div className="wish-card__actions">
          {owner ? (
            <>
              <button type="button" className="wish-control" disabled={busy} onClick={() => onEdit(gift)}>Редактировать</button>
              <button type="button" className="wish-control wish-danger" disabled={busy} onClick={() => onDelete(gift)}>Удалить</button>
            </>
          ) : status === 'available' ? (
            <button type="button" className="wish-control wish-primary" disabled={busy} onClick={() => onReserve(gift)}>Забронировать</button>
          ) : (
            <>
              <span className="wish-card__status" role="status">{status === 'mine' ? 'Ваша бронь' : 'Забронирован'}</span>
              {status === 'mine' && (
                <button type="button" className="wish-control" disabled={busy} onClick={() => onCancelReservation(gift)}>Отменить бронь</button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  )
}

export function Board({
  list, gifts, statuses, owner, busy, dismissing, onDismissed, onBrandClick,
  onAccount, onShare, onAdd, onEditList, onEdit, onDelete, onReserve, onCancelReservation,
}: BoardProps) {
  const [sort, setSort] = useState('added')
  const compare = sortOptions.find((option) => option.value === sort)?.compare
  const sortedGifts = compare ? [...gifts].sort(compare) : gifts

  return (
    <div className="wish-board">
      <header className="wish-header">
        <div className="wish-shell wish-header__inner">
          <a className="wish-brand" href="#/" onClick={onBrandClick}><HolidayWreath />Wishly</a>
          <button type="button" className="wish-control" onClick={onAccount} disabled={busy}>Мои списки</button>
        </div>
      </header>

      <main className="wish-shell wish-main">
        <div className="wish-board__heading">
          <span className="wish-baubles" aria-hidden="true"><i /><i /></span>
          <div className="wish-board__title">
            <h1>{list.title}</h1>
            {list.description && <p>{list.description}</p>}
            {owner && !list.is_public && <p>Приватный список</p>}
          </div>
          <div className="wish-board__actions">
            {(list.is_public || owner) && (
              <button type="button" className="wish-control" onClick={onShare} disabled={busy}>
                <Share2 size={16} aria-hidden="true" /> Поделиться
              </button>
            )}
            {owner && (
              <button type="button" className="wish-control" onClick={onEditList} disabled={busy}>Редактировать список</button>
            )}
          </div>
        </div>

        <section aria-label="Подарки" aria-busy={busy}>
          {(gifts.length > 1 || owner) && (
            <div className="wish-board__toolbar">
              {gifts.length > 1 && (
                <div className="wish-sort">
                  <select className="wish-control" aria-label="Сортировка" value={sort} onChange={(event) => setSort(event.target.value)}>
                    {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </div>
              )}
              {owner && (
                <button type="button" className="wish-control wish-primary" onClick={onAdd} disabled={busy}>
                  <Plus size={18} aria-hidden="true" /> Добавить подарок
                </button>
              )}
            </div>
          )}

          {sortedGifts.length > 0 ? (
            <div className="wish-grid">
              {sortedGifts.map((gift) => {
                const card = <GiftCard key={gift.id} gift={gift} status={statuses[gift.id] ?? 'available'} owner={owner} busy={busy}
                  onEdit={onEdit} onDelete={onDelete} onReserve={onReserve} onCancelReservation={onCancelReservation} />
                if (!dismissing.includes(gift.id)) return card
                return <div key={gift.id} className="cat-dismiss" inert ref={node => {
                  if (!node) return
                  let active = true
                  Promise.allSettled(node.getAnimations().map(animation => animation.finished)).then(() => {
                    if (active) onDismissed(gift.id)
                  })
                  return () => { active = false }
                }}>{card}<Cat mood="paw" /></div>
              })}
            </div>
          ) : (
            <p className="wish-empty"><Cat mood="sad" /><br />Список пока пуст</p>
          )}
        </section>
      </main>
    </div>
  )
}
