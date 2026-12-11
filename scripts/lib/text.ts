/**
 * Plain-text rendering for the console version (Milestone 1). Display names are
 * placeholders until the game's theme and name are chosen.
 */
import {
  getPlayerView,
  pips,
  queries,
  RESOURCES,
  type Action,
  type ActionTemplate,
  type DevCard,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PortKind,
  type Resource,
  type ResourceBag,
  type Terrain,
} from '../../src/engine';

export const TERRAIN_LABEL: Record<Terrain, string> = {
  forest: 'FOR',
  hills: 'HIL',
  pasture: 'PAS',
  fields: 'FLD',
  mountains: 'MTN',
  desert: 'DES',
};

export const DEV_NAME: Record<DevCard, string> = {
  warden: 'Warden',
  pathfinders: 'Pathfinders',
  windfall: 'Windfall',
  embargo: 'Embargo',
  monument: 'Monument',
};

export const AWARD_NAME = { road: 'Grand Route', army: 'Strongest Watch' } as const;
export const ROBBER_NAME = 'the Gloom';

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
export const bold = paint('1');
export const dim = paint('2');
export const red = paint('31');
const PLAYER_PAINT = [paint('34'), paint('33'), paint('35'), paint('36')];
export function playerName(p: PlayerId): string {
  return (PLAYER_PAINT[p] ?? bold)(`P${p}`);
}

