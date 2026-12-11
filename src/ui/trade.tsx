import { useState, type ReactNode } from 'react';
import type { ClientSnapshot } from '../client';
import { bags, RESOURCES, type Action, type BagInput, type PlayerId, type Resource, type ResourceBag } from '../engine';
import { RESOURCE_COLORS } from '../render';
import { Modal, ResourceIcon, Swatch } from './components';
import { RESOURCE_NAME } from './names';
import { useSession } from './store';
import { anyCount, bagText, sideText, type NameOf } from './text';
import { emptySide, setMode, sideOptions, sideResources, without, type SideDraft } from './trade-terms';

type Act = (a: Action) => boolean;
type Terms = { give: SideDraft; get: SideDraft };

const rc = (r: Resource) => `#${RESOURCE_COLORS[r].toString(16).padStart(6, '0')}`;
const same = (a: BagInput, b: BagInput) => RESOURCES.every((r) => (a[r] ?? 0) === (b[r] ?? 0));
/** A side as the engine takes it: one bag, or the list of alternatives. */
const wire = (opts: ResourceBag[]) => (opts.length === 1 ? opts[0]! : opts);

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

/** A resource as a big tappable card. */
function Tile({
  r,
  on,
  badge,
  sub,
  disabled,
  onClick,
  onLess,
  label,
}: {
  r: Resource;
  on?: boolean;
  badge?: ReactNode;
  sub?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  onLess?: () => void;
  label: string;
}) {
  return (
    <div className="rtile-wrap">
      <button type="button" className={`rtile${on ? ' sel' : ''}`} style={{ ['--rc' as string]: rc(r) }} disabled={disabled} onClick={onClick} aria-pressed={on} aria-label={label}>
        <ResourceIcon r={r} size={34} />
        <span className="rname">{RESOURCE_NAME[r]}</span>
        {badge !== undefined && <span className="n">{badge}</span>}
        {sub !== undefined && <span className="sub">{sub}</span>}
      </button>
      {onLess && (
        <button type="button" className="less" aria-label={`One less ${RESOURCE_NAME[r]}`} onClick={onLess}>
          −
        </button>
      )}
    </div>
  );
}

