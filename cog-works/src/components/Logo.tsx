/** One of the engraved gold logos in public/icons/logos/. Decorative: always pair it with a text label or title. */
export type LogoName =
  | 'wallet' | 'game' | 'algiz' | 'yr' | 'identity' | 'artwork'
  | 'stats' | 'flavor' | 'dice' | 'palette' | 'forge'

export const logoUrl = (name: LogoName) => `/icons/logos/${name}.webp`

export default function Logo({ name, size = 24, style }: { name: LogoName; size?: number; style?: React.CSSProperties }) {
  return (
    <img
      src={logoUrl(name)}
      alt=""
      width={size}
      height={size}
      draggable={false}
      style={{ display: 'inline-block', width: size, height: size, flexShrink: 0, verticalAlign: 'middle', ...style }}
    />
  )
}
