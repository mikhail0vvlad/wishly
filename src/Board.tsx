import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDownUp, ArrowUpRight, Check, ChevronDown, Eye, Gift as GiftIcon, Globe2,
  LayoutGrid, LockKeyhole, Moon, Pencil, Plus, Search, Share2, Sun, Tag, UserRound,
} from 'lucide-react'
import type { Gift, Priority, Reservation, Wishlist } from './model'
import './board.css'

interface BoardProps {
  list: Wishlist
  gifts: Gift[]
  statuses: Record<string, Reservation>
  owner: boolean
  demo: boolean
  dark: boolean
  busy: boolean
  onTheme: () => void
  onAccount: () => void
  onShare: () => void
  onAdd: () => void
  onEditList: () => void
  onGift: (gift: Gift) => void
  onPreview: () => void
}

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

const priorityLabels: Record<Priority, string> = {
  high: 'Очень хочется',
  medium: 'Хочется',
  low: 'Буду рад',
}

const priorityOrder: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

function newestFirst(left: Gift, right: Gift) {
  return Date.parse(right.created_at) - Date.parse(left.created_at)
}

const sortOptions = [
  { value: 'newest', label: 'Сначала новые', compare: newestFirst },
  { value: 'priority', label: 'По приоритету', compare: (a: Gift, b: Gift) =>
    priorityOrder[a.priority] - priorityOrder[b.priority] || newestFirst(a, b) },
  { value: 'price-asc', label: 'Сначала дешевле', compare: (a: Gift, b: Gift) =>
    (a.price ?? Infinity) - (b.price ?? Infinity) || newestFirst(a, b) },
  { value: 'price-desc', label: 'Сначала дороже', compare: (a: Gift, b: Gift) =>
    (b.price ?? -Infinity) - (a.price ?? -Infinity) || newestFirst(a, b) },
]

function giftCount(count: number) {
  const teens = count % 100 >= 11 && count % 100 <= 14
  const last = count % 10
  if (!teens && last === 1) return `${count} подарок`
  if (!teens && last >= 2 && last <= 4) return `${count} подарка`
  return `${count} подарков`
}

function Filter({ label, icon, value, onChange, children }: {
  label: string
  icon: ReactNode
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="wish-filter">
      {icon}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
      <ChevronDown className="wish-filter__chevron" size={15} aria-hidden="true" />
    </label>
  )
}

function GiftCard({ gift, status, busy, onOpen }: {
  gift: Gift
  status?: Reservation
  busy: boolean
  onOpen: () => void
}) {
  const [failedImage, setFailedImage] = useState('')
  const image = gift.image_url.trim()
  const reserved = status === 'mine' || status === 'taken'
  const titleId = useId()
  const openLabelId = useId()

  return (
    <article className="wish-card" aria-labelledby={titleId}>
      <div className="wish-card__image">
        <GiftIcon className="wish-card__placeholder" size={42} strokeWidth={1.15} aria-hidden="true" />
        {image && image !== failedImage && (
          <img src={image} alt="" loading="lazy" decoding="async" onError={() => setFailedImage(image)} />
        )}
        {reserved && (
          <span className="wish-card__reserved" data-status={status}>
            {status === 'mine' ? <Check size={14} /> : <LockKeyhole size={13} />}
            {status === 'mine' ? 'Ваша бронь' : 'Забронирован'}
          </span>
        )}
      </div>
      <div className="wish-card__body">
        {gift.category.trim() && <p className="wish-card__category">{gift.category}</p>}
        <h3 id={titleId}>{gift.title}</h3>
        <div className="wish-card__meta">
          <span className="wish-card__price">{gift.price === null ? 'Цена не указана' : rubles.format(gift.price)}</span>
          <span className="wish-card__priority" data-priority={gift.priority}>{priorityLabels[gift.priority]}</span>
        </div>
      </div>
      <button
        type="button"
        className="wish-card__open"
        aria-labelledby={`${openLabelId} ${titleId}`}
        disabled={busy}
        onClick={onOpen}
      >
        <span className="wish-visually-hidden" id={openLabelId}>Открыть подарок</span>
        <ArrowUpRight size={20} aria-hidden="true" />
      </button>
    </article>
  )
}

