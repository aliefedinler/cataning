import { handSize, longestRoad, maritimeRatio, publicVictoryPoints, victoryPoints } from './queries';
import type {
  Board,
  Building,
  DevBag,
  GameConfig,
  GameEvent,
  GameState,
  HexId,
  Phase,
  PieceSupply,
  PlayerId,
  Resource,
  ResourceBag,
  TradeOffer,
} from './types';

/**
 * What one player is allowed to know. A server sends this instead of GameState.
 * Hidden: RNG state and seed (they predict future dice), dev deck order, other
 * players' hands and unplayed dev cards (only counts are public).
 */

export interface PublicPlayerInfo {
  id: PlayerId;
  handSize: number;
  /** Unplayed dev cards, including ones bought this turn. */
  devCardCount: number;
  playedDev: DevBag;
  pieces: PieceSupply;
  publicVictoryPoints: number;
  longestRoad: number;
}

export interface PrivatePlayerInfo {
  resources: ResourceBag;
  devCards: DevBag;
  newDevCards: DevBag;
  victoryPoints: number;
  /** Bank trade ratio when giving each resource: 2, 3 or 4 depending on ports. */
  tradeRatios: Record<Resource, number>;
}

export interface PlayerView {
  viewer: PlayerId | null;
  config: GameConfig;
  board: Board;
  robberHex: HexId;
  bank: ResourceBag;
  devDeckCount: number;
  players: PublicPlayerInfo[];
  /** The viewer's own hidden info. null for spectators. */
  me: PrivatePlayerInfo | null;
  buildings: (Building | null)[];
  roads: (PlayerId | null)[];
  awards: GameState['awards'];
  currentPlayer: PlayerId;
  turn: number;
  phase: Phase;
  dice: [number, number] | null;
  devPlayedThisTurn: boolean;
  trade: TradeOffer | null;
  actionCount: number;
}

function devCount(b: DevBag): number {
  return b.warden + b.pathfinders + b.windfall + b.embargo + b.monument;
}

export function getPlayerView(state: GameState, viewer: PlayerId | null): PlayerView {
  const mine = viewer === null ? undefined : state.players[viewer];
  return {
    viewer,
    config: state.config,
    board: state.board,
    robberHex: state.robberHex,
    bank: state.bank,
    devDeckCount: state.devDeck.length,
    players: state.players.map((p) => ({
      id: p.id,
      handSize: handSize(p),
      devCardCount: devCount(p.devCards) + devCount(p.newDevCards),
      playedDev: p.playedDev,
      pieces: p.pieces,
      publicVictoryPoints: publicVictoryPoints(state, p.id),
      longestRoad: longestRoad(state, p.id),
    })),
    me: mine
      ? {
          resources: mine.resources,
          devCards: mine.devCards,
          newDevCards: mine.newDevCards,
          victoryPoints: victoryPoints(state, mine.id),
          tradeRatios: {
            timber: maritimeRatio(state, mine.id, 'timber'),
            clay: maritimeRatio(state, mine.id, 'clay'),
            wool: maritimeRatio(state, mine.id, 'wool'),
            grain: maritimeRatio(state, mine.id, 'grain'),
            stone: maritimeRatio(state, mine.id, 'stone'),
          },
        }
      : null,
    buildings: state.buildings,
    roads: state.roads,
    awards: state.awards,
    currentPlayer: state.currentPlayer,
    turn: state.turn,
    phase: state.phase,
    dice: state.dice,
    devPlayedThisTurn: state.devPlayedThisTurn,
    trade: state.trade,
    actionCount: state.actionCount,
  };
}

/** Strip details a viewer must not see from an event. */
export function redactEvent(event: GameEvent, viewer: PlayerId | null): GameEvent {
  switch (event.type) {
    case 'RESOURCE_STOLEN':
      if (viewer === event.thiefId || viewer === event.victimId) return event;
      return { ...event, resource: null };
    case 'DEV_CARD_BOUGHT':
      if (viewer === event.playerId) return event;
      return { ...event, card: null };
    default:
      return event;
  }
}

export function redactEvents(events: GameEvent[], viewer: PlayerId | null): GameEvent[] {
  return events.map((e) => redactEvent(e, viewer));
}