export function bagText(b: Partial<ResourceBag>): string {
  const parts = RESOURCES.filter((r) => (b[r] ?? 0) > 0).map((r) => `${b[r]} ${r}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

/** One side of an offer: a bag, or alternatives joined with "or". */
export function sideText(side: Partial<ResourceBag> | Partial<ResourceBag>[]): string {
  return (Array.isArray(side) ? side : [side]).map(bagText).join(' or ');
}

function portText(k: PortKind): string {
  return k === 'any' ? '3:1 any' : `2:1 ${k}`;
}

/** Hex map, rows offset like the real board. Red numbers marked, robber shown as '*'. */
export function renderBoard(state: GameState): string {
  const rows = new Map<number, string[]>();
  state.board.hexes.forEach((h, i) => {
    const num = h.number === null ? '--' : String(h.number).padStart(2);
    const n = h.number === 6 || h.number === 8 ? red(num) : num;
    const robber = i === state.robberHex ? red('*') : ' ';
    const cell = `${TERRAIN_LABEL[h.terrain]} ${n}${robber}`;
    const list = rows.get(h.r) ?? [];
    list.push(`${dim(String(i).padStart(2))}:${cell}`);
    rows.set(h.r, list);
  });
  const width = 12;
  const lines: string[] = [];
  for (const [r, cells] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    const indent = ' '.repeat(Math.abs(r) * (width / 2));
    lines.push(indent + cells.join('  '));
  }
  const t = queries.topo(state);
  const ports = state.board.ports
    .map((p) => {
      const [a, b] = t.edges[p.edgeId]!.vertices;
      return `${portText(p.kind)} @ v${a}/v${b}`;
    })
    .join(' · ');
  lines.push(dim(`Ports: ${ports}`));
  return lines.join('\n');
}

export function vertexText(state: GameState, v: number): string {
  const t = queries.topo(state);
  const hexes = t.vertices[v]!.hexes.map((h) => {
    const hex = state.board.hexes[h]!;
    return `${TERRAIN_LABEL[hex.terrain]}${hex.number ?? ''}`;
  });
  const total = t.vertices[v]!.hexes.reduce((s, h) => s + pips(state.board.hexes[h]!.number), 0);
  return `v${v} (${hexes.join(' ')}; ${total} pips)`;
}

export function edgeText(state: GameState, e: number): string {
  const [a, b] = queries.topo(state).edges[e]!.vertices;
  return `e${e} (v${a}-v${b})`;
}

export function scoreboard(state: GameState, viewer: PlayerId | 'all'): string {
  const lines: string[] = [];
  for (const p of state.players) {
    const view = getPlayerView(state, p.id);
    const pub = view.players[p.id]!;
    const showHand = viewer === 'all' || viewer === p.id;
    const vp = showHand ? `${queries.victoryPoints(state, p.id)} VP` : `${pub.publicVictoryPoints}+ VP`;
    const hand = showHand ? bagText(p.resources) : `${pub.handSize} cards`;
    const devs = showHand
      ? Object.entries({ ...p.devCards })
          .flatMap(([k, n]) => (n > 0 ? [`${n} ${DEV_NAME[k as DevCard]}`] : []))
          .concat(
            Object.entries(p.newDevCards).flatMap(([k, n]) => (n > 0 ? [`${n} ${DEV_NAME[k as DevCard]} (new)`] : [])),
          )
          .join(', ') || 'none'
      : `${pub.devCardCount}`;
    const awards = [
      state.awards.road === p.id ? AWARD_NAME.road : '',
      state.awards.army === p.id ? AWARD_NAME.army : '',
    ]
      .filter(Boolean)
      .join(', ');
    const turn = state.currentPlayer === p.id ? bold(' ◀') : '';
    lines.push(
      `${playerName(p.id)}${turn}  ${bold(vp)}  hand: ${hand}  dev: ${devs}  ` +
        dim(`road ${pub.longestRoad}, wardens ${p.playedDev.warden}, left R${p.pieces.roads}/S${p.pieces.settlements}/C${p.pieces.cities}`) +
        (awards ? `  [${awards}]` : ''),
    );
  }
  lines.push(dim(`Bank: ${bagText(state.bank)} · dev deck: ${state.devDeck.length}`));
  return lines.join('\n');
}

export function actionText(state: GameState, a: Action): string {
  switch (a.type) {
    case 'BUILD_SETTLEMENT':
      return `Build settlement at ${vertexText(state, a.vertexId)}`;
    case 'BUILD_CITY':
      return `Upgrade to city at ${vertexText(state, a.vertexId)}`;
    case 'BUILD_ROAD':
      return `Build road ${edgeText(state, a.edgeId)}`;
    case 'BUY_DEV_CARD':
      return 'Buy a development card';
    case 'PLAY_WARDEN':
      return `Play ${DEV_NAME.warden} (move ${ROBBER_NAME})`;
    case 'PLAY_PATHFINDERS':
      return `Play ${DEV_NAME.pathfinders} (2 free roads)`;
    case 'PLAY_WINDFALL':
      return `Play ${DEV_NAME.windfall}: take ${a.resources.join(' + ')}`;
    case 'PLAY_EMBARGO':
      return `Play ${DEV_NAME.embargo}: take all ${a.resource}`;
    case 'ROLL_DICE':
      return 'Roll the dice';
    case 'DISCARD':
      return `Discard ${bagText(a.resources)}`;
    case 'MOVE_ROBBER': {
      const hex = state.board.hexes[a.hexId]!;
      const who = a.victimId === null ? 'steal nothing' : `steal from ${playerName(a.victimId)}`;
      return `Move ${ROBBER_NAME} to hex ${a.hexId} (${TERRAIN_LABEL[hex.terrain]} ${hex.number ?? '--'}), ${who}`;
    }
    case 'MARITIME_TRADE':
      return `Trade ${queries.maritimeRatio(state, a.playerId, a.give)} ${a.give} → 1 ${a.get} with the bank`;
    case 'OFFER_TRADE':
      return `Offer ${sideText(a.give)} for ${sideText(a.get)}`;
    case 'RESPOND_TRADE':
      if (a.response === 'decline') return 'Decline the offer';
      return a.give || a.get ? `Accept: give ${a.give ? bagText(a.give) : 'what they ask'}, get ${a.get ? bagText(a.get) : 'what they offer'}` : 'Accept the offer';
    case 'COUNTER_TRADE':
      return `Counter: give ${bagText(a.give)} for ${bagText(a.get)}`;
    case 'CONFIRM_TRADE':
      return `Confirm trade with ${playerName(a.partnerId)}`;
    case 'CANCEL_TRADE':
      return 'Cancel your offer';
    case 'END_TURN':
      return 'End turn';
  }
}

export function templateText(t: ActionTemplate): string {
  switch (t.type) {
    case 'DISCARD':
      return `discard <cards>   e.g. "discard wool 2 grain ${Math.max(0, t.count - 2)}" (exactly ${t.count} cards)`;
    case 'OFFER_TRADE':
      return 'offer <give> for <get>   e.g. "offer wool 1 for stone 1"';
    case 'COUNTER_TRADE':
      return 'counter <give> for <get>   e.g. "counter grain 1 for wool 2"';
  }
}

export function eventText(state: GameState, e: GameEvent): string | null {
  switch (e.type) {
    case 'SETTLEMENT_BUILT':
      return `${playerName(e.playerId)} builds a settlement at ${vertexText(state, e.vertexId)}`;
    case 'CITY_BUILT':
      return `${playerName(e.playerId)} builds a city at v${e.vertexId}`;
    case 'ROAD_BUILT':
      return `${playerName(e.playerId)} builds a road ${edgeText(state, e.edgeId)}${e.free ? '' : ''}`;
    case 'STARTING_RESOURCES':
      return `${playerName(e.playerId)} collects ${e.gains.map((g) => g.resource).join(', ') || 'nothing'}`;
    case 'SETUP_COMPLETE':
      return bold('Setup complete.');
    case 'DICE_ROLLED':
      return `${playerName(e.playerId)} rolls ${e.dice[0]} + ${e.dice[1]} = ${bold(String(e.total))}`;
    case 'RESOURCES_PRODUCED': {
      if (e.gains.length === 0) return dim('  nobody produces');
      const by = new Map<PlayerId, Partial<Record<Resource, number>>>();
      for (const g of e.gains) {
        const b = by.get(g.playerId) ?? {};
        b[g.resource] = (b[g.resource] ?? 0) + g.amount;
        by.set(g.playerId, b);
      }
      return [...by.entries()].map(([p, b]) => `  ${playerName(p)} gets ${bagText(b)}`).join('\n');
    }
    case 'PRODUCTION_BLOCKED':
      return dim(`  hex ${e.hexId} is blocked by ${ROBBER_NAME}`);
    case 'BANK_SHORTAGE':
      return `  the bank is short of ${e.resource}`;
    case 'DISCARD_REQUIRED':
      return `Discard: ${e.amounts.map((a) => `${playerName(a.playerId)} ${a.count}`).join(', ')}`;
    case 'DISCARDED':
      return `${playerName(e.playerId)} discards ${bagText(e.resources)}`;
    case 'ROBBER_MOVED':
      return `${playerName(e.playerId)} moves ${ROBBER_NAME} to hex ${e.to}`;
    case 'RESOURCE_STOLEN':
      return `${playerName(e.thiefId)} steals ${e.resource ?? 'a card'} from ${playerName(e.victimId)}`;
    case 'DEV_CARD_BOUGHT':
      return `${playerName(e.playerId)} buys a development card${e.card ? ` (${DEV_NAME[e.card]})` : ''}`;
    case 'DEV_CARD_PLAYED':
      return `${playerName(e.playerId)} plays ${bold(DEV_NAME[e.card])}`;
    case 'WINDFALL_TAKEN':
      return `  and takes ${bagText(e.resources)}`;
    case 'EMBARGO_RESOLVED':
      return `  and takes ${e.taken.reduce((s, t) => s + t.amount, 0)} ${e.resource}`;
    case 'MARITIME_TRADED':
      return `${playerName(e.playerId)} trades ${e.giveCount} ${e.give} for 1 ${e.get}`;
    case 'TRADE_OFFERED':
      return `${playerName(e.offer.from)} offers ${sideText(e.offer.give)} for ${sideText(e.offer.get)}`;
    case 'TRADE_RESPONDED': {
      const r = e.response;
      const what = r.status === 'countered' ? `counters: ${bagText(r.give)} for ${bagText(r.get)}` : r.status;
      return `  ${playerName(e.playerId)} ${what}`;
    }
    case 'TRADE_COMPLETED':
      return `${playerName(e.from)} and ${playerName(e.to)} trade: ${bagText(e.gave)} ↔ ${bagText(e.got)}`;
    case 'TRADE_CANCELLED':
      return dim('  offer closed');
    case 'AWARD_CHANGED': {
      const name = AWARD_NAME[e.award];
      if (e.to === null) return bold(`${name} is set aside`);
      return bold(`${playerName(e.to)} takes ${name}${e.from !== null ? ` from ${playerName(e.from)}` : ''}`);
    }
    case 'AWARD_KEPT': {
      const what = e.award === 'road' ? `${e.count} roads` : `${e.count} Wardens`;
      return `${playerName(e.challenger)} ties at ${what}; ${playerName(e.holder)} keeps ${AWARD_NAME[e.award]}`;
    }
    case 'TURN_STARTED':
      return bold(`\n── Turn ${e.turn}: ${playerName(e.playerId)} ──`);
    case 'GAME_WON':
      return bold(`\n★ ${playerName(e.playerId)} wins with ${e.victoryPoints} points! ★`);
    case 'GAME_CREATED':
    case 'PHASE_CHANGED':
      return null;
  }
}

/** Parse "wool 2 grain 1" (or "2 wool 1 grain") into a bag. Returns null on bad input. */
export function parseCards(text: string): Partial<ResourceBag> | null {
  const words = text.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  const out: Partial<ResourceBag> = {};
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = words[i + 1];
    const isRes = (x: string | undefined): x is Resource => !!x && (RESOURCES as readonly string[]).includes(x);
    if (isRes(w)) {
      const n = next !== undefined && /^\d+$/.test(next) ? Number(next) : 1;
      if (next !== undefined && /^\d+$/.test(next)) i++;
      out[w] = (out[w] ?? 0) + n;
    } else if (/^\d+$/.test(w) && isRes(next)) {
      out[next] = (out[next] ?? 0) + Number(w);
      i++;
    } else {
      return null;
    }
  }
  return out;
}
