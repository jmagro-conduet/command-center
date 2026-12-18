import { CalendarDays, ExternalLink, FileText, Handshake, LayoutTemplate, MonitorPlay, Presentation, Rocket } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import './home.css'
import './collateral.css'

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

// What the plugin builds, one card per template. The wording follows each builder's own description in the plugin: what it
// makes, what comes out, and a phrase that starts it.
interface Builder { icon: LucideIcon; title: string; what: string; out: string; say: string }
const BUILDERS: Builder[] = [
  { icon: Presentation, title: 'Sales pitch deck', what: 'A customer-specific version of the approved Raphie pitch deck, built from a guided set of questions.', out: 'Deck, PDF', say: 'Build a pitch deck for [prospect]' },
  { icon: Handshake, title: 'Sales proposal', what: 'A matched pair, a slide deck and a Word document, using Raphie\u2019s real templates and pricing model.', out: 'Deck, Word, PDF', say: 'Put together a proposal for [client]' },
  { icon: Rocket, title: 'POC kickoff', what: 'A customer-facing kickoff for an onboarding or proof of concept: goals, how a contact flows, what escalates and the timeline, with the customer\u2019s logo.', out: 'Deck, PDF', say: 'I need a kickoff deck for [customer]' },
  { icon: CalendarDays, title: 'Event marketing plan', what: 'An internal plan for a conference or trade show: KPIs, budget, social plan, timeline, owners and sign-off.', out: 'Deck, PDF', say: 'Build an event marketing plan for [event]' },
  { icon: MonitorPlay, title: 'Corporate presentation', what: 'On-brand slides for the board, a team or a partner, built from the general Raphie template.', out: 'Deck, PDF', say: 'I need slides for [topic]' },
  { icon: FileText, title: 'Branded document', what: 'A whitepaper, business case, memo or brief on A4 pages with the Raphie cover, headers and footers.', out: 'Document, PDF', say: 'Build me a Raphie document' },
]

export default function Collateral() {
  return (
    <div className="hub-page">
      <PageHeader crumb="Company" title="Collateral" subtitle="Sales and marketing decks, templates and brand files." />

      <section className="col-builders" aria-labelledby="col-builders-h">
        <div className="col-builders-head">
          <h2 id="col-builders-h">What you can build with the Raphie plugin</h2>
          <p>Ask Claude with the plugin on. It asks for what it needs, builds the file in Raphie&rsquo;s brand and offers a PDF.</p>
        </div>
        <div className="col-grid">
          {BUILDERS.map(b => {
            const Icon = b.icon
            return (
              <article key={b.title} className="hub-card col-card">
                <div className="col-card-top">
                  <span className="col-ico" aria-hidden="true"><Icon size={22} strokeWidth={1.5} /></span>
                  <span className="col-pill">{b.out}</span>
                </div>
                <h3>{b.title}</h3>
                <p className="col-what">{b.what}</p>
                <p className="col-say"><span>Try</span><code>{b.say}</code></p>
              </article>
            )
          })}
        </div>
        <p className="col-note"><LayoutTemplate size={16} strokeWidth={1.5} aria-hidden="true" />Not sure which one? Ask for &ldquo;a Raphie presentation&rdquo; and the template library lists every option to choose from.</p>
      </section>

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
