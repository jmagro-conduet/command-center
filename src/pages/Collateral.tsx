import { ExternalLink } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import './home.css'

// Sales and marketing collateral. The Deck Library is a Claude artifact that the Raphie plugin updates by itself each time a deck,
// proposal or document is built. claude.ai does not allow another site to frame its artifacts, so this page links out to it.
// The link is the plain artifact URL, never one with a share key: the artifact is readable by the whole organisation, and a key
// placed here would ship in the app's code.
const LIBRARY_URL = 'https://claude.ai/artifact/7P7yHKxgTFVRDEEeKw4nHy'

const HOLDS: [string, string][] = [
  ['Decks and documents', 'Every pitch deck, proposal, presentation and document built with the Raphie plugin, by customer and creator, with a version number that goes up each time one is updated.'],
  ['Templates', 'The approved starting points: sales pitch deck, proposal, POC kickoff, corporate presentation, teaser deck and the corporate style guide.'],
  ['Leave-behinds and marketing assets', 'Customer-ready PDFs to send after a meeting, plus brand kits, PNG logos and the Outfit font to download.'],
]

export default function Collateral() {
  return (
    <div className="hub-page">
      <PageHeader crumb="Company" title="Collateral" subtitle="Sales and marketing decks, templates and brand files." />
      <section className="hub-card" style={{ gap: 14, maxWidth: 760 }}>
        <div className="hub-card-head"><h2>Deck Library</h2></div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#323232' }}>
          The library lives in Claude and updates itself when a deck is built. It opens in a new tab.
        </p>
        <dl style={{ margin: 0, display: 'grid', gap: 10 }}>
          {HOLDS.map(([t, d]) => (
            <div key={t}>
              <dt style={{ fontSize: 13, fontWeight: 500, color: '#000' }}>{t}</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 13, lineHeight: 1.5, color: '#323232' }}>{d}</dd>
            </div>
          ))}
        </dl>
        <div>
          <a className="hub-btn hub-btn--primary" href={LIBRARY_URL} target="_blank" rel="noopener noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
            Open the Deck Library <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </div>
        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-tertiary)' }}>
          You need to be signed in to Claude with your Conduet account. A deck is private to its creator until they share it, so use the creator's name to ask for access. Send customers the PDF, never the link.
        </p>
      </section>
    </div>
  )
}