export function Board({
  list, gifts, statuses, owner, demo, dark, busy,
  onTheme, onAccount, onShare, onAdd, onEditList, onGift, onPreview,
}: BoardProps) {
  const [category, setCategory] = useState('')
  const [budget, setBudget] = useState('')
  const [sort, setSort] = useState('newest')
  const boardTitleId = useId()
  const giftsTitleId = useId()

  const categories = [...new Set(gifts.map((gift) => gift.category.trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'ru'))
  const selectedCategory = categories.includes(category) ? category : ''
  const selectedSort = sortOptions.find((option) => option.value === sort) ?? sortOptions[0]
  const visibleGifts = gifts.filter((gift) =>
    (!selectedCategory || gift.category.trim() === selectedCategory) &&
    (!budget || (gift.price !== null && gift.price <= Number(budget))),
  ).sort(selectedSort.compare)

  function clearFilters() {
    setCategory('')
    setBudget('')
  }

  return (
    <div className="wish-board">
      <header className="wish-header">
        <div className="wish-shell wish-header__inner">
          <a className="wish-board__brand" href="#/">
            <span className="wish-board__brand-icon"><GiftIcon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
            Wishly
          </a>
          <div className="wish-header__actions">
            {owner && (
              <button type="button" className="wish-button wish-button--quiet wish-preview" onClick={onPreview} disabled={busy}>
                <Eye size={18} aria-hidden="true" /> <span>Как видят гости</span>
              </button>
            )}
            <button type="button" className="wish-button wish-account" onClick={onAccount} disabled={busy}>
              <UserRound size={17} aria-hidden="true" /> Кабинет
            </button>
            <button
              type="button"
              className="wish-button wish-button--icon"
              onClick={onTheme}
              aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'}
            >
              {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main className="wish-shell wish-main" id="wish-main">
        <section className="wish-hero" aria-labelledby={boardTitleId}>
          <div className="wish-hero__content">
            <div className="wish-hero__labels">
              <span className="wish-hero__label">
                {list.is_public ? <Globe2 size={15} aria-hidden="true" /> : <LockKeyhole size={15} aria-hidden="true" />}
                {list.is_public ? 'Публичный список' : 'Приватный список'}
              </span>
              {demo && <span className="wish-hero__label wish-hero__label--demo">Демонстрационные данные</span>}
            </div>
            <h1 id={boardTitleId}>{list.title}</h1>
            {list.description && <p className="wish-hero__description">{list.description}</p>}
            <div className="wish-hero__actions">
              {(list.is_public || owner) && (
                <button type="button" className="wish-button wish-button--light" onClick={onShare} disabled={busy}>
                  <Share2 size={17} aria-hidden="true" /> Поделиться
                </button>
              )}
              {owner && (
                <button type="button" className="wish-button wish-button--glass" onClick={onEditList} disabled={busy}>
                  <Pencil size={16} aria-hidden="true" /> Редактировать список
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="wish-gifts" aria-labelledby={giftsTitleId} aria-busy={busy}>
          <div className="wish-gifts__heading">
            <div className="wish-gifts__title">
              <h2 id={giftsTitleId}>Подарки</h2>
              <span role="status">{giftCount(visibleGifts.length)}</span>
              {demo && gifts.some((gift) => gift.price !== null) && (
                <span className="wish-gifts__demo-prices">Демонстрационные цены</span>
              )}
            </div>
            {owner && (
              <button type="button" className="wish-button wish-button--primary" onClick={onAdd} disabled={busy}>
                <Plus size={19} aria-hidden="true" /> Добавить подарок
              </button>
            )}
          </div>

          {gifts.length > 0 && (
            <div className="wish-filters">
              <Filter label="Категория" icon={<LayoutGrid size={16} aria-hidden="true" />} value={selectedCategory} onChange={setCategory}>
                <option value="">Все категории</option>
                {categories.map((option) => <option key={option} value={option}>{option}</option>)}
              </Filter>
              <Filter label="Бюджет" icon={<Tag size={16} aria-hidden="true" />} value={budget} onChange={setBudget}>
                <option value="">Любой бюджет</option>
                <option value="3000">До 3 000 ₽</option>
                <option value="10000">До 10 000 ₽</option>
                <option value="25000">До 25 000 ₽</option>
              </Filter>
              <Filter label="Сортировка" icon={<ArrowDownUp size={16} aria-hidden="true" />} value={sort} onChange={setSort}>
                {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </Filter>
            </div>
          )}

          {visibleGifts.length > 0 ? (
            <div className="wish-grid">
              {visibleGifts.map((gift) => (
                <GiftCard key={gift.id} gift={gift} status={owner ? undefined : statuses[gift.id]} busy={busy} onOpen={() => onGift(gift)} />
              ))}
            </div>
          ) : (
            <div className="wish-empty">
              {gifts.length ? <Search size={30} aria-hidden="true" /> : <GiftIcon size={30} aria-hidden="true" />}
              <h3>{gifts.length ? 'Подарки не найдены' : 'Список пока пуст'}</h3>
              <p>{gifts.length ? 'Выберите другую категорию или увеличьте бюджет.' : 'Здесь появятся подарки, когда их добавят в список.'}</p>
              {gifts.length > 0 && (
                <button type="button" className="wish-button" onClick={clearFilters}>Сбросить фильтры</button>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
