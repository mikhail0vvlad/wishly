type Mood = 'sad' | 'dance' | 'typing' | 'copied' | 'confused' | 'paw' | 'secret'

function sticker(name: string) {
  return new URL(`./assets/stickers/${name}.webp`, import.meta.url).href
}

export function Cat({ mood, className }: { mood: Mood; className?: string }) {
  return <picture className="cat-picture">
    <source media="(prefers-reduced-motion: reduce)" srcSet={sticker(mood + '-still')} />
    <img className={['cat', 'cat--' + mood, className].filter(Boolean).join(' ')}
      src={sticker(mood)} alt="" aria-hidden="true" draggable={false} />
  </picture>
}