/** A bag as a row of cards with counts (read-only). */
function Cards({ bag }: { bag: BagInput }) {
  return (
    <span className="tcards">
      {RESOURCES.filter((r) => (bag[r] ?? 0) > 0).map((r) => (
        <span key={r} className="tcard" style={{ ['--rc' as string]: rc(r) }} title={`${bag[r]} ${RESOURCE_NAME[r]}`}>
          <ResourceIcon r={r} size={30} />
          <b>{bag[r]}</b>
        </span>
      ))}
    </span>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Count({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="count">
      <span className="muted">How many</span>
      <button type="button" aria-label="Fewer" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Putting an offer together
// ---------------------------------------------------------------------------

/**
 * One side of an offer. "All of these" counts cards up; "One of these" picks
 * the alternatives and a count, and the partner chooses. On the side you
 * receive, "Anything" means any resource that isn't on your give side.
 */
function SideEditor({
  kind,
  draft,
  other,
  hand,
  flexible,
  onChange,
}: {
  kind: 'give' | 'get';
  draft: SideDraft;
  other: SideDraft;
  /** Your cards (limits the give side). */
  hand: ResourceBag;
  /** Offer "one of" and "anything" (not for counter-offers, which are exact). */
  flexible: boolean;
  /** `moved`: a resource just put on this side, to take off the other one. */
  onChange: (d: SideDraft, moved?: Resource) => void;
}) {
  const give = kind === 'give';
  const max = (r: Resource) => (give ? hand[r] : 9);
  const opts = sideOptions(draft, other);
  const covered = sideResources(draft, other);
  // Resources the other side names outright: tapping one here moves it over.
  const otherOwn = other.mode === 'oneOf' && other.any ? [] : sideResources(other);

  const tiles = RESOURCES.map((r) => {
    const name = RESOURCE_NAME[r];
    const sub = give ? `you have ${hand[r]}` : otherOwn.includes(r) ? 'on your give side' : undefined;
    if (draft.mode === 'all') {
      const n = draft.bag[r];
      return (
        <Tile
          key={r}
          r={r}
          on={n > 0}
          badge={n > 0 ? n : undefined}
          sub={sub}
          disabled={n >= max(r)}
          label={`${give ? 'Give' : 'Get'} one more ${name}`}
          onClick={() => onChange({ mode: 'all', bag: { ...draft.bag, [r]: n + 1 } }, r)}
          onLess={n > 0 ? () => onChange({ mode: 'all', bag: { ...draft.bag, [r]: n - 1 } }) : undefined}
        />
      );
    }
    const on = covered.includes(r);
    return (
      <Tile
        key={r}
        r={r}
        on={on}
        badge={on ? '✓' : undefined}
        sub={sub}
        disabled={give && !on && hand[r] < draft.count}
        label={`${on ? 'Remove' : 'Add'} ${name} as a choice`}
        onClick={() => {
          const picks = on ? covered.filter((x) => x !== r) : [...covered, r];
          onChange({ mode: 'oneOf', picks, count: draft.count, any: false }, on ? undefined : r);
        }}
      />
    );
  });

  const anyOn = draft.mode === 'oneOf' && draft.any;
  return (
    <div className={`side ${kind}`}>
      <div className="side-head">
        <h3>{give ? 'You give' : 'You get'}</h3>
        {flexible && (
          <Segmented
            label={give ? 'How the give side works' : 'How the get side works'}
            value={draft.mode}
            options={[
              ['all', 'All of these'],
              ['oneOf', 'One of these'],
            ]}
            onChange={(m) => onChange(setMode(draft, m))}
          />
        )}
      </div>
      <div className="tiles">
        {tiles}
        {flexible && !give && (
          <div className="rtile-wrap">
            <button
              type="button"
              className={`rtile any${anyOn ? ' sel' : ''}`}
              aria-pressed={anyOn}
              onClick={() =>
                onChange(anyOn ? { mode: 'oneOf', picks: [], count: draft.mode === 'oneOf' ? draft.count : 1, any: false } : { mode: 'oneOf', picks: [], count: draft.mode === 'oneOf' ? draft.count : 1, any: true })
              }
            >
              <span className="star" aria-hidden>
                ✦
              </span>
              <span className="rname">Anything</span>
              <span className="sub">but what you give</span>
            </button>
          </div>
        )}
      </div>
      {draft.mode === 'oneOf' && (
        <Count
          value={draft.count}
          max={give ? Math.max(1, Math.min(9, ...covered.map((r) => hand[r]))) : 9}
          onChange={(count) => onChange({ ...draft, count })}
        />
      )}
      <p className="side-say">{opts.length ? (draft.mode === 'oneOf' && opts.length > 1 ? `${sideText(opts, sideOptions(other, draft))}, they choose` : sideText(opts, [])) : <span className="muted">{give ? 'Tap the cards you will give' : 'Tap the cards you want'}</span>}</p>
    </div>
  );
}

/** Give and get, side by side, with the swap mark between them. */
function Composer({ terms, hand, flexible, onChange }: { terms: Terms; hand: ResourceBag; flexible: boolean; onChange: (t: Terms) => void }) {
  return (
    <div className="composer">
      <SideEditor kind="give" draft={terms.give} other={terms.get} hand={hand} flexible={flexible} onChange={(d, r) => onChange({ give: d, get: r ? without(terms.get, r) : terms.get })} />
      <div className="swap" aria-hidden>
        ⇄
      </div>
      <SideEditor kind="get" draft={terms.get} other={terms.give} hand={hand} flexible={flexible} onChange={(d, r) => onChange({ get: d, give: r ? without(terms.give, r) : terms.give })} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Trade window (your turn): players or the bank
// ---------------------------------------------------------------------------

export function TradeDialog({ snap, viewer, act, name }: { snap: ClientSnapshot; viewer: PlayerId; act: Act; name: NameOf }) {
  const open = useSession((s) => s.open);
  const [tab, setTab] = useState<'players' | 'bank'>('players');
  const me = snap.view.me;
  if (!me) return null;
  const mine = snap.view.trade && snap.view.trade.from === viewer ? snap.view.trade : null;
  return (
    <Modal title="Trade" onClose={() => open(null)} wide className="trade">
      <Segmented
        label="Trade with"
        value={tab}
        options={[
          ['players', 'With players'],
          ['bank', 'With the bank'],
        ]}
        onChange={setTab}
      />
      {tab === 'bank' ? (
        <BankTrade snap={snap} act={act} />
      ) : mine ? (
        <OfferStatus snap={snap} viewer={viewer} act={act} name={name} />
      ) : (
        <NewOffer snap={snap} viewer={viewer} act={act} />
      )}
    </Modal>
  );
}

function NewOffer({ snap, viewer, act }: { snap: ClientSnapshot; viewer: PlayerId; act: Act }) {
  const [terms, setTerms] = useState<Terms>({ give: emptySide(), get: emptySide() });
  const me = snap.view.me!;
  const give = sideOptions(terms.give, terms.get);
  const get = sideOptions(terms.get, terms.give);
  const canOffer = snap.legal.templates.some((t) => t.type === 'OFFER_TRADE');
  const valid = canOffer && give.length > 0 && get.length > 0 && give.every((b) => bags.hasBag(me.resources, b));
  return (
    <>
      <Composer terms={terms} hand={me.resources} flexible onChange={setTerms} />
      <footer className="trade-foot">
        <p className="say">{valid ? <>You give <b>{sideText(give, get)}</b> and get <b>{sideText(get, give)}</b>.</> : <span className="muted">{canOffer ? 'Pick both sides of the deal.' : 'You can offer a trade after the roll.'}</span>}</p>
        <button
          type="button"
          className="primary big"
          disabled={!valid}
          onClick={() => act({ type: 'OFFER_TRADE', playerId: viewer, give: wire(give), get: wire(get) }) && setTerms({ give: emptySide(), get: emptySide() })}
        >
          Offer to everyone
        </button>
      </footer>
    </>
  );
}

/** Your open offer and how each player answered. */
function OfferStatus({ snap, viewer, act, name }: { snap: ClientSnapshot; viewer: PlayerId; act: Act; name: NameOf }) {
  const trade = snap.view.trade!;
  return (
    <div className="offer-status">
      <div className="deal">
        <div>
          <span className="muted small">You give</span>
          <b>{sideText(trade.give, trade.get)}</b>
        </div>
        <span className="swap small" aria-hidden>
          ⇄
        </span>
        <div>
          <span className="muted small">You get</span>
          <b>{sideText(trade.get, trade.give)}</b>
        </div>
      </div>
      <ul>
        {trade.responses.map((r, p) => {
          if (r === null) return null;
          const confirm = snap.legal.actions.find((a) => a.type === 'CONFIRM_TRADE' && a.partnerId === p);
          return (
            <li key={p} className={`resp ${r.status}`}>
              <Swatch p={p} size={28} />
              <b className="who">{name(p)}</b>
              {r.status === 'pending' && (
                <span className="pill">
                  thinking<span className="dots" />
                </span>
              )}
              {r.status === 'declined' && <span className="pill">no thanks</span>}
              {r.status === 'accepted' && (
                <>
                  <span className="pill yes">accepts</span>
                  <span className="what">
                    gives <Cards bag={r.give} /> for <Cards bag={r.get} />
                  </span>
                </>
              )}
              {r.status === 'countered' && (
                <>
                  <span className="pill counter">counter-offer</span>
                  <span className="what">
                    gives <Cards bag={r.give} /> wants <Cards bag={r.get} />
                  </span>
                </>
              )}
              {(r.status === 'accepted' || r.status === 'countered') && (
                <button type="button" className="primary" disabled={!confirm} onClick={() => confirm && act(confirm)}>
                  Trade
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <footer>
        <button type="button" onClick={() => act({ type: 'CANCEL_TRADE', playerId: viewer, tradeId: trade.id })}>
          Withdraw offer
        </button>
      </footer>
    </div>
  );
}

function BankTrade({ snap, act }: { snap: ClientSnapshot; act: Act }) {
  const me = snap.view.me!;
  const [give, setGive] = useState<Resource | null>(null);
  const [get, setGet] = useState<Resource | null>(null);
  const action = give && get && snap.legal.actions.find((a) => a.type === 'MARITIME_TRADE' && a.give === give && a.get === get);
  return (
    <>
      <div className="composer">
        <div className="side give">
          <div className="side-head">
            <h3>You give</h3>
            <span className="muted small">your rate for each</span>
          </div>
          <div className="tiles">
            {RESOURCES.map((r) => (
              <Tile
                key={r}
                r={r}
                on={give === r}
                badge={`${me.tradeRatios[r]}:1`}
                sub={`you have ${me.resources[r]}`}
                disabled={me.resources[r] < me.tradeRatios[r]}
                label={`Give ${me.tradeRatios[r]} ${RESOURCE_NAME[r]}`}
                onClick={() => {
                  setGive(r);
                  if (get === r) setGet(null);
                }}
              />
            ))}
          </div>
        </div>
        <div className="swap" aria-hidden>
          ⇄
        </div>
        <div className="side get">
          <div className="side-head">
            <h3>You get 1</h3>
          </div>
          <div className="tiles">
            {RESOURCES.map((r) => (
              <Tile
                key={r}
                r={r}
                on={get === r}
                sub={`bank has ${snap.view.bank[r]}`}
                disabled={r === give || snap.view.bank[r] < 1}
                label={`Get 1 ${RESOURCE_NAME[r]}`}
                onClick={() => setGet(r)}
              />
            ))}
          </div>
        </div>
      </div>
      <footer className="trade-foot">
        <p className="say">
          {give && get ? (
            <>
              Give <b>{me.tradeRatios[give]} {RESOURCE_NAME[give]}</b> to the bank for <b>1 {RESOURCE_NAME[get]}</b>.
            </>
          ) : (
            <span className="muted">4:1 with the bank, better at your ports.</span>
          )}
        </p>
        <button type="button" className="primary big" disabled={!action} onClick={() => action && act(action) && setGet(null)}>
          Trade with the bank
        </button>
      </footer>
    </>
  );
}

// ---------------------------------------------------------------------------
// Someone else's offer, waiting on your answer
// ---------------------------------------------------------------------------

/** True when `viewer` could accept the open offer in at least one way. */
export function canAcceptOffer(snap: ClientSnapshot): boolean {
  return snap.legal.actions.some((a) => a.type === 'RESPOND_TRADE' && a.response === 'accept');
}

/** A choice list: the options as cards, pickable when there are several. */
function Choices({ options, other, picked, onPick, title }: { options: ResourceBag[]; other: ResourceBag[]; picked: number; onPick: (i: number) => void; title: string }) {
  const many = options.length > 1;
  const any = anyCount(options, other) !== null;
  return (
    <div className="side">
      <div className="side-head">
        <h3>{title}</h3>
        {many && <span className="muted small">{any ? 'anything you like — pick one' : 'pick one'}</span>}
      </div>
      <div className="choice-list" role={many ? 'radiogroup' : undefined}>
        {options.map((b, i) => (
          <button
            key={i}
            type="button"
            role={many ? 'radio' : undefined}
            aria-checked={many ? picked === i : undefined}
            className={`choice${many && picked === i ? ' sel' : ''}${many ? '' : ' fixed'}`}
            onClick={() => onPick(i)}
            aria-label={bagText(b)}
          >
            <Cards bag={b} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function OfferDialog({ snap, viewer, act, name }: { snap: ClientSnapshot; viewer: PlayerId; act: Act; name: NameOf }) {
  const trade = snap.view.trade;
  const me = snap.view.me;
  const [pickGet, setPickGet] = useState(0);
  const [pickGive, setPickGive] = useState(0);
  const [counter, setCounter] = useState<Terms | null>(null);
  const pending = !!trade && !!me && trade.from !== viewer && trade.responses[viewer]?.status === 'pending';
  // An offer you can't pay for isn't shown at all: the game passes on it for you.
  if (!pending || !trade || !me || !canAcceptOffer(snap)) return null;

  const youGet = trade.give;
  // Only the choices you can actually pay.
  const youGive = trade.get.filter((b) => bags.hasBag(me.resources, b));
  const getBag = youGet[Math.min(pickGet, youGet.length - 1)]!;
  const giveBag = youGive[Math.min(pickGive, youGive.length - 1)]!;
  const accept = snap.legal.actions.find(
    (a) => a.type === 'RESPOND_TRADE' && a.response === 'accept' && same(a.give ?? trade.get[0]!, giveBag) && same(a.get ?? trade.give[0]!, getBag),
  );

  if (counter) {
    const give = sideOptions(counter.give, counter.get);
    const get = sideOptions(counter.get, counter.give);
    const valid = give.length === 1 && get.length === 1 && bags.hasBag(me.resources, give[0]!);
    return (
      <Modal title={<>Counter {name(trade.from)}'s offer</>} onClose={() => setCounter(null)} wide className="trade">
        <Composer terms={counter} hand={me.resources} flexible={false} onChange={setCounter} />
        <footer className="trade-foot">
          <button type="button" onClick={() => setCounter(null)}>
            Back
          </button>
          <button type="button" className="primary big" disabled={!valid} onClick={() => valid && act({ type: 'COUNTER_TRADE', playerId: viewer, tradeId: trade.id, give: give[0]!, get: get[0]! })}>
            Send counter-offer
          </button>
        </footer>
      </Modal>
    );
  }

  return (
    <Modal
      title={
        <>
          <Swatch p={trade.from} size={30} /> {name(trade.from)} wants to trade
        </>
      }
      wide
      className="trade incoming"
    >
      <div className="composer">
        <Choices title="You get" options={youGet} other={trade.get} picked={pickGet} onPick={setPickGet} />
        <div className="swap" aria-hidden>
          ⇄
        </div>
        <Choices title="You give" options={youGive} other={trade.give} picked={pickGive} onPick={setPickGive} />
      </div>
      <footer className="trade-foot">
        <button type="button" onClick={() => act({ type: 'RESPOND_TRADE', playerId: viewer, tradeId: trade.id, response: 'decline' })}>
          Decline
        </button>
        <button type="button" onClick={() => setCounter({ give: { mode: 'all', bag: { ...giveBag } }, get: { mode: 'all', bag: { ...getBag } } })}>
          Counter…
        </button>
        <button type="button" className="primary big" disabled={!accept} onClick={() => accept && act(accept)}>
          Accept: {bagText(giveBag)} for {bagText(getBag)}
        </button>
      </footer>
    </Modal>
  );
}
