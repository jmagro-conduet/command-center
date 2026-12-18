import type { LucideIcon } from 'lucide-react'

/** Icon tile used on sections, charts and KPI cards. Neutral by default; purple (`ai`) only where gameLM authored the content. */
export default function Ico({ icon: Icon, ai, size = 32 }: { icon: LucideIcon; ai?: boolean; size?: number }) {
  return (
    <span className={`cs-ico${ai ? ' ai' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={size >= 32 ? 18 : 16} strokeWidth={1.5} />
    </span>
  )
}
