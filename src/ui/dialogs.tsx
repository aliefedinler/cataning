import { useEffect, useState } from 'react';
import type { ClientSnapshot } from '../client';
import { bags, RESOURCES, type Action, type PlayerId, type Resource, type ResourceBag } from '../engine';
import { QUALITIES, type Quality } from '../render';
import { Bag, Modal, ResourceIcon, Stepper, Swatch } from './components';
import { AWARD_NAME, DEV_NAME, RESOURCE_NAME, ROBBER_NAME } from './names';
import { usePrefs } from './prefs';
import { SoundControls } from './sound';
import { SAVE_KEY, useSession } from './store';
import type { NameOf } from './text';

type Act = (a: Action) => boolean;
/** How long a trade offer you can't pay stays up before you pass on it. */
const AUTO_PASS_MS = 2500;
const empty = (): ResourceBag => bags.emptyBag();
const total = (b: ResourceBag) => RESOURCES.reduce((s, r) => s + b[r], 0);

export function DiscardDialog({ snap, viewer, act }: { snap: ClientSnapshot; viewer: PlayerId; act: Act }) {
  const t = snap.legal.templates.find((x) => x.type === 'DISCARD');
  const [pick, setPick] = useState<ResourceBag>(empty);
  const me = snap.view.me;
  if (!t || t.type !== 'DISCARD' || !me) return null;
  const n = total(pick);
  return (
    <Modal title={`Discard ${t.count} card${t.count === 1 ? '' : 's'}`}>
      <p className="muted">A 7 was rolled and you hold more than 7 cards. Choose which to give back to the bank.</p>
      <div className="steppers">
        {RESOURCES.map((r) => (
          <Stepper key={r} label={<ResourceIcon r={r} />} value={pick[r]} max={me.resources[r]} onChange={(v) => setPick({ ...pick, [r]: v })} />
        ))}
      </div>
      <footer>
        <span className="muted">
          {n} / {t.count}
        </span>
        <button type="button" className="primary" disabled={n !== t.count} onClick={() => act({ type: 'DISCARD', playerId: viewer, resources: pick }) && setPick(empty())}>
          Discard
        </button>
      </footer>
    </Modal>
  );
}

export function VictimDialog({ snap, hex, act, name }: { snap: ClientSnapshot; hex: number; act: Act; name: NameOf }) {
  const open = useSession((s) => s.open);
  const choices = snap.legal.actions.filter((a) => a.type === 'MOVE_ROBBER' && a.hexId === hex);
  return (
    <Modal title="Take a card from…" onClose={() => open(null)}>
      <div className="choices">
        {choices.map((a) =>
          a.type === 'MOVE_ROBBER' && a.victimId !== null ? (
            <button key={a.victimId} type="button" onClick={() => act(a) && open(null)}>
              <Swatch p={a.victimId} /> {name(a.victimId)} <span className="muted">({snap.view.players[a.victimId]?.handSize} cards)</span>
            </button>
          ) : null,
        )}
      </div>
    </Modal>
  );
}

function ResourcePicker({ value, onChange, disabled }: { value: Resource | null; onChange: (r: Resource) => void; disabled?: (r: Resource) => boolean }) {
  return (
    <div className="rpicker" role="radiogroup">
      {RESOURCES.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={value === r ? 'on' : ''} disabled={disabled?.(r)} onClick={() => onChange(r)}>
          <ResourceIcon r={r} size={26} />
          <span>{RESOURCE_NAME[r]}</span>
        </button>
      ))}
    </div>
  );
}

export function WindfallDialog({ snap, act }: { snap: ClientSnapshot; act: Act }) {
  const open = useSession((s) => s.open);
  const [a, setA] = useState<Resource | null>(null);
  const [b, setB] = useState<Resource | null>(null);
  const pair = a && b ? ([a, b].sort((x, y) => RESOURCES.indexOf(x) - RESOURCES.indexOf(y)) as [Resource, Resource]) : null;
  const action = pair && snap.legal.actions.find((x) => x.type === 'PLAY_WINDFALL' && x.resources[0] === pair[0] && x.resources[1] === pair[1]);
  return (
    <Modal title={DEV_NAME.windfall} onClose={() => open(null)}>
      <p className="muted">Take any two resources from the bank.</p>
      <h3>First</h3>
      <ResourcePicker value={a} onChange={setA} disabled={(r) => snap.view.bank[r] < 1} />
      <h3>Second</h3>
      <ResourcePicker value={b} onChange={setB} disabled={(r) => snap.view.bank[r] < (r === a ? 2 : 1)} />
      <footer>
        <button type="button" className="primary" disabled={!action} onClick={() => action && act(action) && open(null)}>
          Take them
        </button>
      </footer>
      {!action && pair && <p className="warn">The bank can't give that pair.</p>}
    </Modal>
  );
}

export function EmbargoDialog({ viewer, act }: { viewer: PlayerId; act: Act }) {
  const open = useSession((s) => s.open);
  const [r, setR] = useState<Resource | null>(null);
  return (
    <Modal title={DEV_NAME.embargo} onClose={() => open(null)}>
      <p className="muted">Name a resource. Every other player hands you all of theirs.</p>
      <ResourcePicker value={r} onChange={setR} />
      <footer>
        <button type="button" className="primary" disabled={!r} onClick={() => r && act({ type: 'PLAY_EMBARGO', playerId: viewer, resource: r }) && open(null)}>
          Declare embargo
        </button>
      </footer>
    </Modal>
  );
}

/** Another player's offer, waiting on the viewer's answer. */
export function OfferDialog({ snap, viewer, act, name }: { snap: ClientSnapshot; viewer: PlayerId; act: Act; name: NameOf }) {
  const trade = snap.view.trade;
  const [counter, setCounter] = useState<{ give: ResourceBag; get: ResourceBag } | null>(null);
  const me = snap.view.me;
  const pending = !!trade && trade.from !== viewer && trade.responses[viewer]?.status === 'pending' && !!me;
  const accept = snap.legal.actions.find((a) => a.type === 'RESPOND_TRADE' && a.response === 'accept');
  const tradeId = trade?.id;
  const canPay = !!accept;
  // Can't pay and not countering: pass on our own after a moment instead of making the player click.
  useEffect(() => {
    if (!pending || canPay || counter || tradeId === undefined) return;
    const id = setTimeout(() => act({ type: 'RESPOND_TRADE', playerId: viewer, tradeId, response: 'decline' }), AUTO_PASS_MS);
    return () => clearTimeout(id);
  }, [pending, canPay, counter, tradeId, viewer, act]);
  if (!pending || !trade || !me) return null;
  if (counter) {
    const valid = total(counter.give) > 0 && total(counter.get) > 0 && RESOURCES.every((r) => !(counter.give[r] && counter.get[r]));
    return (
      <Modal title={`Counter ${name(trade.from)}'s offer`} onClose={() => setCounter(null)} wide>
        <TermsEditor give={counter.give} get={counter.get} have={me.resources} onChange={setCounter} />
        <footer>
          <button type="button" onClick={() => setCounter(null)}>
            Back
          </button>
          <button
            type="button"
            className="primary"
            disabled={!valid}
            onClick={() => act({ type: 'COUNTER_TRADE', playerId: viewer, tradeId: trade.id, give: counter.give, get: counter.get })}
          >
            Send counter-offer
          </button>
        </footer>
      </Modal>
    );
  }
  return (
    <Modal title={<><Swatch p={trade.from} /> {name(trade.from)} offers a trade</>}>
      <div className="terms">
        <div>
          <h3>You get</h3>
          <Bag bag={trade.give} big />
        </div>
        <div>
          <h3>You give</h3>
          <Bag bag={trade.get} big />
        </div>
      </div>
      {!accept && <p className="warn">You don't have the cards they're asking for. Passing…</p>}
      <footer>
        <button type="button" onClick={() => act({ type: 'RESPOND_TRADE', playerId: viewer, tradeId: trade.id, response: 'decline' })}>
          Decline
        </button>
        <button type="button" onClick={() => setCounter({ give: { ...trade.get }, get: { ...trade.give } })}>
          Counter…
        </button>
        <button type="button" className="primary" disabled={!accept} onClick={() => accept && act(accept)}>
          Accept
        </button>
      </footer>
    </Modal>
  );
}

/** Two rows of steppers: what you give (limited by your hand) and what you want. */
export function TermsEditor({
  give,
  get,
  have,
  onChange,
}: {
  give: ResourceBag;
  get: ResourceBag;
  have: ResourceBag;
  onChange: (t: { give: ResourceBag; get: ResourceBag }) => void;
}) {
  return (
    <div className="terms-editor">
      <div>
        <h3>You give</h3>
        {RESOURCES.map((r) => (
          <Stepper key={r} label={<ResourceIcon r={r} />} value={give[r]} max={have[r]} onChange={(v) => onChange({ give: { ...give, [r]: v }, get: { ...get, [r]: v > 0 ? 0 : get[r] } })} />
        ))}
      </div>
      <div>
        <h3>You want</h3>
        {RESOURCES.map((r) => (
          <Stepper key={r} label={<ResourceIcon r={r} />} value={get[r]} max={9} onChange={(v) => onChange({ get: { ...get, [r]: v }, give: { ...give, [r]: v > 0 ? 0 : give[r] } })} />
        ))}
      </div>
    </div>
  );
}

export function TradeDialog({ snap, viewer, act, name }: { snap: ClientSnapshot; viewer: PlayerId; act: Act; name: NameOf }) {
  const open = useSession((s) => s.open);
  const me = snap.view.me;
  const [give, setGive] = useState<Resource | null>(null);
  const [get, setGet] = useState<Resource | null>(null);
  const [terms, setTerms] = useState({ give: empty(), get: empty() });
  if (!me) return null;
  const trade = snap.view.trade && snap.view.trade.from === viewer ? snap.view.trade : null;
  const maritime = give && get && snap.legal.actions.find((a) => a.type === 'MARITIME_TRADE' && a.give === give && a.get === get);
  const canOffer = snap.legal.templates.some((t) => t.type === 'OFFER_TRADE');
  const validOffer = total(terms.give) > 0 && total(terms.get) > 0 && RESOURCES.every((r) => me.resources[r] >= terms.give[r]);
  return (
    <Modal title="Trade" onClose={() => open(null)} wide>
      <section>
        <h3>With the bank</h3>
        <p className="muted small">Your rates: {RESOURCES.map((r) => `${me.tradeRatios[r]}:1 ${RESOURCE_NAME[r]}`).join(' · ')}</p>
        <div className="bank-row">
          <div>
            <span className="muted small">Give</span>
            <ResourcePicker value={give} onChange={setGive} disabled={(r) => me.resources[r] < me.tradeRatios[r]} />
          </div>
          <div>
            <span className="muted small">Get 1</span>
            <ResourcePicker value={get} onChange={setGet} disabled={(r) => r === give || snap.view.bank[r] < 1} />
          </div>
        </div>
        <footer>
          <button type="button" className="primary" disabled={!maritime} onClick={() => maritime && act(maritime) && setGet(null)}>
            {give ? `Give ${me.tradeRatios[give]} ${RESOURCE_NAME[give]}` : 'Give'} → {get ? `get 1 ${RESOURCE_NAME[get]}` : 'get 1'}
          </button>
        </footer>
      </section>
      <section>
        <h3>With other players</h3>
        {trade ? (
          <div className="offer-status">
            <p>
              You offered <Bag bag={trade.give} /> for <Bag bag={trade.get} />
            </p>
            <ul>
              {trade.responses.map((r, p) =>
                r === null ? null : (
                  <li key={p}>
                    <Swatch p={p} /> {name(p)}:{' '}
                    {r.status === 'pending' && <span className="muted">thinking…</span>}
                    {r.status === 'declined' && <span className="muted">no thanks</span>}
                    {r.status === 'accepted' && <b>accepts</b>}
                    {r.status === 'countered' && (
                      <span>
                        counters: gives <Bag bag={r.give} />, wants <Bag bag={r.get} />
                      </span>
                    )}
                    {(r.status === 'accepted' || r.status === 'countered') &&
                      (() => {
                        const confirm = snap.legal.actions.find((a) => a.type === 'CONFIRM_TRADE' && a.partnerId === p);
                        return (
                          <button type="button" className="primary small" disabled={!confirm} onClick={() => confirm && act(confirm)}>
                            Trade with {name(p)}
                          </button>
                        );
                      })()}
                  </li>
                ),
              )}
            </ul>
            <footer>
              <button type="button" onClick={() => act({ type: 'CANCEL_TRADE', playerId: viewer, tradeId: trade.id })}>
                Withdraw offer
              </button>
            </footer>
          </div>
        ) : (
          <>
            <TermsEditor give={terms.give} get={terms.get} have={me.resources} onChange={setTerms} />
            <footer>
              <button
                type="button"
                className="primary"
                disabled={!canOffer || !validOffer}
                onClick={() => act({ type: 'OFFER_TRADE', playerId: viewer, give: terms.give, get: terms.get }) && setTerms({ give: empty(), get: empty() })}
              >
                Offer to everyone
              </button>
            </footer>
          </>
        )}
      </section>
    </Modal>
  );
}

export function Handoff({ to, name }: { to: PlayerId; name: NameOf }) {
  const reveal = useSession((s) => s.reveal);
  return (
    <div className="handoff">
      <div className="handoff-card">
        <Swatch p={to} size={40} />
        <h2>Pass the device to {name(to)}</h2>
        <p className="muted">Hands stay hidden until {name(to)} is ready.</p>
        <button type="button" className="big primary" onClick={reveal} autoFocus>
          I'm {name(to)} — show my turn
        </button>
      </div>
    </div>
  );
}

export function GameOver({ snap, name }: { snap: ClientSnapshot; name: NameOf }) {
  const quit = useSession((s) => s.quit);
  const [hidden, setHidden] = useState(false);
  const ph = snap.view.phase;
  if (ph.kind !== 'ended') return null;
  const won = [...snap.events].reverse().find((e) => e.event.type === 'GAME_WON');
  const points = won && won.event.type === 'GAME_WON' ? won.event.victoryPoints : null;
  if (hidden) {
    return (
      <button type="button" className="reopen" onClick={() => setHidden(false)}>
        Results
      </button>
    );
  }
  const ranked = [...snap.view.players].sort((a, b) => b.publicVictoryPoints - a.publicVictoryPoints);
  return (
    <Modal title={`${name(ph.winner)} wins${points ? ` with ${points} points` : ''}!`}>
      <ol className="ranking">
        {ranked.map((p) => (
          <li key={p.id}>
            <Swatch p={p.id} /> {name(p.id)}{' '}
            <b>{p.id === ph.winner && points ? points : p.publicVictoryPoints}</b>
            {snap.view.awards.road === p.id && <span className="award">{AWARD_NAME.road}</span>}
            {snap.view.awards.army === p.id && <span className="award">{AWARD_NAME.army}</span>}
          </li>
        ))}
      </ol>
      <footer>
        <button type="button" onClick={() => setHidden(true)}>
          Look at the board
        </button>
        <button type="button" className="primary" onClick={quit}>
          New game
        </button>
      </footer>
    </Modal>
  );
}

export const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };

export function Menu() {
  const { open, quit, toggleUi, seed } = useSession();
  return (
    <Modal title="Menu" onClose={() => open(null)}>
      <div className="menu">
        <button type="button" onClick={() => open({ kind: 'settings' })}>
          Settings
        </button>
        <button type="button" onClick={() => open({ kind: 'help' })}>
          How to play
        </button>
        <button type="button" onClick={() => (open(null), toggleUi())}>
          Hide interface (H)
        </button>
        <button
          type="button"
          onClick={() => {
            if (!confirm('Leave this game? It will not be saved.')) return;
            localStorage.removeItem(SAVE_KEY);
            quit();
          }}
        >
          Abandon game
        </button>
        <button type="button" onClick={quit}>
          Back to title (game is saved)
        </button>
        <p className="muted small">Island seed: {seed}</p>
      </div>
    </Modal>
  );
}

/** Everything the player can tune: picture, sound, and the living world. */
export function Settings() {
  const { quality, setQuality, open } = useSession();
  const prefs = usePrefs();
  return (
    <Modal title="Settings" onClose={() => open({ kind: 'menu' })}>
      <div className="menu settings">
        <h3>Picture</h3>
        <div className="row" role="radiogroup" aria-label="Quality">
          <span className="label">Quality</span>
          {QUALITIES.map((q) => (
            <button key={q} type="button" role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
              {QUALITY_LABEL[q]}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={prefs.autoQuality} onChange={(e) => prefs.set({ autoQuality: e.target.checked })} /> Lower quality by itself if the game
          runs slowly
        </label>
        <h3>Sound</h3>
        <SoundControls />
        <h3>World</h3>
        <label className="check">
          <input type="checkbox" checked={prefs.dayNight} onChange={(e) => prefs.set({ dayNight: e.target.checked })} /> Day and night (an 8-minute day)
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.weather} onChange={(e) => prefs.set({ weather: e.target.checked })} /> Weather (showers, mist, wind)
        </label>
        <p className="muted small">Keys: R roll · E end turn · T top view · V table view · M sound · H hide interface · Esc close</p>
      </div>
    </Modal>
  );
}

export function Help() {
  const open = useSession((s) => s.open);
  return (
    <Modal title="How to play" onClose={() => open(null)} wide>
      <div className="help">
        <p>
          First to <b>10 victory points</b> wins. Settlements are worth 1, cities 2, and the {AWARD_NAME.road} (longest road, 5+) and {AWARD_NAME.army}{' '}
          (most Wardens played, 3+) are worth 2 each. Monument cards are 1 each.
        </p>
        <p>
          <b>Setup:</b> each player places a settlement and a road, then again in reverse order. Your second settlement collects one card from each tile around
          it.
        </p>
        <p>
          <b>Your turn:</b> roll the dice. Every tile with that number pays its resource to each settlement (1) and city (2) on its corners. Then build, buy
          cards and trade, and end your turn.
        </p>
        <p>
          <b>A 7:</b> anyone with more than 7 cards discards half. Then you move {ROBBER_NAME} to a tile: it blocks that tile and you take a random card from
          someone with a building there.
        </p>
        <p>
          <b>Trading:</b> trade with the bank at 4:1, or better at a port you have a building on (3:1 any, or 2:1 for the port's resource). Offer trades to the
          other players on your turn; they can accept, decline or counter.
        </p>
        <p>
          <b>Building:</b> roads connect to your roads or buildings. Settlements need a road leading to them and can't be next to another building. Cities
          replace your settlements.
        </p>
        <p className="muted small">
          Camera: drag to orbit, scroll or pinch to zoom (zoom right in to watch the villagers), right-drag or two fingers to pan. The buttons under the menu jump to the top-down view and back to the table view. Keys: R
          roll, E end turn, T top view, V table view, Esc cancel, H hide interface.
        </p>
      </div>
    </Modal>
  );
}
